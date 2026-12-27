/**
 * Teaches the backgammon player that is told what a good player sees: which rolls hit, how strong each block is, how
 * easily a checker gets away. It learns from self-play alone, like the others. Those hints are worth more than practice:
 * after 200,000 games it already plays as well as the player from master.cpp does after 2,000,000.
 *
 *   g++ -std=c++20 -O3 -march=native -fno-math-errno -ffp-contract=fast -pthread -o seer seer.cpp
 *   ./seer practise ../../packages/board-core/nets/practice-5000000.bin 128 5000000 1     the one that ships, about 45 minutes
 *   ./seer practise out.bin <hidden units, a multiple of 64> <games> <seed>
 *   ./seer match a.bin <rolls ahead> b.bin <rolls ahead> <games>     either file may be one from master.cpp
 *
 * Four threads practise on one set of weights without waiting for each other, so two runs with one seed differ a little.
 */
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <thread>
#include <vector>
#include "rules.h"

constexpr int THREADS = 4;

// What the eyes see, exactly as in packages/board-core/src/eyes.ts, which explains each count.
constexpr int RAW = 197, PER_SIDE = 22, SEEN = 2 * PER_SIDE + 1;
uint8_t TRAVEL[4096], LEAP[4096];
uint32_t TURNED[256];

