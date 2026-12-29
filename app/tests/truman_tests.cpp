#include <QDir>
#include <QFile>
#include <QJsonDocument>
#include <QJsonObject>
#include <QLocalServer>
#include <QLocalSocket>
#include <QQmlApplicationEngine>
#include <QQmlContext>
#include <QQuickItem>
#include <QQuickStyle>
#include <QQuickWindow>
#include <QRegularExpression>
#include <QTemporaryDir>
#include <QtTest>
#include <rhi/qshader.h>

#include "backend.h"
#include "theme.h"
#include "townview.h"
#include "translator.h"

namespace {

bool write(const QString &path, const QByteArray &contents) {
    QFile file(path);
    return file.open(QIODevice::WriteOnly) && file.write(contents) == contents.size();
}

int lines(const QString &path) {
    QFile file(path);
    return file.open(QIODevice::ReadOnly) ? file.readAll().count('\n') : 0;
}

// The window's item with this objectName. What a Repeater, ListView or Loader
// makes isn't a QObject child of the window, so findChild never finds it; walk
// the items instead. Popups aren't items: find those with findChild.
QQuickItem *item(QQuickItem *from, const QString &name) {
    for (auto *child : from->childItems()) {
        if (child->objectName() == name)
            return child;
        if (auto *found = item(child, name))
            return found;
    }
    return nullptr;
}

// A hyprctl that answers with response.json beside it and counts its calls.
QString fakeHyprctl(const QString &directory) {
    const QString command = directory + "/hyprctl";
    write(command, "#!/bin/bash\necho >> '" + directory.toUtf8() + "/calls'\ncat '" + directory.toUtf8()
                       + "/response.json'\n");
    QFile::setPermissions(command, QFile::ReadOwner | QFile::WriteOwner | QFile::ExeOwner);
    return command;
}

QJsonObject readCatalog(const QString &path) {
    QFile file(path);
    return file.open(QIODevice::ReadOnly) ? QJsonDocument::fromJson(file.readAll()).object() : QJsonObject();
}

// The placeholders in a text, sorted: %1 to %99, and the count (%n, %Ln).
QStringList placeholders(const QString &text) {
    static const QRegularExpression placeholder("%L?(?:[1-9][0-9]?|n)");
    QStringList found;
    for (auto it = placeholder.globalMatch(text); it.hasNext();)
        found << it.next().captured();
    found.sort();
    return found;
}

// Every text the sources hand to qsTr() or tr(), and whether a call passes it
// a count. It walks the code a token at a time, so a string never hides a
// comment or the other way round, C++'s adjacent literals join, and QML's
// single quotes count. A text that isn't a literal can't be in a catalog.
QMap<QString, bool> translatables(const QString &folder, QStringList *problems) {
    QMap<QString, bool> found;
    for (const QFileInfo &info : QDir(folder).entryInfoList({"*.qml", "*.js", "*.cpp", "*.h"}, QDir::Files)) {
        QFile file(info.filePath());
        if (!file.open(QIODevice::ReadOnly))
            continue;
        const QString code = QString::fromUtf8(file.readAll());
        qsizetype i = 0;
        auto literal = [&](QString *text) {
            const QChar quote = code[i++];
            for (; i < code.size() && code[i] != quote; ++i) {
                if (code[i] == '\\' && i + 1 < code.size()) {
                    const QChar escaped = code[++i];
                    const int digits = escaped == 'u' ? 4 : escaped == 'x' ? 2 : 0;
                    bool hex = false;
                    const ushort unit = code.mid(i + 1, digits).toUShort(&hex, 16);
                    if (digits && hex) {
                        *text += QChar(unit);
                        i += digits;
                    } else {
                        *text += escaped == 'n' ? QChar('\n') : escaped == 't' ? QChar('\t') : escaped;
                    }
                } else {
                    *text += code[i];
                }
            }
            ++i;
        };
        auto skipSpace = [&] {
            while (i < code.size() && code[i].isSpace())
                ++i;
        };
        while (i < code.size()) {
            const QChar c = code[i];
            if (code.mid(i, 2) == "//") {
                i = code.indexOf('\n', i);
                if (i < 0)
                    break;
            } else if (code.mid(i, 2) == "/*") {
                i = code.indexOf("*/", i + 2);
                if (i < 0)
                    break;
                i += 2;
            } else if (c == '"' || c == '\'') {
                QString skipped;
                literal(&skipped);
            } else if (c.isLetter() || c == '_') {
                const qsizetype start = i;
                while (i < code.size() && (code[i].isLetterOrNumber() || code[i] == '_'))
                    ++i;
                const QString word = code.mid(start, i - start);
                skipSpace();
                if ((word != "qsTr" && word != "tr") || i >= code.size() || code[i] != '(')
                    continue;
                ++i;
                skipSpace();
                if (i >= code.size() || (code[i] != '"' && code[i] != '\'')) {
                    *problems << info.fileName() + ": not a literal: " + code.mid(start, 40);
                    continue;
                }
                QString text;
                do {
                    literal(&text);
                    skipSpace();
                } while (i < code.size() && code[i] == '"');
                // The arguments after the text, to the call's closing parenthesis.
                int depth = 0, commas = 0;
                while (i < code.size()) {
                    const QChar d = code[i];
                    if (d == '"' || d == '\'') {
                        QString skipped;
                        literal(&skipped);
                        continue;
                    }
                    if (d == '(' || d == '[' || d == '{')
                        ++depth;
                    else if ((d == ')' || d == ']' || d == '}') && depth-- == 0)
                        break;
                    else if (d == ',' && depth == 0)
                        ++commas;
                    ++i;
                }
                found[text] = found.value(text) || commas >= 2;
            } else {
                ++i;
            }
        }
    }
    return found;
}

} // namespace

