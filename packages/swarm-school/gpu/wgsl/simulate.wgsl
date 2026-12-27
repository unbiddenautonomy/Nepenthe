@compute @workgroup_size(WORKGROUP) fn simulate(@builtin(global_invocation_id) id: vec3u) {
  let creature = id.x;
  if (creature >= shape.n) { return; }
  let home = creature * shape.stride;
  let slack = home + shape.points;
  for (var p = 0u; p < shape.points; p++) { let four = state[home + p]; place[p] = four.xy; speed[p] = four.zw; }
  for (var m = 0u; m < shape.muscles; m++) { pulled[m] = state[slack + (m >> 2u)][m & 3u]; }

  for (var i = 0u; i < call.steps; i++) {
    let step = call.first + i;
    if (step % TICK == 0u) { think(creature * shape.size, step); }
    for (var m = 0u; m < shape.muscles; m++) { pulled[m] = pulled[m] + ANSWER * (signal[m] - pulled[m]); }
    for (var p = 0u; p < shape.points; p++) { change[p] = vec2f(0f); }
    for (var s = 0u; s < shape.springs; s++) {
      let ends = body.ends[s];
      var target_length = body.pull[s].x;
      if (ends.z != NO_MUSCLE) { target_length = target_length + body.pull[s].y * pulled[ends.z]; }
      let apart = place[ends.x] - place[ends.y];
      let long = sqrt(apart.x * apart.x + apart.y * apart.y) + SOFTENING;
      let push = (PUSH * (long - target_length)) / long * apart;
      change[ends.x] = change[ends.x] - push;
      change[ends.y] = change[ends.y] + push;
    }
    for (var p = 0u; p < shape.points; p++) {
      var v = DRAG * speed[p] + change[p];
      v.y = v.y - FALL;
      v = clamp(v, vec2f(-TOP_SPEED), vec2f(TOP_SPEED));
      // Contact is tested where the point would land, so that a pressed foot is held still and does not creep.
      var next = place[p] + DT * v;
      var spot = spot_of(next.x);
      var cell = ground[spot.cell];
      if (next.y < cell.x + cell.y * spot.into) {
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
  }

  var sum = 0f;
  for (var p = 0u; p < shape.points; p++) { state[home + p] = vec4f(place[p], speed[p]); sum = sum + place[p].x; }
  for (var m = 0u; m < shape.muscles; m = m + 4u) { state[slack + (m >> 2u)] = vec4f(pulled[m], pulled[m + 1u], pulled[m + 2u], pulled[m + 3u]); }
  scores[creature] = (sum / f32(shape.points) - shape.start_x) / shape.long;
}
