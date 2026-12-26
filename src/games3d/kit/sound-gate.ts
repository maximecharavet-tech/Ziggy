import { isMuted } from '@/lib/sound';

/**
 * The sound of a game page. An iPhone or an iPad only lets sound start inside
 * a tap: a context made after the game has loaded stays silent for ever. So
 * the page opens this gate in the very tap that starts the game, and every
 * later tap wakes the sound up again if the system stopped it (a call,
 * another app, the screen turned off: Safari then says "interrupted").
 */
export class SoundGate {
  private ctx: AudioContext | null = null;
  /** The game is paused: a tap must not wake the music up. */
  private asleep = false;
  /** When a wake-up was asked inside a tap, 0 when it worked. */
  private asked = 0;

  constructor() {
    for (const t of TAPS) window.addEventListener(t, this.onTap, { capture: true, passive: true });
    document.addEventListener('visibilitychange', this.onSee);
  }

  /** Call it inside a tap (or a key press). */
  open(): void {
    if (isMuted()) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      // Some iPhones never come back from an interruption: a new context does.
      if (this.ctx && (this.ctx.state === 'closed' || (this.asked && performance.now() - this.asked > 900))) this.drop();
      if (!this.ctx) {
        this.ctx = new AC();
        // One silent sample played inside the tap: older iPhones ask for it.
        const s = this.ctx.createBufferSource();
        s.buffer = this.ctx.createBuffer(1, 1, 22050);
        s.connect(this.ctx.destination);
        s.start(0);
      }
      const ctx = this.ctx;
      if (ctx.state === 'running') this.asked = 0;
      else {
        this.asked ||= performance.now();
        void ctx.resume().then(
          () => (this.asked = 0),
          () => {}
        );
      }
    } catch {
      this.drop();
    }
  }

  /** The context, only when it can be heard: nothing is ever queued in a sleeping one (it would all sound at once later). */
  live(): AudioContext | null {
    return this.ctx?.state === 'running' && !isMuted() ? this.ctx : null;
  }

  /** The game is paused, or goes on. */
  sleep(on: boolean): void {
    this.asleep = on;
    if (!this.ctx) return;
    void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  close(): void {
    for (const t of TAPS) window.removeEventListener(t, this.onTap, { capture: true });
    document.removeEventListener('visibilitychange', this.onSee);
    this.drop();
  }

  private drop() {
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.asked = 0;
  }
  private onTap = () => {
    if (this.ctx && !this.asleep && this.ctx.state !== 'running') this.open();
  };
  private onSee = () => {
    if (!document.hidden && this.ctx && !this.asleep && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  };
}

/** What counts as a tap for Safari (a finger that lands does not, a finger that leaves does). */
const TAPS = ['pointerup', 'touchend', 'click', 'keydown'] as const;
