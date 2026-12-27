/** Numbers as text, for files: base64 of 32-bit floats, smallest byte first. */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function floatsToText(numbers: Float32Array): string {
  const bytes = new Uint8Array(numbers.length * 4), view = new DataView(bytes.buffer);
  numbers.forEach((n, i) => view.setFloat32(i * 4, n, true));
  let text = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0), left = bytes.length - i;
    text += LETTERS[n >> 18]! + LETTERS[(n >> 12) & 63]! + (left > 1 ? LETTERS[(n >> 6) & 63]! : '=') + (left > 2 ? LETTERS[n & 63]! : '=');
  }
  return text;
}

export function floatsFromText(text: string): Float32Array {
  const plain = text.replace(/=+$/, ''), bytes = new Uint8Array(Math.floor((plain.length * 3) / 4));
  let held = 0, bits = 0, at = 0;
  for (const letter of plain) {
    held = ((held << 6) | LETTERS.indexOf(letter)) & 0xffff; bits += 6;
    if (bits >= 8) { bits -= 8; bytes[at++] = (held >> bits) & 255; }
  }
  const view = new DataView(bytes.buffer);
  return Float32Array.from({ length: bytes.length >> 2 }, (_, i) => view.getFloat32(i * 4, true));
}
