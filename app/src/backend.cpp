#include "backend.h"

#include <algorithm>

namespace {
constexpr double TicksPerSecond = 60;
// After a long gap, such as a window on another workspace, the town goes on from where it was.
constexpr double LongestFrame = .1;
constexpr qint64 MeasureEvery = 500;
} // namespace

Backend::Backend(int people, int opensAt, QObject *parent) : QObject(parent), m_people(people) {
    m_waker.reset(QThread::create([this, people, opensAt] {
        blood_thread_enter();
        auto city = std::make_unique<City>("truman", people);
        while (city->tick() < opensAt && !m_leaving) {
            city->run(std::min(100, opensAt - city->tick()));
            QMetaObject::invokeMethod(this, [this, done = double(city->tick()) / opensAt] {
                m_progress = done;
                emit progressChanged();
            });
        }
        // One tick on its own, so that everybody is on their way somewhere.
        city->run(1);
        city->gather();
        m_waking = std::move(city);
        blood_thread_leave();
    }));
    connect(m_waker.get(), &QThread::finished, this, [this] {
        m_city = std::move(m_waking);
        m_tickBefore = m_city->tick();
        m_spentBefore = m_city->spent();
        emit readyChanged();
        emit clockChanged();
        emit moved();
    });
    m_waker->start();
}

Backend::~Backend() {
    m_leaving = true;
    m_waker->wait();
}

void Backend::togglePaused() {
    m_paused = !m_paused;
    m_window.invalidate();
    emit pausedChanged();
}

void Backend::advance(double seconds) {
    if (!m_city || m_paused)
        return;
    m_owed += std::min(seconds, LongestFrame) * TicksPerSecond;
    const int ticks = int(m_owed);
    m_owed -= ticks;
    if (ticks) {
        m_city->run(ticks);
        m_city->gather();
    }
    emit moved();
    if (minute() != m_shownMinute) {
        m_shownMinute = minute();
        emit clockChanged();
    }
    measure();
}

void Backend::measure() {
    if (!m_window.isValid()) {
        m_window.start();
        m_frames = 0;
        m_tickBefore = m_city->tick();
        m_spentBefore = m_city->spent();
        return;
    }
    ++m_frames;
    const qint64 passed = m_window.nsecsElapsed();
    if (passed < MeasureEvery * 1000000)
        return;
    const double spent = double(m_city->spent() - m_spentBefore);
    m_stepMs = spent / std::max(1, m_city->tick() - m_tickBefore) / 1e6;
    m_share = spent / double(passed);
    m_framesPerSecond = qRound(m_frames * 1e9 / double(passed));
    m_window.restart();
    m_frames = 0;
    m_tickBefore = m_city->tick();
    m_spentBefore = m_city->spent();
    emit measured();
}
