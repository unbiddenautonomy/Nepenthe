const BYTE = 8, HALF = 24, WHOLE = 16_777_216, LONG = 24;
/** The powers of two up to the widest number that is written in one go. */
const TWO = Array.from({ length: 2 * HALF + 1 }, (_, i) => { let n = 1; for (let k = 0; k < i; k++) n *= 2; return n; });

/**
 * How large the numbers of one kind have been lately, which settles how many bits the next one is given. The writer and the reader
 * each keep their own and see the same numbers, so the sizes need not be written down.
 */
export class Sizes {
  private sum = 4;
  private count = 1;
  get bits(): number { let k = 0; while (this.count * TWO[k]! < this.sum) k++; return k; }
  saw(n: number): void { this.sum += n; if (++this.count === 32) { this.count = 16; this.sum = Math.ceil(this.sum / 2); } }
}

/** Whole numbers as a run of bits, the small ones short. */
export class Writer {
  private readonly bytes: number[] = [];
  private free = 0;

  /** The lowest so many bits of a number. */
  bits(n: number, many: number): void {
    for (let i = many - 1; i >= 0; i--) {
      if (this.free === 0) { this.bytes.push(0); this.free = BYTE; }
      this.free--;
      if (Math.floor(n / TWO[i]!) % 2) this.bytes[this.bytes.length - 1]! |= 1 << this.free;
    }
  }
  /** A number of any size up to 48 bits. */
  long(n: number): void { this.bits(Math.floor(n / WHOLE), HALF); this.bits(n % WHOLE, HALF); }
  /** A number from 0 that is likely to be as large as those before it. */
  put(n: number, sizes: Sizes): void {
    if (!Number.isInteger(n) || n < 0 || n >= TWO[2 * HALF]!) throw new RangeError(`${n} cannot be written down`);
    const k = sizes.bits, over = Math.floor(n / TWO[k]!);
    if (over < LONG) { for (let i = 0; i < over; i++) this.bits(1, 1); this.bits(0, 1); this.bits(n, k); } else { this.bits(WHOLE - 1, LONG); this.long(n); }
    sizes.saw(n);
  }
  /** A number on either side of 0. */
  turn(n: number, sizes: Sizes): void { this.put(n < 0 ? -2 * n - 1 : 2 * n, sizes); }
  done(): Uint8Array<ArrayBuffer> { return Uint8Array.from(this.bytes); }
}

/** Reads back what a writer wrote, in the same order. */
export class Reader {
  private readonly bytes: Uint8Array;
  private at = 0;
  constructor(bytes: Uint8Array) { this.bytes = bytes; }

  bits(many: number): number {
    let n = 0;
    for (let i = 0; i < many; i++, this.at++) {
      const byte = this.bytes[this.at >> 3];
      if (byte === undefined) throw new RangeError('The record ends too soon');
      n = n * 2 + ((byte >> (BYTE - 1 - (this.at & 7))) & 1);
    }
    return n;
  }
  long(): number { const high = this.bits(HALF); return high * WHOLE + this.bits(HALF); }
  take(sizes: Sizes): number {
    const k = sizes.bits;
    let over = 0;
    while (over < LONG && this.bits(1)) over++;
    const n = over < LONG ? over * TWO[k]! + this.bits(k) : this.long();
    sizes.saw(n);
    return n;
  }
  turned(sizes: Sizes): number { const n = this.take(sizes); return n % 2 ? -(n + 1) / 2 : n / 2; }
}
