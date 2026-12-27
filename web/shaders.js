// The programs that run on the graphics chip: one for each sort of thing on the map. All sizes are
// in tiles, up is z, and town.js says what the numbers in `a`, `b` and `c` are.
import { FIELD, NAME, PAD, TEXELS } from "./town.js"
import { CLIMB, MANY_SPARKS } from "./fair.js"
import { MAP } from "./city.js"
import { DOING, HAIR, SKIN } from "./look.js"

const colors = list => `vec3[${list.length}](${list.map(c => `vec3(${[c >> 16, c >> 8 & 255, c & 255].map(v => (v / 255).toFixed(3))})`)})`

// What every program knows about this frame, in the order draw.js fills it in.
const FRAME = `#version 300 es
precision highp float;
precision highp int;
layout(std140) uniform Frame {
  vec4 turn;       // from tiles to the screen, as a 2 by 2 matrix
  vec4 view;       // the tile in the middle, and where on the screen that is
  vec4 lens;       // how much height leans out, two numbers for depth, and tiles to a pixel
  vec4 sky;        // the light in the shade, and how bright the lamps are
  vec4 sun;        // what the sun or moon adds, and the time in seconds
  vec4 toSun;      // which way the sun is, and how many pixels the screen has to one of the page
  vec4 shadow;     // where the shadow of one tile of height falls, the smallest dot in pixels, and the night
  vec4 tide;       // how high the river stands from 0 to 1, whether it stands anywhere, how brown it is, and the beat that guests move to
  vec4 burst;      // the firework that lights the roofs: the tile under it and one over how far it reaches, squared
  vec4 fire;       // the light it gives
  vec4 weather;    // the season, settled snow, chimney smoke and cloud cover
};
uniform sampler2D field, glow, grain, litNow, names, drowned, stream;
const vec2 TOWN = vec2(${MAP.w}., ${MAP.h}.), SPAN = vec2(${FIELD.w / TEXELS}., ${FIELD.h / TEXELS}.);
const float PAD = ${PAD}.;
vec3 lamplight(vec2 p) { return texture(glow, (p + PAD) / SPAN).rgb * 1.5 * sky.a; }
vec3 firelight(vec2 p) { return fire.rgb * exp(-dot(p - burst.xy, p - burst.xy) * burst.z); }
vec3 paint(float c) { uint u = uint(c); return vec3(u >> 16u, (u >> 8u) & 255u, u & 255u) / 255.; }
float hash(uvec2 v) { v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; return float((v.x ^ (v.x >> 16u)) >> 8u) / 16777216.; }
`

const LENS = `${FRAME}
// Looking straight down from high up: the taller a thing, the more its top leans away from the middle.
vec4 project(vec2 p, float z) {
  float w = 1. - z * lens.x;
  return vec4(mat2(turn) * (p - view.xy) + view.zw * w, w * lens.y + lens.z, w);
}
const vec2 QUAD[6] = vec2[6](vec2(0, 0), vec2(1, 0), vec2(1, 1), vec2(0, 0), vec2(1, 1), vec2(0, 1));
`
const VERTEX = `${LENS}
layout(location = 0) in vec4 a;
layout(location = 1) in vec4 b;
layout(location = 2) in vec4 c;
`

const FRAGMENT = `${FRAME}
out vec4 color;
float edge(float inside) { return clamp(inside / lens.w + .5, 0., 1.); }
// The stripes on the ground of a closed street. From far off they run together.
vec3 barred(vec3 c, vec2 p) { return mix(c, vec3(.96, .88, .83), mix(smoothstep(-.06, .06, abs(fract((p.x + p.y) * 1.3) - .5) - .3), .4, smoothstep(.1, .25, lens.w))); }
// The same cloud passes over the trees, streets and roofs, leaving the lamps alone.
vec3 directAt(vec2 p) {
  if (sky.a == 1.) return sun.rgb;
  float cloud = texture(grain, p * .0028 - vec2(.0017, .0007) * sun.a).r;
  return sun.rgb * (1. - (.19 + weather.w * .59) * smoothstep(.59 - .27 * weather.w, .72, cloud));
}
vec3 lightAt(vec2 p) { return sky.rgb + directAt(p) + lamplight(p) + firelight(p); }
// Ripples break the glints into short strokes. At night they pick up the lights of both banks.
vec3 waterAt(vec2 p, float depth) {
  vec2 wind = vec2(.003, .002) * sun.a;
  float swell = texture(grain, p * .018 - wind).r;
  float ripple = texture(grain, p * vec2(.038, .23) - wind * 3. + swell * .19).r;
  float glint = smoothstep(.62, .76, ripple) * smoothstep(.37, .66, swell);
  vec3 c = mix(vec3(.41, .80, .77), vec3(.105, .46, .60), depth);
  c += vec3(.15, .26, .20) * (swell + ripple * .5 - .69);
  c *= sky.rgb + directAt(p) + firelight(p);
  c += mix(vec3(.34, .32, .24), vec3(.21, .29, .43), sky.a) * glint * (1. - weather.w);
  if (sky.a > 0.) {
    vec2 q = p + vec2(ripple - .5, swell - .5) * .9, reach = vec2(.12, 1.65 + 1.45 * ripple);
    vec3 banks = max(lamplight(q - reach), lamplight(q + reach));
    c += lamplight(q) * .55 + banks * (.06 + .63 * smoothstep(.53, .75, ripple));
  }
  return c;
}
// The river in flood: brown, in long streaks that run with it. The foam is how much breaks the water here.
// The streaks drift for a while and start again, two sets by turns, so that they never tear where the river bends.
vec3 torrentAt(vec2 p, float depth, float foam) {
  vec2 way = normalize(texture(stream, p / TOWN).rg - .5 + 1e-4);
  // Looked at along its way the grain runs together into streaks.
  float drift = 0.;
  for (int i = 0; i < 2; i++) {
    float t = fract(sun.a * .42 + float(i) * .5), streak = 0.;
    vec2 q = p - way * (t - .5) * 2.8 + float(i) * 17.3;
    for (float k = -2.; k < 3.; k++) streak += texture(grain, (q + way * k * .42) * .17).r;
    drift += streak * .2 * (1. - abs(t * 2. - 1.));
  }
  float rough = (drift - .5) * 3.2;
  vec3 c = mix(vec3(.72, .58, .38), vec3(.47, .36, .235), depth) * (1. + .34 * clamp(rough, -1., 1.));
  // Crests here and there, and broken water wherever something stands in its way.
  float white = smoothstep(.55, .95, rough + foam * 1.05 - .1);
  return mix(c, vec3(1., .96, .87), white * mix(.42, .95, min(1., foam * 1.2))) * (sky.rgb * mix(vec3(1.12), vec3(1.75, 1.4, 1.05), sky.a) + sun.rgb + firelight(p)) + lamplight(p) * vec3(.36, .28, .18);
}
// How far a spot lies under the water that stands on a bridge, in tiles, and how far inside a lot.
vec2 drownedAt(vec2 p) { return texture(drowned, (p + PAD) / SPAN).rg * 2. - 1.; }
`

