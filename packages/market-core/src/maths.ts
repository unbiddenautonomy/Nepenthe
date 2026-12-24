/**
 * The core's own maths. The language lets engines approximate Math.exp, Math.log and their kind, so the last
 * digit can differ between browsers and a replay would drift. Everything here is built from addition,
 * subtraction, multiplication, division and square root, which every engine must compute identically.
 */
const LN2_HI = 6.93147180369123816490e-1, LN2_LO = 1.90821492927058770002e-10;
const TWO_POW_52 = 4503599627370496;
const bits = new DataView(new ArrayBuffer(8));

/** 2 to a whole power, exact for every normal double. */
function twoTo(k: number): number {
  bits.setUint32(0, (k + 1023) << 20);
  bits.setUint32(4, 0);
  return bits.getFloat64(0);
}

export function exp(x: number): number {
  if (x !== x) return x;
  if (x > 709.782712893384) return Infinity;
  if (x < -745.1332191019411) return 0;
  const k = Math.floor(x / (LN2_HI + LN2_LO) + 0.5);
  const hi = x - k * LN2_HI, lo = k * LN2_LO, r = hi - lo;
  // |r| is at most ln(2)/2, where fourteen terms of the series reach the last digit of a double.
  let sum = 1;
  for (let n = 14; n >= 2; n--) sum = 1 + (sum * r) / n;
  // The rounding lost in hi - lo is put back at first order.
  const y = 1 + (r * sum + ((hi - r) - lo));
  if (k > 1023) return y * twoTo(1023) * twoTo(k - 1023);
  return k >= -1022 ? y * twoTo(k) : y * twoTo(k + 200) * twoTo(-200);
}

/** The natural logarithm. */
export function ln(x: number): number {
  if (x !== x || x < 0) return NaN;
  if (x === 0) return -Infinity;
  if (x === Infinity) return x;
  let k = 0;
  if (x < 2.2250738585072014e-308) { x *= TWO_POW_52; k = -52; }
  bits.setFloat64(0, x);
  const high = bits.getUint32(0);
  k += (high >>> 20) - 1023;
  bits.setUint32(0, (high & 0xfffff) | 0x3ff00000);
  let m = bits.getFloat64(0);
  if (m > Math.SQRT2) { m /= 2; k++; }
  // ln(m) = 2 artanh(s), with |s| at most 0.172.
  const s = (m - 1) / (m + 1), s2 = s * s;
  let sum = 0;
  for (let n = 23; n >= 3; n -= 2) sum = (sum + 1 / n) * s2;
  return k * LN2_HI + (2 * s + (2 * s * sum + k * LN2_LO));
}

const ONE_OVER_ROOT_TWO_PI = 0.3989422804014327;

/** The height of the normal curve. */
export const normalDensity = (x: number): number => ONE_OVER_ROOT_TWO_PI * exp(-0.5 * x * x);

/** The area under the normal curve to the left of x. Hart's rational form, with a continued fraction past three spreads, where that form loses digits. */
export function normalCdf(x: number): number {
  const a = Math.abs(x);
  let tail: number;
  if (a > 38) tail = 0;
  else if (a < 3) {
    const top = (((((3.52624965998911e-2 * a + 0.700383064443688) * a + 6.37396220353165) * a + 33.912866078383) * a
      + 112.079291497871) * a + 221.213596169931) * a + 220.206867912376;
    const bottom = ((((((8.83883476483184e-2 * a + 1.75566716318264) * a + 16.064177579207) * a + 86.7807322029461) * a
      + 296.564248779674) * a + 637.333633378831) * a + 793.826512519948) * a + 440.413735824752;
    tail = exp(-0.5 * a * a) * top / bottom;
  } else {
    let f = a;
    for (let n = 40; n >= 1; n--) f = a + n / f;
    tail = normalDensity(a) / f;
  }
  return x > 0 ? 1 - tail : tail;
}
