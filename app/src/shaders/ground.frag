#version 440
#extension GL_GOOGLE_include_directive : require
#include "frame.glsl"
layout(binding = 1) uniform sampler2D tiles; // how much of each tile is water, street, park and lot
layout(location = 0) in vec2 at;
layout(location = 0) out vec4 color;
// Between two tiles the texture fades from one to the other, so half way is a smooth edge.
float inside(float v) { return clamp((v - .5) / max(look.x, .02) + .5, 0., 1.); }
void main() {
    vec4 t = texture(tiles, at / region.xy);
    // The river runs on past the edge of the last town. The streets end there.
    vec2 past = max(-at, at - region.xy);
    float town = max(past.x, past.y) > 0. ? 0. : 1.;
    vec3 c = ground.rgb;
    c = mix(c, lot.rgb, inside(t.a) * town);
    c = mix(c, park.rgb, inside(t.b) * town);
    c = mix(c, water.rgb * (1. + .25 * smoothstep(.95, .5, t.r)), inside(t.r));
    c = mix(c, street.rgb, inside(t.g) * town);
    color = vec4(c * (1. - .25 * look.z), 1.);
}
