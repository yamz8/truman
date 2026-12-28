#version 440
#extension GL_GOOGLE_include_directive : require
#include "frame.glsl"
layout(location = 0) in vec2 on;
layout(location = 1) flat in vec4 size;
layout(location = 2) flat in vec4 what;
layout(location = 0) out vec4 color;
void main() {
    vec2 mid = abs(on - size.xy * .5) - size.xy * .5 + .08;
    float edge = .08 - length(max(mid, 0.)) - min(max(mid.x, mid.y), 0.);
    float alpha = clamp(edge / look.x + .5, 0., 1.);
    if (size.z > .5) {
        color = vec4(0., 0., 0., .34 * alpha);
        return;
    }
    int kind = int(what.x + .5);
    if (kind == 2) {
        // A park is only its trees; the ground below it is green already.
        vec2 cell = floor(on / .8), mine = vec2(hash(cell + what.w), hash(cell.yx + what.w * 1.7));
        float r = .14 + .16 * mine.x, far = length(fract(on / .8) * .8 - .4 - (mine - .5) * .22);
        alpha *= mine.y < .55 ? clamp((r - far) / look.x + .5, 0., 1.) : 0.;
        color = vec4(leaf.rgb * (.85 + .3 * mine.x) * (1. - .3 * look.z), 1.) * alpha;
        return;
    }
    vec3 c = kinds[kind].rgb * (.9 + .2 * hash(vec2(what.w, 3.))) * (1. - .42 * look.z);
    // A lit rim on the side of the sun.
    c *= 1. + .22 * (1. - smoothstep(0., .09, min(on.x, on.y))) * (1. - look.z);
    // At night there is a light on for the people who are in.
    vec2 cell = floor(on / .34), f = fract(on / .34) - .5;
    float lit = step(hash(cell + what.w * 7.), clamp(what.z * .06, 0., .8));
    float pane = smoothstep(.34, .24, max(abs(f.x), abs(f.y))) * step(.1, edge);
    c = mix(c, lamp.rgb, lit * pane * look.z * .9);
    color = vec4(c, 1.) * alpha;
}
