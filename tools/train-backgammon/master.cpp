/**
 * Teaches the second strongest backgammon player. The strongest comes from seer.cpp. This one learns as the younger ones
 * do in train.ts, from self-play alone, but it has more hidden units, plays millions of games, and takes smaller steps
 * as it goes. That would take TypeScript most of a day, so it is in C++.
 *
 *   g++ -O3 -march=native -ffast-math -o master master.cpp
 *   ./master practise ../../packages/board-core/nets/practice-2000000.bin 160 2000000 2     the one that ships, about 20 minutes
 *   ./master practise out.bin <hidden units> <games> <seed>
 *   ./master match a.bin b.bin <games>
 *
 * The file it writes is the one that net.ts reads.
 */
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>
#include "rules.h"

/** The network, with the inputs of net.ts. */
struct Net {
  static constexpr int INPUTS = 197;
  int units;
  std::vector<float> in, out, h, base, slope;
  float bias = 0;
  int at[80], n = 0;
  float x[80];

  explicit Net(int units) : units(units), in(INPUTS * units), out(units), h(units), base(units), slope(units) {}

  void shuffle(Dice &d) {
    for (float &w : in) w = (d.fraction() - 0.5) * 0.2;
    for (float &w : out) w = (d.fraction() - 0.5) * 0.2;
    bias = (d.fraction() - 0.5) * 0.2;
  }
  /** The chance that the side to move wins. */
  float value(const Count *b, int side) {
    read(b, side);
    std::fill(h.begin(), h.end(), 0.f);
    for (int k = 0; k < n; k++) add(h.data(), at[k], x[k]);
    return finish();
  }
  /** Plays of one roll differ in a few places, so each is judged by its difference from the board before. */
  void from(const Count *b, int side) {
    read(b, side);
    std::fill(base.begin(), base.end(), 0.f);
    for (int k = 0; k < n; k++) add(base.data(), at[k], x[k]);
  }
  float near(const Count *before, const Count *after, int side) {
    memcpy(h.data(), base.data(), units * sizeof(float));
    for (int s = 0; s < 2; s++) {
      const int o = s * 98, places = (s ? 1 - side : side) * 25;
      int seen = 0;
      for (int i = 0; i < 25; i++) {
        const int c = before[places + i], d = after[places + i];
        if (c == d) continue;
        seen += c - d;
        if (i == BAR) { add(h.data(), o + 96, (d - c) * 0.5f); continue; }
        for (int k = 0; k < 3; k++) if (const int e = (d > k) - (c > k)) add(h.data(), o + i * 4 + k, e);
        if (const int e = std::max(0, d - 3) - std::max(0, c - 3)) add(h.data(), o + i * 4 + 3, e * 0.5f);
      }
      if (seen) add(h.data(), o + 97, seen / 15.f);
    }
    return finish();
  }
  /** Nudges the guess for one position towards a better one. */
  void teach(const Count *b, int side, float target, float rate) {
    const float y = value(b, side), d = rate * (target - y) * y * (1 - y);
    float *__restrict g = slope.data(), *__restrict o = out.data(), *__restrict q = h.data();
    for (int j = 0; j < units; j++) { g[j] = d * o[j] * q[j] * (1 - q[j]); o[j] += d * q[j]; }
    bias += d;
    for (int k = 0; k < n; k++) {
      float *__restrict row = &in[at[k] * units];
      const float v = x[k];
      for (int j = 0; j < units; j++) row[j] += g[j] * v;
    }
  }

