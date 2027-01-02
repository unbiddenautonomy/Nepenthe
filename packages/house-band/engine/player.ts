/**
 * The page's side of the band. It makes the sound inside the visitor's first tap, passes on what they ask for, and
 * picks up again after a phone call.
 */
import type { Feel } from '../core/feel.ts';
import type { Lineup } from '../core/lineup.ts';
import type { Card } from '../core/link.ts';
import type { Mix } from '../core/style.ts';
import type { Kit } from '../synth/drums.ts';
import type { Asked, FromThread, KitMade, KitWanted, ToThread } from './messages.ts';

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
const USUAL_DELAY = 0.02, SOON = 0.05, LATER = 0.4, SETTLED = 1.5, HUSH = 400, RING = 3000, LIKELY_RATES = [48000, 44100];
export class Player {
  state: PlayerState = 'silent';
  private readonly files: Files; private readonly listener: Listener;
  private context: AudioContext | null = null; private node: AudioWorkletNode | null = null; private setting: Promise<void> | null = null;
  private wants: Asked | null = null; private levels: Mix = {}; private on = false; private timer = 0;
  /** How far the sound being heard is ahead of the wall clock, and when that was last asked. */
  private lag: { asked: number; since: number; ahead: number } | null = null;
  /** Whether the sound thread has still to hear of the last track asked for. */
  private owed = false;
  private helper: Worker | null = null; private readonly kits = new Map<number, Promise<Kit | null>>();

  constructor(files: Files, listener: Listener = {}) {
    this.files = files; this.listener = listener;
    const back = () => { if (document.visibilityState === 'visible' && this.on && this.context && this.context.state !== 'running') void this.context.resume().catch(() => {}); };
    document.addEventListener('visibilitychange', back); addEventListener('pageshow', back); addEventListener('focus', back);
  }
  static able(): boolean { return typeof AudioContext === 'function' && typeof AudioWorkletNode === 'function'; }

  /** Gets everything ready that needs no sound. Call it when the page has nothing better to do. */
  prepare(): void { for (const rate of LIKELY_RATES) void this.kit(rate); }

  /** Plays a track from a sixteenth note. The first call has to come from a tap, as every browser asks. */
  async play(asked: Asked): Promise<void> {
    if (!Player.able()) { this.be('unable'); return; }
    this.wants = asked; this.on = this.owed = true;
    // If the first call was not from a tap, this one may be.
    void this.context?.resume().catch(() => {});
    if (!this.node) { this.be('starting'); if (!(await this.open())) return; }
    // Before the sound was ready the visitor may have asked for something else. The last thing they asked for is what they get.
    if (this.on && this.owed) await this.start(); else if (!this.on) this.rest();
  }
  /** Hands the band the visitor's card. It fits itself around the new one from the next bar line. */
  punch(card: Card | null): void { if (this.wants) this.wants = { ...this.wants, card }; this.send({ kind: 'card', card }); }
  /** Says how dark, deep, busy and warm it should be. The band writes new notes from the next bar line. */
  feel(feel: Feel): void { if (this.wants) this.wants = { ...this.wants, feel }; this.send({ kind: 'feel', feel }); }
  /** Says who plays, on what, and which parts. Heard from the next bar line. */
  lineup(lineup: Lineup): void { if (this.wants) this.wants = { ...this.wants, lineup }; this.send({ kind: 'lineup', lineup }); }
  /** Brings in whatever has just changed at once, and not at the next bar line. */
  now(): void { this.send({ kind: 'now' }); }
  /** Sounds a lane at once, whether or not the band is playing. Call it from the tap itself. */
  async tap(number: number, lane: number, length: number, lineup: Lineup): Promise<void> {
    if (!Player.able()) return;
    // The device wakes for this one note, and rests again when it has rung.
    if (!this.on) { clearTimeout(this.timer); this.timer = setTimeout(() => this.rest(), RING) as unknown as number; void this.context?.resume().catch(() => {}); }
    if (this.node || (await this.open())) this.send({ kind: 'tap', number, lane, length, lineup });
  }
  /** Sets how loud each voice is, from now on and in every track after this one. */
  mix(mix: Mix): void { this.levels = { ...this.levels, ...mix }; this.send({ kind: 'mix', mix: this.levels }); }
  /** Changes the tempo from the next beat. */
  tempo(tempo: number): void { if (this.wants) this.wants = { ...this.wants, tempo }; this.send({ kind: 'tempo', tempo }); }
  /** Fades out and rests. The place in the track is kept. */
  pause(): void {
    if (!this.on) return;
    this.on = false; this.be('paused');
    this.send({ kind: 'hush' });
    // The device rests once the fade is over. If the sound thread has already been stopped, nobody answers.
    clearTimeout(this.timer); this.timer = setTimeout(() => this.rest(), HUSH) as unknown as number;
  }
  /** Goes on from where it was paused. */
  async go(): Promise<void> {
    if (this.on || !this.node || !this.wants) return;
    this.on = true;
    if (this.owed) await this.start(); else { this.send({ kind: 'go' }); await this.wake(); }
  }
  /** Stops for good and gives the device its sound back. */
  close(): void { this.on = false; clearTimeout(this.timer); void this.context?.close(); this.helper?.terminate(); this.context = this.node = this.helper = this.setting = null; this.be('silent'); }

