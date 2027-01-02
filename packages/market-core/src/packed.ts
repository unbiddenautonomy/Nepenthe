/** Rows in a block. */
const BLOCK = 1024;

/**
 * Rows of whole numbers that are only ever added to, packed in blocks because a day has millions of them. The past never
 * changes, so a copy keeps the same blocks and only starts a new one to write in.
 */
export class Packed {
  length = 0;
  private blocks: Int32Array[] = [];
  /** Whether the last block may be written to. A copy's belongs to the one it came from. */
  private owns = true;
  /** Numbers in a row. */
  private readonly each: number;

  constructor(each: number) { this.each = each; }

  /** Makes room for one more row, and gives the block it goes in. Its first number there is at `last`. */
  protected room(): Int32Array {
    if (this.length % BLOCK === 0) this.blocks.push(new Int32Array(BLOCK * this.each));
    else if (!this.owns) this.blocks[this.blocks.length - 1] = this.blocks[this.blocks.length - 1]!.slice();
    this.owns = true;
    this.length++;
    return this.blocks[this.blocks.length - 1]!;
  }
  protected get last(): number { return ((this.length - 1) % BLOCK) * this.each; }
  /** One number of a row. */
  protected get(row: number, place: number): number { return this.blocks[Math.floor(row / BLOCK)]![(row % BLOCK) * this.each + place]!; }

  slice(): this {
    const copy = Object.assign(Object.create(Object.getPrototypeOf(this) as object) as this, this);
    copy.blocks = this.blocks.slice();
    copy.owns = false;
    return copy;
  }
}
