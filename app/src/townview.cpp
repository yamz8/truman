#include "townview.h"

#include <QFile>
#include <QQuickWindow>
#include <QtQml>
#include <algorithm>
#include <cstring>
#include <rhi/qrhi.h>

namespace {

// Laid out as in shaders/frame.glsl.
struct Frame {
    float toScreen[16];
    float seen[4], look[4];
    float ground[4], lot[4], street[4], water[4], park[4], leaf[4], lamp[4];
    float kinds[6][4], doing[7][4];
};

struct Lot {
    float x, y, w, h, kind, height, inside, number;
};

QColor blend(const QColor &a, const QColor &b, double t) {
    return QColor::fromRgbF(float(a.redF() + (b.redF() - a.redF()) * t), float(a.greenF() + (b.greenF() - a.greenF()) * t),
                            float(a.blueF() + (b.blueF() - a.blueF()) * t));
}

void put(float (&to)[4], const QColor &color) {
    to[0] = color.redF();
    to[1] = color.greenF();
    to[2] = color.blueF();
    to[3] = 1;
}

// How far the lamps are up, from 0 to 1, by the minute of the day. The hours are those of web/light.js.
float nightAt(int minute) {
    if (minute < 330)
        return 1;
    if (minute < 420)
        return float(420 - minute) / 90;
    if (minute < 1090)
        return 0;
    return std::min(1.f, float(minute - 1090) / 170);
}

// How much of each tile is water, street, park and lot, as the ground shader reads it.
QByteArray pictureOf(const std::vector<uint8_t> &tiles) {
    // Grass, street, bridge, water, lot and park, as types.blood numbers them.
    std::vector<float> water(tiles.size());
    for (size_t i = 0; i < tiles.size(); ++i)
        water[i] = tiles[i] == 2 || tiles[i] == 3 ? 1 : 0;
    // The river is laid in whole tiles. Averaged with its neighbours, its bank runs smoothly between them.
    for (int times = 0; times < 3; ++times) {
        const std::vector<float> from = water;
        for (int y = 0; y < City::Height; ++y) {
            for (int x = 0; x < City::Width; ++x) {
                float sum = 0;
                for (int dy = -1; dy <= 1; ++dy)
                    for (int dx = -1; dx <= 1; ++dx)
                        sum += from[size_t(std::clamp(y + dy, 0, City::Height - 1) * City::Width
                                           + std::clamp(x + dx, 0, City::Width - 1))];
                water[size_t(y * City::Width + x)] = sum / 9;
            }
        }
    }
    QByteArray picture(qsizetype(tiles.size() * 4), 0);
    for (size_t i = 0; i < tiles.size(); ++i) {
        char *to = picture.data() + i * 4;
        to[0] = char(uint8_t(water[i] * 255));
        to[1] = tiles[i] == 1 || tiles[i] == 2 ? char(255) : 0;
        to[2] = tiles[i] == 5 ? char(255) : 0;
        to[3] = tiles[i] == 4 ? char(255) : 0;
    }
    return picture;
}

class Renderer : public QQuickRhiItemRenderer {
protected:
    void initialize(QRhiCommandBuffer *) override;
    void synchronize(QQuickRhiItem *item) override;
    void render(QRhiCommandBuffer *cb) override;

private:
    enum Layer { Ground, Buildings, People };
    std::unique_ptr<QRhiGraphicsPipeline> pipeline(Layer layer);
    // Makes the buffer longer when it is too short for `bytes`.
    void fit(std::unique_ptr<QRhiBuffer> &buffer, quint32 bytes);

    Frame m_frame{};
    std::vector<Lot> m_lots;
    std::vector<City::Dot> m_dots;
    QByteArray m_tiles;
    bool m_tilesNew = false, m_movedOn = false;
    int m_tick = -1;