export const GROUND = [`${VERTEX}
out vec2 at;
void main() {
  vec2 p = QUAD[gl_VertexID] * 2. - 1.;
  at = view.xy + inverse(mat2(turn)) * (p - view.zw);
  gl_Position = vec4(p, lens.y + lens.z, 1);
}`, `${FRAGMENT}
in vec2 at;
// The country around the town: fields of their own colour, each ploughed its own way.
vec3 country(vec2 p, vec3 grass) {
  vec2 q = mat2(.0906, .0423, -.0423, .0906) * p;
  q += (vec2(texture(grain, p * .0021).r, texture(grain, p * .0021 + .37).r) - .5) * 1.1;
  q.x += floor(q.y) * .37;
  vec2 cell = floor(q), f = fract(q);
  float pick = hash(uvec2(ivec2(cell) + 5000)), way = hash(uvec2(ivec2(cell) + 9000));
  vec3 c = pick < .3 ? vec3(.70, .79, .53) : pick < .52 ? vec3(.82, .80, .55) : pick < .72 ? vec3(.62, .74, .50) : pick < .86 ? vec3(.86, .76, .54) : vec3(.66, .77, .58);
  float rows = way < .5 ? f.x : f.y;
  c *= 1. + .045 * sin(rows * 84.) * smoothstep(.45, .1, lens.w);
  float border = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)) * 10.;
  return mix(grass * vec3(.80, .88, .78), c, smoothstep(.12, .3, border));
}
void main() {
  vec4 f = texture(field, (at + PAD) / SPAN);
  float fine = texture(grain, at * .11).r, broad = texture(grain, at * .0123).r;
  vec3 c = mix(vec3(.64, .77, .54), vec3(.71, .81, .58), smoothstep(.4, .6, broad));
  c *= .97 + fine * .06;
  vec2 out2 = max(-at, at - TOWN);
  float away = max(out2.x, out2.y);
  if (away > .5) c = mix(c, country(at, c), smoothstep(.8, 2.2, away + fine));
  c = mix(c, vec3(.46, .64, .44), f.a * .62);
  if (weather.x == 1.) c *= vec3(.92, .98, .87);
  if (weather.x == 2.) c *= vec3(1.13, .92, .74);
  if (weather.x == 3.) c = mix(c, vec3(.73, .78, .73), .53);
  vec3 light = lightAt(at);
  // The bank: sand, then a pale line where the water laps at it.
  float wet = (f.r - .5) * 1.55;
  c = mix(c, vec3(.92, .86, .68), edge(wet + .24 + (fine - .5) * .12));
  // Snow gathers in drifts. The water keeps the very edge of the bank clear.
  if (weather.y > 0.) {
    float drift = smoothstep(.38, 1.05, weather.y + broad * .52 + fine * .17 - .18);
    c = mix(c, vec3(.88, .94, .99) * (.93 + .1 * fine), drift * (1. - smoothstep(-.24, -.04, wet)));
  }
  c *= light;
  if (wet > -.2) {
    vec3 w = waterAt(at, smoothstep(.45, .98, f.b));
    float lap = .1 + .035 * sin(sun.a * .7 + (broad + fine) * 9.);
    w = mix(vec3(.93, .97, .91) * light, w, clamp((wet - lap) / max(lens.w, .035) + .5, 0., 1.));
    c = mix(c, w, edge(wet));
  }
  // Streets: a kerb, a pale pavement each side and the road between.
  float d = f.g * 2. - .7;
  if (d < .3) {
    c *= 1. - .16 * smoothstep(.12, .0, d);
    vec3 s = mix(vec3(.93, .89, .83) * (.98 + fine * .04), vec3(.76, .715, .73) * (.97 + fine * .06), edge(-d - .17));
    s *= 1. - .22 * edge(.018 - abs(d + .17)) * smoothstep(.12, .04, lens.w);
    c = mix(c, s * light, edge(-d));
  }
  if (tide.y > 0.) {
    // The river over its banks: it spreads over the grass, but not into the lots, and goes round the streets it doesn't stand on.
    vec2 under = drownedAt(at);
    float ragged = fine + broad - 1.;
    float swell = (f.b - mix(.5, .05, tide.x)) / mix(.3, .1, tide.x) + ragged * 1.6 * tide.x * smoothstep(.0, .05, f.b);
    swell = min(max(wet, min(swell, -.13 - under.g + ragged * .2)), d - .03);
    // Where it meets the water on a bridge the two run together without an edge.
    float street = under.r + ragged * .12, meet = max(0., 1. - abs(swell - street) / .8);
    swell = max(swell, street) + meet * meet * .2;
    if (swell > -.3) {
      float deep = smoothstep(.35, .95, f.b), bank = smoothstep(.26, .0, swell) * smoothstep(.6, .3, f.b);
      // It breaks white on the railings of a bridge.
      float rail = smoothstep(.30, .0, abs(under.r - .04)) * step(.3, f.r);
      vec3 w = torrentAt(at, deep, max(bank * .85, rail));
      c *= 1. - .3 * smoothstep(-.3, .0, swell);
      c = mix(c, w, edge(swell) * mix(.90, 1., deep) * smoothstep(0., .35, tide.z));
    }
  }
  color = vec4(c, 1);
}`]

