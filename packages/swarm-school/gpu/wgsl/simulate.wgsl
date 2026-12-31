// Runs many steps of the world in one call: one thread for each creature. Follows runnerFor() in core/sim.ts, in the
// same order. The idea of keeping a creature in a thread's own memory for many steps is from Gunaydin's
// "Single-kernel fusion for sequential fitness evaluation" (2026).
struct Call { first: u32, steps: u32, spare: vec2u }
struct Life {
  fall: f32,       // what gravity adds to a downward speed in one step
  top: f32,        // the highest point at rest
  air: f32,        // what the air leaves of a speed after a step
  store: f32,      // the work that a full store of energy pays for
  back: f32,       // what comes back in a step
  weak: f32,       // what is left when the muscles begin to grow weak, or 0 if energy has no end
  // What a tick adds up with: Rates in core/pay.ts.
  pace: f32, keeps: f32, adds: f32, often: f32, force: f32, load: f32, energy: f32, effort: f32, landing: f32, shake: f32, haste: f32, scuff: f32, bears: f32,
  feet: u32,       // one bit for each point that may touch the floor
  way: u32,        // 1 on a course with hurdles and bars, whose rows then stand behind the floor's
  frail: u32,      // 1 for a body that can break
  beats: u32,      // ticks to a beat
  shoves: u32,     // how many shoves there are
  at: array<vec4u, SHOVES / 4u>,      // the step of each shove, which everybody gets
  push: array<vec4f, SHOVES / 4u>,    // and its speed
}
@group(0) @binding(0) var<uniform> shape: Shape;
@group(0) @binding(1) var<uniform> body: Body;
@group(0) @binding(2) var<uniform> call: Call;
@group(0) @binding(3) var<uniform> life: Life;
@group(0) @binding(4) var<storage, read> ground: array<vec4f>;      // for each cell: height, rise, and its normal. Then 1 - grip, in fours
@group(0) @binding(5) var<storage, read> brains: array<f32>;
@group(0) @binding(6) var<storage, read_write> state: array<vec4f>;
@group(0) @binding(7) var<storage, read_write> tallies: array<vec4f>;    // what each creature came to, in the order of TALLY in core/pay.ts
@group(0) @binding(8) var<storage, read_write> felt: array<vec2f>;       // what the champion feels, added up: a row for each sense, and one for the ticks

var<private> place: array<vec2f, MOST_POINTS>;
var<private> speed: array<vec2f, MOST_POINTS>;
var<private> change: array<vec2f, MOST_POINTS>;
var<private> load: array<f32, MOST_POINTS>;       // how hard the floor pushed each point since the last tick
var<private> raw: array<f32, MOST_INPUTS>;        // what the near side feels, before any scale
var<private> input: array<f32, MOST_INPUTS>;
var<private> hidden: array<f32, HIDDEN>;
var<private> said: array<f32, MOST_SPRINGS>;
var<private> signal: array<f32, MOST_SPRINGS>;    // what the brain asks of each muscle
var<private> pulled: array<f32, MOST_SPRINGS>;    // how far each muscle has got
var<private> before: array<f32, MOST_SPRINGS>;    // the same at the last tick
var<private> was: array<f32, MOST_SPRINGS>;       // and in the step before

// Where a place is along the floor: the cell, and how far into it.
struct Spot { cell: u32, into: f32 }
fn spot_of(x: f32) -> Spot {
  let along = (x - FLOOR_START) * CELLS_A_UNIT;
  let cell = clamp(floor(along), 0f, LAST_CELL);
  return Spot(u32(cell), along - cell);
}
fn slide_of(cell: u32) -> f32 { return ground[FLOOR_CELLS + (cell >> 2u)][cell & 3u]; }

// The middle of the body, where every point counts for what it weighs.
fn centre() -> vec2f {
  var sum = vec2f(0f);
  for (var p = 0u; p < shape.points; p++) { sum = sum + body.weighs[p].x * place[p]; }
  return sum / f32(shape.points);
}
fn score() -> f32 { return (centre().x - shape.start_x) / shape.long; }

