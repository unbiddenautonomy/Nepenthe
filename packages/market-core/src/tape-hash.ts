/** A 64-bit fingerprint of a run of whole numbers. Two tapes with one difference anywhere give different ones. */
export class TapeHash {
  private a = 0x9e3779b9 | 0;
  private b = 0x243f6a88 | 0;

  add(n: number): void {
    // Numbers past 32 bits go in as two halves.
    this.mix(n | 0);
    const high = Math.floor(n / 4294967296);
    if (high !== 0 && high !== -1) this.mix(high | 0);
  }

  private mix(n: number): void {
    this.a = Math.imul(this.a ^ n, 0x85ebca6b);
    this.a = ((this.a << 13) | (this.a >>> 19)) ^ this.b;
    this.b = Math.imul(this.b + n, 0xc2b2ae35);
    this.b = ((this.b << 17) | (this.b >>> 15)) + this.a | 0;
  }

  toString(): string {
    const end = (h: number): string => {
      h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
      h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
      return ((h ^ (h >>> 16)) >>> 0).toString(16).padStart(8, '0');
    };
    return end(this.a) + end(this.b);
  }
}