export const PATCH = [`${VERTEX}
out vec2 at;
flat out vec4 rect;
flat out vec3 one, two;
flat out vec2 look;
void main() {
  rect = a;
  // A sign is never too small to see, and that of high water, of which there are few, is seen first of all.
  if (b.z == 12. || b.z == 14.) { vec2 mid = (a.xy + a.zw) * .5, r = max((a.zw - a.xy) * .5, lens.w * (b.z == 14. ? 14. * b.y : 7.) * toSun.w); rect = vec4(mid - r, mid + r); }
  one = paint(b.x);
  two = paint(b.w);
  look = b.yz;
  at = mix(rect.xy - lens.w, rect.zw + lens.w, QUAD[gl_VertexID]);
  gl_Position = project(at, 0.);
}`, `${FRAGMENT}
in vec2 at;
flat in vec4 rect;
flat in vec3 one, two;
flat in vec2 look;
void main() {
  vec2 half_ = (rect.zw - rect.xy) * .5, mid = (rect.xy + rect.zw) * .5, p = at - mid, q = at - rect.xy;
  float r = min(look.x, min(half_.x, half_.y));
  vec2 k = abs(p) - half_ + r;
  float inside = r - length(max(k, 0.)) - min(max(k.x, k.y), 0.), alpha = edge(inside);
  if (alpha <= 0.) discard;
  float near = smoothstep(.09, .03, lens.w);
  bool level = half_.x > half_.y;
  float along = level ? q.x : q.y, over = level ? p.y : p.x;
  int fill = int(look.y);
  vec3 c = one;
  // What is painted on a bridge hardly shows through the water on it.
  if (tide.y > 0. && (fill == 2 || fill == 3 || fill == 10)) alpha *= 1. - .85 * smoothstep(-.05, .1, drownedAt(at).r);
  if (fill == 1) {
    vec2 g = abs(fract(at * 2.5) - .5);
    c *= 1. - .09 * near * step(.5 - lens.w * 2.5, max(g.x, g.y)) + (hash(uvec2(ivec2(floor(at * 2.5)) + 4096)) - .5) * .05 * near;
  } else if (fill == 2) alpha *= edge((abs(fract(along / .16) - .5) - .22) * .16);
  else if (fill == 4) {
    vec2 e = half_ - abs(p) - .1;
    float line = min(min(abs(e.x), abs(e.y)), min(abs(along - max(half_.x, half_.y)), abs(length(p) - .34)));
    c = mix(c, two, edge(.02 - line) * step(-.03, min(e.x, e.y)) * .85);
  } else if (fill == 5) {
    vec3 w = waterAt(at, .25);
    color = vec4(mix(two * lightAt(at), w, edge(inside - .1)) * alpha, alpha);
    return;
  } else if (fill == 6) {
    vec2 cell = floor(at * 5.5), f = fract(at * 5.5) - .5;
    float roll = hash(uvec2(ivec2(cell) + 4096));
    c = mix(c, roll < .15 ? vec3(1, .97, .9) : two, step(.25, fract(roll * 7.)) * smoothstep(.42, .3, length(f + (roll - .5) * .3)) * step(.12, inside));
  } else if (fill == 3) {
    c = barred(c, at);
    alpha *= .72;
  } else if (fill == 8) {
    // The way to a door: dashes that move along it, in their own light.
    float t = fract((look.x < 0. ? along : -along) * 1.7 + sun.a * 1.1);
    alpha = edge(min(half_.x, half_.y) - abs(over)) * smoothstep(0., .08, .56 - t) * smoothstep(0., .08, t);
    color = vec4(mix(c, vec3(1), shadow.w * .4) * alpha, alpha);
    return;
  } else if (fill == 10) {
    // The name of a street, painted on the road. The letters come from a picture of all the names.
    vec2 on = level ? vec2(q.x, q.y) / (half_ * 2.) : vec2(q.y, half_.x * 2. - q.x) / (half_.yx * 2.);
    // On a map turned a quarter, the upright streets would read upside down.
    if (!level && turn.y != 0.) on = 1. - on;
    alpha = texture(names, vec2(on.x * fract(look.x), (floor(look.x) + on.y) / float(textureSize(names, 0).y / ${NAME.high}))).r * .8 * smoothstep(.045, .03, lens.w) * alpha;
    color = vec4(c * lightAt(at) * alpha, alpha);
    return;
  } else if (fill == 9) {
    // A frame around the lot of something picked.
    alpha *= 1. - edge(inside - max(.07, lens.w * 2.5));
    color = vec4(c * alpha, alpha);
    return;
  } else if (fill == 11) {
    // What a tool is about to do: a bright rim, and its colour laid thinly over what is there.
    float rim = 1. - edge(inside - max(.055, lens.w * 2.2));
    alpha *= mix(one == two ? 1. : .5, 1., rim);
    color = vec4(mix(two, c, rim) * alpha, alpha);
    return;
  } else if (fill == 12) {
    // No entry: a white bar on red, upright on the page whichever way the map is turned.
    vec2 e = abs(turn.y != 0. ? p.yx : p) / half_;
    float size = half_.x / lens.w;
    alpha = edge((1. - length(p / half_)) * half_.x);
    c = mix(c, two, max(clamp((length(p / half_) - .84) * size + .5, 0., 1.), clamp(min(.62 - e.x, .19 - e.y) * size + .5, 0., 1.)));
    color = vec4(c * mix(1., .82, shadow.w) * alpha, alpha);
    return;
  } else if (fill == 14) {
    // High water: dark waves on a yellow square that stands on its corner, upright on the page as well.
    vec2 e = (turn.y != 0. ? vec2(p.y, -p.x) : p) / half_;
    float size = half_.x / lens.w, far = abs(e.x) + abs(e.y);
    alpha = clamp((1. - far) * size * .7 + .5, 0., 1.);
    float wave = abs(abs(e.y + .055 * sin(e.x * 15.) - .02) - .17) - .075;
    c = mix(c, two, max(clamp((far - .76) * size * .7 + .5, 0., 1.), clamp(-wave * size + .5, 0., 1.) * clamp((.6 - far) * size + .5, 0., 1.)));
    c = mix(c, vec3(1., .97, .88), clamp((far - .87) * size * .7 + .5, 0., 1.));
    color = vec4(c * mix(1., .9, shadow.w) * alpha, alpha);
    return;
  } else if (fill == 13) {
    // A puff of dust. The number for the corners says how thick it is.
    alpha = look.x * smoothstep(1., .1, length(p / half_)) * (.75 + .5 * texture(grain, at * .5).r);
    color = vec4(c * lightAt(at) * alpha, alpha);
    return;
  } else if (fill == 7) {
    if (weather.x == 2.) c *= vec3(1.12, .93, .75);
    if (weather.x == 3.) c = mix(c, vec3(.73, .78, .73), .55);
    c *= 1. + .035 * near * sign(sin((at.x + at.y) * 5.5)) - .1 * edge(.05 - inside);
  }
  if (weather.y > 0. && (fill == 6 || fill == 7)) c = mix(c, vec3(.84, .90, .93), weather.y * (.72 + .25 * texture(grain, at * .1).r));
  color = vec4(c * lightAt(at) * alpha, alpha);
}`]

