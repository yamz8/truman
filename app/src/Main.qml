import QtQuick
import QtQuick.Controls
import QtQuick.Controls.Material
import QtQuick.Layouts
import Truman

ApplicationWindow {
    id: win
    width: 1280
    height: 800
    minimumWidth: 640
    minimumHeight: 460
    visible: true
    title: "Truman"
    color: theme.background

    Material.theme: theme.light ? Material.Light : Material.Dark
    Material.accent: theme.accent
    Material.background: theme.background
    Material.foreground: theme.foreground

    readonly property bool rightToLeft: Qt.application.layoutDirection === Qt.RightToLeft

    // Numbers are written the way the language does, and again when it changes.
    function number(value, decimals) {
        return translator.language ? value.toLocaleString(Qt.locale(), 'f', decimals) : "";
    }

    function zoom(factor) { town.zoomBy(factor, town.width / 2, town.height / 2); }

    Shortcut { sequence: "?"; onActivated: help.opened ? help.close() : help.open() }
    Shortcut { sequence: "Q"; onActivated: Qt.quit() }
    Shortcut { sequence: "Space"; onActivated: backend.togglePaused() }
    Shortcut { sequence: "+"; onActivated: win.zoom(1.5) }
    // The same key without Shift on many keyboards.
    Shortcut { sequence: "="; onActivated: win.zoom(1.5) }
    Shortcut { sequence: "-"; onActivated: win.zoom(1 / 1.5) }
    Shortcut { sequence: "0"; onActivated: town.showAll() }

    // Comes with every frame the window shows, and stops while nobody can see it.
    FrameAnimation {
        running: backend.ready && !backend.paused && win.visible
        onTriggered: backend.advance(frameTime)
    }

    // The town is a map: it never mirrors.
    TownView {
        id: town
        objectName: "town"
        anchors.fill: parent
        backend: win.backendObject
        colors: {
            const all = Object.assign({}, theme.colors);
            all.background = theme.background;
            all.foreground = theme.foreground;
            return all;
        }

        DragHandler {
            target: null
            onActiveTranslationChanged: {
                town.drag(activeTranslation.x - last.x, activeTranslation.y - last.y);
                last = Qt.point(activeTranslation.x, activeTranslation.y);
            }
            onActiveChanged: last = Qt.point(0, 0)
            property point last
        }
        WheelHandler {
            acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
            onWheel: event => town.zoomBy(Math.pow(1.0015, event.angleDelta.y), event.x, event.y)
        }
    }
    readonly property var backendObject: backend

    // Right-to-left languages mirror the window; the Translator sets the
    // application's layout direction.
    Item {
        anchors.fill: parent
        LayoutMirroring.enabled: win.rightToLeft
        LayoutMirroring.childrenInherit: true

        Rectangle {
            anchors { left: parent.left; top: parent.top; margins: 16 }
            width: facts.implicitWidth + 40
            height: facts.implicitHeight + 32
            color: Qt.alpha(theme.background, .92)
            border.color: theme.colors.selection
            radius: theme.radius
            visible: backend.ready

            ColumnLayout {
                id: facts
                anchors.centerIn: parent
                spacing: 2

                Label {
                    objectName: "people"
                    text: qsTr("%Ln people", "", backend.people)
                    font.pixelSize: 26
                    font.bold: true
                }
                Label {
                    objectName: "clock"
                    readonly property string time: number(Math.floor(backend.minute / 60), 0).padStart(2, number(0, 0)) + ":" + number(backend.minute % 60, 0).padStart(2, number(0, 0))
                    // The first day of the town is a Monday.
                    text: (translator.language ? Qt.locale().standaloneDayName((backend.day + 1) % 7) : "") + " " + time
                    font.pixelSize: 16
                }
                Label {
                    text: backend.paused ? qsTr("Paused") : qsTr("%Ln out now", "", backend.out)
                    font.pixelSize: 16
                    color: backend.paused ? theme.accent : theme.foreground
                }

                GridLayout {
                    Layout.topMargin: 12
                    columns: 2
                    columnSpacing: 12
                    rowSpacing: 2
                    visible: backend.framesPerSecond > 0

                    Label { objectName: "step"; text: qsTr("%1 ms").arg(number(backend.stepMs, 2)); color: theme.accent; font.bold: true; Layout.alignment: Qt.AlignRight }
                    Label { text: qsTr("a step of the town, run by Blood") }
                    Label { text: number(backend.share * 100, 1) + "%"; color: theme.accent; font.bold: true; Layout.alignment: Qt.AlignRight }
                    Label { text: qsTr("of the time, Blood is busy") }
                    Label { text: number(backend.framesPerSecond, 0); color: theme.accent; font.bold: true; Layout.alignment: Qt.AlignRight }
                    Label { text: qsTr("frames a second") }
                }
            }
        }

        ColumnLayout {
            anchors.centerIn: parent
            spacing: 16
            visible: !backend.ready

            Label {
                Layout.alignment: Qt.AlignHCenter
                text: qsTr("Waking the town up")
                font.pixelSize: 22
            }
            ProgressBar {
                Layout.preferredWidth: 280
                value: backend.progress
            }
        }
    }

    Popup {
        id: help
        objectName: "help"
        anchors.centerIn: Overlay.overlay
        modal: true
        focus: true
        padding: 24
        background: Rectangle {
            color: theme.background
            border.color: theme.colors.selection
            radius: theme.radius
        }

        ColumnLayout {
            spacing: 8
            // A popup is not an Item and doesn't inherit the window's
            // mirroring, so its content opts in.
            LayoutMirroring.enabled: win.rightToLeft
            LayoutMirroring.childrenInherit: true

            Repeater {
                model: [
                    { keys: "Space", action: qsTr("Pause or go on") },
                    { keys: "+  −", action: qsTr("Look closer or from farther away") },
                    { keys: "0", action: qsTr("See the whole town") },
                    { keys: qsTr("Drag or scroll"), action: qsTr("Move around, or look closer") },
                    { keys: "?", action: qsTr("Show or hide the shortcuts") },
                    { keys: "Q", action: qsTr("Quit") }
                ]
                delegate: RowLayout {
                    required property var modelData
                    spacing: 24

                    Label {
                        Layout.preferredWidth: 120
                        text: modelData.keys
                        color: theme.accent
                        font.bold: true
                    }
                    Label { text: modelData.action }
                }
            }
        }
    }
}
