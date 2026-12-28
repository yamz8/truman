#version 440
#extension GL_GOOGLE_include_directive : require
#include "frame.glsl"
layout(location = 0) in vec2 on;
layout(location = 1) flat in vec3 tint;
layout(location = 0) out vec4 color;
void main() {
    float alpha = clamp((look.w - length(on)) / look.x + .5, 0., 1.);
    color = vec4(tint, 1.) * alpha;
}