// A solid block with a flat, gabled or hipped top. `corner` is x, y, the level (0 the ground, 1 the
// eaves, 2 the ridge) and the face: 0 to 3 for the walls north, east, south and west, 4 to 7 for the slopes.
export const BLOCK = [`${VERTEX}
layout(location = 3) in vec4 corner;
out vec2 at;
out vec2 on;       // along the face, then the height on a wall, or 0 to 1 from eaves to ridge
flat out vec4 rect;
flat out vec3 base, facing;
flat out vec4 look; // the fill, the windows, whose block it is, and how many of its lights are on
flat out float slope;
void main() {
  rect = a;
  vec2 size = a.zw - a.xy, p = corner.xy;
  bool level = mod(b.w, 2.) < .5;
  float inset = b.w > 1.5 ? min(size.x, size.y) * .5 : 0.;
  int face = int(corner.w);
  if (corner.z > 1.5) {
    float i = inset / (level ? size.x : size.y);
    p = level ? vec2(mix(i, 1. - i, p.x), .5) : vec2(.5, mix(i, 1. - i, p.y));
  }
  vec2 ahead = vec2[4](vec2(0, -1), vec2(1, 0), vec2(0, 1), vec2(-1, 0))[face % 4];
  float run = (face % 2 == 0) == level ? (level ? size.y : size.x) * .5 : inset;
  // The end of a gable stands upright, so it is a piece of wall.
  bool wall = face < 4 || (b.z > 0. && run < .001);
  facing = wall ? vec3(ahead, 0) : normalize(vec3(ahead * b.z, max(run, .001)));
  slope = length(vec2(run, b.z));
  float z = corner.z < .5 ? b.x : corner.z < 1.5 ? b.y : b.y + b.z, along = face % 2 == 0 ? p.x * size.x : p.y * size.y;
  at = mix(a.xy, a.zw, p);
  on = vec2(along, wall ? z : corner.z - 1.);
  base = paint(wall ? c.y : c.x);
  float fill = mod(c.z, 16.);
  look = vec4(wall ? -1. : fill, floor(c.z / 16.), c.w, c.w < 0. ? 0. : texelFetch(litNow, ivec2(int(c.w), 0), 0).r);
  if ((fill == 4. || fill == 8.) && !level && !wall) look.x = fill == 4. ? 6. : 9.;
  gl_Position = project(at, z);
}`, `${FRAGMENT}
in vec2 at, on;
flat in vec4 rect;
flat in vec3 base, facing;
flat in vec4 look;
flat in float slope;
const float FLOOR = .34;
// A pane of glass: sky by day, and warm light by night when somebody is there to want it.
vec3 pane(vec3 light, vec2 which) {
  float mine = hash(uvec2(ivec2(which) + ivec2(int(look.z) * 37 + 99, int(facing.x * 3. + facing.y * 5.) + 99)));
  vec3 warm = look.y == 2. ? mix(vec3(1., .91, .70), vec3(.86, .94, 1.), step(.6, fract(mine * 13.))) : mix(vec3(1., .82, .47), vec3(1., .69, .38), fract(mine * 9.));
  return mix(vec3(.60, .74, .85) * light, warm * 1.1, step(mine, look.w - .001) * sky.a);
}
void main() {
  float px = lens.w, close = smoothstep(.12, .05, px);
  int fill = int(look.x);
  float slant = min(1.45, max(0., dot(facing, toSun.xyz)) / toSun.z);
  vec3 light = sky.rgb * (.84 + .16 * facing.z) + directAt(at) * slant + lamplight(at) * (fill < 0 ? .6 : .2);
  if (fire.a > 0.) light += firelight(at) * (.35 + 1.1 * max(0., dot(facing, normalize(vec3(burst.xy - at, 3.5)))));
  vec3 c = base * light;
  // A gable sheds snow at the eaves. Paint the panes last so the warm windows stay visible.
  if (weather.y > 0. && (fill == 1 || fill == 2 || fill == 5)) {
    float edgeMelt = fill == 1 ? .55 * (1. - on.y) : .17;
    float layer = smoothstep(.14, .78, weather.y - edgeMelt + (texture(grain, at * .17).r - .5) * .85);
    c = mix(c, vec3(.93, .96, 1.) * light, layer * .62);
  }
  if (fill < 0) {
    // Walls, with a row of windows on every floor.
    if (look.y > 0.) {
      bool front = look.y == 3. && on.y < FLOOR;
      vec2 cell = vec2(front ? .62 : look.y == 2. ? .3 : .44, FLOOR), g = on / cell, wide = fwidth(g), f = abs(fract(g) - .5);
      vec2 e = (vec2(front ? .42 : look.y == 2. ? .41 : .23, .29) - f) / max(wide, vec2(.001)) + .5;
      c = mix(c, pane(light, floor(g) + 20.), clamp(min(e.x, e.y), 0., 1.) * clamp(1.6 - max(wide.x, wide.y) * 2., .35, 1.));
    }
  } else if (fill == 1) {
    // Rows of tiles, a pale ridge, and a window or two in the slope.
    float up = on.y * slope;
    c *= 1.03 - .12 * close * smoothstep(.32, .5, abs(fract(up * 6.) - .5));
    c *= 1. + .16 * edge(up - slope + .05);
    float roll = hash(uvec2(ivec2(int(on.x / .74) + 3, int(look.z) * 5 + int(facing.x * 2. + facing.y * 3.) + 9)));
    vec2 e = vec2(.16, .14) - abs(vec2((fract(on.x / .74) - .5) * .74, up - slope * .48));
    if (slope > .45 && roll < .6) c = mix(c, pane(light, vec2(floor(on.x / .74), 1.)), edge(min(e.x, e.y)));
  } else if (fill == 2) {
    // A flat roof: a pale edge, felt inside it, and skylights.
    vec2 p = at - (rect.xy + rect.zw) * .5, half_ = (rect.zw - rect.xy) * .5, e = half_ - abs(p), g = p / .56 + 20.5;
    float inner = min(e.x, e.y);
    c *= mix(1.16, .97 + .05 * texture(grain, at * .4).r, edge(inner - .075));
    vec2 w = vec2(.155) - abs(fract(g) - .5) * .56;
    if (inner > .2 && hash(uvec2(ivec2(floor(g)) + int(look.z) * 7 + 50)) < .62) c = mix(c, pane(light, floor(g)), edge(min(w.x, w.y)));
  } else if (fill == 3) {
    // The planks of a bridge lie across it.
    float across = (rect.z - rect.x > rect.w - rect.y ? at.x : at.y) * 4.;
    c *= .93 + .09 * hash(uvec2(ivec2(int(across) + 900, 3))) - .16 * close * smoothstep(.4, .5, abs(fract(across) - .5));
    if (tide.y > 0.) {
      // The river runs over the deck, and white along the railings.
      float under = drownedAt(at).r;
      c = mix(c, torrentAt(at, .75, smoothstep(.36, .04, under) * .95 + .12), smoothstep(-.02, .08, under) * .96);
    }
  } else if (fill == 4 || fill == 6) c = mix(c, vec3(1., .97, .91) * light, step(.5, fract((fill == 4 ? at.x : at.y) * 3.6)));
  else if (fill == 8 || fill == 9) {
    // Canvas in broad stripes, with a light on inside at night.
    vec2 p = at - (rect.xy + rect.zw) * .5;
    vec3 cloth = mix(base, vec3(1., .97, .91), step(.5, fract((fill == 8 ? p.x : p.y) * 2.6 + .25)));
    c = cloth * (light * (.96 + .1 * texture(grain, at * .7).r) + vec3(1., .66, .34) * .5 * sky.a);
  } else if (fill == 10) {
    // Crates of whatever is in season.
    vec2 g = at * 9.5, crate = floor(at * 3.2), f = fract(g) - .5;
    float kind = hash(uvec2(ivec2(crate) + int(-look.z) * 31 + 700));
    vec3 fruit = kind < .2 ? vec3(.86, .25, .20) : kind < .38 ? vec3(.97, .62, .18) : kind < .54 ? vec3(.98, .85, .32) : kind < .74 ? vec3(.45, .68, .27) : kind < .87 ? vec3(.58, .34, .62) : vec3(.97, .93, .84);
    c = mix(mix(base, fruit, .55), fruit * (1.1 - .5 * dot(f, f)), smoothstep(.55, .35, length(f)) * close) * (light + vec3(.5, .34, .18) * sky.a);
  } else if (fill == 5) c *= .86 + .3 * texture(grain, at * 1.3).r;
  else if (fill == 7) c = barred(base, at) * light;
  color = vec4(c, 1);
}`]

