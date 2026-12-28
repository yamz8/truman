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
    Shortcut { sequence: "Up"; onActivated: backend.choice = Math.min(backend.choice + 1, backend.choices.length - 1) }
    Shortcut { sequence: "Down"; onActivated: backend.choice = Math.max(backend.choice - 1, 0) }
    Shortcut { sequence: "1"; onActivated: backend.speed = 1 }
    Shortcut { sequence: "2"; onActivated: backend.speed = 4 }
    Shortcut { sequence: "3"; onActivated: backend.speed = 16 }

    // Even when paused, collect the new towns and release the old ones.
    FrameAnimation {
        running: win.visible && (!backend.paused || backend.changing)
        onTriggered: backend.advance(frameTime)
    }

    // The towns are a map: it never mirrors.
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
                    text: backend.paused ? qsTr("Paused") : backend.hurrying ? qsTr("The first night goes by") : qsTr("%Ln out now", "", backend.out)
                    font.pixelSize: 16
                    color: backend.paused || backend.hurrying ? theme.accent : theme.foreground
                }

                GridLayout {
                    Layout.topMargin: 12
                    columns: 2
                    columnSpacing: 12
                    rowSpacing: 2
                    visible: backend.framesPerSecond > 0 && !backend.hurrying

                    Label { objectName: "step"; text: qsTr("%1 ms").arg(number(backend.stepMs, 2)); color: theme.accent; font.bold: true; Layout.alignment: Qt.AlignRight }
                    Label { text: qsTr("a step of the towns, run by Blood") }
                    Label { text: number(backend.share * 100, 1) + "%"; color: theme.accent; font.bold: true; Layout.alignment: Qt.AlignRight }
                    Label { text: qsTr("of the time, Blood is busy") }
                    Label { text: number(backend.framesPerSecond, 0); color: theme.accent; font.bold: true; Layout.alignment: Qt.AlignRight }
                    Label { text: qsTr("frames a second") }
                    // Said only when it is true: with too much to do, time in the towns runs slower.
                    Label { visible: backend.pace < .95; text: number(backend.pace * 100, 0) + "%"; color: theme.accent; font.bold: true; Layout.alignment: Qt.AlignRight }
                    Label { visible: backend.pace < .95; text: qsTr("of full speed: too much to keep up with") }
                }
            }
        }

        Label {
            anchors.centerIn: parent
            visible: !backend.ready
            text: qsTr("Building the town")
            font.pixelSize: 22
        }

        Rectangle {
            anchors { horizontalCenter: parent.horizontalCenter; bottom: parent.bottom; margins: 16 }
            width: controls.implicitWidth + 24
            height: controls.implicitHeight + 16
            color: Qt.alpha(theme.background, .92)
            border.color: theme.colors.selection
            radius: theme.radius

            RowLayout {
                id: controls
                anchors.centerIn: parent
                spacing: 4

                Repeater {
                    model: backend.choices
                    delegate: Choice {
                        required property int index
                        required property var modelData
                        objectName: "choice" + index
                        text: win.number(modelData, 0)
                        picked: backend.choice === index
                        onClicked: backend.choice = index
                    }
                }
                Rectangle { Layout.preferredWidth: 1; Layout.preferredHeight: 20; Layout.margins: 6; color: theme.colors.selection }
                Repeater {
                    model: [1, 4, 16]
                    delegate: Choice {
                        required property var modelData
                        objectName: "speed" + modelData
                        text: win.number(modelData, 0) + "×"
                        picked: backend.speed === modelData
                        onClicked: backend.speed = modelData
                    }
                }
            }
        }
    }

    // One of a row of which one is picked.
    component Choice: Rectangle {
        id: choice
        property alias text: caption.text
        property bool picked
        signal clicked()
        implicitWidth: caption.implicitWidth + 20
        implicitHeight: 28
        radius: Math.min(4, theme.radius)
        color: picked ? theme.accent : hover.hovered ? theme.colors.selection : "transparent"
        Label {
            id: caption
            anchors.centerIn: parent
            color: choice.picked ? theme.accentForeground : theme.foreground
        }
        HoverHandler { id: hover }
        TapHandler { onTapped: choice.clicked() }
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
                    { keys: "↑  ↓", action: qsTr("More or fewer people") },
                    { keys: "1  2  3", action: qsTr("1, 4 or 16 times the speed") },
                    { keys: "+  −", action: qsTr("Look closer or from farther away") },
                    { keys: "0", action: qsTr("See everything") },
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