class TrumanTests : public QObject {
    Q_OBJECT

private slots:
    void initTestCase() {
        QQuickStyle::setStyle("Material");
        TownView::registerType();
    }

    void speedChangesNothing() {
        // As on the website: many ticks at once end where the same ticks one by one do.
        City one("truman", 500), many("truman", 500);
        for (int i = 0; i < 5000; ++i)
            one.run(1);
        many.run(5000);
        QCOMPARE(one.checksum(), many.checksum());
        QVERIFY(one.checksum() != City("truman", 500).checksum());
    }

    void showsEverybodyWhoIsOut() {
        City city("truman", 2000);
        city.run(4800);
        std::vector<City::Dot> dots;
        city.gather(dots, 0, 0);
        city.run(1);
        city.gather(dots, 0, 0);
        QVERIFY(city.walking() > 100);
        // Those in a park are shown as well.
        QVERIFY(int(dots.size()) >= city.walking());
        for (const City::Dot &dot : dots) {
            QVERIFY(dot.toX > -1 && dot.toX < City::Width + 1 && dot.toY > -1 && dot.toY < City::Height + 1);
            // Nobody jumps: a tick is a small step.
            QVERIFY(std::abs(dot.toX - dot.fromX) < 2 && std::abs(dot.toY - dot.fromY) < 2);
        }
    }

    void townsRunTheSameTogetherAsAlone() {
        // Four threads or one, and in whatever order they come to it.
        Region region(2, 2, 400);
        for (const int ticks : {1, 700, 16, 1300}) {
            region.start(ticks);
            QTRY_VERIFY(!region.busy());
            const auto picture = region.collect();
            QVERIFY(picture);
            QCOMPARE(picture->ticks, ticks);
            QCOMPARE(int(picture->dots.size()), 4);
            QVERIFY(!region.collect());
        }
        City first("truman", 400);
        first.run(2017);
        QCOMPARE(region.towns()[0]->checksum(), first.checksum());
        QSet<uint32_t> all;
        for (const auto &town : region.towns()) {
            QCOMPARE(town->tick(), 2017);
            all << town->checksum();
        }
        QCOMPARE(int(all.size()), 4);
    }

    void oneRiverRunsThroughARowOfTowns() {
        Region region(3, 1, 10);
        region.start(1);
        QTRY_VERIFY(!region.busy());
        QVERIFY(region.collect());
        const QSize size = region.size();
        QCOMPARE(size, QSize(3 * City::Width + 2 * Region::Across, City::Height));
        for (int x = 0; x < size.width(); ++x) {
            int wet = 0;
            for (int y = 0; y < size.height(); ++y)
                wet += uint8_t(region.ground()[(y * size.width() + x) * 4]) > 127;
            QVERIFY2(wet >= 3 && wet < 40, qPrintable(QString("%1 tiles of water at %2").arg(wet).arg(x)));
        }
    }