// The shade of a block: what its two far edges and its ridge sweep over the ground as they fall
// away from the sun. The depth is that of the edge of the shade in the air, so a roof lies in it only
// when it is lower, and the stencil keeps two shades together no darker than one.
export const SHADE = [`${VERTEX}
void main() {
  int side = gl_VertexID / 6;
  vec2 q = QUAD[gl_VertexID % 6], from, to;
  float high = b.y;
  if (side == 0) { from = vec2(shadow.x > 0. ? a.z : a.x, a.y); to = vec2(from.x, a.w); }
  else if (side == 1) { from = vec2(a.x, shadow.y > 0. ? a.w : a.y); to = vec2(a.z, from.y); }
  else {
    vec2 size = a.zw - a.xy, mid = (a.xy + a.zw) * .5;
    float inset = b.w > 1.5 ? min(size.x, size.y) * .5 : 0.;
    bool level = mod(b.w, 2.) < .5;
    from = level ? vec2(a.x + inset, mid.y) : vec2(mid.x, a.y + inset);
    to = level ? vec2(a.z - inset, mid.y) : vec2(mid.x, a.w - inset);
    if (b.z <= 0.) to = from;
    high += b.z;
  }
  gl_Position = project(mix(from, to, q.x) + shadow.xy * high * q.y, 0.);
  gl_Position.z = lens.y + lens.z / (1. - high * (1. - q.y) * lens.x) + .00002;
}`, `${FRAGMENT}
void main() { color = vec4(sky.rgb / (sky.rgb + sun.rgb), 1); }`]

// Trees and parasols: round things with a ragged rim, or a smooth one.
const TOP_SHAPE = `
float rim(float turn, float kind, float mine) {
  return kind == 0. ? .9 + .06 * sin(turn * 6. + mine * 50.) + .05 * sin(turn * 10. + mine * 100.) : kind == 1. ? .8 + .16 * abs(sin(turn * 5.5 + mine * 50.)) : kind == 3. ? .93 + .07 * abs(cos(turn * 6.)) : 1.;
}
`
// Their shade is a plain shape of 8 corners from high up, and of 20 with the same rim from near by.
export const TOP_SHADE = [`${VERTEX}${TOP_SHAPE}
void main() {
  bool close = lens.w < .075;
  float corner = gl_VertexID % 3 == 0 ? 0. : float(gl_VertexID / 3 + gl_VertexID % 3), turn = (corner + b.z) * (close ? .314159 : .785398);
  float r = a.z * (close ? rim(turn, b.y, b.z) : .96);
  gl_Position = project(a.xy + shadow.xy * a.w * .6 + vec2(cos(turn), sin(turn)) * r, .02);
}`, `${FRAGMENT}
void main() { color = vec4(sky.rgb / (sky.rgb + sun.rgb), 1); }`]
export const TOP = [`${VERTEX}
out vec2 at, q;
flat out vec3 base;
flat out vec2 look; // the kind, and a random number
flat out float radius;
void main() {
  q = (QUAD[gl_VertexID] * 2. - 1.) * (1.02 + lens.w / a.z);
  base = paint(b.x);
  look = b.yz;
  radius = a.z;
  at = a.xy + q * a.z;
  gl_Position = project(at, a.w);
}`, `${FRAGMENT}${TOP_SHAPE}
in vec2 at, q;
flat in vec3 base;
flat in vec2 look;
flat in float radius;
void main() {
  float r = length(q), high = sqrt(max(0., 1. - r * r));
  vec3 c = base, light = sky.rgb + directAt(at) + lamplight(at) * .45 + firelight(at);
  float bright = dot(vec3(q, high), toSun.xyz) * min(1., (sun.r + sun.g) * 2.), alpha;
  // A tree's number decides how it blossoms in spring and turns in autumn.
  // The pines stay green under their caps of snow.
  if (look.x <= 1.) {
    if (c.r > c.g) c = vec3(.46, .66, .35);
    if (look.x == 0.) {
      if (weather.x == 0. && (base.r > base.g || look.y < .08)) {
        c = mix(vec3(.88, .47, .60), vec3(1., .83, .78), fract(look.y * 59.));
        if (lens.w < .075) c += vec3(.13) * smoothstep(.58, .71, texture(grain, at * 1.8).r);
      } else if (weather.x == 1.) c *= vec3(.79, .93, .91);
      else if (weather.x == 2.) c = mix(vec3(.73, .20, .13), vec3(1., .77, .24), look.y);
      else if (weather.x == 3.) c = mix(c, vec3(.52, .39, .31), .62);
    }
  }
  if (look.x == 3.) {
    // A round tent: twelve strips of canvas that meet at a golden knob, each lit as it faces the sun, and all from inside at night.
    float turn = atan(q.y, q.x), strip = floor(turn * 1.90986 + .5), side = strip / 1.90986;
    alpha = edge((rim(turn, 3., 0.) - r) * radius);
    c = mix(c, vec3(1., .97, .90), mod(strip, 2.)) * (.86 + .3 * dot(vec2(cos(side), sin(side)), toSun.xy) * min(1., (sun.r + sun.g) * 2.) + .12 * smoothstep(.6, .0, r));
    c *= 1. - .12 * smoothstep(.76, .80, r) * smoothstep(.12, .05, lens.w);
    c = mix(c, vec3(.98, .80, .36), edge((.09 - r) * radius));
    light += vec3(1., .62, .30) * .62 * sky.a * (1.15 - r * .6);
  } else if (lens.w > .075) {
    // From high up a tree is a few pixels: round, with a light side.
    alpha = edge((.93 - r) * radius);
    c *= .82 + .32 * smoothstep(.35, .95, bright);
  } else {
    float turn = atan(q.y, q.x);
    alpha = edge((rim(turn, look.x, look.y) - r) * radius);
    if (look.x == 0.) {
      float leaves = texture(grain, at * .9 + look.y).r;
      c *= .80 + .16 * smoothstep(.25, .5, bright + leaves * .5) + .22 * smoothstep(.75, 1.1, bright + leaves * .55);
    } else if (look.x == 1.) c *= .74 + .22 * bright + .2 * smoothstep(.75, .1, r) + .1 * sin(turn * 11. + look.y * 100.) * r;
    else c = mix(c, vec3(1., .98, .93), step(.5, fract(turn / 1.5708 + look.y)) * .85) * (.86 + .2 * bright) * (1. - .2 * smoothstep(.1, .04, r));
  }
  if (look.x <= 1. && weather.y > 0.) {
    float cover = smoothstep(.55, 1.33, high + weather.y * .78 + .1 * bright - .24 * look.y);
    c = mix(c, vec3(.88, .92, .96) * (.93 + .12 * bright), cover * .82);
  }
  color = vec4(c * light * alpha, alpha);
}`]

