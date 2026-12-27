/**
 * The rules of backgammon for the training programs, as in packages/board-core/src/backgammon.ts.
 * A board is 25 counts for each side; place 24 is the bar.
 */
#pragma once
#include <algorithm>
#include <cstdint>
#include <cstring>

using Count = int8_t;
constexpr int BOARD = 50, BAR = 24, MOST = 2048;

struct Dice {
  uint64_t state;
  uint64_t next() {
    state += 0x9E3779B97F4A7C15ull;
    uint64_t z = state;
    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ull;
    z = (z ^ (z >> 27)) * 0x94D049BB133111EBull;
    return z ^ (z >> 31);
  }
  int roll() { return next() % 6 + 1; }
  double fraction() { return (next() >> 11) * (1.0 / 9007199254740992.0); }
};

void setUp(Count *b) {
  memset(b, 0, BOARD);
  for (Count *m : {b, b + 25}) { m[23] = 2; m[12] = 5; m[7] = 3; m[5] = 5; }
}
int left(const Count *b, int side) {
  int n = 0;
  for (int i = 0; i < 25; i++) n += b[side * 25 + i];
  return n;
}
/** Moves one checker: 0 refused, 1 moved, 2 moved and hit. */
int hop(Count *b, int me, int from, int die) {
  Count *m = b + me, *them = b + (25 - me);
  if (!m[from] || (from != BAR && m[BAR])) return 0;
  const int to = from - die;
  if (to < 0) {
    for (int i = 6; i < 25; i++) if (m[i]) return 0;
    if (to < -1) for (int i = from + 1; i < 6; i++) if (m[i]) return 0;
    m[from]--;
    return 1;
  }
  const int facing = them[23 - to];
  if (facing > 1) return 0;
  m[from]--; m[to]++;
  if (!facing) return 1;
  them[23 - to] = 0; them[BAR]++;
  return 2;
}
void unhop(Count *b, int me, int from, int die, int kind) {
  Count *m = b + me, *them = b + (25 - me);
  const int to = from - die;
  m[from]++;
  if (to < 0) return;
  m[to]--;
  if (kind == 2) { them[BAR]--; them[23 - to] = 1; }
}

/** The different boards a roll can lead to. */
struct Plays {
  int n = 0;
  Count boards[MOST][BOARD];

  int list(const Count *start, int side, int x, int y) {
    Count b[BOARD];
    memcpy(b, start, BOARD);
    const int hi = std::max(x, y), lo = std::min(x, y), me = side * 25;
    n = 0;
    if (hi == lo) { std::fill(dice, dice + 4, hi); follow(b, me, 4, 0, BAR, true); }
    else { dice[0] = hi; dice[1] = lo; follow(b, me, 2, 0, BAR, false); dice[0] = lo; dice[1] = hi; follow(b, me, 2, 0, BAR, false); }
    // As many dice as possible must be played, and the larger when only one can be.
    int most = 0, large = 0, kept = 0;
    for (int i = 0; i < n; i++) most = std::max(most, used[i]);
    if (most == 1 && hi != lo) for (int i = 0; i < n; i++) if (used[i] == 1) large = std::max(large, first[i]);
    for (int i = 0; i < n; i++) {
      if (used[i] != most || (large && first[i] != large)) continue;
      bool same = false;
      for (int k = 0; k < kept && !same; k++) same = hash[k] == hash[i] && !memcmp(boards[k], boards[i], BOARD);
      if (same) continue;
      if (kept != i) { memcpy(boards[kept], boards[i], BOARD); hash[kept] = hash[i]; }
      kept++;
    }
    return n = kept;
  }

private:
  int dice[4], used[MOST], first[MOST];
  uint32_t hash[MOST];

  void follow(Count *b, int me, int count, int done, int top, bool pair) {
    bool any = false;
    if (done < count) {
      const int die = dice[done];
      for (int from = pair ? top : BAR; from >= 0; from--) {
        const int kind = hop(b, me, from, die);
        if (!kind) continue;
        any = true;
        follow(b, me, count, done + 1, from, pair);
        unhop(b, me, from, die, kind);
      }
    }
    if (any || n >= MOST) return;
    uint32_t h = 2166136261u;
    for (int i = 0; i < 48; i += 8) { uint64_t v; memcpy(&v, b + i, 8); h = (uint32_t)((h ^ v ^ (v >> 32)) * 0x9E3779B97F4A7C15ull >> 20); }
    memcpy(boards[n], b, BOARD);
    hash[n] = h; used[n] = done; first[n] = dice[0];
    n++;
  }
};
