/**
 * The band's own sine, exponential and tangent. The language lets browsers approximate Math.sin and its kind, so
 * the last digit differs between them and two copies of one track would too. These use only adding, subtracting,
 * multiplying and dividing, which every browser must do identically.
 */

/** Sine of an angle given in turns: a quarter turn gives 1. Right to a billionth. */
export function sine(turns: number): number {
  let x = turns - Math.floor(turns + 0.5);
  if (x > 0.25) x = 0.5 - x;
  else if (x < -0.25) x = -0.5 - x;
  const a = x * 6.283185307179586, s = a * a;
  return a * (1 + s * (-1 / 6 + s * (1 / 120 + s * (-1 / 5040 + s * (1 / 362880 + s * (-1 / 39916800 + s * (1 / 6227020800)))))));
}
export const cosine = (turns: number): number => sine(turns + 0.25);
/** Tangent of an angle in turns. Filters ask for it below a quarter turn, where it is finite. */
export const tangent = (turns: number): number => sine(turns) / cosine(turns);

const LOWEST = -1022;
/** Every whole power of two a number can hold, each exactly double the one before. */
const POWERS = (() => {
  const table = new Float64Array(1023 - LOWEST + 1);
  let up = 1, down = 1;
  for (let i = 0; i <= 1023; i++, up *= 2) table[i - LOWEST] = up;
  for (let i = 0; i >= LOWEST; i--, down /= 2) table[i - LOWEST] = down;
  return table;
})();

/** Two to any power. Right to a billionth of its size. */
export function exp2(x: number): number {
  if (x > 1023) return Infinity;
  if (x < LOWEST) return 0;
  const whole = Math.floor(x + 0.5), r = (x - whole) * 0.6931471805599453;
  return POWERS[whole - LOWEST]! * (1 + r * (1 + r * (1 / 2 + r * (1 / 6 + r * (1 / 24 + r * (1 / 120 + r * (1 / 720 + r * (1 / 5040 + r * (1 / 40320)))))))));
}
export const exp = (x: number): number => exp2(x * 1.4426950408889634);

/** The frequency of a key on the piano, where 69 is the A at 440. Parts of a key are allowed. */
export const hertz = (key: number): number => 440 * exp2((key - 69) / 12);
/** What to multiply a wave by to change it by this many decibels. */
export const gain = (decibels: number): number => exp2(decibels * 0.16609640474436813);