uint32_t turn(uint32_t m) { return TURNED[m & 255] << 16 | TURNED[(m >> 8) & 255] << 8 | TURNED[(m >> 16) & 255]; }
int highest(uint32_t v) { return 31 - __builtin_clz(v); }
int ones(uint32_t v) { return __builtin_popcount(v); }
void fillTables() {
  for (int v = 0; v < 256; v++) for (int k = 0; k < 8; k++) if (v >> k & 1) TURNED[v] |= 128 >> k;
  for (int blocked = 0; blocked < 4096; blocked++) {
    const auto open = [&](int d) { return d > 12 || !(blocked >> (d - 1) & 1); };
    int sum = 0, away = 0;
    for (int a = 1; a <= 6; a++) for (int b = a; b <= 6; b++) {
      int d = 0;
      if (a == b) while (d < 4 * a && open(d + a)) d += a;
      else if (open(a) || open(b)) d = open(a + b) ? a + b : open(b) ? b : a;
      sum += (a == b ? 1 : 2) * d;
      if (d >= 7) away += a == b ? 1 : 2;
    }
    TRAVEL[blocked] = sum / 10; LEAP[blocked] = away;
  }
}
int ahead(uint32_t walls, int p) {
  const uint32_t w = (p >= 12 ? walls >> (p - 12) : walls << (12 - p)) & 4095;
  return TURNED[w & 255] << 4 | TURNED[w >> 8] >> 4;
}
struct Brief { uint32_t any = 0, made = 0, lone = 0; int bar = 0, back = -1, next = -1, pips = 0; };
Brief look(const Count *m) {
  Brief s;
  for (int i = 0; i < 24; i++) { const uint32_t c = m[i]; s.any |= (uint32_t)(c > 0) << i; s.made |= (uint32_t)(c > 1) << i; s.pips += c * (i + 1); }
  s.lone = s.any & ~s.made;
  s.bar = m[BAR]; s.pips += 25 * s.bar;
  if (s.bar) s.any |= 1u << BAR;
  if (s.any) { s.back = highest(s.any); const uint32_t rest = s.any & ~(1u << s.back); if (rest) s.next = highest(rest); }
  return s;
}
void threats(const Brief &from, uint32_t walls, uint32_t targets, int *out) {
  int shots = 0, loss = 0, twice = 0;
  const auto count = [&](uint32_t hit, int weight) { if (!hit) return; shots += weight; loss += weight * (highest(hit) + 1); if (hit & (hit - 1)) twice += weight; };
  if (targets) {
    const uint32_t open = ~walls & 0xFFFFFF, rest = from.any & 0xFFFFFF;
    uint32_t one[7];
    for (int d = 1; d <= 6; d++) one[d] = (from.bar ? 1u << (24 - d) : rest >> d) & open;
    for (int p = 1; p <= 6; p++) {
      const uint32_t first = one[p];
      uint32_t hit = first;
      if (from.bar < 2 && first) for (uint32_t k = 0, at = from.bar ? rest | first : first; k < 3; k++) { at = (at >> p) & open; hit |= at; }
      count(hit & targets, 1);
      for (int q = p + 1; q <= 6; q++) {
        const uint32_t second = one[q];
        hit = first | second;
        if (!from.bar) hit |= (first >> q | second >> p) & open;
        else if (from.bar == 1) hit |= ((first ? (rest | first) >> q : 0) | (second ? (rest | second) >> p : 0)) & open;
        count(hit & targets, 2);
      }
    }
  }
  out[0] = shots; out[1] = loss / 24; out[2] = twice;
}
void study(const Count *m, const Brief &a, const Brief &d, int *out) {
  threats(a, turn(d.made), turn(d.lone), out);
  const uint32_t mine = turn(a.made);
  const int last = ahead(mine, d.back), fresh = ahead(mine, BAR);
  out[3] = TRAVEL[last]; out[4] = LEAP[last]; out[5] = d.next > 0 ? TRAVEL[ahead(mine, d.next)] : 29;
  out[6] = TRAVEL[fresh]; out[7] = LEAP[fresh]; out[8] = 36;
  for (int p = 14; p <= BAR; p++) out[8] = std::min(out[8], (int)LEAP[ahead(mine, p)]);
  const uint32_t wall = mine & ((1u << d.back) - 1);
  int run = 0, most = 0;
  for (uint32_t r = wall; r; r &= r >> 1) run++;
  for (int i = 0; i < 19; i++) most = std::max(most, ones((wall >> i) & 63));
  for (int k = 0; k < 4; k++) out[9 + k] = run >= k + 3 ? 30 : 0;
  out[13] = most * 5;
  const int home = ones(a.made & 63);
  out[14] = home * 5;
  out[15] = d.bar == 0 ? 0 : d.bar == 1 ? home * home : 36 - (6 - home) * (6 - home);
  int behind = m[BAR], spare = 0;
  for (int i = std::max(0, 24 - d.back); i < 24; i++) behind += m[i];
  for (int i = 6; i < 18; i++) spare += m[i] * (i - 5);
  const uint32_t anchors = a.made >> 18;
  out[16] = behind * 2; out[17] = a.pips / 5;
  out[18] = anchors ? 30 : 0; out[19] = anchors ? (6 - __builtin_ctz(anchors)) * 5 : 0;
  out[20] = std::min(spare / 2, 40); out[21] = std::min(ones(a.lone) * 6, 36);
}
void see(const Count *b, int side, int *out) {
  const Count *m = b + side * 25, *t = b + 25 - side * 25;
  const Brief me = look(m), them = look(t);
  if (me.back + them.back >= 23 && me.back >= 0 && them.back >= 0) { study(m, me, them, out); study(t, them, me, out + PER_SIDE); out[2 * PER_SIDE] = 0; return; }
  std::fill(out, out + SEEN, 0);
  out[17] = me.pips / 5; out[PER_SIDE + 17] = them.pips / 5; out[2 * PER_SIDE] = 30;
}

/** Sixteen numbers at a time. */
typedef float Many __attribute__((vector_size(64), aligned(4), may_alias));
typedef int32_t Whole __attribute__((vector_size(64), aligned(4), may_alias));

/** A network's weights, which the threads share. Files are those that net.ts reads. */
struct Weights {
  int units, inputs;
  std::vector<float> in, out;
  float bias = 0;
  Weights(int units, int inputs) : units(units), inputs(inputs), in(inputs * units), out(units) {}