    void backendLivesAtItsSpeed() {
        Backend backend(0);
        const auto until = [&](auto done) {
            QElapsedTimer clock;
            clock.start();
            while (!done() && clock.elapsed() < 20000) {
                backend.advance(1 / 60.);
                QTest::qWait(1);
            }
            return done();
        };
        QVERIFY(until([&] { return backend.ready() && !backend.hurrying(); }));
        QCOMPARE(backend.picture()->tick, int(Backend::Morning));
        const auto lived = [&](double seconds, int frames) {
            const int before = backend.picture()->tick;
            for (int i = 0; i < frames; ++i) {
                backend.advance(seconds);
                QTest::qWait(3);
            }
            return backend.picture()->tick - before;
        };
        lived(1 / 60., 5);
        const int one = lived(1 / 60., 60);
        QVERIFY2(one >= 57 && one <= 62, qPrintable(QString::number(one)));
        backend.setSpeed(16);
        const int sixteen = lived(1 / 60., 60);
        QVERIFY2(sixteen >= 900 && sixteen <= 980, qPrintable(QString::number(sixteen)));
        QVERIFY(backend.part() >= 0 && backend.part() <= 1);

        backend.togglePaused();
        QCOMPARE(lived(1 / 60., 10), 0);
        // Other towns are for looking at, so choosing them goes on.
        backend.setChoice(1);
        QVERIFY(!backend.paused());
        QVERIFY(until([&] { return backend.people() == 10000; }));
        QVERIFY(backend.hurrying());
    }

    void aBusyComputerRunsMoreTicksAtOnce() {
        // With time to spare every tick is shown on its own.
        QCOMPARE(Backend::ticksAtOnce(1, .2, .3), 1);
        QCOMPARE(Backend::ticksAtOnce(16, .01, .3), 16);
        // Two ticks and one list fit in two frames where one of each doesn't fit in one.
        QCOMPARE(Backend::ticksAtOnce(1, .5, .6), 2);
        QCOMPARE(Backend::ticksAtOnce(1, .6, .55), 3);
        // Nothing helps when Blood alone takes longer than there is.
        QCOMPARE(Backend::ticksAtOnce(1, 2, .1), 4);
    }

    void fractionalFramesCanKeepUp() {
        // At 45 frames a second one step per frame would lose a quarter of the day.
        QCOMPARE(Backend::ticksAtOnce(60. / 45, .2, .3), 2);
        // Four times the speed on a 100 Hz screen needs a third tick some frames.
        QCOMPARE(Backend::ticksAtOnce(240. / 100, .1, .3), 3);
        // When listing is expensive, three ticks suffice for two 45 Hz frames.
        QCOMPARE(Backend::ticksAtOnce(60. / 45, .3, .6), 3);
    }

    void changingOnesMindNeverWaits() {
        Backend backend(0);
        QElapsedTimer clock;
        clock.start();
        for (const int choice : {2, 1, 3, 2, 1})
            backend.setChoice(choice);
        QVERIFY2(clock.elapsed() < 100, qPrintable(QString::number(clock.elapsed())));
        QTRY_VERIFY_WITH_TIMEOUT((backend.advance(.016), backend.people() == 10000), 20000);
    }

    void returningToTheSamePopulationKeepsTheTown() {
        Backend backend(0);
        QTRY_VERIFY_WITH_TIMEOUT((backend.advance(.016), backend.ready()), 20000);
        QSignalSpy replacements(&backend, &Backend::peopleChanged);
        // Changing one's mind before the next frame should leave the first night underway.
        backend.setChoice(1);
        backend.setChoice(0);
        QTRY_VERIFY_WITH_TIMEOUT((backend.advance(.016), !backend.hurrying()), 20000);
        QCOMPARE(replacements.size(), 0);
    }

    void viewStaysOnTheTown() {
        TownView view;
        view.setSize({1600, 1000});
        QVERIFY(view.seen().contains(QRectF(0, 0, City::Width, City::Height)));
        // What is under the mouse stays under it.
        const auto at = [&](double x, double y) {
            return view.seen().topLeft() + QPointF(x / 1600 * view.seen().width(), y / 1000 * view.seen().height());
        };
        const QPointF under = at(600, 400);
        view.zoomBy(4, 600, 400);
        QVERIFY((at(600, 400) - under).manhattanLength() < 1e-6);
        view.drag(1e6, 1e6);
        QVERIFY(view.seen().left() > -3 && view.seen().top() > -3);
        view.zoomBy(1e-6, 0, 0);
        QCOMPARE(view.zoom(), 1.);
    }

