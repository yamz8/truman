#pragma once

#include <QElapsedTimer>
#include <QObject>
#include <QThread>
#include <atomic>
#include <memory>

#include "city.h"

// Keeps the town alive: wakes it off the GUI thread, then runs it frame by
// frame and measures what that costs.
class Backend : public QObject {
    Q_OBJECT
    Q_PROPERTY(int people READ people CONSTANT)
    Q_PROPERTY(bool ready READ ready NOTIFY readyChanged)
    Q_PROPERTY(double progress READ progress NOTIFY progressChanged)
    Q_PROPERTY(bool paused READ paused NOTIFY pausedChanged)
    Q_PROPERTY(int day READ day NOTIFY clockChanged)
    Q_PROPERTY(int minute READ minute NOTIFY clockChanged)
    Q_PROPERTY(int out READ out NOTIFY measured)
    Q_PROPERTY(double stepMs READ stepMs NOTIFY measured)
    Q_PROPERTY(double share READ share NOTIFY measured)
    Q_PROPERTY(int framesPerSecond READ framesPerSecond NOTIFY measured)

public:
    // The town opens at `opensAt`, a tick of its first day.
    explicit Backend(int people = 50000, int opensAt = 4700, QObject *parent = nullptr);
    ~Backend() override;

    int people() const { return m_people; }
    bool ready() const { return m_city != nullptr; }
    double progress() const { return m_progress; }
    bool paused() const { return m_paused; }
    int day() const { return m_city ? m_city->tick() / City::TicksPerDay : 0; }
    int minute() const { return m_city ? m_city->tick() % City::TicksPerDay / 10 : 0; }
    int out() const { return m_city ? m_city->walking() : 0; }
    // What one step of the town costs Blood, and how much of the time it is busy with it.
    double stepMs() const { return m_stepMs; }
    double share() const { return m_share; }
    int framesPerSecond() const { return m_framesPerSecond; }

    const City *city() const { return m_city.get(); }
    // How far the next tick has come, from 0 to 1.
    double part() const { return m_owed; }

    Q_INVOKABLE void togglePaused();
    // One frame, `seconds` after the last. A tick is a sixtieth of a second.
    Q_INVOKABLE void advance(double seconds);

signals:
    void readyChanged();
    void progressChanged();
    void pausedChanged();
    void clockChanged();
    void measured();
    void moved();

private:
    void measure();

    const int m_people;
    std::unique_ptr<City> m_city, m_waking;
    std::unique_ptr<QThread> m_waker;
    std::atomic<bool> m_leaving = false;
    double m_progress = 0, m_owed = 0;
    bool m_paused = false;
    int m_shownMinute = -1;

    QElapsedTimer m_window;
    qint64 m_spentBefore = 0;
    int m_tickBefore = 0, m_frames = 0;
    double m_stepMs = 0, m_share = 0;
    int m_framesPerSecond = 0;
};
