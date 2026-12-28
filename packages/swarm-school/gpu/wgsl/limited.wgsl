// The same steps for a creature whose run can end when it falls. It may weigh more, be shoved, grow weak when its energy
// is spent, live in another air and with other joints, and have to eat. This is a program of its own so that a free
// creature does not pay for any of it.
struct Limits {
  fall: f32,       // what gravity adds to a downward speed in one step
  top: f32,        // the highest point at rest
  air: f32,        // what the air leaves of a speed after a step
  store: f32,      // the work that a full store of energy pays for
  back: f32,       // what comes back in a step
  weak: f32,       // what is left when the muscles begin to grow weak, or 0 if energy has no end
  feet: u32,       // one bit for each point that may touch the floor
  eats: u32,       // 0 for a creature that does not eat, 1 for a run in life and 2 for one in practice
  at: array<vec4u, SHOVES / 4u>,      // the step of each shove, which everybody gets
  push: array<vec4f, SHOVES / 4u>,    // and its speed
  key: u32,        // where the food falls
  next: f32,       // the ticks from a meal to the next piece
  meal: f32,       // the work that a piece pays for
  begun: f32,      // what is gone from the store at the start
}
@group(0) @binding(8) var<uniform> limits: Limits;
var<private> before: array<f32, MOST_SPRINGS>;    // how far each muscle had got in the step before
var<private> gone: f32;                            // how much of the store of energy is spent
var<private> meals: array<vec4f, 3>;               // what a creature that eats keeps, in the order of MEAL in core/sim.ts

@compute @workgroup_size(WORKGROUP) fn limited(@builtin(global_invocation_id) id: vec3u) {
  let creature = id.x;
  if (creature >= shape.n) { return; }
  let home = creature * shape.stride;
  let slack = home + shape.points;
  let last = home + shape.stride - 1u;
  for (var p = 0u; p < shape.points; p++) { let four = state[home + p]; place[p] = four.xy; speed[p] = four.zw; }
  for (var m = 0u; m < shape.muscles; m++) { pulled[m] = state[slack + (m >> 2u)][m & 3u]; }
  var marks = state[last];
  var work = marks.x;
  gone = marks.w;
  var over = marks.z > 0f;
  if (limits.eats > 0u) { for (var k = 0u; k < 3u; k++) { meals[k] = state[last - 3u + k]; } }

  for (var i = 0u; i < call.steps; i++) {
    let step = call.first + i;
    if (step % TICK == 0u) {
      if (over) {
        // A creature whose run is over lets go of every muscle, and drops where it is.
        for (var m = 0u; m < shape.muscles; m++) { signal[m] = 0f; }
      } else {
        for (var k = 0u; k < SHOVES; k++) {
          if (limits.at[k >> 2u][k & 3u] == step) { shove(limits.push[k >> 2u][k & 3u]); }
        }
        if (limits.eats > 0u) { eat(); }
        think(creature * shape.size, step);
      }
      if (limits.weak > 0f && limits.store - gone < limits.weak) {
        let left = max((limits.store - gone) / limits.weak, 0f);
        for (var m = 0u; m < shape.muscles; m++) { signal[m] = signal[m] * left; }
      }
    }
    for (var m = 0u; m < shape.muscles; m++) { before[m] = pulled[m]; pulled[m] = pulled[m] + ANSWER * (signal[m] - pulled[m]); }
    for (var p = 0u; p < shape.points; p++) { change[p] = vec2f(0f); }
    if (limits.weak > 0f) { gone = max(gone - limits.back, 0f); }
    for (var s = 0u; s < shape.springs; s++) {
      let ends = body.ends[s];
      let apart = place[ends.x] - place[ends.y];
      let long = sqrt(apart.x * apart.x + apart.y * apart.y) + SOFTENING;
      var target_length = body.pull[s].x;
      if (ends.z != NO_MUSCLE) {
        let was = body.pull[s].x + body.pull[s].y * before[ends.z];
        target_length = target_length + body.pull[s].y * pulled[ends.z];
        // The muscle's target moved while its spring had this length. What that gave is added up, and what it took back is not refunded.
        let given = (STIFFNESS * (was - target_length)) * (long - (was + target_length) * 0.5f);
        if (given > 0f && !over) { work = work + given; if (limits.weak > 0f) { gone = gone + given; } }
      }
      let part = speed[ends.x] - speed[ends.y];
      let push = (PUSH * (long - target_length) + (body.pull[s].z * (part.x * apart.x + part.y * apart.y)) / long) / long * apart;
      change[ends.x] = change[ends.x] - push;
      change[ends.y] = change[ends.y] + push;
    }
    var broken = false;
    for (var p = 0u; p < shape.points; p++) {
      var v = limits.air * speed[p] + change[p];
      v.y = v.y - limits.fall;
      v = clamp(v, vec2f(-TOP_SPEED), vec2f(TOP_SPEED));
      // Contact is tested where the point would land, so that a pressed foot is held still and does not creep.
      var next = place[p] + DT * v;
      var spot = spot_of(next.x);
      var cell = ground[spot.cell];
      if (next.y < cell.x + cell.y * spot.into) {
        // A fall is a point on the floor that is no foot.
        if (((limits.feet >> p) & 1u) == 0u) { broken = true; }
        let into = v.x * cell.z + v.y * cell.w;
        if (into < 0f) {
          let along = (v.x * cell.w - v.y * cell.z) * slide_of(spot.cell);
          v = vec2f(along * cell.w, -along * cell.z);
          next = place[p] + DT * v;
          spot = spot_of(next.x);
          cell = ground[spot.cell];
        }
        // Still under the ground after the move: out along the cell's normal to the surface.
        let under = (cell.x + cell.y * spot.into) - next.y;
        if (under > 0f) { next = next + (under * cell.w) * cell.zw; }
      }
      place[p] = next;
      speed[p] = v;
    }
    if (!over && broken) {
      over = true;
      marks.y = score();
      for (var m = 0u; m < shape.muscles; m++) { signal[m] = 0f; }
    }
  }

  for (var p = 0u; p < shape.points; p++) { state[home + p] = vec4f(place[p], speed[p]); }
  for (var m = 0u; m < shape.muscles; m = m + 4u) { state[slack + (m >> 2u)] = vec4f(pulled[m], pulled[m + 1u], pulled[m + 2u], pulled[m + 3u]); }
  state[last] = vec4f(work, marks.y, f32(over), gone);
  let far = select(score(), marks.y, over);
  scores[creature] = far;
  if (limits.eats > 0u) {
    for (var k = 0u; k < 3u; k++) { state[last - 3u + k] = meals[k]; }
    // In practice a run is worth the way toward food and the pieces. In life it is the distance less the hunger, and one that fell went hungry from then on.
    let ticks = f32((call.first + call.steps) / TICK);
    scores[creature] = select(far - HUNGER * (meals[1].z + (ticks - meals[1].w)), meals[1].y + PIECE * (meals[2].y + meals[2].z), limits.eats == 2u);
  }
}

