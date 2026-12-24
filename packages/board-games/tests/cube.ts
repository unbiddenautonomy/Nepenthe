/** Writes a cube as a GLB file, standing on the board, for tests that swap the pieces. */
import { writeFileSync } from 'node:fs';
export function writeCube(file: string, o: { size?: number; high?: number; up?: number; slot?: string; grid?: number } = {}) {
  const { size = 0.6, high = size, up = 0, slot = 'body', grid = 1 } = o, at: number[] = [], out: number[] = [];
  for (const [axis, way] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]] as const) for (let i = 0; i < grid; i++) for (let j = 0; j < grid; j++) {
    const corner = (u: number, v: number) => { const p = [0, 0, 0]; p[axis] = way / 2; p[(axis + 1) % 3] = (i + u) / grid - 0.5; p[(axis + 2) % 3] = (j + v) / grid - 0.5; return [p[0]! * size, up + (p[1]! + 0.5) * high, p[2]! * size]; };
    for (const [u, v] of way > 0 ? [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] : [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]]) { at.push(...corner(u!, v!)); const n = [0, 0, 0]; n[axis] = way; out.push(...n); }
  }
  const count = at.length / 3, data = Buffer.from(new Float32Array([...at, ...out]).buffer), half = data.length / 2;
  const text = Buffer.from(JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], materials: [{ name: slot }], meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, material: 0 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count, type: 'VEC3', min: [-size / 2, up, -size / 2], max: [size / 2, up + high, size / 2] }, { bufferView: 1, componentType: 5126, count, type: 'VEC3' }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: half }, { buffer: 0, byteOffset: half, byteLength: half }], buffers: [{ byteLength: data.length }] }));
  const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)]), head = Buffer.alloc(20), next = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + data.length, 8); head.writeUInt32LE(json.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  next.writeUInt32LE(data.length, 0); next.writeUInt32LE(0x004e4942, 4);
  writeFileSync(file, Buffer.concat([head, json, next, data]));
}
