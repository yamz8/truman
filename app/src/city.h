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
    // Whether a tile is water, with or without a bridge over it, as types.blood numbers them.
    static bool isWater(uint8_t tile) { return tile == 2 || tile == 3; }
    enum Kind { Home, Work, Park, Shop, Cafe, School, Gone };

    // Somebody to draw, in tiles: where the last run found them and where it left them.
    struct Dot {
        float fromX, fromY, toX, toY, doing;
    };

    City(const QByteArray &code, int people);

    void run(int ticks);
    // Lists everybody out on the street or in a park, with the way they went since it was last asked.
    // What they are drawn from is moved by `left` and `top` tiles.
    void gather(std::vector<Dot> &dots, float left, float top);
    // Whether the river comes in on the left and leaves on the right, so that it can run on through another town.
    static bool isCrossed(const QByteArray &code);

    int tick() const { return m_tick; }
    int count() const { return int(m_people.size()); }
    int walking() const { return m_walking; }
    uint32_t checksum() const { return tc_checksum(m_people.data(), m_people.size()); }
    const std::vector<uint8_t> &tiles() const { return m_tiles; }
    const std::vector<truman_Building> &buildings() const { return m_buildings; }

private:
    uint32_t m_seed;
    int m_tick = 0, m_gathered = 0, m_walking = 0;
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
    // Whether each person was drawn last time, and whether each building is a park.
    std::vector<uint8_t> m_shown, m_isPark;
};
