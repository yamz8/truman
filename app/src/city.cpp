#include "city.h"

#include <QElapsedTimer>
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
      m_from(size_t(people)), m_aside(size_t(people)) {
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

void City::run(int ticks) {
    if (ticks < 1)
        return;
    for (size_t i = 0; i < m_people.size(); ++i)
        m_from[i] = {m_people[i].x, m_people[i].y};
    // Only Blood's own work is timed, so the number on screen is about Blood.
    QElapsedTimer clock;
    clock.start();
    m_walking = int(tc_run(m_people.data(), m_people.size(), m_memories.data(), m_memories.size(), m_events.data(),
                           m_events.size(), m_tiles.data(), m_tiles.size(), m_nodes.data(), m_nodes.size(),
                           m_streets.data(), m_streets.size(), m_buildings.data(), m_buildings.size(), m_next.data(),
                           m_next.size(), m_dist.data(), m_dist.size(), m_seed, m_tick, ticks));
    m_spent += clock.nsecsElapsed();
    // Blood refuses a call rather than go on from a broken state, and then nothing shown would be true.
    if (blood_last_trap_code() != 0)
        qFatal("The town stopped: %s", blood_last_trap_msg());
    m_tick += ticks;
    m_lastRun = ticks;
}

void City::gather() {
    m_dots.clear();
    // People step to their side of the street over a few ticks rather than at once.
    const float ease = 1 - std::exp(-.16f * float(m_lastRun));
    for (size_t i = 0; i < m_people.size(); ++i) {
        const truman_Person &p = m_people[i];
        Side &aside = m_aside[i];
        const bool out = p.walking == 1;
        const truman_Building &place = m_buildings[size_t(p.place)];
        Side goal = aside;
        if (out) {
            // Blood keeps them on the middle of the street; they are shown on the right of the way they go.
            const int dx = p.x - m_from[i].x, dy = p.y - m_from[i].y;
            const float lane = Unit * (.12f + .24f * spread(int(i), .618034));
            if (std::abs(dx) > std::abs(dy))
                goal = {0, dx > 0 ? lane : -lane};
            else if (dy != 0)
                goal = {dy > 0 ? -lane : lane, 0};
        } else if (place.kind == Park) {
            // Everyone in a park has a corner of their own.
            goal = {(float(place.x) + .4f + (float(place.w) - .8f) * spread(int(i), .754878)) * Unit - float(p.x),
                    (float(place.y) + .4f + (float(place.h) - .8f) * spread(int(i), .56984)) * Unit - float(p.y)};
        } else {
            aside = {0, 0};
            continue;
        }
        const Side before = aside;
        aside.x += (goal.x - aside.x) * ease;
        aside.y += (goal.y - aside.y) * ease;
        m_dots.push_back({(float(m_from[i].x) + before.x) / Unit, (float(m_from[i].y) + before.y) / Unit,
                          (float(p.x) + aside.x) / Unit, (float(p.y) + aside.y) / Unit, float(p.doing)});
    }
}
