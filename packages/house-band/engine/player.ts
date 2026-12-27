/**
 * The page's side of the band. It makes the sound inside the visitor's first tap, passes on what they ask for, and
 * picks up again after a phone call.
 */
import type { Card } from '../core/link.ts';
import { makeKit, type Kit } from '../synth/drums.ts';
import type { FromThread, KitMade, KitWanted, ToThread } from './messages.ts';

/** `held` means the device took the sound away, for a call or another app. `unable` means this browser has no sound thread. */
export type PlayerState = 'silent' | 'starting' | 'playing' | 'paused' | 'held' | 'unable';
export interface Listener {
  state?(state: PlayerState): void;
  step?(step: Extract<FromThread, { kind: 'step' }>): void;
  load?(load: Extract<FromThread, { kind: 'load' }>): void;
}
/** Where the built sound thread and its helper are served from. */
export interface Files { thread: string; kit: string }

/** What a browser that does not report its delay is taken to have, in seconds. */
const USUAL_DELAY = 0.02, HUSH = 400, LIKELY_RATES = [48000, 44100];
export class Player {
  state: PlayerState = 'silent';
  private readonly files: Files; private readonly listener: Listener;
  private context: AudioContext | null = null; private node: AudioWorkletNode | null = null; private setting: Promise<void> | null = null;
  private wants: { number: number; bar: number; card: Card | null } | null = null; private on = false; private timer = 0;
  private helper: Worker | null = null; private readonly kits = new Map<number, Promise<Kit>>();

  constructor(files: Files, listener: Listener = {}) {
    this.files = files; this.listener = listener;
    const back = () => { if (document.visibilityState === 'visible' && this.on && this.context && this.context.state !== 'running') void this.context.resume().catch(() => {}); };
    document.addEventListener('visibilitychange', back); addEventListener('pageshow', back); addEventListener('focus', back);
  }
  static able(): boolean { return typeof AudioContext === 'function' && typeof AudioWorkletNode === 'function'; }

  /** Gets everything ready that needs no sound. Call it when the page has nothing better to do. */
  prepare(): void { for (const rate of LIKELY_RATES) void this.kit(rate); }

  /** Plays a track from a bar. The first call has to come from a tap, as every browser asks. */
  async play(number: number, bar = 0, card: Card | null = null): Promise<void> {
    if (!Player.able()) { this.be('unable'); return; }
    this.wants = { number, bar, card }; this.on = true;
    if (this.node) { this.send({ kind: 'play', style: 'h', ...this.wants }); await this.wake(); return; }
    this.be('starting');
    try { await (this.setting ??= this.set()); } catch { this.setting = null; this.on = false; this.be('unable'); }
  }
  /** Hands the band the visitor's card. It fits itself around the new one from the next bar line. */
  punch(card: Card | null): void { if (this.wants) this.wants.card = card; this.send({ kind: 'card', card }); }
  /** Sounds a lane at once. Only while the band plays: before the first tap on Play there is no sound to add to. */
  tap(lane: number, length: number): void { if (this.state === 'playing') this.send({ kind: 'tap', lane, length }); }
  /** Fades out and rests. The place in the track is kept. */
  pause(): void {
    if (!this.on) return;
    this.on = false; this.be('paused');
    this.send({ kind: 'hush' });
    // The device rests once the fade is over. If the sound thread has already been stopped, nobody answers.
    clearTimeout(this.timer); this.timer = setTimeout(() => this.rest(), HUSH) as unknown as number;
  }
  async go(): Promise<void> {
    if (this.on || !this.context || !this.wants) return;
    this.on = true; this.send({ kind: 'go' });
    await this.wake();
  }
  /** Stops for good and gives the device its sound back. */
  close(): void { this.on = false; clearTimeout(this.timer); void this.context?.close(); this.helper?.terminate(); this.context = this.node = this.helper = this.setting = null; this.be('silent'); }

  /** The moment being heard now, on the same clock as each step's `at`. The sound still has to travel to the speakers. */
  heard(): number {
    const c = this.context;
    if (!c) return 0;
    const stamp = c.getOutputTimestamp?.();
    // The stamp is what the speakers are playing. It moves in jumps on some devices, so time since it was taken is added.
    if (stamp?.contextTime && stamp.performanceTime && c.state === 'running') { const t = stamp.contextTime + (performance.now() - stamp.performanceTime) / 1000; if (t <= c.currentTime && t > c.currentTime - 1) return t; }
    return c.currentTime - (c.outputLatency || c.baseLatency || USUAL_DELAY);
  }

  private be(state: PlayerState): void { if (state !== this.state) { this.state = state; this.listener.state?.(state); } }
  private send(message: ToThread, move: Transferable[] = []): void { this.node?.port.postMessage(message, move); }
  private rest(): void { clearTimeout(this.timer); if (!this.on) void this.context?.suspend().catch(() => {}); }
  private async wake(): Promise<void> {
    clearTimeout(this.timer);
    await this.context!.resume().catch(() => {});
    this.follow();
  }
  private follow(): void { if (this.on && this.node) this.be(this.context?.state === 'running' ? 'playing' : 'held'); }

  private async set(): Promise<void> {
    // An iPhone with its ringer off keeps a web page silent unless the page says it is playing music.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) try { session.type = 'playback'; } catch { /* An older iPhone. It stays silent with the ringer off. */ }
    const context = this.context = new AudioContext({ latencyHint: 'playback' });
    // Started here, inside the tap. Everything after the first await is outside it.
    const running = context.resume().catch(() => {});
    context.onstatechange = () => this.follow();
    const [kit] = await Promise.all([this.kit(context.sampleRate), context.audioWorklet.addModule(this.files.thread)]);
    const node = new AudioWorkletNode(context, 'house-band', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    node.port.onmessage = ({ data }: MessageEvent<FromThread>) => {
      if (data.kind === 'hushed') this.rest(); else if (data.kind === 'step') this.listener.step?.(data); else this.listener.load?.(data);
    };
    node.onprocessorerror = () => { this.on = false; this.node = null; this.be('unable'); };
    node.connect(context.destination);
    this.node = node;
    this.send({ kind: 'kit', kit });
    // The visitor may have asked for another track, or changed their mind, while this was getting ready.
    this.send({ kind: 'play', style: 'h', ...this.wants! });
    if (!this.on) this.send({ kind: 'hush' });
    await running;
    this.follow(); this.rest();
  }
  private kit(rate: number): Promise<Kit> {
    let kit = this.kits.get(rate);
    if (!kit) this.kits.set(rate, kit = this.ask(rate).catch(() => makeKit(rate)));
    return kit;
  }
  private ask(rate: number): Promise<Kit> {
    return new Promise((done, failed) => {
      const helper = this.helper ??= new Worker(this.files.kit);
      helper.addEventListener('message', ({ data }: MessageEvent<KitMade>) => { if (data.rate === rate) done(data.kit); });
      helper.addEventListener('error', failed);
      helper.postMessage({ rate } satisfies KitWanted);
    });
  }
}