// Follows eat() in core/sim.ts: a creature grows hungry, takes the piece of food that it has come near enough to, and the
// next one falls. The two senses that this gives stand behind those that think() fills in.
fn eat() {
  var x = 0f;
  for (var p = 0u; p < shape.points; p++) { x = x + place[p].x; }
  x = x / f32(shape.points);
  var side = meals[0].y;
  var clock = meals[0].z + 1f;
  let count = meals[0].w;
  if (count == 0f) { gone = limits.begun; }
  gone = min(gone, limits.store);
  let empty = gone / limits.store;
  meals[1].z = meals[1].z + empty * empty;
  meals[1].w = meals[1].w + 1f;
  if (side != 0f) {
    let away = abs(meals[0].x - x) / shape.long;
    meals[1].y = meals[1].y + (meals[1].x - away);
    meals[1].x = away;
    if (away < FOOD_REACH) {
      gone = max(gone - limits.meal, 0f);
      if (side > 0f) { meals[2].y = meals[2].y + 1f; } else { meals[2].z = meals[2].z + 1f; }
      side = 0f; clock = 0f;
    } else if (clock >= FOOD_STAYS) { side = 0f; clock = limits.next; }
  }
  if (side == 0f && (count == 0f || clock >= limits.next)) {
    let dice = pcg(limits.key + u32(count));
    side = select(1f, -1f, (dice & 1u) == 1u);
    clock = 0f;
    meals[0].w = count + 1f;
    if (side < 0f) { meals[2].x = meals[2].x + 1f; }
    meals[0].x = x + side * (shape.long * (FOOD_NEAREST + FOOD_WITHIN * (f32(dice >> 8u) / 16777216f)));
    meals[1].x = abs(meals[0].x - x) / shape.long;
  }
  meals[0].y = side;
  meals[0].z = clock;
  // How full it is, and where the food lies, held between one body length behind and one ahead.
  input[shape.inputs - 2u] = 1f - 2f * (gone / limits.store);
  input[shape.inputs - 1u] = select(clamp((meals[0].x - x) / shape.long, -1f, 1f), 0f, side == 0f);
}

// It tips the top more than the bottom.
fn shove(by: f32) { for (var p = 0u; p < shape.points; p++) { speed[p].x = speed[p].x + by * (0.5f + place[p].y / limits.top); } }

fn score() -> f32 {
  var sum = 0f;
  for (var p = 0u; p < shape.points; p++) { sum = sum + place[p].x; }
  return (sum / f32(shape.points) - shape.start_x) / shape.long;
}