    void themeFallsBack() {
        QTemporaryDir dir;
        Theme theme(dir.path());
        QCOMPARE(theme.accent(), QColor("#FFD60A"));
        QCOMPARE(theme.accentForeground(), QColor("black"));
        QVERIFY(!theme.light());
        QCOMPARE(theme.radius(), 0);
    }

    void themeReadsThePalette() {
        QTemporaryDir dir;
        QVERIFY(QDir(dir.path()).mkpath("theme"));
        QVERIFY(write(dir.path() + "/theme/colors.toml", "mode = \"light\"\n"
                                                         "theme_type = \"dark\"\n"
                                                         "accent = \"#112233\"\n"
                                                         "bg = #fafafa # paper\n"
                                                         "foreground = '#202020'\n"
                                                         "color1 = \"#aa0000\"\n"));

        Theme theme(dir.path());
        QCOMPARE(theme.accent(), QColor("#112233"));
        QCOMPARE(theme.accentForeground(), QColor("white"));
        QCOMPARE(theme.background(), QColor("#fafafa"));
        QCOMPARE(theme.foreground(), QColor("#202020"));
        QCOMPARE(theme.colors().value("red").value<QColor>(), QColor("#aa0000"));
        QVERIFY(theme.light());
    }

    void themeAsksHyprlandAgainOnlyWhenItReloads() {
        // The fake Hyprland lives outside the theme directory, whose changes
        // the Theme also follows.
        QTemporaryDir dir, hypr;
        const QString command = fakeHyprctl(hypr.path());
        QVERIFY(write(hypr.filePath("response.json"), "{\"int\":4}"));
        QLocalServer events;
        QVERIFY(events.listen(hypr.filePath("events.sock")));

        // Once on start, and once more when the event socket connects.
        Theme theme(dir.path(), nullptr, command, events.fullServerName());
        QTRY_VERIFY(events.hasPendingConnections());
        QLocalSocket *hyprland = events.nextPendingConnection();
        QTRY_COMPARE(lines(hypr.filePath("calls")), 2);
        QTRY_COMPARE(theme.radius(), 4);

        QVERIFY(write(hypr.filePath("response.json"), "{\"int\":10}"));
        QTest::qWait(300);
        QCOMPARE(lines(hypr.filePath("calls")), 2);
        // Events arrive in pieces; only a whole configreloaded line counts.
        hyprland->write("activewindow>>kitty,~\nconfigrel");
        hyprland->flush();
        QTest::qWait(100);
        QCOMPARE(lines(hypr.filePath("calls")), 2);
        hyprland->write("oaded>>\n");
        QTRY_COMPARE(theme.radius(), 10);
        QCOMPARE(lines(hypr.filePath("calls")), 3);
    }

    void themeReachesHyprlandOnceItListens() {
        QTemporaryDir dir, hypr;
        const QString command = fakeHyprctl(hypr.path());
        QVERIFY(write(hypr.filePath("response.json"), "{\"int\":4}"));
        Theme theme(dir.path(), nullptr, command, hypr.filePath("events.sock"));
        QTRY_COMPARE(theme.radius(), 4);

        QVERIFY(write(hypr.filePath("response.json"), "{\"int\":8}"));
        QLocalServer events;
        QVERIFY(events.listen(hypr.filePath("events.sock")));
        QTRY_VERIFY_WITH_TIMEOUT(events.hasPendingConnections(), 5000);
        QTRY_COMPARE(theme.radius(), 8);
    }

    void translatorFallsBackToEnglish() {
        QTemporaryDir dir;
        Translator translator(dir.path() + "/language", dir.path());
        QCOMPARE(translator.language(), QString("en"));
        QVERIFY(translator.translate("Main", "Save").isNull());
    }

    void translatorFollowsTheLanguageFile() {
        QTemporaryDir dir;
        QVERIFY(write(dir.path() + "/language", "pt-BR\n"));
        QVERIFY(write(dir.path() + "/pt.json", R"({"Save": "Guardar", "Open": "Abrir"})"));
        QVERIFY(write(dir.path() + "/pt-BR.json", R"({"Save": "Salvar"})"));

        Translator translator(dir.path() + "/language", dir.path());
        QCOMPARE(translator.language(), QString("pt-BR"));
        QCOMPARE(translator.translate("Main", "Save"), QString("Salvar"));
        QCOMPARE(translator.translate("Main", "Open"), QString("Abrir"));
        QVERIFY(translator.translate("Main", "Quit").isNull());
    }