  /** The weights as 16-bit whole numbers, then the two scales they were stored at. */
  void save(const std::string &file) const {
    float a = 0, b = std::fabs(bias);
    for (float w : in) a = std::max(a, std::fabs(w));
    for (float w : out) b = std::max(b, std::fabs(w));
    const uint32_t scales[2] = {(uint32_t)std::floor(32767 / a), (uint32_t)std::floor(32767 / b)};
    std::vector<int16_t> all;
    for (float w : in) all.push_back((int16_t)std::lrint((double)w * scales[0]));
    for (float w : out) all.push_back((int16_t)std::lrint((double)w * scales[1]));
    all.push_back((int16_t)std::lrint((double)bias * scales[1]));
    FILE *f = fopen(file.c_str(), "wb");
    if (!f) { perror(file.c_str()); exit(1); }
    fwrite(all.data(), 2, all.size(), f); fwrite(scales, 4, 2, f);
    fclose(f);
  }
  static Net load(const char *file) {
    FILE *f = fopen(file, "rb");
    if (!f) { perror(file); exit(1); }
    fseek(f, 0, SEEK_END);
    const int size = (ftell(f) - 8) / 2;
    rewind(f);
    std::vector<int16_t> all(size);
    uint32_t scales[2];
    if (fread(all.data(), 2, size, f) != (size_t)size || fread(scales, 4, 2, f) != 2) { fprintf(stderr, "%s is cut short\n", file); exit(1); }
    fclose(f);
    Net net((size - 1) / (INPUTS + 1));
    const int split = INPUTS * net.units;
    for (int i = 0; i < split; i++) net.in[i] = all[i] / (double)scales[0];
    for (int j = 0; j < net.units; j++) net.out[j] = all[split + j] / (double)scales[1];
    net.bias = all[size - 1] / (double)scales[1];
    return net;
  }

private:
  void read(const Count *b, int side) {
    n = 0;
    const auto put = [&](int input, float amount) { at[n] = input; x[n++] = amount; };
    for (int s = 0; s < 2; s++) {
      const int o = s * 98;
      const Count *m = b + (s ? 25 - side * 25 : side * 25);
      int on = 0;
      for (int i = 0; i < BAR; i++) {
        const int c = m[i];
        on += c;
        for (int k = 0; k < 3; k++) if (c > k) put(o + i * 4 + k, 1);
        if (c > 3) put(o + i * 4 + 3, (c - 3) * 0.5f);
      }
      on += m[BAR];
      if (m[BAR]) put(o + 96, m[BAR] * 0.5f);
      if (on < 15) put(o + 97, (15 - on) / 15.f);
    }
    put(196, 1);
  }
  void add(float *__restrict to, int input, float amount) {
    const float *__restrict row = &in[input * units];
    for (int j = 0; j < units; j++) to[j] += amount * row[j];
  }
  /** e to the v, written so that the compiler can do sixteen at a time. */
  static float exp(float v) {
    v = v < -20 ? -20 : v > 20 ? 20 : v;
    const float z = v * 1.44269504f, whole = std::floor(z), r = (z - whole) * 0.69314718f;
    const float p = 1 + r * (1 + r * (.5f + r * (.16666667f + r * (.04166667f + r * (.0083333f + r * .00138889f)))));
    const int32_t bits = ((int32_t)whole + 127) << 23;
    float power;
    memcpy(&power, &bits, 4);
    return p * power;
  }
  float finish() {
    float *__restrict q = h.data(), sum = bias;
    const float *__restrict o = out.data();
    for (int j = 0; j < units; j++) { const float y = 1 / (1 + exp(-q[j])); q[j] = y; sum += y * o[j]; }
    return 1 / (1 + exp(-sum));
  }
};

/** The best play for a roll, and the chance it leaves the other side. A play that wins at once leaves none. */
struct Choice { int play; float theirs; };
Choice choose(Net &net, Plays &plays, const Count *b, int side, int x, int y) {
  const int n = plays.list(b, side, x, y);
  if (left(b, side) <= 4) for (int i = 0; i < n; i++) if (!left(plays.boards[i], side)) return {i, 0};
  net.from(b, side ^ 1);
  Choice best{0, 2};
  for (int i = 0; i < n; i++) {
    const float v = net.near(b, plays.boards[i], side ^ 1);
    if (v < best.theirs) best = {i, v};
  }
  return best;
}
Plays plays;

/** How often the first player wins. Each pair of games has the same dice, once from either side. */
double match(Net &a, Net &b, int games, uint64_t seed) {
  int wins = 0;
  for (int game = 0; game < games; game++) {
    Dice dice{seed * 1000003 + (uint64_t)(game >> 1) * 7919};
    Count board[BOARD];
    setUp(board);
    for (int side = 0;; side ^= 1) {
      const int x = dice.roll(), y = dice.roll();
      const bool first = side == (game & 1);
      const Choice c = choose(first ? a : b, plays, board, side, x, y);
      memcpy(board, plays.boards[c.play], BOARD);
      if (!left(board, side)) { wins += first; break; }
    }
  }
  return (double)wins / games;
}
/** One game against itself. After each turn the guess for the position before moves towards the guess for the one after. */
void play(Net &net, Dice &dice, int side, float rate) {
  Count b[BOARD], next[BOARD];
  setUp(b);
  for (;; side ^= 1) {
    const int x = dice.roll(), y = dice.roll();
    const Choice c = choose(net, plays, b, side, x, y);
    memcpy(next, plays.boards[c.play], BOARD);
    const bool won = !left(next, side);
    net.teach(b, side, won ? 1 : 1 - net.value(next, side ^ 1), rate);
    if (won) { net.teach(next, side ^ 1, 0, rate); return; }
    memcpy(b, next, BOARD);
  }
}

/** The steps get smaller as it goes, from a tenth to a hundredth. */
void practise(const std::string &file, int units, long games, uint64_t seed) {
  Dice dice{seed * 123457};
  Net net(units);
  net.shuffle(dice);
  for (long game = 1; game <= games; game++) {
    play(net, dice, game & 1, 0.1f * std::pow(0.1f, (float)game / games));
    if (game % (games / 20) == 0) { net.save(file); printf("%s: %ld games\n", file.c_str(), game); fflush(stdout); }
  }
}

int main(int count, char **word) {
  const std::string job = count > 1 ? word[1] : "";
  if (job == "practise" && count == 6) practise(word[2], atoi(word[3]), atol(word[4]), atol(word[5]));
  else if (job == "match" && count == 5) { Net a = Net::load(word[2]), b = Net::load(word[3]); printf("%.4f\n", match(a, b, atoi(word[4]), 77)); }
  else { fprintf(stderr, "The two ways to run this are at the top of master.cpp.\n"); return 1; }
}
