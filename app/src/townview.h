#pragma once

#include <QColor>
#include <QPointF>
#include <QQuickRhiItem>
#include <QVariantMap>

#include "backend.h"

// The towns seen from above, drawn by the graphics chip in the theme's colors.
class TownView : public QQuickRhiItem {
    Q_OBJECT
    Q_PROPERTY(Backend *backend READ backend WRITE setBackend NOTIFY backendChanged)
    // Everything in it is a color of the theme.
    Q_PROPERTY(QVariantMap colors READ colors WRITE setColors NOTIFY colorsChanged)
    // 1 shows everything.
    Q_PROPERTY(double zoom READ zoom NOTIFY viewChanged)

public:
    explicit TownView(QQuickItem *parent = nullptr);
    // Main.qml knows it as TownView in `import Truman`.
    static void registerType();

    Backend *backend() const { return m_backend; }
    void setBackend(Backend *backend);
    QVariantMap colors() const { return m_colors; }
    void setColors(const QVariantMap &colors);
    double zoom() const { return m_zoom; }

    // The tiles on screen.
    QRectF seen() const;
    // What was under `x`, `y` stays there.
    Q_INVOKABLE void zoomBy(double factor, double x, double y);
    Q_INVOKABLE void drag(double dx, double dy);
    Q_INVOKABLE void showAll();

signals:
    void backendChanged();
    void colorsChanged();
    void viewChanged();

protected:
    QQuickRhiItemRenderer *createRenderer() override;
    void geometryChange(const QRectF &now, const QRectF &before) override;

private:
    QSize region() const;
    double tilesPerPixel() const;
    void settle();

    Backend *m_backend = nullptr;
    QVariantMap m_colors;
    double m_zoom = 1;
    QPointF m_middle{City::Width / 2., City::Height / 2.};
};
