let shared: AudioContext | null = null;

function context() {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  shared ??= new Ctx();
  if (shared.state === "suspended") void shared.resume();
  return shared;
}

/** Short cyberpunk tones. Correct rises. Wrong drops. */
export function playMark(ok: boolean) {
  try {
    const ctx = context();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0.0001, now);
    if (ok) {
      osc.type = "square";
      filter.frequency.setValueAtTime(1800, now);
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(1040, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.06, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      osc.stop(now + 0.21);
    } else {
      osc.type = "sawtooth";
      filter.frequency.setValueAtTime(700, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.22);
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(70, now + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.07, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      osc.stop(now + 0.29);
    }
    osc.start(now);
  } catch {
    /* a blocked audio device should not stop the quiz */
  }
}
