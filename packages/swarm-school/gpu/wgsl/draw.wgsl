// Draws the replay straight from the buffer that it was worked out in. Nothing is read back.
struct View {
  // Clip space is (place - middle) * scale, and a line is `thick` pixels wide on a canvas of `size` pixels.
  middle: vec2f, scale: vec2f,
  size: vec2f, thick: f32, thick_champion: f32,
  crowd: vec4f, champion: vec4f, floor: vec4f, ice: vec4f,     // colours, already multiplied by their alpha
  creatures: u32, spare: vec3u,
}
@group(0) @binding(0) var<uniform> shape: Shape;
@group(0) @binding(1) var<uniform> body: Body;
@group(0) @binding(2) var<uniform> view: View;
@group(0) @binding(3) var<storage, read> state: array<vec4f>;
@group(0) @binding(4) var<storage, read> ground: array<vec4f>;

struct Out { @builtin(position) at: vec4f, @location(0) @interpolate(flat) colour: vec4f }
fn seen(place: vec2f) -> vec2f { return (place - view.middle) * view.scale; }

// Six corners to a spring, and every spring of every creature in one run: drawing them as thousands of tiny instances
// is slow on many devices. The last creature goes first, so creatures 1 and 0, both the champion, lie on top.
@vertex fn spring(@builtin(vertex_index) vertex: u32) -> Out {
  let corner = vertex % 6u;
  let i = vertex / 6u;
  let creature = view.creatures - 1u - i / shape.springs;
  let champion = creature < 2u;
  let ends = body.ends[i % shape.springs];
  let home = creature * shape.stride;
  let a = seen(state[home + ends.x].xy) * view.size;
  let b = seen(state[home + ends.y].xy) * view.size;
  let along = (b - a) / max(length(b - a), 1e-3);
  let wide = select(view.thick, view.thick_champion, champion);
  // Two triangles, corner by corner: which side of the line, and which end of it.
  let side = select(-1f, 1f, corner == 1u || corner == 2u || corner == 4u);
  let end = select(a - along * wide * 0.5, b + along * wide * 0.5, corner == 2u || corner >= 4u);
  let place = end + vec2f(-along.y, along.x) * side * wide;
  return Out(vec4f(place / view.size, 0f, 1f), select(view.crowd, view.champion, champion));
}

// Six corners to a cell of the floor, filled from its surface to the bottom of the canvas. The first and the last reach the edges.
@vertex fn surface(@builtin(vertex_index) vertex: u32) -> Out {
  let corner = vertex % 6u;
  let cell = vertex / 6u;
  let right = corner == 2u || corner >= 4u;
  let top = corner == 1u || corner == 2u || corner == 4u;
  let height = ground[cell].x + select(0f, ground[cell].y, right);
  let x = FLOOR_START + (f32(cell) + select(0f, 1f, right)) / CELLS_A_UNIT;
  var place = seen(vec2f(x, height));
  if (!top) { place.y = -1f; }
  if (cell == 0u && !right) { place.x = min(place.x, -1f); }
  if (cell == FLOOR_CELLS - 1u && right) { place.x = max(place.x, 1f); }
  let slides = ground[FLOOR_CELLS + (cell >> 2u)][cell & 3u] > 0.5f;
  return Out(vec4f(place, 0f, 1f), select(view.floor, view.ice, slides));
}

@fragment fn paint(in: Out) -> @location(0) vec4f { return in.colour; }
