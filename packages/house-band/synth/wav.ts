/** Writes a 16-bit stereo sound file. */
import { Noise, type Stereo } from './parts.ts';

export function wavFile({ left, right }: Stereo, rate: number): Uint8Array {
  const bytes = left.length * 4, view = new DataView(new ArrayBuffer(44 + bytes)), dither = new Noise(5);
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + bytes, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 4, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, bytes, true);
  // Less than one step of noise turns the harshness of rounding into a hiss too faint to hear.
  const whole = (x: number) => Math.max(-32768, Math.min(32767, Math.floor(x * 32767 + 0.5 + (dither.next() + dither.next()) / 2)));
  for (let i = 0; i < left.length; i++) { view.setInt16(44 + i * 4, whole(left[i]!), true); view.setInt16(46 + i * 4, whole(right[i]!), true); }
  return new Uint8Array(view.buffer);
}

/** A fingerprint of a file's every byte. */
export function fileHash(file: Uint8Array): string {
  let h = 0x811c9dc5;
  for (const byte of file) h = Math.imul(h ^ byte, 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}