  /** The moment being heard now, on the same clock as each step's `at`. The sound still has to travel to the speakers. */
  heard(): number {
    const c = this.context, wall = performance.now() / 1000;
    if (!c) return 0;
    if (c.state !== 'running') { this.lag = null; return c.currentTime; }
    // The device's own answer moves in jumps, so the wall clock carries on in between. It is not asked while its sound is
    // starting up: Firefox can wait for that answer for good, and the whole page waits with it.
    if (!this.lag || wall - this.lag.asked > (wall - this.lag.since < SETTLED ? SOON : LATER)) {
      const settled = !!this.lag && wall - this.lag.since >= SETTLED && c.currentTime >= SETTLED;
      const stamp = settled ? c.getOutputTimestamp?.() : undefined, told = stamp?.contextTime && stamp.performanceTime ? stamp.contextTime + wall - stamp.performanceTime / 1000 : 0;
      const ahead = (told && told <= c.currentTime && told > c.currentTime - 1 ? told : c.currentTime - ((settled && c.outputLatency) || c.baseLatency || USUAL_DELAY)) - wall;
      const near = settled && Math.abs(ahead - this.lag!.ahead) < 0.04;
      this.lag = { asked: wall, since: this.lag?.since ?? wall, ahead: near ? this.lag!.ahead + (ahead - this.lag!.ahead) * 0.2 : ahead };
    }
    return wall + this.lag.ahead;
  }

  private be(state: PlayerState): void { if (state !== this.state) { this.state = state; this.listener.state?.(state); } }
  private send(message: ToThread, move: Transferable[] = []): void { this.node?.port.postMessage(message, move); }
  private rest(): void { clearTimeout(this.timer); if (!this.on) void this.context?.suspend().catch(() => {}); }
  private async start(): Promise<void> { this.owed = false; this.send({ kind: 'play', style: 'h', ...this.wants! }); await this.wake(); }
  private async wake(): Promise<void> {
    clearTimeout(this.timer);
    await this.context!.resume().catch(() => {});
    this.follow();
  }
  private follow(): void { if (this.on && this.node) this.be(this.context?.state === 'running' ? 'playing' : 'held'); }

  private async open(): Promise<boolean> {
    try { await (this.setting ??= this.set()); return true; } catch { this.setting = null; this.on = false; this.be('unable'); return false; }
  }
  private async set(): Promise<void> {
    // An iPhone with its ringer off keeps a web page silent unless the page says it is playing music.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) try { session.type = 'playback'; } catch { /* An older iPhone. It stays silent with the ringer off. */ }
    const context = this.context = new AudioContext({ latencyHint: 'playback' });
    // Started here, inside the tap. Everything after the first await is outside it.
    void context.resume().catch(() => {});
    context.onstatechange = () => this.follow();
    const [kit] = await Promise.all([this.kit(context.sampleRate), context.audioWorklet.addModule(this.files.thread)]);
    const node = new AudioWorkletNode(context, 'house-band', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    node.port.onmessage = ({ data }: MessageEvent<FromThread>) => {
      if (data.kind === 'hushed') this.rest(); else if (data.kind === 'step') this.listener.step?.(data); else this.listener.load?.(data);
    };
    node.onprocessorerror = () => { this.on = false; this.node = null; this.be('unable'); };
    node.connect(context.destination);
    this.node = node;
    if (kit) this.send({ kind: 'kit', kit });
    this.send({ kind: 'mix', mix: this.levels });
  }
  /** The drum hits from the helper. Without them the sound thread works them out itself, which takes it a moment. */
  private kit(rate: number): Promise<Kit | null> {
    let kit = this.kits.get(rate);
    if (!kit) this.kits.set(rate, kit = this.ask(rate).catch(() => null));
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
