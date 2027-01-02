/**
 * The band on the browser's sound thread. It asks the composer for each bar as that bar begins, and never waits for
 * the page, so a stutter in the page cannot be heard.
 */
import type { Lineup } from '../core/lineup.ts';
import type { Mix } from '../core/style.ts';
import { trackOf } from '../core/track.ts';
import { house } from '../styles/house.ts';
import { Band } from '../synth/band.ts';
import { makeKit, type Kit } from '../synth/drums.ts';
import type { Asked, FromThread, ToThread } from './messages.ts';
import { Easing, Gaps, Steps } from './watch.ts';

declare const sampleRate: number, currentFrame: number;
declare class AudioWorkletProcessor { readonly port: MessagePort }
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

/** Seconds to fade out and in, when the visitor pauses or changes track. */
const FADE = 0.15;
/** Seconds a punched note is given to ring while the band rests. */
const RING = 2.5;
class BandThread extends AudioWorkletProcessor {
  private kit: Kit | null = null; private band: Band | null = null; private steps: Steps | null = null; private asked: Asked | null = null; private playing: Asked | null = null; private resting = false; private mix: Mix = {};
  /** A band with nothing to play, which sounds the visitor's taps while the real one rests. */
  private bell: Band | null = null; private ringing = 0;
  private level = 1; private to = 1; private frames = 0; private spent = 0; private readonly gaps = new Gaps(); private readonly easing = new Easing();
  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<ToThread>) => {
      if (data.kind === 'kit') { this.kit = data.kit; return; }
      if (data.kind === 'tap') { this.tap(data.number, data.lane, data.length, data.lineup); return; }
      if (data.kind === 'mix') { this.mix = data.mix; this.band?.mix(data.mix); return; }
      if (data.kind === 'feel') { if (this.asked) this.asked = { ...this.asked, feel: data.feel }; if (this.band) this.band.feel = data.feel; return; }
      if (data.kind === 'lineup') { if (this.asked) this.asked = { ...this.asked, lineup: data.lineup }; if (this.band) this.band.lineup = data.lineup; return; }
      if (data.kind === 'now') { this.band?.again(); return; }
      if (data.kind === 'tempo') { if (this.asked) this.asked = { ...this.asked, tempo: data.tempo }; if (this.band) this.band.tempo = data.tempo; return; }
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
  private tap(number: number, lane: number, length: number, lineup: Lineup): void {
    if (this.band && this.level > 0 && !this.resting) { this.band.tap(lane, length); return; }
    if (this.bell?.track.number !== number) this.bell = new Band(trackOf(number, house), sampleRate, { bars: 0, kit: (this.kit ??= makeKit(sampleRate)) });
    this.bell!.lineup = lineup; this.bell!.tap(lane, length); this.ringing = RING * sampleRate;
  }
  /** Puts the band on the track asked for last. It runs while nothing sounds, so the moment it takes cannot be heard. */
  private begin(): void {
    const next = this.asked!, track = trackOf(next.number, house);
    this.asked = null; this.playing = next;
    this.band = new Band(track, sampleRate, { from: next.bar, step: next.step, card: next.card, tempo: next.tempo, feel: next.feel, lineup: next.lineup, mix: this.mix, kit: (this.kit ??= makeKit(sampleRate)) });
    this.band.ease(this.easing.level);
    this.steps = new Steps(this.band.line, next.step);
    this.level = this.to = 1; this.gaps.settle();
  }

  process(_: Float32Array[][], [out]: Float32Array[][]): boolean {
    const left = out?.[0], right = out?.[1], { band, playing } = this;
    if (!left || !right) return true;
    if (!band || !playing || (this.level === 0 && this.to === 0)) {
      if (this.ringing > 0) { this.bell!.render(left, right); this.ringing -= left.length; }
      return true;
    }
    this.ringing = 0;
    const began = Date.now(), from = band.played;
    band.render(left, right);
    this.steps!.before(band.played, (bar, step, at) => this.say({ kind: 'step', number: playing.number, bar: playing.bar + bar, step, at: (currentFrame + at - from) / sampleRate, tempo: band.line.tempo(bar, step) }));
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
