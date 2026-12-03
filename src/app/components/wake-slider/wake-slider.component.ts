/*
 * Adapted from the "Wake slider" block by Bencho (https://bencho.dev),
 * MIT licensed — see https://bencho.dev/licence.
 *
 * Ported from React to Angular signals. Additions over the original: any
 * min/max/step, two-way `value`, a `committed` output on release, a vertical
 * orientation, a bar count that fills the available length, and a tooltip
 * with the formatted value while dragging.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';

export type WakeSliderOrientation = 'horizontal' | 'vertical';

/* ══ Wake slider ══════════════════════════════════════════
   A range with no thumb: a row of thin bars, solid up to the
   value and faint after it, with the reading beside them. Drag
   anywhere along it. Drag slowly and the bars simply fill; drag
   fast and every bar the value sweeps past springs up, taller the
   faster you went, and settles back — a wake left behind the hand.

   ── EACH BAR HOLDS A LITTLE ENERGY ──────────────────────
   When the value crosses a bar, that bar takes energy from the
   speed of the drag. Every frame all of it decays at the same
   rate, so the bars crossed longest ago have fallen furthest: the
   tallest ones are always at the hand and the run tails off
   behind it. That falloff IS the wake; nothing draws it.

   ── WRITTEN, NOT RENDERED ───────────────────────────────
   The heights change every frame, so they go straight onto each
   bar's transform from a ref. Angular renders when the value
   changes, which is what the reading and the colours need, and
   the loop runs only while some bar still has energy. */

const H = 20; // a bar at rest, px
const GAP = 4; // bar pitch minus its width
const BAR = 3;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * Usage notes:
 * - `[value]` shows external state, and `(committed)` fires once the user
 *   lets go (or presses a key). While a drag is in progress, incoming
 *   `value` updates are ignored, so a value that changes all the time (like
 *   playback time) can't pull the reading away from the pointer.
 * - `bars="auto"` (the default) fits as many bars as the length allows at
 *   the original pitch. A number keeps the original 12..64 range and spreads
 *   the bars over the length.
 * - With `orientation="vertical"` the minimum sits at the bottom and the
 *   track fills the host's height, so give the host (or its parent) one.
 */
@Component({
  selector: 'app-wake-slider',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wake-slider.component.html',
  styleUrl: './wake-slider.component.scss',
  host: {
    class: 'wks',
    '[class.vertical]': 'vertical()',
    '[class.active]': 'active()',
    '[class.disabled]': 'disabled()',
    '[style.--wks-ratio]': 'ratio()',
    '[style.--wks-rest.px]': 'restHeight()',
  },
})
export class WakeSliderComponent {
  value = model(0);
  min = input(0);
  max = input(100);
  /** Snap interval. 0 = continuous. */
  step = input(0);
  /** Arrow-key increment (Shift = ×10). Defaults to `step`, or 1% of the range. */
  keyStep = input<number | null>(null);
  orientation = input<WakeSliderOrientation>('horizontal');
  /* how many bars make the track */
  bars = input<number | 'auto'>('auto');
  /* how high the wake rises, 0..100 */
  wake = input(60);
  /** Bar height at rest, px. The track reserves 2.6× this for the wake. */
  restHeight = input(H);
  /** Show the reading beside the bars. */
  showValue = input(true);
  disabled = input(false);
  ariaLabel = input('Value');
  /** Formats the value for the reading, tooltip and `aria-valuetext`. */
  formatValue = input<(value: number) => string>((v) => String(Math.round(v)));

  /** Emits continuously while the user drags. */
  valueInput = output<number>();
  /** Emits once a drag ends or a key is pressed: the value to apply. */
  committed = output<number>();

  private track = viewChild.required<ElementRef<HTMLElement>>('track');
  private els = viewChildren<ElementRef<HTMLElement>>('bar');

  readonly dragging = signal(false);
  readonly keyboardActive = signal(false);
  private dragValue = signal<number | null>(null);
  private length = signal(0);
  private keyTimer?: ReturnType<typeof setTimeout>;
  /* the wake is motion for its own sake: skip it when asked to */
  private reducedMotion =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  readonly vertical = computed(() => this.orientation() === 'vertical');
  readonly active = computed(() => this.dragging() || this.keyboardActive());

  readonly n = computed(() => {
    const bars = this.bars();
    if (bars !== 'auto') return Math.round(clamp(bars, 12, 64));
    /* as many as fit at the original pitch */
    return Math.max(12, Math.floor((this.length() + GAP) / (BAR + GAP)));
  });
  readonly barIdx = computed(() => Array.from({ length: this.n() }, (_, i) => i));

  readonly shownValue = computed(() => this.clampValue(this.dragValue() ?? this.value()));
  readonly ratio = computed(() => {
    const span = this.max() - this.min();
    return span > 0 ? clamp((this.shownValue() - this.min()) / span, 0, 1) : 0;
  });
  readonly lit = computed(() => Math.round(this.ratio() * (this.n() - 1)));
  readonly valueText = computed(() => this.formatValue()(this.shownValue()));

