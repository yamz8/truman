#pragma once

#include <QByteArray>
#include <QSize>
#include <atomic>
#include <barrier>
#include <memory>
#include <semaphore>
#include <thread>
#include <vector>

#include "city.h"

// Towns side by side along their rivers. They are run on threads of their own,
// several at once, so the window never waits for them.
class Region {
public:
    // Between two towns, in tiles.
    static constexpr int Across = 24, Down = 8;

    // A building to draw, in tiles.
    struct Lot {
        float x, y, w, h, kind, height, inside, number;
    };

    // What there is to see after a run. Once shown it never changes, so another thread can read it.
    struct Picture {
        int tick = 0, ticks = 1, out = 0;
        // How long Blood was at it, from the first town's start to the last one's end, in nanoseconds.
        qint64 took = 0;
        // What came after that, to list who is to be seen.
        qint64 listing = 0;
        std::vector<std::vector<City::Dot>> dots;
        // Only now and then, since they hardly change: empty when the last ones still hold.
        std::vector<Lot> lots;
    };

    Region(int columns, int rows, int peopleEach);
    ~Region();

    int people() const { return m_columns * m_rows * m_peopleEach; }
    QSize size() const;
    // Red says how much of each tile is water, then street, park and lot.
    const QByteArray &ground() const { return m_ground; }

    // Runs every town `ticks` further. The first time it also builds them.
    void start(int ticks);
    bool busy() const { return m_busy; }
    // Whether it can be started: nothing is running, and the last picture was collected.
    bool idle() const { return !m_busy && !m_picture; }
    // The picture of a run that has ended, once; nothing while there is none.
    std::shared_ptr<const Picture> collect();

    // The towns themselves, for the tests. Only while it is idle.
    const std::vector<std::unique_ptr<City>> &towns() const { return m_towns; }

private:
    void work(int which);
    void build(int which);
    void drawGround();
    // Hands out the towns to whichever thread is free, and goes on when all are done.
    template <typename Do> void each(Do run);

    const int m_columns, m_rows, m_peopleEach;
    std::vector<QByteArray> m_codes;
    std::vector<std::unique_ptr<City>> m_towns;
    QByteArray m_ground;
    std::shared_ptr<Picture> m_picture;
    std::vector<std::vector<Lot>> m_lots;
    int m_ticks = 1, m_lotsAt = -1;

    struct Restart {
        std::atomic<size_t> *next;
        void operator()() noexcept { *next = 0; }
    };
    std::atomic<size_t> m_next = 0;
    std::atomic<bool> m_busy = false, m_leaving = false;
    std::vector<std::unique_ptr<std::binary_semaphore>> m_wake;
    std::unique_ptr<std::barrier<Restart>> m_together;
    std::vector<std::thread> m_threads;
};
