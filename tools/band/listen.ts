/**
 * Writes tracks as sound files, to be judged by ear.
 *   node tools/band/listen.ts H-7K3F [first bar] [how many] [folder]      one file for each flavour
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { trackName } from '../../packages/house-band/core/link.ts';
import { trackOf } from '../../packages/house-band/core/track.ts';
import { house } from '../../packages/house-band/styles/house.ts';
import { renderBars } from '../../packages/house-band/synth/band.ts';
import { makeKit } from '../../packages/house-band/synth/drums.ts';
import { wavFile } from '../../packages/house-band/synth/wav.ts';
import { numberFrom } from './print.ts';

const [name = 'H-7K3F', first = '25', count = '32', folder = '.scratch/band'] = process.argv.slice(2), rate = 44100, kit = makeKit(rate);
mkdirSync(folder, { recursive: true });
for (const flavour of house.flavours) {
  const track = trackOf(numberFrom(name), house, flavour.name), file = join(folder, `${trackName('h', track.number)}-${flavour.name.toLowerCase()}.wav`);
  writeFileSync(file, wavFile(renderBars(track, rate, Number(first) - 1, Number(count), { kit }), rate));
  console.log(file);
}
