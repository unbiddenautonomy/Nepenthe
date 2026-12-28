// The twin, four creatures at a time. It is written in C for WebAssembly, whose vectors do the very sums that
// core/sim.ts and core/learners.ts do, in the same order, so both give the same bits. tests/lanes.test.ts holds it to
// that. `npm run lanes` compiles it. The names in capitals come from core/spec.ts, in front of this text.
// Eight or sixteen at a time are slower: their brains do not fit into the part of the memory that is nearest.
#include <stdint.h>
#define W 4
#define MOST_SENSES (MOST_INPUTS - METRONOME)
#define MOST_NUMBERS (HIDDEN * MOST_INPUTS + HIDDEN + MOST_SPRINGS * HIDDEN + MOST_SPRINGS + 2 * MOST_SENSES)
#define FAR 1e9f
#define OUT(name) __attribute__((export_name(#name))) name

typedef float V __attribute__((vector_size(4 * W)));
typedef int32_t I __attribute__((vector_size(4 * W)));
typedef uint32_t U __attribute__((vector_size(4 * W)));
typedef float loose __attribute__((vector_size(4 * W), aligned(4)));
static inline V all(float a) { return (V){ a, a, a, a }; }
static inline V pick(I which, V yes, V no) { return (V)((which & (I)yes) | (~which & (I)no)); }
static inline V root(V a) { return __builtin_elementwise_sqrt(a); }
static inline int any(I which) { return __builtin_reduce_or(which) != 0; }
static inline V clamp(V a, V most) { return pick(a > most, most, pick(a < -most, -most, a)); }
void *memset(void *to, int byte, unsigned long n) { char *c = to; while (n--) *c++ = byte; return to; }
void *memcpy(void *to, const void *from, unsigned long n) { char *c = to; const char *f = from; while (n--) *c++ = *f++; return to; }
static inline uint32_t pcg_of(uint32_t value) { uint32_t state = value * PCG_MULTIPLY + PCG_ADD, word = ((state >> ((state >> 28) + 4)) ^ state) * PCG_MIX; return (word >> 22) ^ word; }
static inline U pcg(U value) { U state = value * PCG_MULTIPLY + PCG_ADD, word = ((state >> ((state >> 28) + 4)) ^ state) * PCG_MIX; return (word >> 22) ^ word; }

static inline V squash(V value) {
  V x = clamp(value, all(TANH_LIMIT)), q = x * x;
  V top = all(1) + q * (all(TANH_TOP_1) + q * (all(TANH_TOP_2) + q * (all(TANH_TOP_3) + q * all(TANH_TOP_4))));
  V under = all(1) + q * (all(TANH_UNDER_1) + q * (all(TANH_UNDER_2) + q * (all(TANH_UNDER_3) + q * all(TANH_UNDER_4))));
  return (x * top) / under;
}

// One body in one world, as twin/lanes.ts writes it: whole numbers first, then the others.
static int points, springs, muscles, inputs, size, weights, layered, limited, hungry, level, shoves, eats, next, sees, way, own;
static int a[MOST_SPRINGS], b[MOST_SPRINGS], muscle[MOST_SPRINGS], strung[MOST_SPRINGS], foot[MOST_POINTS], shove_at[SHOVES];
static float length, start_x, top, fall, air, answer, store, back, weak, meal, begun;
static float rest[MOST_SPRINGS], reach[MOST_SPRINGS], rub[MOST_SPRINGS], push[SHOVES], beat[BEAT * METRONOME];
// Each cell of the floor: its height, its rise to the next one and its normal. The same for what hangs over it.
typedef float Q __attribute__((vector_size(16), may_alias));
static Q floors[FLOOR_CELLS], hangs[FLOOR_CELLS]; static float slide[FLOOR_CELLS];
static float front[FLOOR_CELLS], ups[FLOOR_CELLS], low[FLOOR_CELLS]; static int loosely[FLOOR_CELLS];
static int wholes[20 + 4 * MOST_SPRINGS + MOST_POINTS + SHOVES];
static float reals[16 + 3 * MOST_SPRINGS + SHOVES + BEAT * METRONOME + 13 * FLOOR_CELLS];
extern char __heap_base;
char *OUT(heap)(void) { return &__heap_base; }
int *OUT(whole)(void) { return wholes; }
float *OUT(real)(void) { return reals; }

