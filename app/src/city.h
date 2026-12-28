#pragma once

#include <QByteArray>
#include <cstdint>
#include <vector>

#include "town.h"

// A town that Blood runs. It owns the arrays that types.blood describes and
// lends them to every call, as web/city.js does for the website.
class City {
public:
    static constexpr int Width = 160, Height = 100, Unit = 256, TicksPerDay = 14400;
    enum Kind { Home, Work, Park, Shop, Cafe, School, Gone };

    // Somebody to draw, in tiles: where the last run found them and where it left them.
    struct Dot {
        float fromX, fromY, toX, toY, doing;
    };

    City(const QByteArray &code, int people);

    void run(int ticks);
    // Lists everybody out on the street or in a park.
    void gather();

    int tick() const { return m_tick; }
    int count() const { return int(m_people.size()); }
    int walking() const { return m_walking; }
    uint32_t checksum() const { return tc_checksum(m_people.data(), m_people.size()); }
    // The time Blood took for every tick so far, in nanoseconds.
    qint64 spent() const { return m_spent; }
    int lastRun() const { return m_lastRun; }
    const std::vector<uint8_t> &tiles() const { return m_tiles; }
    const std::vector<truman_Building> &buildings() const { return m_buildings; }
    const std::vector<Dot> &dots() const { return m_dots; }

private:
    uint32_t m_seed;
    int m_tick = 0, m_walking = 0, m_lastRun = 0;
    qint64 m_spent = 0;
    std::vector<uint8_t> m_tiles, m_next;
    std::vector<uint16_t> m_dist;
    std::vector<truman_Node> m_nodes;
    std::vector<truman_Street> m_streets;
    std::vector<truman_Building> m_buildings;
    std::vector<truman_Person> m_people;
    std::vector<truman_Memory> m_memories;
    std::vector<truman_Event> m_events;
    struct Spot {
        int32_t x, y;
    };
    struct Side {
        float x, y;
    };
    std::vector<Spot> m_from;
    std::vector<Side> m_aside;
    std::vector<Dot> m_dots;
};
