#include "townview.h"

#include <QFile>
#include <QQuickWindow>
#include <QtQml>
#include <algorithm>
#include <cmath>
#include <cstring>
#include <rhi/qrhi.h>

namespace {

// Laid out as in shaders/frame.glsl.
struct Frame {
    float toScreen[16];
    float seen[4], look[4], region[4];
    float ground[4], lot[4], street[4], water[4], park[4], leaf[4], lamp[4];
    float kinds[6][4], doing[7][4];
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

class Renderer : public QQuickRhiItemRenderer {
protected:
    void initialize(QRhiCommandBuffer *) override;
    void synchronize(QQuickRhiItem *item) override;
    void render(QRhiCommandBuffer *cb) override;

private:
    enum Layer { Ground, Buildings, People };
    std::unique_ptr<QRhiGraphicsPipeline> pipeline(Layer layer);
    // Makes the buffer anew when it is too short for `bytes`, or far too long.
    void fit(std::unique_ptr<QRhiBuffer> &buffer, quint32 bytes);

    Frame m_frame{};
    std::shared_ptr<const Region::Picture> m_picture;
    std::shared_ptr<const Region::Picture> m_lotsFrom;
    QByteArray m_ground;
    QSize m_size;
    bool m_groundNew = false, m_lotsNew = false, m_dotsNew = false;
    quint32 m_dots = 0;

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
        input.setBindings({{sizeof(Region::Lot), QRhiVertexInputBinding::PerInstance}});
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
    m_tileTexture.reset(m_rhi->newTexture(QRhiTexture::RGBA8, {1, 1}));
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
    m_groundNew = m_lotsNew = m_dotsNew = true;
}

// The GUI thread waits while this runs, so the town can be read.
void Renderer::synchronize(QQuickRhiItem *item) {
    auto *view = static_cast<TownView *>(item);
    const Region *region = view->backend() ? view->backend()->region() : nullptr;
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
    // Never too small to see, though smaller from far off, where a million would hide the streets.
    const float least = std::clamp(1.35f * std::sqrt(.13f / pixel), .75f, 1.35f);
    m_frame.look[3] = std::max(.07f, least * ratio * pixel);
    if (!region || !view->backend()->ready())
        return;
    m_frame.look[1] = float(view->backend()->part());
    m_frame.look[2] = nightAt(view->backend()->minute());

    // Holding on to the old picture, its address can't be that of a new one.
    if (region->ground().constData() != m_ground.constData()) {
        m_ground = region->ground();
        m_size = region->size();
        m_frame.region[0] = float(m_size.width());
        m_frame.region[1] = float(m_size.height());
        m_groundNew = true;
    }
    if (auto picture = view->backend()->picture(); picture != m_picture) {
        m_picture = std::move(picture);
        m_dotsNew = true;
    }
    // A picture may come and go between two frames, and only some have the buildings in them.
    if (const auto &lots = view->backend()->lots(); lots != m_lotsFrom) {
        m_lotsFrom = lots;
        m_lotsNew = true;
    }
}

void Renderer::fit(std::unique_ptr<QRhiBuffer> &buffer, quint32 bytes) {
    if (buffer && buffer->size() >= bytes && buffer->size() / 8 <= std::max(bytes, 4096u))
        return;
    buffer.reset(m_rhi->newBuffer(QRhiBuffer::Dynamic, QRhiBuffer::VertexBuffer, std::max(bytes * 3 / 2, 4096u)));
    buffer->create();
}

void Renderer::render(QRhiCommandBuffer *cb) {
    QRhiResourceUpdateBatch *updates = m_rhi->nextResourceUpdateBatch();
    updates->updateDynamicBuffer(m_frameBuffer.get(), 0, sizeof(Frame), &m_frame);
    if (m_groundNew && !m_ground.isEmpty()) {
        if (m_tileTexture->pixelSize() != m_size) {
            m_tileTexture->setPixelSize(m_size);
            m_tileTexture->create();
        }
        QRhiTextureSubresourceUploadDescription picture(m_ground);
        updates->uploadTexture(m_tileTexture.get(), QRhiTextureUploadEntry(0, 0, picture));
        m_groundNew = false;
    }
    if (m_lotsNew && m_lotsFrom) {
        const quint32 bytes = quint32(m_lotsFrom->lots.size() * sizeof(Region::Lot));
        fit(m_lotBuffer, bytes);
        updates->updateDynamicBuffer(m_lotBuffer.get(), 0, bytes, m_lotsFrom->lots.data());
        m_lotsNew = false;
    }
    if (m_dotsNew && m_picture) {
        m_dots = 0;
        for (const auto &town : m_picture->dots)
            m_dots += quint32(town.size());
        fit(m_dotBuffer, m_dots * quint32(sizeof(City::Dot)));
        quint32 at = 0;
        for (const auto &town : m_picture->dots) {
            const quint32 bytes = quint32(town.size() * sizeof(City::Dot));
            if (bytes)
                updates->updateDynamicBuffer(m_dotBuffer.get(), at, bytes, town.data());
            at += bytes;
        }
        m_dotsNew = false;
    }

    const QColor back = QColor::fromRgbF(m_frame.ground[0], m_frame.ground[1], m_frame.ground[2]);
    cb->beginPass(renderTarget(), back, {1, 0}, updates);
    if (m_picture && m_lotsFrom) {
        const quint32 buildings = quint32(m_lotsFrom->lots.size());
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
        cb->draw(6, buildings);
        cb->draw(6, buildings, 6);

        cb->setGraphicsPipeline(m_pipelines[People].get());
        cb->setViewport(viewport);
        cb->setShaderResources();
        cb->setVertexInput(0, 1, &dots);
        cb->draw(6, m_dots);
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
    if (m_backend) {
        connect(m_backend, &Backend::moved, this, &QQuickItem::update);
        connect(m_backend, &Backend::peopleChanged, this, &TownView::showAll);
    }
    emit backendChanged();
    update();
}

void TownView::setColors(const QVariantMap &colors) {
    m_colors = colors;
    emit colorsChanged();
    update();
}

QSize TownView::region() const {
    return m_backend && m_backend->region() ? m_backend->region()->size() : QSize(City::Width, City::Height);
}

double TownView::tilesPerPixel() const {
    // A little of the country shows around the towns.
    const double whole = std::max((region().width() + 4) / std::max(1., width()), (region().height() + 4) / std::max(1., height()));
    return whole / m_zoom;
}

QRectF TownView::seen() const {
    const QSizeF size = QSizeF(width(), height()) * tilesPerPixel();
    return QRectF(m_middle - QPointF(size.width() / 2, size.height() / 2), size);
}

void TownView::settle() {
    // What fits is shown in the middle, and otherwise the view stops at the edge of the towns.
    const QSizeF size = seen().size();
    const auto keep = [](double middle, double shown, double town) {
        const double room = std::max(0., (town + 4 - shown) / 2);
        return std::clamp(middle, town / 2 - room, town / 2 + room);
    };
    m_middle = {keep(m_middle.x(), size.width(), region().width()), keep(m_middle.y(), size.height(), region().height())};
    emit viewChanged();
    update();
}

void TownView::zoomBy(double factor, double x, double y) {
    const QPointF from(x - width() / 2, y - height() / 2), under = m_middle + from * tilesPerPixel();
    // The closest shows about ten tiles, however many towns there are.
    m_zoom = std::clamp(m_zoom * factor, 1., region().width() / 10.);
    m_middle = under - from * tilesPerPixel();
    settle();
}

void TownView::drag(double dx, double dy) {
    m_middle -= QPointF(dx, dy) * tilesPerPixel();
    settle();
}

void TownView::showAll() {
    m_zoom = 1;
    m_middle = QPointF(region().width() / 2., region().height() / 2.);
    settle();
}

void TownView::geometryChange(const QRectF &now, const QRectF &before) {
    QQuickRhiItem::geometryChange(now, before);
    settle();
}

QQuickRhiItemRenderer *TownView::createRenderer() {
    return new Renderer;
}