// Above the first height nothing of the floor can be touched, and below the second nothing that hangs over it. Between two cells both are straight lines.
static float highest, lowest;
void OUT(live)(void) {
  const int *i = wholes; const float *f = reals;
  points = *i++; springs = *i++; muscles = *i++; inputs = *i++; size = *i++; weights = *i++; layered = *i++; limited = *i++; hungry = *i++; level = *i++; shoves = *i++; eats = *i++; next = *i++; sees = *i++; way = *i++; own = *i++;
  for (int s = 0; s < springs; s++) { a[s] = *i++; b[s] = *i++; muscle[s] = *i++; if (muscle[s] >= 0) strung[muscle[s]] = s; }
  for (int p = 0; p < points; p++) foot[p] = *i++;
  for (int k = 0; k < shoves; k++) shove_at[k] = *i++;
  length = *f++; start_x = *f++; top = *f++; fall = *f++; air = *f++; answer = *f++; store = *f++; back = *f++; weak = *f++; meal = *f++; begun = *f++;
  for (int s = 0; s < springs; s++) { rest[s] = *f++; reach[s] = *f++; rub[s] = *f++; }
  for (int k = 0; k < shoves; k++) push[k] = *f++;
  for (int k = 0; k < BEAT * METRONOME; k++) beat[k] = *f++;
  for (int c = 0; c < FLOOR_CELLS; c++) { for (int k = 0; k < 4; k++) floors[c][k] = *f++; slide[c] = *f++;
    if (way) { for (int k = 0; k < 4; k++) hangs[c][k] = *f++; loosely[c] = *f++ > 0 ? -1 : 0; front[c] = *f++; ups[c] = *f++; low[c] = *f++; }
  }
  highest = -FAR; lowest = FAR;
  for (int c = 0; c < FLOOR_CELLS; c++) { if (floors[c][0] > highest) highest = floors[c][0]; if (way && hangs[c][0] < lowest) lowest = hangs[c][0]; }
  // Before the first cell and beyond the last the line goes on, so there it has to be level.
  highest = floors[0][1] == 0 && floors[FLOOR_CELLS - 1][1] == 0 ? highest + 0.001f : FAR; lowest = way && hangs[0][1] == 0 && hangs[FLOOR_CELLS - 1][1] == 0 ? lowest - 0.001f : -FAR;
}

static inline I cell_of(V along) { V cell = __builtin_elementwise_floor(along); return __builtin_convertvector(pick(cell < all(0), all(0), pick(cell > all(LAST_CELL), all(LAST_CELL), cell)), I); }
// What is under or over four places: how high it is there, and its normal.
typedef struct { V high, x, y; I cell; } Spot;
static inline Spot spot_of(const Q *of, V x) {
  V along = (x - all(FLOOR_START)) * all(CELLS_A_UNIT), h, r; Spot at; at.cell = cell_of(along);
  // Four cells of four numbers each are turned into four numbers of four cells each.
  for (int l = 0; l < W; l += 4) {
    const Q a = of[at.cell[l]], b = of[at.cell[l + 1]], c = of[at.cell[l + 2]], d = of[at.cell[l + 3]], ab = __builtin_shufflevector(a, b, 0, 4, 1, 5), cd = __builtin_shufflevector(c, d, 0, 4, 1, 5), AB = __builtin_shufflevector(a, b, 2, 6, 3, 7), CD = __builtin_shufflevector(c, d, 2, 6, 3, 7);
    ((Q *)&h)[l / 4] = __builtin_shufflevector(ab, cd, 0, 1, 4, 5); ((Q *)&r)[l / 4] = __builtin_shufflevector(ab, cd, 2, 3, 6, 7); ((Q *)&at.x)[l / 4] = __builtin_shufflevector(AB, CD, 0, 1, 4, 5); ((Q *)&at.y)[l / 4] = __builtin_shufflevector(AB, CD, 2, 3, 6, 7);
  }
  at.high = h + r * (along - __builtin_convertvector(at.cell, V)); return at;
}
// On a level floor every cell is the first one.
static inline Spot floor_at(V x) { return level ? (Spot){ all(floors[0][0]), all(floors[0][2]), all(floors[0][3]), { 0 } } : spot_of(floors, x); }
static __attribute__((noinline)) Spot beam_at(V x) { return spot_of(hangs, x); }
static inline V slide_at(I cell) { V is; if (level) return all(slide[0]); for (int l = 0; l < W; l++) is[l] = slide[cell[l]]; return is; }
// Where any point may touch: on a hurdle and under a bar.
static __attribute__((noinline, minsize)) I loose_at(V x) { I c = cell_of((x - all(FLOOR_START)) * all(CELLS_A_UNIT)), is; for (int l = 0; l < W; l++) is[l] = loosely[c[l]]; return is; }