// A plume is five wisps at staggered ages. Their source is an occupied home's chimney.
export const SMOKE = [`${VERTEX}
out vec2 q;
flat out float opacity;
void main() {
  if (texelFetch(litNow, ivec2(int(a.w), 0), 0).r == 0.) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }
  float phase = hash(uvec2(uint(a.w), 57u));
  float age = fract(sun.a * .24 + phase + float(gl_VertexID / 6) * .2);
  q = QUAD[gl_VertexID % 6] * 2. - 1.;
  float radius = .1 + .38 * age;
  vec2 rise = turn.y == 0. ? vec2(0., -1.) : vec2(-1., 0.);
  vec2 wind = vec2(.88, -.23) * (age + .17 * sin(sun.a * 2. + phase * 41. - age * 7.));
  gl_Position = project(a.xy + (rise + wind) * age + q * radius, a.z);
  opacity = weather.z * .68 * smoothstep(0., .12, age) * (1. - smoothstep(.18, 1., age));
}`, `${FRAGMENT}
in vec2 q;
flat in float opacity;
void main() {
  float a = opacity * (1. - smoothstep(.1, 1., dot(q, q)));
  color = vec4(mix(vec3(.99, .97, .90), vec3(.58, .62, .78), sky.a) * a, a);
}`]

// What lamps and lit windows throw on the ground, drawn on a small picture of the whole town.
export const GLOW = [`${VERTEX}
out vec2 at;
flat out vec4 rect;
flat out vec4 look;
flat out float inside_;
void main() {
  rect = a;
  // With the last number set the area itself glows too, and not only what is around it.
  inside_ = b.w;
  look = vec4(paint(b.y) * (b.z < 0. ? .85 : .95 * texelFetch(litNow, ivec2(int(b.z), 0), 0).r), b.x);
  at = mix(a.xy - b.x, a.zw + b.x, QUAD[gl_VertexID]);
  gl_Position = vec4((at + PAD) / SPAN * 2. - 1., 0, 1);
}`, `${FRAGMENT}
in vec2 at;
flat in vec4 rect;
flat in vec4 look;
flat in float inside_;
void main() {
  float d = length(max(abs(at - (rect.xy + rect.zw) * .5) - (rect.zw - rect.xy) * .5, 0.)) / look.a;
  color = vec4(look.rgb * pow(max(0., 1. - d), 2.2) * (rect.x < rect.z && inside_ == 0. ? smoothstep(0., .2, d) : 1.), 1);
}`]

// The street lamps themselves: a small post by day, a bright bulb by night.
export const BULB = [`${VERTEX}
out vec2 q;
flat out vec3 base;
void main() {
  q = (QUAD[gl_VertexID] * 2. - 1.) * mix(a.z + lens.w, .42, step(.01, sky.a));
  base = paint(b.x);
  gl_Position = project(a.xy + q, a.w);
}`, `${FRAGMENT}
in vec2 q;
flat in vec3 base;
void main() {
  float r = length(q), post = edge(.055 - r) * smoothstep(.10, .05, lens.w);
  vec3 bulb = base * (edge(max(.055, lens.w * .8) - r) + .30 * pow(max(0., 1. - r / .42), 2.5)) * sky.a;
  color = vec4(vec3(.24, .25, .32) * (sky.rgb + sun.rgb) * post * (1. - sky.a) + bulb, post * (1. - sky.a));
}`]

