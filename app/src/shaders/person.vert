#version 440
#extension GL_GOOGLE_include_directive : require
#include "frame.glsl"
layout(location = 0) in vec4 way; // from where to where this tick takes them
layout(location = 1) in float goal;
layout(location = 0) out vec2 on;
layout(location = 1) flat out vec3 tint;
void main() {
    float r = look.w + look.x;
    on = (QUAD[gl_VertexIndex] * 2. - 1.) * r;
    tint = doing[int(goal + .5)].rgb;
    gl_Position = toScreen * vec4(mix(way.xy, way.zw, look.y) + on, 0., 1.);
}
