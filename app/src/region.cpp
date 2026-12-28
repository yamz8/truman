#include "region.h"

#include <QElapsedTimer>
#include <algorithm>
#include <cmath>

namespace {
// Who is in a building only shows as lights, so once every few minutes of the town is enough.
constexpr int LotsEvery = 30;
} // namespace

Region::Region(int columns, int rows, int peopleEach)
    : m_columns(columns), m_rows(rows), m_peopleEach(peopleEach), m_towns(size_t(columns * rows)),
      m_lots(m_towns.size()) {
    const size_t threads = std::min(m_towns.size(), size_t(std::max(1u, std::thread::hardware_concurrency())));
    m_together = std::make_unique<std::barrier<Restart>>(ptrdiff_t(threads), Restart{&m_next});
    for (size_t i = 0; i < threads; ++i)
        m_wake.push_back(std::make_unique<std::binary_semaphore>(0));
    for (size_t i = 0; i < threads; ++i)
        m_threads.emplace_back(&Region::work, this, int(i));
}

Region::~Region() {
    // Whatever is running is finished first: a run is short.
    m_leaving = true;
    while (m_busy)
        m_busy.wait(true);
    for (auto &wake : m_wake)
        wake->release();
    for (auto &thread : m_threads)
        thread.join();
}

QSize Region::size() const {
    return {m_columns * (City::Width + Across) - Across, m_rows * (City::Height + Down) - Down};
}

void Region::start(int ticks) {
    Q_ASSERT(idle());
    m_ticks = ticks;
    m_picture = std::make_shared<Picture>();
    m_busy = true;
    for (auto &wake : m_wake)
        wake->release();
}

std::shared_ptr<const Region::Picture> Region::collect() {
    if (m_busy)
        return nullptr;
    return std::exchange(m_picture, nullptr);
}

template <typename Do> void Region::each(Do run) {
    for (size_t i = m_next++; i < m_towns.size(); i = m_next++)
        run(i);
    m_together->arrive_and_wait();
}

void Region::work(int which) {
    // Blood keeps some memory for every thread that calls it, and gives it back here.
    blood_thread_enter();
    for (;;) {
        m_wake[size_t(which)]->acquire();
        if (m_leaving && !m_busy)
            break;
        // The ground is made last, when every thread is in there, so all of them see the same.
        if (m_ground.isEmpty())
            build(which);

        Picture &picture = *m_picture;
        QElapsedTimer clock;
        clock.start();
        each([&](size_t i) { m_towns[i]->run(m_ticks); });
        if (which == 0) {
            picture.took = clock.nsecsElapsed();
            picture.ticks = m_ticks;
            picture.tick = m_towns[0]->tick();
            for (const auto &town : m_towns)
                picture.out += town->walking();
            picture.dots.resize(m_towns.size());
        }
        m_together->arrive_and_wait();

        const bool lots = m_lotsAt < 0 || m_towns[0]->tick() >= m_lotsAt + LotsEvery;
        each([&](size_t i) {
            const float left = float(int(i) % m_columns * (City::Width + Across));
            const float top = float(int(i) / m_columns * (City::Height + Down));
            // About as many as last time, so the list rarely has to grow.
            picture.dots[i].reserve(size_t(m_towns[i]->walking()) * 5 / 4 + 256);
            m_towns[i]->gather(picture.dots[i], left, top);
            if (!lots)
                return;
            m_lots[i].clear();
            const auto &buildings = m_towns[i]->buildings();
            for (size_t n = 0; n < buildings.size(); ++n) {
                const truman_Building &b = buildings[n];
                if (b.kind != City::Gone)
                    m_lots[i].push_back({left + float(b.x), top + float(b.y), float(b.w), float(b.h), float(b.kind),
                                         float(b.height), float(b.inside), float((n + i * 131) % 997)});
            }
        });
        if (which == 0) {
            if (lots) {
                for (const auto &some : m_lots)
                    picture.lots.insert(picture.lots.end(), some.begin(), some.end());
                m_lotsAt = picture.tick;
            }
            picture.listing = clock.nsecsElapsed() - picture.took;
        }
        m_together->arrive_and_wait();
        if (which == 0) {
            m_busy = false;
            m_busy.notify_all();
        }
    }
    blood_thread_leave();
}