    void translatorSeesAFirstPick() {
        // Before the first pick there is no ~/.config/omarchy to watch.
        QTemporaryDir dir;
        QVERIFY(write(dir.path() + "/da.json", R"({"Save": "Gem"})"));
        Translator translator(dir.path() + "/omarchy/language", dir.path());
        QVERIFY(QDir(dir.path()).mkpath("omarchy"));
        QVERIFY(write(dir.path() + "/omarchy/language", "da\n"));
        QTRY_COMPARE(translator.translate("Main", "Save"), QString("Gem"));
    }

    void translatorPicksPluralForms() {
        QTemporaryDir dir;
        QVERIFY(write(dir.path() + "/language", "ru\n"));
        QVERIFY(write(dir.path() + "/en.json", R"({"%n clips": {"one": "%n clip", "other": "%n clips"},
                                                   "%n files": {"one": "%n file", "other": "%n files"}})"));
        QVERIFY(write(dir.path() + "/ru.json", R"({"%n clips": {"one": "%n клип", "few": "%n клипа", "many": "%n клипов", "other": "%n клипа"}})"));

        Translator translator(dir.path() + "/language", dir.path());
        QCOMPARE(translator.translate("Main", "%n clips", nullptr, 21), QString("%n клип"));
        QCOMPARE(translator.translate("Main", "%n clips", nullptr, 22), QString("%n клипа"));
        QCOMPARE(translator.translate("Main", "%n clips", nullptr, 25), QString("%n клипов"));
        // An untranslated counted string falls back to English, with English rules.
        QCOMPARE(translator.translate("Main", "%n files", nullptr, 21), QString("%n files"));
    }

    void englishCatalogListsEveryString() {
        // en.json is what translators work from: every text the sources
        // translate is in it, as itself or, when counted, as its English
        // plural forms, and nothing else is.
        const QString sources = QFileInfo(QFINDTESTDATA("../src/Main.qml")).absolutePath();
        QStringList problems;
        const QMap<QString, bool> used = translatables(sources, &problems);
        const QJsonObject english = readCatalog(sources + "/i18n/en.json");
        for (auto it = used.begin(); it != used.end(); ++it) {
            const QJsonValue value = english.value(it.key());
            if (value.isUndefined())
                problems << "missing from en.json: " + it.key();
            else if (it.value() && (value.toObject().keys() != QStringList{"one", "other"}
                                    || value.toObject().value("other").toString() != it.key()))
                problems << "counted, so needs its one and other forms: " + it.key();
            else if (!it.value() && value.toString() != it.key())
                problems << "should be itself: " + it.key();
        }
        for (const QString &key : english.keys())
            if (!used.contains(key))
                problems << "in en.json but no source translates it: " + key;
        QVERIFY2(problems.isEmpty(), qPrintable(problems.join('\n')));
    }

    void catalogsMatchTheEnglishOne() {
        // A catalog may lack a string (it shows in English meanwhile), but what
        // it has translates something in en.json, with the same placeholders,
        // and a counted string has every form its language uses.
        const QString folder = QFileInfo(QFINDTESTDATA("../src/i18n/en.json")).absolutePath();
        const QJsonObject english = readCatalog(folder + "/en.json");
        QStringList problems;
        for (const QFileInfo &file : QDir(folder).entryInfoList({"*.json"}, QDir::Files)) {
            const QString code = file.completeBaseName();
            const QJsonObject catalog = readCatalog(file.filePath());
            if (catalog.isEmpty())
                problems << code + ": not a JSON object, or empty";
            // Some languages reach a form only at a million ("many" in French).
            QSet<QString> categories{"other", Translator::pluralCategory(code, 1000000)};
            for (long long n = 0; n <= 1000; ++n)
                categories << Translator::pluralCategory(code, n);
            for (auto it = catalog.begin(); it != catalog.end(); ++it) {
                const QString where = code + ": " + it.key() + ": ";
                const QJsonValue source = english.value(it.key());
                if (source.isUndefined()) {
                    problems << where + "not in en.json";
                } else if (source.isString()) {
                    if (!it.value().isString() || it.value().toString().isEmpty())
                        problems << where + "needs a translation";
                    else if (placeholders(it.value().toString()) != placeholders(it.key()))
                        problems << where + "has other placeholders than the English";
                } else {
                    const QJsonObject forms = it.value().toObject();
                    const QStringList wanted = placeholders(source.toObject().value("other").toString());
                    for (const QString &category : categories)
                        if (forms.value(category).toString().isEmpty())
                            problems << where + "needs its " + category + " form";
                    // A form other than "other" may say its number in words.
                    for (auto form = forms.begin(); form != forms.end(); ++form) {
                        const QStringList has = placeholders(form.value().toString());
                        QStringList needed = wanted;
                        if (form.key() != "other")
                            needed.removeIf([&](const QString &p) { return p.endsWith('n') && !has.contains(p); });
                        if (has != needed)
                            problems << where + form.key() + " has other placeholders than the English";
                    }
                }
            }
        }
        QVERIFY2(problems.isEmpty(), qPrintable(problems.join('\n')));
    }