    QRhi *m_rhi = nullptr;
    std::unique_ptr<QRhiBuffer> m_frameBuffer, m_lotBuffer, m_dotBuffer;
    std::unique_ptr<QRhiTexture> m_tileTexture;
    std::unique_ptr<QRhiSampler> m_sampler;
    std::unique_ptr<QRhiShaderResourceBindings> m_bindings;
    std::unique_ptr<QRhiGraphicsPipeline> m_pipelines[3];
};

QShader shader(const QString &name) {
    QFile file(":/shaders/" + name + ".qsb");
    return file.open(QIODevice::ReadOnly) ? QShader::fromSerialized(file.readAll()) : QShader();
}

std::unique_ptr<QRhiGraphicsPipeline> Renderer::pipeline(Layer layer) {
    static const char *const names[] = {"ground", "building", "person"};
    std::unique_ptr<QRhiGraphicsPipeline> made(m_rhi->newGraphicsPipeline());
    made->setShaderStages({{QRhiShaderStage::Vertex, shader(QString(names[layer]) + ".vert")},
                           {QRhiShaderStage::Fragment, shader(QString(names[layer]) + ".frag")}});
    QRhiVertexInputLayout input;
    if (layer == Buildings) {
        input.setBindings({{sizeof(Lot), QRhiVertexInputBinding::PerInstance}});
        input.setAttributes({{0, 0, QRhiVertexInputAttribute::Float4, 0}, {0, 1, QRhiVertexInputAttribute::Float4, 16}});
    } else if (layer == People) {
        input.setBindings({{sizeof(City::Dot), QRhiVertexInputBinding::PerInstance}});
        input.setAttributes({{0, 0, QRhiVertexInputAttribute::Float4, 0}, {0, 1, QRhiVertexInputAttribute::Float, 16}});
    }
    made->setVertexInputLayout(input);
    if (layer != Ground) {
        // The defaults of a target blend are for colors already multiplied by their alpha, as the shaders write them.
        QRhiGraphicsPipeline::TargetBlend blending;
        blending.enable = true;
        made->setTargetBlends({blending});
    }
    made->setShaderResourceBindings(m_bindings.get());
    made->setRenderPassDescriptor(renderTarget()->renderPassDescriptor());
    made->create();
    return made;
}

void Renderer::initialize(QRhiCommandBuffer *) {
    // Called again whenever the size changes; only another graphics device needs everything anew.
    if (m_rhi == rhi())
        return;
    m_rhi = rhi();
    m_lotBuffer.reset();
    m_dotBuffer.reset();
    m_frameBuffer.reset(m_rhi->newBuffer(QRhiBuffer::Dynamic, QRhiBuffer::UniformBuffer, sizeof(Frame)));
    m_frameBuffer->create();
    m_tileTexture.reset(m_rhi->newTexture(QRhiTexture::RGBA8, {City::Width, City::Height}));
    m_tileTexture->create();
    m_sampler.reset(m_rhi->newSampler(QRhiSampler::Linear, QRhiSampler::Linear, QRhiSampler::None,
                                      QRhiSampler::ClampToEdge, QRhiSampler::ClampToEdge));
    m_sampler->create();
    m_bindings.reset(m_rhi->newShaderResourceBindings());
    const auto both = QRhiShaderResourceBinding::VertexStage | QRhiShaderResourceBinding::FragmentStage;
    m_bindings->setBindings({QRhiShaderResourceBinding::uniformBuffer(0, both, m_frameBuffer.get()),
                             QRhiShaderResourceBinding::sampledTexture(1, QRhiShaderResourceBinding::FragmentStage,
                                                                      m_tileTexture.get(), m_sampler.get())});
    m_bindings->create();
    for (const Layer layer : {Ground, Buildings, People})
        m_pipelines[layer] = pipeline(layer);
    m_tilesNew = m_movedOn = true;
}

// The GUI thread waits while this runs, so the town can be read.
void Renderer::synchronize(QQuickRhiItem *item) {
    auto *view = static_cast<TownView *>(item);
    const City *city = view->backend() ? view->backend()->city() : nullptr;
    const QRectF seen = view->seen();
    QMatrix4x4 toScreen = rhi()->clipSpaceCorrMatrix();
    toScreen.ortho(float(seen.left()), float(seen.right()), float(seen.bottom()), float(seen.top()), -1, 1);
    std::memcpy(m_frame.toScreen, toScreen.constData(), sizeof m_frame.toScreen);
    const float corners[] = {float(seen.left()), float(seen.top()), float(seen.right()), float(seen.bottom())};
    std::memcpy(m_frame.seen, corners, sizeof corners);

    const QVariantMap colors = view->colors();
    const auto color = [&](const char *name) { return colors.value(name).value<QColor>(); };
    const QColor back = color("background"), front = color("foreground");
    put(m_frame.ground, back);
    put(m_frame.lot, blend(back, front, .07));
    put(m_frame.street, blend(back, front, .19));
    put(m_frame.water, blend(back, color("blue"), .34));
    put(m_frame.park, blend(back, color("green"), .22));
    put(m_frame.leaf, blend(back, color("green"), .46));
    put(m_frame.lamp, color("yellow"));
    static const char *const kinds[] = {"orange", "blue", "green", "yellow", "red", "magenta"};
    for (int i = 0; i < 6; ++i)
        put(m_frame.kinds[i], blend(back, color(kinds[i]), .45));
    static const char *const doing[] = {"foreground", "blue", "magenta", "yellow", "red", "green", "cyan"};
    for (int i = 0; i < 7; ++i)
        put(m_frame.doing[i], blend(color(doing[i]), front, .15));

    const float pixel = float(seen.width() / std::max(1, renderTarget() ? renderTarget()->pixelSize().width() : 1));
    const float ratio = float(view->window() ? view->window()->effectiveDevicePixelRatio() : 1);
    m_frame.look[0] = pixel;
    // Never too small to see, and close by about as wide as somebody would be.
    m_frame.look[3] = std::max(.07f, 1.35f * ratio * pixel);
    if (!city)
        return;
    const int run = std::max(1, city->lastRun());
    m_frame.look[1] = float((run - 1 + view->backend()->part()) / run);
    m_frame.look[2] = nightAt(view->backend()->minute());

    if (m_tiles.isEmpty()) {
        m_tiles = pictureOf(city->tiles());
        m_tilesNew = true;
    }
    if (city->tick() != m_tick) {
        m_tick = city->tick();
        m_dots = city->dots();
        m_lots.clear();
        for (size_t i = 0; i < city->buildings().size(); ++i) {
            const truman_Building &b = city->buildings()[i];
            if (b.kind != City::Gone)
                m_lots.push_back({float(b.x), float(b.y), float(b.w), float(b.h), float(b.kind), float(b.height),
                                  float(b.inside), float(i % 997)});
        }
        m_movedOn = true;
    }
}

void Renderer::fit(std::unique_ptr<QRhiBuffer> &buffer, quint32 bytes) {
    if (buffer && buffer->size() >= bytes)
        return;
    buffer.reset(m_rhi->newBuffer(QRhiBuffer::Dynamic, QRhiBuffer::VertexBuffer, std::max(bytes * 3 / 2, 4096u)));
    buffer->create();
}

void Renderer::render(QRhiCommandBuffer *cb) {
    QRhiResourceUpdateBatch *updates = m_rhi->nextResourceUpdateBatch();
    updates->updateDynamicBuffer(m_frameBuffer.get(), 0, sizeof(Frame), &m_frame);
    if (m_tilesNew && !m_tiles.isEmpty()) {
        QRhiTextureSubresourceUploadDescription picture(m_tiles);
        updates->uploadTexture(m_tileTexture.get(), QRhiTextureUploadEntry(0, 0, picture));
        m_tilesNew = false;
    }
    if (m_movedOn) {
        const quint32 lots = quint32(m_lots.size() * sizeof(Lot)), dots = quint32(m_dots.size() * sizeof(City::Dot));
        fit(m_lotBuffer, lots);
        fit(m_dotBuffer, dots);
        if (lots)
            updates->updateDynamicBuffer(m_lotBuffer.get(), 0, lots, m_lots.data());
        if (dots)
            updates->updateDynamicBuffer(m_dotBuffer.get(), 0, dots, m_dots.data());
        m_movedOn = false;
    }

    const QColor back = QColor::fromRgbF(m_frame.ground[0], m_frame.ground[1], m_frame.ground[2]);
    cb->beginPass(renderTarget(), back, {1, 0}, updates);
    if (!m_tiles.isEmpty()) {
        const QSize size = renderTarget()->pixelSize();
        const QRhiViewport viewport(0, 0, float(size.width()), float(size.height()));
        cb->setGraphicsPipeline(m_pipelines[Ground].get());
        cb->setViewport(viewport);
        cb->setShaderResources();
        cb->draw(6);

        const QRhiCommandBuffer::VertexInput lots(m_lotBuffer.get(), 0), dots(m_dotBuffer.get(), 0);
        cb->setGraphicsPipeline(m_pipelines[Buildings].get());
        cb->setViewport(viewport);
        cb->setShaderResources();
        cb->setVertexInput(0, 1, &lots);
        // Six corners for all the shadows, then six for the buildings themselves.
        cb->draw(6, quint32(m_lots.size()));
        cb->draw(6, quint32(m_lots.size()), 6);

        cb->setGraphicsPipeline(m_pipelines[People].get());
        cb->setViewport(viewport);
        cb->setShaderResources();
        cb->setVertexInput(0, 1, &dots);
        cb->draw(6, quint32(m_dots.size()));
    }
    cb->endPass();
}

} // namespace

