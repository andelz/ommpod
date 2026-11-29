import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';

export type WakeSliderOrientation = 'horizontal' | 'vertical';

/**
 * Pointer-, touch- and keyboard-driven range slider.
 *
 * The track thickens while hovered or dragged. A softer "wake" layer trails
 * the fill, so fast drags leave a short trail behind them. While the user
 * drags (or steps with the keyboard), a tooltip next to the thumb shows the
 * value, formatted by `formatValue`.
 *
 * Use `[value]` to show external state and `(committed)` to act once the
 * user lets go. While a drag is in progress the slider ignores incoming
 * `value` updates, so a value that changes constantly (like playback time)
 * can't pull the thumb away from the pointer.
 *
 * With `orientation="vertical"` the minimum sits at the bottom. The host
 * fills its parent's height, so give the parent (or the host) a height.
 */
@Component({
  selector: 'app-wake-slider',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wake-slider.component.html',
  styleUrl: './wake-slider.component.scss',
  host: {
    role: 'slider',
    '[attr.tabindex]': 'disabled() ? -1 : 0',
    '[attr.aria-orientation]': 'orientation()',
    '[attr.aria-valuemin]': 'min()',
    '[attr.aria-valuemax]': 'max()',
    '[attr.aria-valuenow]': 'shownValue()',
    '[attr.aria-valuetext]': 'valueText()',
    '[attr.aria-label]': 'ariaLabel() || null',
    '[attr.aria-disabled]': 'disabled() || null',
    '[class.vertical]': 'orientation() === "vertical"',
    '[class.active]': 'active()',
    '[class.dragging]': 'dragging()',
    '[class.disabled]': 'disabled()',
    '[style.--ws-ratio]': 'ratio()',
    '(pointerdown)': 'onPointerDown($event)',
    '(pointermove)': 'onPointerMove($event)',
    '(pointerup)': 'onPointerUp($event)',
    '(pointercancel)': 'onPointerCancel($event)',
    '(lostpointercapture)': 'onPointerCancel($event)',
    '(keydown)': 'onKeyDown($event)',
    '(blur)': 'keyboardActive.set(false)',
  },
})
export class WakeSliderComponent {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);

  value = model(0);
  min = input(0);
  max = input(100);
  /** Snap interval. 0 = continuous. */
  step = input(0);
  /** Arrow-key increment. Defaults to `step`, or 1% of the range. */
  keyStep = input<number | null>(null);
  orientation = input<WakeSliderOrientation>('horizontal');
  disabled = input(false);
  ariaLabel = input('');
  /** Formats the value for the tooltip and `aria-valuetext`. */
  formatValue = input<(value: number) => string>((v) => String(Math.round(v)));

  /** Emits continuously while the user drags. */
  valueInput = output<number>();
  /** Emits once a drag ends or a key is pressed: the value to apply. */
  committed = output<number>();

  readonly dragging = signal(false);
  readonly keyboardActive = signal(false);
  private dragValue = signal<number | null>(null);
  private startValue = 0;
  private keyTimer?: ReturnType<typeof setTimeout>;

  readonly active = computed(() => this.dragging() || this.keyboardActive());
  readonly shownValue = computed(() => this.clamp(this.dragValue() ?? this.value()));
  readonly ratio = computed(() => {
    const span = this.max() - this.min();
    return span > 0 ? (this.shownValue() - this.min()) / span : 0;
  });
  readonly valueText = computed(() => this.formatValue()(this.shownValue()));

  onPointerDown(event: PointerEvent): void {
    if (this.disabled() || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const el = this.host.nativeElement;
    el.setPointerCapture(event.pointerId);
    el.focus({ preventScroll: true });
    event.preventDefault();
    this.startValue = this.value();
    this.dragging.set(true);
    this.updateFromPointer(event);
  }

  onPointerMove(event: PointerEvent): void {
    if (!this.dragging()) return;
    this.updateFromPointer(event);
  }

  onPointerUp(event: PointerEvent): void {
    if (!this.dragging()) return;
    this.updateFromPointer(event);
    this.finishDrag(true);
  }

  onPointerCancel(_event: PointerEvent): void {
    if (!this.dragging()) return;
    this.finishDrag(false);
  }

  onKeyDown(event: KeyboardEvent): void {
    if (this.disabled()) return;
    const step = this.keyStep() ?? (this.step() || (this.max() - this.min()) / 100);
    const big = step * 10;
    const current = this.shownValue();
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        next = current + step;
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        next = current - step;
        break;
      case 'PageUp':
        next = current + big;
        break;
      case 'PageDown':
        next = current - big;
        break;
      case 'Home':
        next = this.min();
        break;
      case 'End':
        next = this.max();
        break;
      default:
        return;
    }
    event.preventDefault();
    next = this.snap(next);
    this.value.set(next);
    this.committed.emit(next);
    // Show the tooltip briefly so keyboard users see the new value too.
    this.keyboardActive.set(true);
    clearTimeout(this.keyTimer);
    this.keyTimer = setTimeout(() => this.keyboardActive.set(false), 900);
  }

  private finishDrag(commit: boolean): void {
    const v = this.dragValue();
    this.dragging.set(false);
    this.dragValue.set(null);
    if (commit && v !== null) {
      this.value.set(v);
      this.committed.emit(v);
    } else {
      this.value.set(this.startValue);
    }
  }

  private updateFromPointer(event: PointerEvent): void {
    const rect = this.host.nativeElement.getBoundingClientRect();
    const r =
      this.orientation() === 'vertical'
        ? rect.height > 0
          ? (rect.bottom - event.clientY) / rect.height
          : 0
        : rect.width > 0
          ? (event.clientX - rect.left) / rect.width
          : 0;
    const ratio = Math.max(0, Math.min(1, r));
    const v = this.snap(this.min() + ratio * (this.max() - this.min()));
    if (v !== this.dragValue()) {
      this.dragValue.set(v);
      this.valueInput.emit(v);
    }
  }

  private snap(v: number): number {
    const step = this.step();
    const snapped = step > 0 ? this.min() + Math.round((v - this.min()) / step) * step : v;
    return this.clamp(snapped);
  }

  private clamp(v: number): number {
    const lo = this.min();
    const hi = Math.max(lo, this.max());
    return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;
  }
}