  private st = {
    energy: new Float32Array(0),
    down: false,
    pointerId: -1,
    lastPos: 0,
    lastT: 0,
    speed: 0,
    raf: 0,
    startValue: 0,
  };

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const el = this.track().nativeElement;
      const measure = () => {
        const r = el.getBoundingClientRect();
        this.length.set(this.vertical() ? r.height : r.width);
      };
      measure();
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      destroyRef.onDestroy(() => ro.disconnect());
    });
    destroyRef.onDestroy(() => {
      cancelAnimationFrame(this.st.raf);
      clearTimeout(this.keyTimer);
    });
  }

  /* a new bar count is a new row */
  private energy(): Float32Array {
    const n = this.n();
    if (this.st.energy.length !== n) this.st.energy = new Float32Array(n);
    return this.st.energy;
  }

  private loop(): void {
    const s = this.st;
    if (s.raf) return;
    let prev = performance.now();
    const run = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      let live = false;
      const fall = Math.exp(-dt * 6.5);
      const energy = this.energy();
      const els = this.els();
      const axis = this.vertical() ? 'scaleX' : 'scaleY';
      for (let i = 0; i < energy.length; i++) {
        energy[i] *= fall;
        if (energy[i] < 0.002) energy[i] = 0;
        else live = true;
        const b = els[i]?.nativeElement;
        /* up to 2.6 times as tall at the very top of the knob */
        if (b) b.style.transform = `${axis}(${(1 + energy[i] * 1.6).toFixed(3)})`;
      }
      s.raf = live || s.down ? requestAnimationFrame(run) : 0;
    };
    s.raf = requestAnimationFrame(run);
  }

  /* move the value to a fraction, waking every bar it passes */
  private to(f: number, speed: number): number {
    const n = this.n();
    const energy = this.energy();
    f = clamp(f, 0, 1);
    const from = this.ratio();
    const a = Math.round(from * (n - 1)),
      b = Math.round(f * (n - 1));
    /* how hard: the drag's speed in bars per second, through a
       curve that saturates, scaled by the knob */
    const push = this.reducedMotion ? 0 : (1 - Math.exp(-speed / 900)) * (this.wake() / 60);
    const lo = Math.min(a, b),
      hi = Math.max(a, b);
    for (let i = lo; i <= hi; i++) energy[i] = Math.max(energy[i], push);
    this.loop();
    return this.snap(this.min() + f * (this.max() - this.min()));
  }

  private frac(e: PointerEvent): number {
    const r = this.track().nativeElement.getBoundingClientRect();
    return this.vertical()
      ? r.height > 0
        ? (r.bottom - e.clientY) / r.height
        : 0
      : r.width > 0
        ? (e.clientX - r.left) / r.width
        : 0;
  }

  private pos(e: PointerEvent): number {
    return this.vertical() ? e.clientY : e.clientX;
  }

  onPointerDown(e: PointerEvent): void {
    if (this.disabled() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const s = this.st;
    const el = e.currentTarget as HTMLElement;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* a scripted pointer */
    }
    el.focus({ preventScroll: true });
    e.preventDefault();
    s.down = true;
    s.pointerId = e.pointerId;
    s.lastPos = this.pos(e);
    s.lastT = performance.now();
    s.speed = 0;
    s.startValue = this.value();
    this.dragging.set(true);
    this.setDrag(this.to(this.frac(e), 0));
  }

  onPointerMove(e: PointerEvent): void {
    const s = this.st;
    if (!s.down || e.pointerId !== s.pointerId) return;
    const now = performance.now();
    const dt = Math.max(0.008, (now - s.lastT) / 1000);
    /* speed in px per second, smoothed so one jittery frame
       cannot fake a fling */
    const v = Math.abs(this.pos(e) - s.lastPos) / dt;
    s.speed = s.speed * 0.5 + v * 0.5;
    s.lastPos = this.pos(e);
    s.lastT = now;
    this.setDrag(this.to(this.frac(e), s.speed));
  }

  onPointerUp(e: PointerEvent): void {
    if (!this.st.down) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* never captured */
    }
    this.finishDrag(true);
  }

  onPointerCancel(): void {
    if (!this.st.down) return;
    this.finishDrag(false);
  }

  onKeyDown(e: KeyboardEvent): void {
    if (this.disabled()) return;
    const step =
      (this.keyStep() ?? (this.step() || (this.max() - this.min()) / 100)) * (e.shiftKey ? 10 : 1);
    const value = this.shownValue();
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = value + step;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = value - step;
    if (e.key === 'PageUp') next = value + step * 10;
    if (e.key === 'PageDown') next = value - step * 10;
    if (e.key === 'Home') next = this.min();
    if (e.key === 'End') next = this.max();
    if (next === null) return;
    e.preventDefault();
    const span = this.max() - this.min();
    /* a key press is a small, quick step: a little wake */
    const v = this.snap(next);
    this.to(span > 0 ? (v - this.min()) / span : 0, 600);
    this.value.set(v);
    this.committed.emit(v);
    // Show the tooltip briefly so keyboard users see the new value too.
    this.keyboardActive.set(true);
    clearTimeout(this.keyTimer);
    this.keyTimer = setTimeout(() => this.keyboardActive.set(false), 900);
  }

  private setDrag(v: number): void {
    if (v !== this.dragValue()) {
      this.dragValue.set(v);
      this.valueInput.emit(v);
    }
  }

  private finishDrag(commit: boolean): void {
    const v = this.dragValue();
    this.st.down = false;
    this.dragging.set(false);
    this.dragValue.set(null);
    if (commit && v !== null) {
      this.value.set(v);
      this.committed.emit(v);
    } else {
      this.value.set(this.st.startValue);
    }
  }

  private snap(v: number): number {
    const step = this.step();
    return this.clampValue(step > 0 ? this.min() + Math.round((v - this.min()) / step) * step : v);
  }

  private clampValue(v: number): number {
    const lo = this.min();
    const hi = Math.max(lo, this.max());
    return Number.isFinite(v) ? clamp(v, lo, hi) : lo;
  }
}