void Region::build(int which) {
    if (which == 0) {
        // The first is the town of the website. In the others the river has to run on into the next.
        std::vector<QByteArray> codes{"truman"};
        for (int n = 2; codes.size() < m_towns.size(); ++n) {
            const QByteArray code = "truman-" + QByteArray::number(n);
            if (City::isCrossed(code))
                codes.push_back(code);
        }
        m_codes = codes;
    }
    m_together->arrive_and_wait();
    each([&](size_t i) { m_towns[i] = std::make_unique<City>(m_codes[i], m_peopleEach); });
    if (which == 0)
        drawGround();
    m_together->arrive_and_wait();
}

void Region::drawGround() {
    const int w = size().width(), h = size().height();
    std::vector<float> water(size_t(w) * size_t(h));
    QByteArray ground(qsizetype(w) * h * 4, 0);
    const auto left = [](int column) { return column * (City::Width + Across); };
    const auto top = [](int row) { return row * (City::Height + Down); };
    for (size_t i = 0; i < m_towns.size(); ++i) {
        const int x0 = left(int(i) % m_columns), y0 = top(int(i) / m_columns);
        for (int y = 0; y < City::Height; ++y) {
            for (int x = 0; x < City::Width; ++x) {
                // Grass, street, bridge, water, lot and park, as types.blood numbers them.
                const uint8_t tile = m_towns[i]->tiles()[size_t(y * City::Width + x)];
                const size_t at = size_t(y0 + y) * size_t(w) + size_t(x0 + x);
                water[at] = City::isWater(tile) ? 1 : 0;
                char *to = ground.data() + at * 4;
                to[1] = tile == 1 || tile == 2 ? char(255) : 0;
                to[2] = tile == 5 ? char(255) : 0;
                to[3] = tile == 4 ? char(255) : 0;
            }
        }
    }
    // From one town to the next the river bends to where it goes on.
    const auto banks = [&](int x, int row) {
        int from = -1, to = -1;
        for (int y = top(row); y < top(row) + City::Height; ++y) {
            if (water[size_t(y) * size_t(w) + size_t(x)] > 0) {
                from = from < 0 ? y : from;
                to = y + 1;
            }
        }
        return std::pair(float(from), float(to));
    };
    for (int row = 0; row < m_rows; ++row) {
        for (int column = 0; column + 1 < m_columns; ++column) {
            const int x0 = left(column) + City::Width;
            const auto [from0, to0] = banks(x0 - 1, row);
            const auto [from1, to1] = banks(x0 + Across, row);
            for (int x = 0; x < Across; ++x) {
                const float t = (float(x) + .5f) / Across, bend = t * t * (3 - 2 * t);
                const float from = from0 + (from1 - from0) * bend, to = to0 + (to1 - to0) * bend;
                for (int y = std::max(0, int(from)); y < std::min(h, int(to) + 1); ++y)
                    water[size_t(y) * size_t(w) + size_t(x0 + x)] =
                        std::clamp(std::min(float(y + 1), to) - std::max(float(y), from), 0.f, 1.f);
            }
        }
    }
    // The river is laid in whole tiles. Averaged with its neighbours, its bank runs smoothly between them.
    for (int times = 0; times < 3; ++times) {
        const std::vector<float> before = water;
        for (int y = 0; y < h; ++y) {
            for (int x = 0; x < w; ++x) {
                float sum = 0;
                for (int dy = -1; dy <= 1; ++dy)
                    for (int dx = -1; dx <= 1; ++dx)
                        sum += before[size_t(std::clamp(y + dy, 0, h - 1)) * size_t(w) + size_t(std::clamp(x + dx, 0, w - 1))];
                water[size_t(y) * size_t(w) + size_t(x)] = sum / 9;
            }
        }
    }
    for (size_t i = 0; i < water.size(); ++i)
        ground[qsizetype(i * 4)] = char(uint8_t(water[i] * 255));
    m_ground = ground;
}