  void shuffle(Dice &d) {
    for (float &w : in) w = (d.fraction() - 0.5) * 0.2;
    for (float &w : out) w = (d.fraction() - 0.5) * 0.2;
    bias = (d.fraction() - 0.5) * 0.2;
  }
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
  /** Rows are widened to a multiple of 64 units. The added ones say nothing. */
  static Weights load(const char *file) {
    FILE *f = fopen(file, "rb");
    if (!f) { perror(file); exit(1); }
    fseek(f, 0, SEEK_END);
    const int size = (ftell(f) - 8) / 2, inputs = (size - 1) % (RAW + 1) ? RAW + SEEN : RAW, units = (size - 1) / (inputs + 1), wide = (units + 63) / 64 * 64;
    rewind(f);
    std::vector<int16_t> all(size);
    uint32_t scales[2];
    if (fread(all.data(), 2, size, f) != (size_t)size || fread(scales, 4, 2, f) != 2) { fprintf(stderr, "%s is cut short\n", file); exit(1); }
    fclose(f);
    Weights w(wide, inputs);
    for (int i = 0; i < inputs; i++) for (int j = 0; j < units; j++) w.in[i * wide + j] = all[i * units + j] / (float)scales[0];
    for (int j = 0; j < units; j++) w.out[j] = all[inputs * units + j] / (float)scales[1];
    w.bias = all[size - 1] / (float)scales[1];
    return w;
  }
};

/** One thinker: shared weights, and working space of its own. */
struct Net {
  Weights &w;
  const int units;
  std::vector<float> h, base, slope;
  const float *rows[RAW + SEEN];
  int at[RAW + SEEN], n = 0;
  float x[RAW + SEEN];
  explicit Net(Weights &w) : w(w), units(w.units), h(units), base(units), slope(units) {}

