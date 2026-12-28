#include "city.h"

#include <QtGlobal>
#include <cmath>

namespace {

// As long as types.blood says the arrays have to be.
constexpr size_t MaxNodes = 400, MaxStreets = 800, MaxBuildings = 2500, MaxEvents = 32, Memories = 16;

// A town's code is any text; its hash (FNV-1a) is the seed.
uint32_t seedOf(const QByteArray &code) {
    uint32_t hash = 0x811c9dc5;
    for (const char c : code)
        hash = (hash ^ uint8_t(c)) * 0x01000193;
    return hash;
}

// A number from 0 to 1 that spreads evenly over neighbouring `i`.
float spread(int i, double by) {
    const double v = i * by;
    return float(v - std::floor(v));
}

} // namespace

City::City(const QByteArray &code, int people)
    : m_seed(seedOf(code)), m_tiles(Width * Height), m_nodes(MaxNodes), m_streets(MaxStreets),
      m_buildings(MaxBuildings), m_people(size_t(people)), m_memories(size_t(people) * Memories), m_events(MaxEvents),
      m_from(size_t(people)), m_aside(size_t(people)),
      m_shown(size_t(people)) {
    truman_Counts counts{};
    tc_generate(m_seed, m_tiles.data(), m_tiles.size(), m_nodes.data(), m_nodes.size(), m_streets.data(),
                m_streets.size(), m_buildings.data(), m_buildings.size(), &counts, 1);
    m_nodes.resize(counts.nodes);
    m_streets.resize(counts.streets);
    m_buildings.resize(counts.buildings);
    m_next.resize(m_nodes.size() * m_nodes.size());
    m_dist.resize(m_next.size());
    tc_routes(m_nodes.data(), m_nodes.size(), m_streets.data(), m_streets.size(), m_next.data(), m_next.size(),
              m_dist.data(), m_dist.size());
    tc_populate(m_seed, m_buildings.data(), m_buildings.size(), m_people.data(), m_people.size());
}

bool City::isCrossed(const QByteArray &code) {
    std::vector<uint8_t> tiles(Width * Height);
    std::vector<truman_Node> nodes(MaxNodes);
    std::vector<truman_Street> streets(MaxStreets);
    std::vector<truman_Building> buildings(MaxBuildings);
    truman_Counts counts{};
    tc_generate(seedOf(code), tiles.data(), tiles.size(), nodes.data(), nodes.size(), streets.data(), streets.size(),
                buildings.data(), buildings.size(), &counts, 1);
    bool left = false, right = false;
    for (size_t y = 0; y < Height; ++y) {
        left |= isWater(tiles[y * Width]);
        right |= isWater(tiles[y * Width + Width - 1]);
    }
    return left && right;
}

void City::run(int ticks) {
    if (ticks < 1)
        return;
    m_walking = int(tc_run(m_people.data(), m_people.size(), m_memories.data(), m_memories.size(), m_events.data(),
                           m_events.size(), m_tiles.data(), m_tiles.size(), m_nodes.data(), m_nodes.size(),
                           m_streets.data(), m_streets.size(), m_buildings.data(), m_buildings.size(), m_next.data(),
                           m_next.size(), m_dist.data(), m_dist.size(), m_seed, m_tick, ticks));
    // Blood refuses a call rather than go on from a broken state, and then nothing shown would be true.
    if (blood_last_trap_code() != 0)
        qFatal("The town stopped: %s", blood_last_trap_msg());
    m_tick += ticks;
}

void City::gather(std::vector<Dot> &dots, float left, float top) {
    dots.clear();
    // People step to their side of the street over a few ticks rather than at once.
    const float ease = 1 - std::exp(-.16f * float(m_tick - m_gathered));
    m_gathered = m_tick;
    m_isPark.assign(m_buildings.size(), 0);
    for (size_t i = 0; i < m_buildings.size(); ++i)
        m_isPark[i] = m_buildings[i].kind == Park;
    // Most people are indoors, and with a million of them only what is needed to tell can be looked at.
    for (size_t i = 0; i < m_people.size(); ++i) {
        const truman_Person &p = m_people[i];
        const bool out = p.walking == 1;
        if (!out && !m_isPark[size_t(p.place)]) {
            m_shown[i] = 0;
            continue;
        }
        if (!m_shown[i]) {
            // Somebody who was indoors comes out of the door they are at.
            m_shown[i] = 1;
            m_from[i] = {p.x, p.y};
            m_aside[i] = {0, 0};
        }
        const Spot from = m_from[i];
        m_from[i] = {p.x, p.y};
        Side &aside = m_aside[i];
        Side goal = aside;
        if (out) {
            // Blood keeps them on the middle of the street; they are shown on the right of the way they go.
            const int dx = p.x - from.x, dy = p.y - from.y;
            const float lane = Unit * (.12f + .24f * spread(int(i), .618034));
            if (std::abs(dx) > std::abs(dy))
                goal = {0, dx > 0 ? lane : -lane};
            else if (dy != 0)
                goal = {dy > 0 ? -lane : lane, 0};
        } else {
            // Everyone in a park has a corner of their own.
            const truman_Building &place = m_buildings[size_t(p.place)];
            goal = {(float(place.x) + .4f + (float(place.w) - .8f) * spread(int(i), .754878)) * Unit - float(p.x),
                    (float(place.y) + .4f + (float(place.h) - .8f) * spread(int(i), .56984)) * Unit - float(p.y)};
        }
        const Side before = aside;
        aside.x += (goal.x - aside.x) * ease;
        aside.y += (goal.y - aside.y) * ease;
        dots.push_back({left + (float(from.x) + before.x) / Unit, top + (float(from.y) + before.y) / Unit,
                        left + (float(p.x) + aside.x) / Unit, top + (float(p.y) + aside.y) / Unit, float(p.doing)});
    }
}