// Follows look() there: what a creature sees of the next thing in its way, and nothing at all until it is near.
fn look(x: f32) {
  let first = shape.inputs - METRONOME - EYES;
  raw[first] = 0f; raw[first + 1u] = 0f; raw[first + 2u] = 0f;
  if (life.way == 0u) { return; }
  let next = ground[EYE_ROWS + spot_of(x - EYES_BACK * shape.long).cell];
  let far = (next.x - x) / (EYES_FAR * shape.long);
  if (far < 1f) { raw[first] = EYES_LOUD * (1f - max(far, -1f)); raw[first + 1u] = next.y; raw[first + 2u] = next.z; }
}

// One half of the brain: the near one, or the far one, which feels the two sides changed over and lives half a beat later.
fn half_of(at: u32, beat: vec2f, far: u32) {
  input[0] = beat.x; input[1] = beat.y;
  // Every sense goes on the brain's own scale. Only the first creature adds up what it feels, and it is the champion.
  let senses = shape.inputs - METRONOME;
  let middles = at + shape.weights;
  for (var k = 0u; k < senses; k++) {
    let off = raw[select(k, body.mirror[k >> 2u][k & 3u], far == 1u)] - brains[middles + k];
    if (at == 0u) { felt[k] = felt[k] + vec2f(off, off * off); }
    input[METRONOME + k] = off * brains[middles + senses + k];
  }
  if (at == 0u) { felt[senses].x = felt[senses].x + 1f; }
  if (shape.layered == 1u) {
    let bias = at + HIDDEN * shape.inputs;
    for (var h = 0u; h < HIDDEN; h++) {
      var sum = brains[bias + h];
      let row = at + h * shape.inputs;
      for (var k = 0u; k < shape.inputs; k++) { sum = sum + brains[row + k] * input[k]; }
      hidden[h] = squash(sum);
    }
    let second = bias + HIDDEN;
    let last = second + shape.voices * HIDDEN;
    for (var v = 0u; v < shape.voices; v++) {
      var sum = brains[last + v];
      let row = second + v * HIDDEN;
      for (var h = 0u; h < HIDDEN; h++) { sum = sum + brains[row + h] * hidden[h]; }
      said[v] = squash(sum);
    }
  } else {
    let bias = at + shape.voices * shape.inputs;
    for (var v = 0u; v < shape.voices; v++) {
      var sum = brains[bias + v];
      let row = at + v * shape.inputs;
      for (var k = 0u; k < shape.inputs; k++) { sum = sum + brains[row + k] * input[k]; }
      said[v] = squash(sum);
    }
  }
  for (var m = 0u; m < shape.muscles; m++) { let speaks = body.speaks[m]; if (speaks.y == far) { signal[m] = said[speaks.x]; } }
}
fn think(at: u32, tick: u32, touch: u32) {
  let middle = centre();
  if (shape.sees == 1u) { look(middle.x); }
  for (var p = 0u; p < shape.points; p++) {
    let k = p * 4u;
    let offset = (place[p] - middle) / shape.long;
    let motion = speed[p] * FEEL;
    raw[k] = offset.x; raw[k + 1u] = offset.y; raw[k + 2u] = motion.x; raw[k + 3u] = motion.y;
  }
  for (var f = 0u; f < shape.feet; f++) { raw[4u * shape.points + f] = f32((touch >> body.stands[f].x) & 1u); }
  let beat = body.beat[tick % life.beats];
  half_of(at, beat.xy, 0u);
  if (shape.paired == 1u) { half_of(at, beat.zw, 1u); }
}

