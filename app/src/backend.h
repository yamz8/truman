#pragma once

#include <QElapsedTimer>
#include <QObject>
#include <QVariantList>
#include <memory>

#include "region.h"

// Keeps the towns alive, frame by frame, and measures what that costs. A frame
// shows how far people are on their way to where the last run left them, while
// the next run goes on elsewhere. A computer that can't keep up lives slower,
// but still draws every frame.
class Backend : public QObject {
    Q_OBJECT
    Q_PROPERTY(int people READ people NOTIFY peopleChanged)
    // What `people` can be, from few to many.
    Q_PROPERTY(QVariantList choices READ choices CONSTANT)
    // Which of them it is, or will be as soon as it has been built.
    Q_PROPERTY(int choice READ choice WRITE setChoice NOTIFY choiceChanged)
    Q_PROPERTY(bool ready READ ready NOTIFY peopleChanged)
    Q_PROPERTY(bool changing READ changing NOTIFY changingChanged)
    // While the first night goes by as fast as it can.
    Q_PROPERTY(bool hurrying READ hurrying NOTIFY hurryingChanged)
    Q_PROPERTY(bool paused READ paused NOTIFY pausedChanged)
    Q_PROPERTY(int speed READ speed WRITE setSpeed NOTIFY speedChanged)
    Q_PROPERTY(int day READ day NOTIFY clockChanged)
    Q_PROPERTY(int minute READ minute NOTIFY clockChanged)
    Q_PROPERTY(int out READ out NOTIFY measured)
    Q_PROPERTY(double stepMs READ stepMs NOTIFY measured)
    Q_PROPERTY(double share READ share NOTIFY measured)
    Q_PROPERTY(double pace READ pace NOTIFY measured)
    Q_PROPERTY(int framesPerSecond READ framesPerSecond NOTIFY measured)

public:
    // When the first night ends: 07:50.
    static constexpr int Morning = 4700;

    explicit Backend(int choice = 2, QObject *parent = nullptr);

    int people() const { return m_region ? m_region->people() : 0; }
    QVariantList choices() const;
    int choice() const { return m_choice; }
    void setChoice(int choice);
    bool ready() const { return m_picture != nullptr; }
    bool changing() const;
    bool hurrying() const { return m_picture && m_picture->tick < Morning; }
    bool paused() const { return m_paused; }
    int speed() const { return m_speed; }
    void setSpeed(int speed);
    int day() const { return m_picture ? m_picture->tick / City::TicksPerDay : 0; }
    int minute() const { return m_picture ? m_picture->tick % City::TicksPerDay / 10 : 0; }
    int out() const { return m_picture ? m_picture->out : 0; }
    // How long Blood takes for one step of all the towns, and how much of the time it is at it.
    double stepMs() const { return m_stepMs; }
    double share() const { return m_share; }
    // How much of the time that should have passed in the towns did, up to 1.
    double pace() const { return m_pace; }
    int framesPerSecond() const { return m_framesPerSecond; }

    const Region *region() const { return m_region.get(); }
    std::shared_ptr<const Region::Picture> picture() const { return m_picture; }
    // The latest picture that has the buildings in it.
    std::shared_ptr<const Region::Picture> lots() const { return m_lots; }
    // How far everybody is on the way through the picture, from 0 to 1.
    double part() const;

    // How many ticks to run at once, when a frame lasts `wanted` of them. `perTick` is what one takes Blood and
    // `listing` what a run costs besides, however many ticks it has, both in frames of this length.
    static int ticksAtOnce(double wanted, double perTick, double listing);

    Q_INVOKABLE void togglePaused();
    // One frame, `seconds` after the last.
    Q_INVOKABLE void advance(double seconds);

signals:
    void peopleChanged();
    void choiceChanged();
    void changingChanged();
    void hurryingChanged();
    void pausedChanged();
    void speedChanged();
    void clockChanged();
    void measured();
    void moved();

private:
    void show(std::shared_ptr<const Region::Picture> picture);
    void measure(double owed);
    void restartMeasuring();

    std::unique_ptr<Region> m_region;
    // Beside the towns on screen, at most one set is being built or finishing its last run.
    std::unique_ptr<Region> m_coming, m_retired;
    std::shared_ptr<const Region::Picture> m_picture, m_lots;
    int m_choice, m_speed = 1, m_shownMinute = -1;
    bool m_paused = false;
    // The ticks of the picture that have been shown.
    double m_shown = 0;

    QElapsedTimer m_window;
    qint64 m_took = 0;
    int m_ticks = 0, m_frames = 0;
    double m_owed = 0;
    double m_stepMs = 0, m_share = 0, m_pace = 1;
    int m_framesPerSecond = 0;
};