  /** The chance that the side to move wins. */
  float value(const Count *b, int side) { read(b, side); eyes(b, side); sum(h); return finish(); }
  /** Plays of one roll differ in a few places, so each is judged by its difference from the board before. */
  void from(const Count *b, int side) { read(b, side); sum(base); }
  float near(const Count *before, const Count *after, int side) {
    n = 0;
    for (int s = 0; s < 2; s++) {
      const int o = s * 98, places = (s ? 1 - side : side) * 25;
      int gone = 0;
      for (int i = 0; i < 25; i++) {
        const int c = before[places + i], d = after[places + i];
        if (c == d) continue;
        gone += c - d;
        if (i == BAR) { put(o + 96, (d - c) * 0.5f); continue; }
        for (int k = 0; k < 3; k++) if (const int e = (d > k) - (c > k)) put(o + i * 4 + k, e);
        if (const int e = std::max(0, d - 3) - std::max(0, c - 3)) put(o + i * 4 + 3, e * 0.5f);
      }
      if (gone) put(o + 97, gone / 15.f);
    }
    eyes(after, side);
    memcpy(h.data(), base.data(), units * sizeof(float));
    add(h.data());
    return finish();
  }
  /** Nudges the guess for one position towards a better one. */
  void teach(const Count *b, int side, float target, float rate) {
    const float y = value(b, side), d = rate * (target - y) * y * (1 - y);
    float *__restrict g = slope.data(), *__restrict o = w.out.data(), *__restrict q = h.data();
    for (int j = 0; j < units; j++) { g[j] = d * o[j] * q[j] * (1 - q[j]); o[j] += d * q[j]; }
    w.bias += d;
    for (int k = 0; k < n; k++) { float *__restrict row = &w.in[at[k] * units]; const float v = x[k]; for (int j = 0; j < units; j++) row[j] += g[j] * v; }
  }

private:
  void put(int input, float amount) { at[n] = input; rows[n] = &w.in[input * units]; x[n++] = amount; }
  void read(const Count *b, int side) {
    n = 0;
    for (int s = 0; s < 2; s++) {
      const int o = s * 98;
      const Count *m = b + (s ? 25 - side * 25 : side * 25);
      int on = m[BAR];
      for (int i = 0; i < BAR; i++) {
        const int c = m[i];
        on += c;
        for (int k = 0; k < 3; k++) if (c > k) put(o + i * 4 + k, 1);
        if (c > 3) put(o + i * 4 + 3, (c - 3) * 0.5f);
      }
      if (m[BAR]) put(o + 96, m[BAR] * 0.5f);
      if (on < 15) put(o + 97, (15 - on) / 15.f);
    }
    put(196, 1);
  }
  void eyes(const Count *b, int side) {
    if (w.inputs == RAW) return;
    int seen[SEEN];
    see(b, side, seen);
    for (int k = 0; k < SEEN; k++) if (seen[k]) put(RAW + k, seen[k] / 30.f);
  }
  void sum(std::vector<float> &to) { std::fill(to.begin(), to.end(), 0.f); add(to.data()); }
  void add(float *to) {
    for (int j = 0; j < units; j += 64) {
      Many a = *(Many *)(to + j), b = *(Many *)(to + j + 16), c = *(Many *)(to + j + 32), d = *(Many *)(to + j + 48);
      for (int k = 0; k < n; k++) { const float *r = rows[k] + j, v = x[k]; a += v * *(const Many *)r; b += v * *(const Many *)(r + 16); c += v * *(const Many *)(r + 32); d += v * *(const Many *)(r + 48); }
      *(Many *)(to + j) = a; *(Many *)(to + j + 16) = b; *(Many *)(to + j + 32) = c; *(Many *)(to + j + 48) = d;
    }
  }
  /** Runs the sums through the curve, sixteen at a time, and adds up what the units say. */
  float finish() {
    const Many low = Many{} - 20, high = Many{} + 20, round = Many{} + 12582912.f;
    Many total{};
    for (int j = 0; j < units; j += 16) {
      Many v = -*(Many *)(h.data() + j);
      v = v < low ? low : v; v = v > high ? high : v;
      const Many turns = v * 1.44269504f, whole = (turns + round) - round, r = (turns - whole) * 0.69314718f;
      const Many p = 1 + r * (1 + r * (.5f + r * (.16666667f + r * (.04166667f + r * (.0083333f + r * .00138889f)))));
      const Whole bits = (__builtin_convertvector(whole, Whole) + 127) << 23;
      const Many y = 1 / (1 + p * (Many)bits);
      *(Many *)(h.data() + j) = y;
      total += y * *(const Many *)(w.out.data() + j);
    }
    float all = w.bias;
    for (int j = 0; j < 16; j++) all += total[j];
    return 1 / (1 + std::exp(-all));
  }
};

/** The best play for a roll, and the chance it leaves the other side. A play that wins at once leaves none. */
struct Choice { int play; float theirs; };
Choice choose(Net &net, Plays &plays, const Count *b, int side, int x, int y) {
  const int n = plays.list(b, side, x, y);
  if (left(b, side) <= 4) for (int i = 0; i < n; i++) if (!left(plays.boards[i], side)) return {i, 0};
  net.from(b, side ^ 1);
  Choice best{0, 2};
  for (int i = 0; i < n; i++) { const float v = net.near(b, plays.boards[i], side ^ 1); if (v < best.theirs) best = {i, v}; }
  return best;
}
/** The chance before the dice are thrown, as beforeRoll in net.ts. */
float beforeRoll(Net &net, Plays *plays, const Count *b, int side, int more) {
  float sum = 0;
  for (int p = 1; p <= 6; p++) for (int q = p; q <= 6; q++) {
    const Choice c = choose(net, *plays, b, side, p, q);
    float v = 1 - c.theirs;
    if (more && c.theirs) { Count next[BOARD]; memcpy(next, plays->boards[c.play], BOARD); v = 1 - beforeRoll(net, plays + 1, next, side ^ 1, more - 1); }
    sum += v * (p == q ? 1 : 2);
  }
  return sum / 36;
}
/** The play that ponder in net.ts settles on. */
int ponder(Net &net, Plays *plays, const Count *b, int side, int x, int y, int rolls) {
  const Choice first = choose(net, *plays, b, side, x, y);
  const int n = plays->n;
  if (!rolls || n == 1 || !first.theirs) return first.play;
  std::vector<std::pair<float, int>> list;
  net.from(b, side ^ 1);
  for (int i = 0; i < n; i++) list.push_back({net.near(b, plays->boards[i], side ^ 1), i});
  std::sort(list.begin(), list.end());
  for (int more = 0; more < rolls; more++) {
    const float within = more ? 0.03f : 1;
    size_t close = 0;
    while (close < list.size() && close < (more ? 3 : 6) && list[close].first - list[0].first <= within) close++;
    if (more && close == 1) break;
    for (size_t i = 0; i < close; i++) list[i].first = beforeRoll(net, plays + 1, plays->boards[list[i].second], side ^ 1, more);
    std::sort(list.begin(), list.begin() + close);
    list.resize(close);
  }
  return list[0].second;
}

