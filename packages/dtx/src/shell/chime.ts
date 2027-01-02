/** Two short notes for an alert. The desk is silent until somebody asks for sound. */
let sounds: AudioContext | undefined;
const NOTES = [880, 1174.7], LASTS = 0.16, LOUD = 0.07;
export function chime(): void {
  try { sounds ??= new AudioContext(); } catch { return; }
  const c = sounds;
  // A page may sound only after somebody has touched it, and until then the browser keeps it quiet.
  void c.resume().catch(() => {});
  NOTES.forEach((pitch, i) => {
    const from = c.currentTime + i * LASTS * 0.8, note = c.createOscillator(), loud = c.createGain();
    note.frequency.value = pitch;
    loud.gain.setValueAtTime(0, from);
    loud.gain.linearRampToValueAtTime(LOUD, from + 0.01);
    loud.gain.exponentialRampToValueAtTime(0.0001, from + LASTS * (i + 1));
    note.connect(loud).connect(c.destination);
    note.start(from);
    note.stop(from + LASTS * (i + 1));
  });
}