// People: a dot from high up, and from near by somebody in a coat, walking. `who` holds their
// heading, what they're doing and their looks, a byte each.
export const PEOPLE = [`${LENS}
layout(location = 0) in vec2 spot;
layout(location = 1) in uint who;
out vec2 q;
flat out float wide, near, step_;
flat out vec2 heading;
flat out vec3 coat, skin, hair;
const vec3 DAY[${DOING.length}] = ${colors(DOING.map(d => d.color))}, NIGHT[${DOING.length}] = ${colors(DOING.map(d => d.night))};
const vec3 PARTY[8] = vec3[8](vec3(.84, .22, .22), vec3(.95, .66, .15), vec3(.12, .52, .50), vec3(.22, .36, .72), vec3(.80, .28, .55), vec3(.97, .93, .86), vec3(.44, .29, .62), vec3(.30, .55, .25));
const vec3 SKIN[${SKIN.length}] = ${colors(SKIN)}, HAIR[${HAIR.length}] = ${colors(HAIR)};
void main() {
  bool child = (who >> 31) == 1u;
  int doing = int((who >> 16u) & 7u), looks = int((who >> 24u) & 127u);
  heading = vec2(float(int(who << 24u) >> 24), float(int(who << 16u) >> 24)) / 127.;
  float real = child ? .25 : .34;
  wide = max(real, shadow.z * (child ? .85 : 1.) * lens.w);
  near = smoothstep(8., 12., real / lens.w);
  step_ = sin((spot.x + spot.y) * (child ? 6.5 : 5.));
  vec3 light = sky.rgb + sun.rgb + lamplight(spot) + firelight(spot);
  // At a festival or a market everybody wears a colour of their own.
  if (doing == 7) coat = PARTY[(who >> 19u) & 7u] * mix(vec3(1), min(vec3(1.1), light * mix(1., 1.5, shadow.w)), mix(.45, 1., near));
  else coat = mix(DAY[doing] * mix(1., min(1., light.g), near), NIGHT[doing] * mix(1., .82, near), shadow.w);
  skin = SKIN[looks % ${SKIN.length}] * mix(vec3(1), light, .8);
  hair = HAIR[looks / ${SKIN.length}] * mix(vec3(1), light, .8);
  q = (QUAD[gl_VertexID] * 2. - 1.) * (wide * mix(.5, 1.15, near) + lens.w * 1.5);
  gl_Position = project(spot + q, .12);
}`, `${FRAGMENT}
in vec2 q;
flat in float wide, near, step_;
flat in vec2 heading;
flat in vec3 coat, skin, hair;
float oval(vec2 p, vec2 r) { return edge((1. - length(p / r)) * min(r.x, r.y)); }
void over(inout vec4 under, vec3 c, float alpha) { under = vec4(c * alpha, alpha) + under * (1. - alpha); }
void main() {
  color = vec4(0);
  if (near < 1.) {
    // A thin rim keeps dots apart in a crowd, once there is room for it.
    float r = length(q), rim = smoothstep(4.4, 6., wide / lens.w);
    over(color, mix(vec3(1., .98, .94), vec3(.10, .12, .26), shadow.w), edge(wide * .5 + lens.w * .9 - r) * rim * .85);
    over(color, coat, edge(wide * .5 - r));
    color *= 1. - near;
  }
  if (near > 0.) {
    vec4 body = vec4(0);
    vec2 h = heading, p = vec2(dot(q, vec2(-h.y, h.x)), dot(q, h)) / wide, fall = shadow.xy * .62;
    // Under a low sun it would come loose from them.
    fall *= min(1., .42 / max(length(fall), .001));
    over(body, vec3(.10, .10, .22), oval(vec2(dot(q / wide - fall, vec2(-h.y, h.x)), dot(q / wide - fall, h)) * wide, vec2(.46, .32) * wide) * .30 * min(1., sun.r * 3. + .25));
    for (float s = -1.; s < 2.; s += 2.) {
      over(body, vec3(.16, .15, .22), oval((p - vec2(s * .17, s * step_ * .30)) * wide, vec2(.11, .19) * wide));
      over(body, coat * .86, oval((p - vec2(s * .43, -s * step_ * .22)) * wide, vec2(.11, .17) * wide));
      over(body, skin, oval((p - vec2(s * .43, -s * step_ * .22 + .14)) * wide, vec2(.08) * wide));
    }
    over(body, coat, oval(p * wide, vec2(.45, .25) * wide));
    over(body, skin, oval((p - vec2(0, .07)) * wide, vec2(.22, .24) * wide));
    over(body, hair, oval((p + vec2(0, .02)) * wide, vec2(.235, .235) * wide));
    color = color + body * near;
  }
  if (color.a <= .004) discard;
}`]

// Where the river stands on bridges, and where the lots are that it doesn't get into: how far inside each a spot is, on a picture as large as `field`.
export const DROWNED = [`${VERTEX}
out vec2 at;
flat out vec4 rect;
flat out float lot;
void main() {
  rect = a;
  lot = b.x;
  at = mix(a.xy - 1., a.zw + 1., QUAD[gl_VertexID]);
  gl_Position = vec4((at + PAD) / SPAN * 2. - 1., 0, 1);
}`, `${FRAGMENT}
in vec2 at;
flat in vec4 rect;
flat in float lot;
void main() {
  // The water on a bridge has round ends.
  vec2 half_ = (rect.zw - rect.xy) * .5;
  float r = lot > 0. ? .1 : min(half_.x, half_.y);
  vec2 k = abs(at - (rect.xy + rect.zw) * .5) - half_ + r;
  float inside = r - length(max(k, 0.)) - min(max(k.x, k.y), 0.);
  color = vec4(lot > 0. ? 0. : inside * .5 + .5, lot > 0. ? inside * .5 + .5 : 0., 0, 1);
}`]