TownView::TownView(QQuickItem *parent) : QQuickRhiItem(parent) {}

void TownView::registerType() {
    qmlRegisterType<TownView>("Truman", 1, 0, "TownView");
}

void TownView::setBackend(Backend *backend) {
    if (m_backend == backend)
        return;
    if (m_backend)
        m_backend->disconnect(this);
    m_backend = backend;
    if (m_backend)
        connect(m_backend, &Backend::moved, this, &QQuickItem::update);
    emit backendChanged();
    update();
}

void TownView::setColors(const QVariantMap &colors) {
    m_colors = colors;
    emit colorsChanged();
    update();
}

double TownView::tilesPerPixel() const {
    // A little of the country shows around the town.
    const double whole = std::max((City::Width + 4) / std::max(1., width()), (City::Height + 4) / std::max(1., height()));
    return whole / m_zoom;
}

QRectF TownView::seen() const {
    const QSizeF size = QSizeF(width(), height()) * tilesPerPixel();
    return QRectF(m_middle - QPointF(size.width() / 2, size.height() / 2), size);
}

void TownView::settle() {
    // What fits is shown in the middle, and otherwise the view stops at the edge of the town.
    const QSizeF size = seen().size();
    const auto keep = [](double middle, double shown, double town) {
        const double room = std::max(0., (town + 4 - shown) / 2);
        return std::clamp(middle, town / 2 - room, town / 2 + room);
    };
    m_middle = {keep(m_middle.x(), size.width(), City::Width), keep(m_middle.y(), size.height(), City::Height)};
    emit viewChanged();
    update();
}

void TownView::zoomBy(double factor, double x, double y) {
    const QPointF from(x - width() / 2, y - height() / 2), under = m_middle + from * tilesPerPixel();
    m_zoom = std::clamp(m_zoom * factor, 1., 16.);
    m_middle = under - from * tilesPerPixel();
    settle();
}

void TownView::drag(double dx, double dy) {
    m_middle -= QPointF(dx, dy) * tilesPerPixel();
    settle();
}

void TownView::showAll() {
    m_zoom = 1;
    settle();
}

void TownView::geometryChange(const QRectF &now, const QRectF &before) {
    QQuickRhiItem::geometryChange(now, before);
    settle();
}

QQuickRhiItemRenderer *TownView::createRenderer() {
    return new Renderer;
}
