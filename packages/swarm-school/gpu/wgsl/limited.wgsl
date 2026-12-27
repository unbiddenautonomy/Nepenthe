// The same steps for a creature whose run can end: when it falls, or when it lands too hard. It may weigh more, be
// shoved, grow weak when its energy is spent, and live in another air and with other joints. This is a program of its own
// so that a free creature does not pay for any of it.
struct Limits {
  fall: f32,       // what gravity adds to a downward speed in one step
  hard: f32,       // the square of the speed at which a landing is too hard
  top: f32,        // the highest point at rest
  air: f32,        // what the air leaves of a speed after a step
  store: f32,      // the work that a full store of energy pays for
  back: f32,       // what comes back in a step
  weak: f32,       // what is left when the muscles begin to grow weak, or 0 if energy has no end
  feet: u32,       // one bit for each point that may touch the floor
  at: vec4u,       // the step of each shove, which everybody gets
  push: vec4f,     // and its speed
}
@group(0) @binding(7) var<uniform> limits: Limits;
var<private> before: array<f32, MOST_SPRINGS>;    // how far each muscle had got in the step before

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
  var gone = marks.w;
  var over = marks.z > 0f;

  for (var i = 0u; i < call.steps; i++) {
    let step = call.first + i;
    if (step % TICK == 0u) {
      if (over) {
        // A creature whose run is over lets go of every muscle, and drops where it is.
        for (var m = 0u; m < shape.muscles; m++) { signal[m] = 0f; }
      } else {
        for (var k = 0u; k < SHOVES; k++) {
          if (limits.at[k] == step) { shove(limits.push[k]); }
        }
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
        // A fall, or a landing: what counts is the speed that the point arrives with, and a pressed foot has none.
        if (((limits.feet >> p) & 1u) == 0u || (speed[p].y < 0f && speed[p].y * speed[p].y > limits.hard)) { broken = true; }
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
  scores[creature] = select(score(), marks.y, over);
}

// It tips the top more than the bottom.
fn shove(by: f32) { for (var p = 0u; p < shape.points; p++) { speed[p].x = speed[p].x + by * (0.5f + place[p].y / limits.top); } }

fn score() -> f32 {
  var sum = 0f;
  for (var p = 0u; p < shape.points; p++) { sum = sum + place[p].x; }
  return (sum / f32(shape.points) - shape.start_x) / shape.long;
}
