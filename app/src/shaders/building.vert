#version 440
#extension GL_GOOGLE_include_directive : require
#include "frame.glsl"
layout(location = 0) in vec4 rect;  // left, top, width, height
layout(location = 1) in vec4 about; // what it is, how high, how many are in, and its number
layout(location = 0) out vec2 on;
layout(location = 1) flat out vec4 size; // width, height, whether this is the shadow, and the number
layout(location = 2) flat out vec4 what;
void main() {
    // Every shadow is drawn before any building, so none falls on a roof.
    bool shadow = gl_VertexIndex < 6;
    vec2 q = QUAD[gl_VertexIndex % 6], margin = vec2(look.x), body = rect.zw - .24;
    on = q * (body + 2. * margin) - margin;
    size = vec4(body, shadow ? 1. : 0., about.w);
    what = about;
    vec2 p = rect.xy + .12 + on + (shadow ? vec2(.10, .14) * (1. + about.y * .35) : vec2(0.));
    gl_Position = toScreen * vec4(p, 0., 1.);
}
