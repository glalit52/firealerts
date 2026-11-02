/* Web Audio synthesizer chime for operations-room alerts. Zero external asset dependencies. */
import { storage } from "../api/client";

const SOUND_KEY = "fa_sound_alert";

export function isSoundAlertEnabled(): boolean {
  try {
    return storage.get(SOUND_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSoundAlertEnabled(enabled: boolean): void {
  try {
    storage.set(SOUND_KEY, enabled ? "1" : null);
    window.dispatchEvent(new CustomEvent("fa:sound-toggled", { detail: { enabled } }));
  } catch {
    // Ignore storage errors
  }
}

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (!audioCtx && (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

/**
 * Plays a soft, professional dual-tone chime (587 Hz D5 -> 880 Hz A5)
 * engineered for critical mission control / ops notifications without being jarring.
 */
export function playAlertChime(): void {
  if (!isSoundAlertEnabled()) return;
  testAlertChime();
}

export function testAlertChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // First tone (587.33 Hz - D5)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(587.33, now);

    gain1.gain.setValueAtTime(0.001, now);
    gain1.gain.exponentialRampToValueAtTime(0.2, now + 0.03);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc1.connect(gain1);
    gain1.connect(ctx.destination);

    osc1.start(now);
    osc1.stop(now + 0.36);

    // Second harmonic tone (880 Hz - A5)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(880, now + 0.12);

    gain2.gain.setValueAtTime(0.001, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.28, now + 0.16);
    gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);

    osc2.connect(gain2);
    gain2.connect(ctx.destination);

    osc2.start(now + 0.12);
    osc2.stop(now + 0.66);
  } catch {
    // Graceful fallback if audio is not permitted by browser autoplay policy
  }
}