static V mind[MOST_NUMBERS];
/* One layer: rows of weights at `from`, then a bias for each. Four rows go side by side. */
static inline void layer(const V *w, int rows, int columns, const V *in, V *out) {
  const V *bias = w + rows * columns; int r = 0;
  for (; r + 4 <= rows; r += 4) {
    const V *p = w + r * columns, *q = p + columns, *s = q + columns, *t = s + columns; V e = bias[r], f = bias[r + 1], g = bias[r + 2], h = bias[r + 3];
    for (int c = 0; c < columns; c++) { e += p[c] * in[c]; f += q[c] * in[c]; g += s[c] * in[c]; h += t[c] * in[c]; }
    out[r] = squash(e); out[r + 1] = squash(f); out[r + 2] = squash(g); out[r + 3] = squash(h);
  }
  for (; r < rows; r++) { V e = bias[r]; for (int c = 0; c < columns; c++) e += w[r * columns + c] * in[c]; out[r] = squash(e); }
}

typedef float lane[W];
/* Follows eat() in core/sim.ts, one creature after another. `m` is what each one keeps, in the order of MEAL there. */
static __attribute__((noinline, minsize)) void eat(lane *m, float *gone, const float *cx, const uint32_t *key, const int *over, lane *in) {
  for (int l = 0; l < W; l++) {
    if (over[l]) continue;
    float side = m[1][l], clock = m[2][l] + 1, left = gone[l], x = cx[l]; const float count = m[3][l];
    if (count == 0) left = begun;
    if (left > store) left = store;
    const float empty = left / store; m[6][l] += empty * empty; m[7][l] += 1;
    if (side != 0) {
      const float away = __builtin_fabsf(m[0][l] - x) / length; m[5][l] += m[4][l] - away; m[4][l] = away;
      if (away < FOOD_REACH) { left -= meal; if (left < 0) left = 0; m[side > 0 ? 9 : 10][l] += 1; side = clock = 0; }
      else if (clock >= FOOD_STAYS) { side = 0; clock = next; }
    }
    if (side == 0 && (count == 0 || clock >= next)) {
      const uint32_t dice = pcg_of(key[l] + (uint32_t)count); side = dice & 1 ? -1 : 1; clock = 0; m[3][l] = count + 1; if (side < 0) m[8][l] += 1;
      m[0][l] = x + side * (length * (FOOD_NEAREST + FOOD_WITHIN * ((float)(dice >> 8) / 16777216.f))); m[4][l] = __builtin_fabsf(m[0][l] - x) / length;
    }
    const float to = (m[0][l] - x) / length;
    m[1][l] = side; m[2][l] = clock; gone[l] = left; in[0][l] = 1 - 2 * (left / store); in[1][l] = side == 0 || eats > 1 ? 0 : to > 1 ? 1 : to < -1 ? -1 : to;
  }
}

