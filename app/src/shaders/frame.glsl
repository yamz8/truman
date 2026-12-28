// What every shader knows about this frame, as townview.cpp fills it in. Sizes are in tiles.
layout(std140, binding = 0) uniform Frame {
    mat4 toScreen;
    vec4 seen;      // the tiles on screen: left, top, right, bottom
    vec4 look;      // tiles to a pixel, how far the tick has come, the night from 0 to 1, a person's radius
    vec4 region;    // how wide and how high all the towns together are
    vec4 ground, lot, street, water, park, leaf, lamp;
    vec4 kinds[6];  // a building by what it is
    vec4 doing[7];  // a person by where they are going
};
const vec2 QUAD[6] = vec2[6](vec2(0, 0), vec2(1, 0), vec2(1, 1), vec2(0, 0), vec2(1, 1), vec2(0, 1));
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