@compute @workgroup_size(WORKGROUP) fn simulate(@builtin(global_invocation_id) id: vec3u) {
  let creature = id.x;
  if (creature >= shape.n) { return; }
  let home = creature * shape.stride;
  let slack = home + shape.points;
  let marks = home + shape.stride - 3u;
  for (var p = 0u; p < shape.points; p++) { let four = state[home + p]; place[p] = four.xy; speed[p] = four.zw; }
  for (var m = 0u; m < shape.muscles; m++) { pulled[m] = state[slack + (m >> 2u)][m & 3u]; }
  // The marks, in the order of MARK there.
  let one = state[marks]; let two = state[marks + 1u]; let three = state[marks + 2u];
  var work = one.x; var far = one.y; var over = one.z > 0f; var gone = one.w;
  var slow = two.x; var last = two.y; var paid = two.z; var cost = two.w;
  var alive = three.x; var touch = u32(three.y); var on_floor = u32(three.z);
  var spent = 0f; var tense = 0f; var scuffed = 0f;

  for (var i = 0u; i < call.steps; i++) {
    let step = call.first + i;
    if (step % TICK == 0u) {
      if (over) {
        // A creature whose run is over lets go of every muscle, and drops where it is.
        for (var m = 0u; m < shape.muscles; m++) { signal[m] = 0f; }
      } else {
        for (var k = 0u; k < life.shoves; k++) {
          // It tips the top more than the bottom.
          if (life.at[k >> 2u][k & 3u] == step) { let by = life.push[k >> 2u][k & 3u]; for (var p = 0u; p < shape.points; p++) { speed[p].x = speed[p].x + by * (0.5f + place[p].y / life.top); } }
        }
        think(creature * shape.size, step / TICK + u32(three.w), touch);
      }
      if (life.weak > 0f && life.store - gone < life.weak) {
        let left = max((life.store - gone) / life.weak, 0f);
        for (var m = 0u; m < shape.muscles; m++) { signal[m] = signal[m] * left; }
      }
      for (var m = 0u; m < shape.muscles; m++) { before[m] = pulled[m]; }
      for (var p = 0u; p < shape.points; p++) { load[p] = 0f; }
      touch = 0u; spent = 0f; tense = 0f; scuffed = 0f;
    }
    for (var m = 0u; m < shape.muscles; m++) { was[m] = pulled[m]; pulled[m] = pulled[m] + ANSWER * (signal[m] - pulled[m]); }
    for (var p = 0u; p < shape.points; p++) { change[p] = vec2f(0f); }
    if (life.weak > 0f) { gone = max(gone - life.back, 0f); }
    for (var s = 0u; s < shape.springs; s++) {
      let ends = body.ends[s];
      let pull = body.pull[s];
      let apart = place[ends.x] - place[ends.y];
      let long = sqrt(apart.x * apart.x + apart.y * apart.y) + SOFTENING;
      var pulls = 0f;
      if (ends.z == NO_MUSCLE) { pulls = pull.w * (long - pull.x); } else {
        let old = pull.x + pull.y * was[ends.z];
        let now = pull.x + pull.y * pulled[ends.z];
        pulls = pull.w * (long - now);
        if (!over) {
          // The muscle's target moved while its spring had this length. What that gave is added up, and what it took back is not refunded.
          let given = (pull.w * (old - now)) * (long - (old + now) * 0.5f);
          if (given > 0f) { spent = spent + given; if (life.weak > 0f) { gone = gone + given; } }
          let hard = pulls * life.force;
          tense = tense + hard * hard;
        }
        // Where its joint goes no further it stops like a bone.
        let most = pull.x * LONGEST; let least = pull.x * SHORTEST;
        if (long > most) { pulls = pulls + BONE * (long - most); } else if (long < least) { pulls = pulls + BONE * (long - least); }
      }
      let part = speed[ends.x] - speed[ends.y];
      let push = (DT * pulls + (pull.z * (part.x * apart.x + part.y * apart.y)) / long) / long * apart;
      change[ends.x] = change[ends.x] - push;
      change[ends.y] = change[ends.y] + push;
    }
    var broken = false;
    var down = 0u;
    for (var p = 0u; p < shape.points; p++) {
      let weighs = body.weighs[p];
      var v = life.air * speed[p] + change[p] * weighs.y;
      v.y = v.y - life.fall;
      v = clamp(v, vec2f(-TOP_SPEED), vec2f(TOP_SPEED));
      // Contact is tested where the point would land, so that a pressed foot is held still and does not creep.
      var next = place[p] + DT * v;
      var spot = spot_of(next.x);
      var cell = ground[spot.cell];
      if (next.y < cell.x + cell.y * spot.into) {
        // A fall is a point on the floor that is no foot.
        if (((life.feet >> p) & 1u) == 0u && (life.way == 0u || ground[EYE_ROWS + spot.cell].w == 0f)) { broken = true; }
        down = down | (1u << p);
        let into = v.x * cell.z + v.y * cell.w;
        if (into < 0f) {
          load[p] = load[p] - weighs.x * into;
          // A foot that comes down fast is a stumble, and one that is down already is not.
          if (((on_floor >> p) & 1u) == 0u && !over) { scuffed = scuffed + (0.5f * weighs.x) * (v.x * v.x + v.y * v.y); }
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
      if (life.way == 1u) {
        // The underside of a bar is the floor's rule upside down, and it never ends a run.
        spot = spot_of(next.x);
        var bar = ground[BAR_ROWS + spot.cell];
        if (next.y > bar.x + bar.y * spot.into) {
          let into = v.x * bar.z + v.y * bar.w;
          if (into > 0f) {
            let along = (v.x * bar.w - v.y * bar.z) * BAR_KEEPS;
            v = vec2f(along * bar.w, -along * bar.z);
            next = place[p] + DT * v;
            spot = spot_of(next.x);
            bar = ground[BAR_ROWS + spot.cell];
          }
          let above = next.y - (bar.x + bar.y * spot.into);
          if (above > 0f) { next = next - (above * bar.w) * bar.zw; }
        }
      }
      place[p] = next;
      speed[p] = v;
    }
    on_floor = down;
    touch = touch | down;
    let ends = step % TICK == TICK - 1u;
    var stops = broken && !over;
    if (ends && life.frail == 1u && !over && !stops) {
      // A triangle of bones that has turned inside out is a broken body.
      for (var t = 0u; t < shape.triangles; t++) {
        let corner = body.corners[t];
        let q = place[corner.y] - place[corner.x];
        let r = place[corner.z] - place[corner.x];
        if ((q.x * r.y - q.y * r.x) * f32(corner.w) < 0f) { stops = true; break; }
      }
    }
    if (stops) {
      over = true;
      far = score();
      for (var m = 0u; m < shape.muscles; m++) { signal[m] = 0f; }
    }
    if (ends && !over) {
      let now = centre().x;
      slow = slow * life.keeps + ((now - last) * life.often) * life.adds;
      last = now; work = work + spent; alive = alive + 1f;
      var pressed = 0f; var hurt = 0f; var quick = 0f;
      for (var p = 0u; p < shape.points; p++) { let by = load[p] * life.load; pressed = pressed + by; hurt = hurt + max(by - life.bears, 0f); }
      for (var m = 0u; m < shape.muscles; m++) { let by = pulled[m] - before[m]; quick = quick + by * by; }
      paid = paid + min(slow * life.pace, 1f);
      let rocks = pressed - 1f;
      cost = cost + ((((life.energy * spent + life.effort * tense) + life.landing * hurt) + life.shake * (rocks * rocks)) + life.haste * quick + life.scuff * scuffed);
    }
  }

  for (var p = 0u; p < shape.points; p++) { state[home + p] = vec4f(place[p], speed[p]); }
  for (var m = 0u; m < shape.muscles; m = m + 4u) { state[slack + (m >> 2u)] = vec4f(pulled[m], pulled[m + 1u], pulled[m + 2u], pulled[m + 3u]); }
  state[marks] = vec4f(work, far, f32(over), gone);
  state[marks + 1u] = vec4f(slow, last, paid, cost);
  state[marks + 2u] = vec4f(alive, f32(touch), f32(on_floor), three.w);
  tallies[creature] = vec4f(select(score(), far, over), paid, cost, alive);
}