/* Follows look() there: what each creature sees of the next thing in its way. */
static __attribute__((noinline, minsize)) void look(V cx, V *in) {
  const V none = all(0); if (!way) { in[0] = in[1] = in[2] = none; return; }
  I c = cell_of(((cx - all(EYES_BACK * length)) - all(FLOOR_START)) * all(CELLS_A_UNIT)); V begins, up, down;
  for (int l = 0; l < W; l++) { begins[l] = front[c[l]]; up[l] = ups[c[l]]; down[l] = low[c[l]]; }
  V far = (begins - cx) / all(EYES_FAR * length); I seen = far < all(1);
  in[0] = pick(seen, all(EYES_LOUD) * (all(1) - pick(far < all(-1), all(-1), far)), none); in[1] = pick(seen, up, none); in[2] = pick(seen, down, none);
}

/* Follows runnerFor() for the creatures from `first` on, `count` of them and at most four. `phase` is how many ticks each one's metronome is ahead, and `keys` says where its food falls. With `brief`, a group whose runs are all over is left where it is. */
static void group(const float *brains, float *states, float *felt, const int *phase, const uint32_t *keys, int first, int count, int from, int steps, int brief) {
  const int slack = 4 * points, larder = 4 * (points + (muscles + 3) / 4), marks = larder + (eats ? MEAL_ALL : 0), stride = marks + 4, senses = inputs - METRONOME;
  const V none = all(0), half = all(0.5f), DTs = all(DT), one = all(1), long_ = all(length), stored = all(store), weakly = all(weak);
  V x[MOST_POINTS], y[MOST_POINTS], vx[MOST_POINTS], vy[MOST_POINTS], dx[MOST_POINTS], dy[MOST_POINTS], in[MOST_INPUTS], hidden[HIDDEN], signal[MOST_SPRINGS], pulled[MOST_SPRINGS], target[MOST_SPRINGS], was[MOST_SPRINGS], meals[MEAL_ALL]; uint32_t key[W];
  V work = none, gone = none, score = none; I over = { 0 };
  // An empty lane follows the group's first creature, and nothing of it is kept.
  for (int l = 0; l < W; l++) {
    const int i = first + (l < count ? l : 0); const float *s = states + i * stride, *w = brains + (long)i * size;
    for (int p = 0; p < points; p++) { x[p][l] = s[4 * p]; y[p][l] = s[4 * p + 1]; vx[p][l] = s[4 * p + 2]; vy[p][l] = s[4 * p + 3]; }
    for (int m = 0; m < muscles; m++) pulled[m][l] = s[slack + m];
    work[l] = s[marks]; score[l] = s[marks + 1]; over[l] = s[marks + 2] > 0 ? -1 : 0; gone[l] = s[marks + 3];
    if (eats) for (int k = 0; k < MEAL_ALL; k++) meals[k][l] = s[larder + k];
    key[l] = keys[i];
    for (int j = 0; j < size; j++) mind[j][l] = w[j];
  }
  for (int s = 0; s < springs; s++) target[s] = was[s] = all(rest[s]);
  for (int step = from; step < from + steps; step++) {
    if (brief && __builtin_reduce_and(over)) break;
    for (int k = 0; k < shoves; k++) if (shove_at[k] == step) for (int p = 0; p < points; p++) vx[p] = pick(over, vx[p], vx[p] + all(push[k]) * (half + y[p] / all(top)));
    if (step % TICK == 0) {
      V cx = none, cy = none;
      for (int p = 0; p < points; p++) { cx += x[p]; cy += y[p]; }
      cx /= all(points); cy /= all(points);
      for (int l = 0; l < W; l++) { const float *now = beat + ((step / TICK + phase[first + (l < count ? l : 0)]) % BEAT) * METRONOME; for (int k = 0; k < METRONOME; k++) in[k][l] = now[k]; }
      for (int p = 0, k = METRONOME; p < points; p++, k += 4) { in[k] = (x[p] - cx) / long_; in[k + 1] = (y[p] - cy) / long_; in[k + 2] = vx[p] * all(FEEL); in[k + 3] = vy[p] * all(FEEL); }
      if (eats) eat((lane *)meals, (float *)&gone, (float *)&cx, key, (int *)&over, (lane *)(in + inputs - own));
      if (sees) look(cx, in + inputs - EYES);
      const int champion = first == 0 && !over[0];
      for (int k = 0; k < senses; k++) { V off = in[METRONOME + k] - mind[weights + k]; if (champion) { const float d = off[0]; felt[2 * k] += d; felt[2 * k + 1] += d * d; } in[METRONOME + k] = off * mind[weights + senses + k]; }
      if (champion) felt[2 * senses] += 1;
      if (layered) { layer(mind, HIDDEN, inputs, in, hidden); layer(mind + HIDDEN * inputs + HIDDEN, muscles, HIDDEN, hidden, signal); } else layer(mind, muscles, inputs, in, signal);
      V left = one;
      if (hungry) { V rest_ = stored - gone, part = rest_ / weakly; left = pick(rest_ < weakly, pick(part > none, part, none), one); }
      for (int m = 0; m < muscles; m++) signal[m] = pick(over, none, signal[m]) * left;
    }
    for (int m = 0; m < muscles; m++) {
      const int s = strung[m]; V now = pulled[m] + all(answer) * (signal[m] - pulled[m]);
      if (limited) was[s] = all(rest[s]) + all(reach[s]) * pulled[m];
      pulled[m] = now; target[s] = all(rest[s]) + all(reach[s]) * now;
    }
    for (int p = 0; p < points; p++) dx[p] = dy[p] = none;
    if (hungry) { gone -= all(back); gone = pick(gone < none, none, gone); }
    for (int s = 0; s < springs; s++) {
      const int p = a[s], q = b[s]; V ex = x[p] - x[q], ey = y[p] - y[q], apart = root(ex * ex + ey * ey) + all(SOFTENING);
      if (limited && muscle[s] >= 0) {
        V given = (all(STIFFNESS) * (was[s] - target[s])) * (apart - (was[s] + target[s]) * half); I counts = (given > none) & ~over;
        work = pick(counts, work + given, work); if (hungry) gone = pick(counts, gone + given, gone);
      }
      V hold = all(PUSH) * (apart - target[s]);
      if (rub[s] != 0) hold += (all(rub[s]) * ((vx[p] - vx[q]) * ex + (vy[p] - vy[q]) * ey)) / apart;
      V force = hold / apart, ix = force * ex, iy = force * ey;
      dx[p] -= ix; dy[p] -= iy; dx[q] += ix; dy[q] += iy;
    }
    I broken = { 0 };
    for (int p = 0; p < points; p++) {
      V u = clamp(all(air) * vx[p] + dx[p], all(TOP_SPEED)), v = clamp((all(air) * vy[p] + dy[p]) - all(fall), all(TOP_SPEED)), nx = x[p] + DTs * u, ny = y[p] + DTs * v;
      if (any(ny < all(highest))) {
        Spot at = floor_at(nx); I hit = ny < at.high;
        if (any(hit)) {
          if (!foot[p]) broken |= way ? hit & ~loose_at(nx) : hit;
          I into = hit & ((u * at.x + v * at.y) < none); V along = (u * at.y - v * at.x) * slide_at(at.cell);
          u = pick(into, along * at.y, u); v = pick(into, -along * at.x, v);
          nx = pick(into, x[p] + DTs * u, nx); ny = pick(into, y[p] + DTs * v, ny); at = floor_at(nx);
          V under = at.high - ny, out = under * at.y; I sunk = hit & (under > none);
          nx = pick(sunk, nx + out * at.x, nx); ny = pick(sunk, ny + out * at.y, ny);
        }
      }
      if (way && any(ny > all(lowest))) {
        Spot bar = beam_at(nx); I knock = ny > bar.high;
        if (any(knock)) {
          I into = knock & ((u * bar.x + v * bar.y) > none); V along = (u * bar.y - v * bar.x) * all(BAR_KEEPS);
          u = pick(into, along * bar.y, u); v = pick(into, -along * bar.x, v);
          nx = pick(into, x[p] + DTs * u, nx); ny = pick(into, y[p] + DTs * v, ny); bar = beam_at(nx);
          V above = ny - bar.high, out = above * bar.y; I sunk = knock & (above > none);
          nx = pick(sunk, nx - out * bar.x, nx); ny = pick(sunk, ny - out * bar.y, ny);
        }
      }
      x[p] = nx; y[p] = ny; vx[p] = u; vy[p] = v;
    }
    broken &= ~over;
    if (limited && any(broken)) {
      V sum = none; for (int p = 0; p < points; p++) sum += x[p];
      score = pick(broken, (sum / all(points) - all(start_x)) / long_, score); over |= broken;
      for (int m = 0; m < muscles; m++) signal[m] = pick(broken, none, signal[m]);
    }
  }
  for (int l = 0; l < count; l++) {
    float *s = states + (first + l) * stride;
    for (int p = 0; p < points; p++) { s[4 * p] = x[p][l]; s[4 * p + 1] = y[p][l]; s[4 * p + 2] = vx[p][l]; s[4 * p + 3] = vy[p][l]; }
    for (int m = 0; m < muscles; m++) s[slack + m] = pulled[m][l];
    if (eats) for (int k = 0; k < MEAL_ALL; k++) s[larder + k] = meals[k][l];
    s[marks] = work[l]; s[marks + 1] = score[l]; s[marks + 2] = over[l] ? 1 : 0; s[marks + 3] = gone[l];
  }
}
void OUT(walk)(const float *brains, float *states, float *felt, const int *phase, const uint32_t *keys, int n, int from, int steps, int brief) { for (int i = 0; i < n; i += W) group(brains, states, felt, phase, keys, i, n - i < W ? n - i : W, from, steps, brief); }