/** How often the first player wins the games that fall to one thread. Each pair of games has the same dice, once from either side. */
int match(Net &a, int aheadA, Net &b, int aheadB, int games, int thread) {
  std::vector<Plays> plays(3);
  int wins = 0;
  for (int game = 0; game < games; game++) {
    if (game / 2 % THREADS != thread) continue;
    Dice dice{77 * 1000003 + (uint64_t)(game >> 1) * 7919};
    Count board[BOARD];
    setUp(board);
    for (int side = 0;; side ^= 1) {
      const int x = dice.roll(), y = dice.roll();
      const bool first = side == (game & 1);
      memcpy(board, plays[0].boards[ponder(first ? a : b, plays.data(), board, side, x, y, first ? aheadA : aheadB)], BOARD);
      if (!left(board, side)) { wins += first; break; }
    }
  }
  return wins;
}
/** One game against itself. After each turn the guess for the position before moves towards the guess for the one after. */
void play(Net &net, Plays &plays, Dice &dice, int side, float rate) {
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
template <class Job> void onEveryThread(Job job) {
  std::vector<std::thread> all;
  for (int k = 0; k < THREADS; k++) all.emplace_back(job, k);
  for (auto &t : all) t.join();
}
/** The steps get smaller as it goes, from a tenth to a hundredth. */
void practise(const std::string &file, int units, long games, uint64_t seed) {
  Dice first{seed * 123457};
  Weights w(units, RAW + SEEN);
  w.shuffle(first);
  std::atomic<long> next{0};
  onEveryThread([&](int) {
    Net net(w);
    std::vector<Plays> plays(1);
    for (long g; (g = next++) < games;) {
      Dice dice{seed * 1000033 + g * 104729};
      play(net, plays[0], dice, g & 1, 0.1f * std::pow(0.1f, (float)g / games));
      if ((g + 1) % (games / 10) == 0) { w.save(file); printf("%s: %ld games\n", file.c_str(), g + 1); fflush(stdout); }
    }
  });
  w.save(file);
}

int main(int count, char **word) {
  const std::string job = count > 1 ? word[1] : "";
  fillTables();
  if (job == "practise" && count == 6 && atoi(word[3]) % 64 == 0) practise(word[2], atoi(word[3]), atol(word[4]), atol(word[5]));
  else if (job == "match" && count == 7) {
    Weights a = Weights::load(word[2]), b = Weights::load(word[4]);
    std::atomic<int> wins{0};
    onEveryThread([&](int k) { Net x(a), y(b); wins += match(x, atoi(word[3]), y, atoi(word[5]), atoi(word[6]), k); });
    printf("%.4f\n", (double)wins / atoi(word[6]));
  } else { fprintf(stderr, "The two ways to run this are at the top of seer.cpp.\n"); return 1; }
}
