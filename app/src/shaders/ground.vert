#version 440
#extension GL_GOOGLE_include_directive : require
#include "frame.glsl"
layout(location = 0) out vec2 at;
void main() {
    at = mix(seen.xy, seen.zw, QUAD[gl_VertexIndex]);
    gl_Position = toScreen * vec4(at, 0., 1.);
}
