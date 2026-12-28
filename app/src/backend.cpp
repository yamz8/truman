#include "backend.h"

#include <algorithm>
#include <cmath>
#include <malloc.h>

namespace {

struct Choice {
    int columns, rows, peopleEach;
    int people() const { return columns * rows * peopleEach; }
};
// A town is crowded with 50,000, so more people get more towns.
constexpr Choice Choices[] = {{1, 1, 1000}, {1, 1, 10000}, {1, 1, 50000}, {2, 2, 50000}, {3, 3, 50000}, {5, 4, 50000}};

constexpr double TicksPerSecond = 60;
// After a long gap, such as a window on another workspace, the towns go on from where they were.
constexpr double LongestFrame = .1;
// How long a run may take while the night hurries by, in nanoseconds: long enough to be quick, and still to be watched.
constexpr qint64 HurriedRun = 60000000;
constexpr qint64 MeasureEvery = 500000000;

std::unique_ptr<Region> regionOf(int choice) {
    const Choice &c = Choices[choice];
    return std::make_unique<Region>(c.columns, c.rows, c.peopleEach);
}

} // namespace

Backend::Backend(int choice, QObject *parent) : QObject(parent), m_coming(regionOf(choice)), m_choice(choice) {
    m_coming->start(1);
}

QVariantList Backend::choices() const {
    QVariantList all;
    for (const Choice &c : Choices)
        all << c.people();
    return all;
}

void Backend::setChoice(int choice) {
    choice = std::clamp(choice, 0, int(std::size(Choices)) - 1);
    if (choice == m_choice)
        return;
    const bool wasChanging = changing();
    m_choice = choice;
    if (m_paused)
        togglePaused();
    emit choiceChanged();
    if (wasChanging != changing())
        emit changingChanged();
}

bool Backend::changing() const {
    return m_coming || m_retired || people() != Choices[m_choice].people();
}

void Backend::setSpeed(int speed) {
    if (speed == m_speed)
        return;
    m_speed = speed;
    restartMeasuring();
    emit speedChanged();
}

void Backend::togglePaused() {
    m_paused = !m_paused;
    restartMeasuring();
    emit pausedChanged();
}

double Backend::part() const {
    return m_picture && !hurrying() ? std::clamp(m_shown / m_picture->ticks, 0., 1.) : 1;
}

void Backend::show(std::shared_ptr<const Region::Picture> picture) {
    const bool hurried = hurrying();
    m_picture = std::move(picture);
    if (!m_picture->lots.empty())
        m_lots = m_picture;
    m_took += m_picture->took;
    m_ticks += m_picture->ticks;
    if (hurried != hurrying()) {
        restartMeasuring();
        emit hurryingChanged();
    }
    if (minute() != m_shownMinute) {
        m_shownMinute = minute();
        emit clockChanged();
    }
}

int Backend::ticksAtOnce(double wanted, double perTick, double listing) {
    // People go straight through a run, so a long one would take them over the corners.
    constexpr int Most = 4;
    // The window and the rest of the desktop need some of the time too.
    constexpr double Room = .8;
    for (int frames = 1;; ++frames) {
        // The window can show part of a tick, but cannot collect more than one run per frame.
        const int ticks = std::max(1, int(std::ceil(wanted * frames)));
        if (frames == Most || ticks * perTick + listing <= frames * Room)
            return ticks;
    }
}

void Backend::advance(double seconds) {
    // A million people take hundreds of megabytes. Let the last run finish before starting
    // another build, and build only the last population the player asked for.
    const bool wasChanging = changing();
    const int wanted = Choices[m_choice].people();
    if (m_coming && m_coming->people() != wanted)
        m_retired = std::move(m_coming);
    if (m_retired && !m_retired->busy()) {
        m_retired.reset();
        malloc_trim(0);
    }
    if (!m_retired && !m_coming && people() != wanted) {
        m_coming = regionOf(m_choice);
        m_coming->start(1);
    }
    if (m_coming) {
        // What there was stays on screen until the new towns are built.
        if (auto first = m_coming->collect()) {
            m_retired = std::move(m_region);
            m_region = std::move(m_coming);
            m_shown = 0;
            m_shownMinute = -1;
            show(std::move(first));
            restartMeasuring();
            emit peopleChanged();
        }
    }
    if (wasChanging && !changing())
        emit changingChanged();
    if (!m_region || m_paused)
        return;
    const double owed = std::min(seconds, LongestFrame) * TicksPerSecond * m_speed;
    if (hurrying()) {
        if (auto next = m_region->collect())
            show(std::move(next));
        if (m_region->idle() && hurrying()) {
            const qint64 perTick = std::max<qint64>(1, m_picture->took / m_picture->ticks);
            // Never past the morning, and at most a quarter of an hour at a time.
            m_region->start(int(std::clamp<qint64>(HurriedRun / perTick, 1, std::min(150, Morning - m_picture->tick))));
        }
        // Nobody has to walk through what went by at once.
        m_shown = m_picture->ticks;
    } else {
        m_shown += owed;
        if (m_shown >= m_picture->ticks) {
            const int before = m_picture->ticks;
            if (auto next = m_region->collect()) {
                m_shown -= before;
                show(std::move(next));
            }
            // Time that couldn't be lived in time is let go, rather than caught up with later.
            m_shown = std::min(m_shown, double(m_picture->ticks));
        }
    }
    if (!hurrying() && m_region->idle()) {
        const double frame = std::clamp(seconds, .001, LongestFrame) * 1e9;
        m_region->start(ticksAtOnce(owed, double(m_picture->took) / m_picture->ticks / frame, double(m_picture->listing) / frame));
    }
    emit moved();
    measure(owed);
}

void Backend::restartMeasuring() {
    m_window.start();
    m_frames = m_ticks = 0;
    m_took = 0;
    m_owed = 0;
}

void Backend::measure(double owed) {
    ++m_frames;
    m_owed += owed;
    const qint64 passed = m_window.nsecsElapsed();
    if (passed < MeasureEvery)
        return;
    m_stepMs = double(m_took) / std::max(1, m_ticks) / 1e6;
    m_share = std::min(1., double(m_took) / double(passed));
    m_pace = std::min(1., m_ticks / std::max(1., m_owed));
    m_framesPerSecond = int(std::lround(m_frames * 1e9 / double(passed)));
    restartMeasuring();
    emit measured();
}
