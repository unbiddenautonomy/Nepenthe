/**
 * The band on the browser's sound thread. It asks the composer for each bar as that bar begins, and never waits for
 * the page, so a stutter in the page cannot be heard.
 */
import { trackOf } from '../core/track.ts';
import { house } from '../styles/house.ts';
import { Band } from '../synth/band.ts';
import { clockOf } from '../synth/clock.ts';
import { makeKit, type Kit } from '../synth/drums.ts';
import type { FromThread, ToThread } from './messages.ts';
import { Easing, Gaps, Steps } from './watch.ts';

declare const sampleRate: number, currentFrame: number;
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

type Asked = Extract<ToThread, { kind: 'play' }>;
/** Seconds to fade out and in, when the visitor pauses or changes track. */
const FADE = 0.15;
class BandThread extends AudioWorkletProcessor {
  private kit: Kit | null = null; private band: Band | null = null; private steps: Steps | null = null; private asked: Asked | null = null; private playing: Asked | null = null; private resting = false;
  private level = 1; private to = 1; private frames = 0; private spent = 0; private readonly gaps = new Gaps(); private readonly easing = new Easing();
  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<ToThread>) => {
      if (data.kind === 'kit') { this.kit = data.kit; return; }
      if (data.kind === 'tap') { this.band?.tap(data.lane, data.length); return; }
      if (data.kind === 'card') { if (this.asked) this.asked = { ...this.asked, card: data.card }; if (this.band) this.band.card = data.card; return; }
      this.resting = data.kind === 'hush';
      const quiet = !this.band || this.level === 0;
      if (data.kind === 'play') this.asked = data;
      if (this.asked && !this.resting) { if (quiet) this.begin(); else this.to = 0; }
      else if (this.resting) { this.to = 0; if (quiet) this.say({ kind: 'hushed' }); }
      else { this.to = 1; this.gaps.settle(); }
    };
  }
  private say(message: FromThread): void { this.port.postMessage(message); }
  /** Puts the band on the track asked for last. It runs while nothing sounds, so the moment it takes cannot be heard. */
  private begin(): void {
    const next = this.asked!, track = trackOf(next.number, house);
    this.asked = null; this.playing = next;
    this.band = new Band(track, sampleRate, { from: next.bar, card: next.card, kit: (this.kit ??= makeKit(sampleRate)) });
    this.band.ease(this.easing.level);
    this.steps = new Steps(clockOf(track.tempo, track.swing, sampleRate));
    this.level = this.to = 1; this.gaps.settle();
  }

  process(_: Float32Array[][], [out]: Float32Array[][]): boolean {
    const left = out?.[0], right = out?.[1], { band, playing } = this;
    if (!left || !right || !band || !playing || (this.level === 0 && this.to === 0)) return true;
    const began = Date.now(), from = band.played;
    band.render(left, right);
    this.steps!.before(band.played, (bar, step, at) => this.say({ kind: 'step', number: playing.number, bar: playing.bar + bar, step, at: (currentFrame + at - from) / sampleRate }));
    if (this.level !== this.to) {
      const by = Math.sign(this.to - this.level) / (FADE * sampleRate);
      for (let i = 0; i < left.length; i++) {
        this.level = Math.max(0, Math.min(1, this.level + by));
        left[i]! *= this.level; right[i]! *= this.level;
      }
      if (this.level === 0) { if (this.asked && !this.resting) this.begin(); else this.say({ kind: 'hushed' }); }
    }
    this.watch(began, left.length);
    return true;
  }
  /**
   * This thread's only clock counts whole milliseconds, and most blocks take less than one. Over many blocks the
   * ticks that happen to fall inside one add up to the time they took.
   */
  private watch(began: number, frames: number): void {
    this.spent += Date.now() - began; this.frames += frames;
    this.gaps.note(began, (currentFrame / sampleRate) * 1000);
    if (this.frames < sampleRate / 2) return;
    const load = this.spent / 1000 / (this.frames / sampleRate), eased = this.easing.judge(load, this.gaps.late);
    this.band!.ease(eased);
    this.say({ kind: 'load', load, late: this.gaps.late, eased });
    this.spent = this.frames = 0;
  }
}
registerProcessor('house-band', BandThread);