// The lights that hang over a fair. `a` is where and which colour, `b` where the next one hangs, or how large it is, and the
// sort: 0 a bulb on a string, 1 the light in the air over the whole park, 2 a lamp that throws a beam to `b`, 3 a light by itself.
export const FAIRY = [`${VERTEX}
out vec2 q;
flat out vec3 base;
flat out vec2 look; // the sort, and how bright
flat out vec2 string;
void main() {
  float on = smoothstep(.02, .45, sky.a);
  vec2 corner = QUAD[gl_VertexID] * 2. - 1., p;
  base = paint(a.w);
  look = vec2(b.w, on);
  string = vec2(1, 0);
  if (b.w == 1.) { q = corner; p = a.xy + corner * b.x; }
  else if (b.w == 2.) {
    // The beam swings slowly from side to side.
    vec2 ray = b.xy - a.xy;
    float swing = .32 * sin(tide.w * .021 + a.w), reach = length(ray);
    ray = mat2(cos(swing), sin(swing), -sin(swing), cos(swing)) * ray / reach;
    q = vec2(corner.y, corner.x * .5 + .5);
    p = a.xy + ray * q.y * reach + vec2(-ray.y, ray.x) * q.x * mix(.07, .62, q.y);
  } else {
    look.y *= .88 + .12 * sin(tide.w * .05 + (a.x + a.y) * 5.);
    if (b.w == 0.) string = normalize(b.xy - a.xy);
    q = corner * mix(.12 + lens.w, b.w == 0. ? .25 : b.x * 5.5, on);
    p = a.xy + q;
    if (b.w == 3.) look.x = 3. + b.x;
  }
  gl_Position = project(p, b.w == 2. ? 0.12 : a.z);
  // The light in the air lies over the roofs as well.
  if (b.w == 1.) gl_Position.z = -gl_Position.w;
}`, `${FRAGMENT}
in vec2 q;
flat in vec3 base;
flat in vec2 look, string;
void main() {
  if (look.x == 1.) { float r = length(q); float k = pow(max(0., 1. - r * r), 2.) * mix(.12, .62, smoothstep(.015, .1, lens.w)) * look.y; color = vec4(base * k, k * .8); return; }
  if (look.x == 2.) { color = vec4(base * (1. - q.y) * smoothstep(1., .0, abs(q.x)) * .26 * look.y, 0); return; }
  float r = length(q), small = look.x < 1. ? .036 : look.x - 3., reach = look.x < 1. ? .25 : small * 5.5;
  float core = edge(max(small, lens.w * .42) - r), halo = pow(max(0., 1. - r / reach), 2.4);
  // The lights cover what is under them a little rather than only add to it: that would turn them all white.
  color = vec4(mix(base, vec3(1., .95, .82), .25 * smoothstep(small, 0., r)) * core + base * base * halo * .5, core * .8) * look.y;
  // By day a string has little flags, which point away from it, and a light by itself is only its glass.
  if (look.y < 1.) {
    vec2 p = vec2(dot(q, string), dot(q, vec2(-string.y, string.x)));
    float flag = look.x < 1. ? min(.085 * (1. - p.y / .17) - abs(p.x), p.y) : small * .6 - r;
    float day = edge(flag) * (1. - look.y);
    color += vec4(base * (sky.rgb + sun.rgb) * day, day);
  }
}`]
// The wire of a string, from each of its lights to the next.
export const WIRE = [`${VERTEX}
out float side;
void main() {
  vec2 q = QUAD[gl_VertexID], along = normalize(b.xy - a.xy + 1e-5);
  float wide = .011 + lens.w * .7;
  side = (q.y * 2. - 1.) * wide;
  // Only a bulb has a next one.
  gl_Position = b.w == 0. ? project(mix(a.xy, b.xy, q.x) + vec2(-along.y, along.x) * side, mix(a.z, b.z, q.x)) : vec4(2, 2, 2, 1);
}`, `${FRAGMENT}
in float side;
void main() {
  float alpha = edge(.011 - abs(side)) * .7 * smoothstep(.075, .03, lens.w);
  color = vec4(vec3(.30, .29, .34) * (sky.rgb + sun.rgb) * alpha, alpha);
}`]

// Fireworks: each is one shell with many sparks that fly apart, slow down and fall. `a` is the tile under it, how high it bursts
// and how wide it opens, `b` how far it has got from 0 to 1, its two colours and a number of its own.
export const SPARK = [`${VERTEX}
out vec2 q;
flat out vec3 tint;
flat out float sort;
void main() {
  int spark = gl_VertexID / 6;
  vec2 corner = QUAD[gl_VertexID % 6];
  float t = (b.x - ${CLIMB.toFixed(2)}) / ${(1 - CLIMB).toFixed(2)}, thin = max(.065, lens.w * 1.4);
  // Down on the page, where the eye wants a spark to fall, whichever way the map is turned.
  vec2 down = normalize(inverse(mat2(turn)) * vec2(0, -1));
  // It opens so high that it never gets too near to the eye.
  float high = min(a.z, .35 / lens.x);
  vec3 one = paint(b.y), two = paint(b.z), head, tail;
  sort = 0.;
  if (t < 0.) {
    // The shell on its way up is a single spark with a tail.
    float up = 1. - pow(1. - b.x / ${CLIMB.toFixed(2)}, 2.), before = max(0., up - .14);
    vec2 from = a.xy + down * 2.6;
    head = vec3(mix(from, a.xy, up), high * up);
    tail = vec3(mix(from, a.xy, before), high * before);
    tint = vec3(1., .82, .5) * (spark == 0 ? .8 * (1. - up * .7) : 0.);
  } else if (spark == 0) {
    // The flash in the middle, which swells and dies away softly.
    sort = 1.;
    q = corner * 2. - 1.;
    tint = mix(one, vec3(1), .25) * smoothstep(0., .07, t) * exp(-t * 5.) * .6;
    gl_Position = project(a.xy + q * a.w * 1.5, high);
    gl_Position.z = 0.;
    return;
  } else {
    float n = float(spark), mine = hash(uvec2(uint(spark), uint(b.w * 64.) + 7u)), z = 1. - 2. * n / ${MANY_SPARKS}.;
    float around = n * 2.39996 + b.w * 9., wide = sqrt(1. - z * z), reach = a.w * (.84 + .16 * mine), late = max(0., t - .08 - .1 * t);
    // Every third spark belongs to a smaller flower inside, in the other colour.
    bool inner = spark % 3 == 0;
    if (inner) reach *= .52;
    vec3 way = vec3(cos(around) * wide, sin(around) * wide, z * .4) * reach;
    vec2 far = 1. - exp(-vec2(t, late) * 3.2), fall = vec2(t * t, late * late) * .85;
    head = vec3(a.xy, high) + way * far.x + vec3(down * fall.x, 0);
    tail = vec3(a.xy, high) + way * far.y + vec3(down * fall.y, 0);
    tint = mix(vec3(1., .95, .85), inner ? two : one, smoothstep(.0, .12, t));
    // At first they are all in one place, and would only be white there.
    tint *= smoothstep(1., .5 + .4 * mine, t) * mix(.35, 1.35, smoothstep(.0, .22, t));
  }
  vec2 along = head.xy - tail.xy;
  float far_ = length(along);
  along = far_ > .001 ? along / far_ : vec2(1, 0);
  q = vec2(corner.x, corner.y * 2. - 1.);
  vec2 p = mix(tail.xy - along * thin, head.xy + along * thin, corner.x) + vec2(-along.y, along.x) * q.y * thin * 1.6;
  gl_Position = project(p, mix(tail.z, head.z, corner.x));
  // Higher than any roof it would be cut off, and nothing can hide it.
  gl_Position.z = 0.;
}`, `${FRAGMENT}
in vec2 q;
flat in vec3 tint;
flat in float sort;
void main() {
  if (sort > .5) { color = vec4(tint * pow(max(0., 1. - length(q)), 2.), 0); return; }
  float across = max(0., 1. - abs(q.y)), k = across * (q.x * q.x * .8 + smoothstep(.6, .9, q.x) * smoothstep(1., .92, q.x) * .7);
  color = vec4(tint * k, min(1., k * max(tint.r, max(tint.g, tint.b))) * .85);
}`]