    void mapShadersAreBundled() {
        // Qt's software renderer never asks for the shaders in an offscreen test.
        for (const auto *layer : {"ground", "building", "person"}) {
            for (const auto *stage : {"vert", "frag"}) {
                QFile file(QString(":/shaders/%1.%2.qsb").arg(layer, stage));
                QVERIFY2(file.open(QIODevice::ReadOnly), qPrintable(file.fileName()));
                QVERIFY2(QShader::fromSerialized(file.readAll()).isValid(), qPrintable(file.fileName()));
            }
        }
    }

    void windowLoadsAndAnswersTheKeyboard() {
        // A temp language and theme, so the test never depends on the desktop's.
        QTemporaryDir dir;
        Translator translator(dir.path() + "/language");
        QCoreApplication::installTranslator(&translator);
        Theme theme(dir.path());
        Backend backend(0);
        // Pausing before the first frame must still let the finished town reach the window.
        backend.togglePaused();

        QQmlApplicationEngine engine;
        QStringList warnings;
        connect(&engine, &QQmlEngine::warnings, this, [&](const QList<QQmlError> &errors) {
            for (const auto &error : errors)
                warnings << error.toString();
        });
        engine.rootContext()->setContextProperty("translator", &translator);
        engine.rootContext()->setContextProperty("theme", &theme);
        engine.rootContext()->setContextProperty("backend", &backend);
        engine.load(QUrl("qrc:/Main.qml"));
        QVERIFY(!engine.rootObjects().isEmpty());
        auto *window = qobject_cast<QQuickWindow *>(engine.rootObjects().first());
        QVERIFY(window);
        QVERIFY(QTest::qWaitForWindowExposed(window));
        window->requestActivate();
        QVERIFY(QTest::qWaitForWindowActive(window));

        QTRY_VERIFY(backend.ready());
        QCOMPARE(backend.picture()->tick, 1);
        QCOMPARE(item(window->contentItem(), "people")->property("text").toString(), QString("1,000 people"));
        QVERIFY(item(window->contentItem(), "clock")->property("text").toString().startsWith("Monday 0"));
        QVERIFY(backend.paused());
        QTest::keyClick(window, Qt::Key_Space);
        QVERIFY(!backend.paused());

        auto *town = qobject_cast<TownView *>(item(window->contentItem(), "town"));
        QVERIFY(town);
        QTest::keyClick(window, Qt::Key_Plus);
        QCOMPARE(town->zoom(), 1.5);
        QTest::keyClick(window, Qt::Key_0);
        QCOMPARE(town->zoom(), 1.);

        QTest::keyClick(window, Qt::Key_3);
        QCOMPARE(backend.speed(), 16);
        auto *slow = item(window->contentItem(), "speed4");
        QTest::mouseClick(window, Qt::LeftButton, {}, slow->mapToScene(QPointF(slow->width() / 2, slow->height() / 2)).toPoint());
        QCOMPARE(backend.speed(), 4);
        QTest::keyClick(window, Qt::Key_Up);
        QCOMPARE(backend.choice(), 1);
        QTest::keyClick(window, Qt::Key_Space);
        QVERIFY(backend.paused());
        QTRY_COMPARE_WITH_TIMEOUT(item(window->contentItem(), "people")->property("text").toString(), QString("10,000 people"), 20000);

        auto *help = window->findChild<QObject *>("help");
        QTest::keyClick(window, '?');
        QTRY_VERIFY(help->property("opened").toBool());
        // A Material popup animates out: `opened` drops at once, `visible` after.
        QTest::keyClick(window, Qt::Key_Escape);
        QTRY_VERIFY(!help->property("visible").toBool());

        QVERIFY2(warnings.isEmpty(), qPrintable(warnings.join('\n')));
        QCoreApplication::removeTranslator(&translator);
    }
};

QTEST_MAIN(TrumanTests)
#include "truman_tests.moc"