static inline V cosine_of_turn(V u) {
  V half = u - all(0.5f), z = pick(half < all(0), -half, half) - all(0.25f), q = z * z;
  return z * (all(SINE_1) + q * (all(SINE_3) + q * (all(SINE_5) + q * (all(SINE_7) + q * (all(SINE_9) + q * all(SINE_11))))));
}
/* n is below 2^24, so a float holds it whole and its bits say where the first one stands. */
static inline V log_of_part(U n) {
  U bits = (U)__builtin_convertvector((I)n, V); V m = (V)((bits & 0x7fffff) | 0x3f800000), e = __builtin_convertvector((I)(bits >> 23) - 127 - 24, V); I far = m > all(ROOT2);
  m = pick(far, m * all(0.5f), m); e = pick(far, e + all(1), e);
  V s = (m - all(1)) / (m + all(1)), q = s * s;
  return e * all(LN2) + s * (all(LOG_1) + q * (all(LOG_3) + q * (all(LOG_5) + q * (all(LOG_7) + q * all(LOG_9)))));
}
/* Follows perturbPair(): the two brains of one pair, which hold the middle brain already. */
void OUT(perturb)(const float *middle, float *plus, float *minus, uint32_t key, float spread, int fresh) {
  const U count = { 0, 1, 2, 3 };
  for (int j = 0; j < weights; j += W) {
    U k = pcg(key + (uint32_t)j + count), n = ((pcg(k) >> 9) << 1) | 1, turn = ((pcg(k ^ SECOND) >> 9) << 1) | 1;
    V nudge = all(spread) * (root(all(-2) * log_of_part(n)) * cosine_of_turn(__builtin_convertvector((I)turn, V) / all(16777216)));
    for (int l = 0; l < W && j + l < weights; l++) { const float from = fresh ? 0 : middle[j + l]; plus[j + l] = from + nudge[l]; minus[j + l] = from - nudge[l]; }
  }
}
