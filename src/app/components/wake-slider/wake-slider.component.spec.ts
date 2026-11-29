import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { WakeSliderComponent, WakeSliderOrientation } from './wake-slider.component';

@Component({
  standalone: true,
  imports: [WakeSliderComponent],
  template: `<div style="width: 300px; height: 200px">
    <app-wake-slider
      [value]="value()"
      [max]="200"
      [keyStep]="5"
      [bars]="bars()"
      [orientation]="orientation()"
      (committed)="committed.push($event)"
    />
  </div>`,
})
class HostComponent {
  value = signal(50);
  bars = signal<number | 'auto'>(20);
  orientation = signal<WakeSliderOrientation>('horizontal');
  committed: number[] = [];
}

describe('WakeSliderComponent', () => {
  function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement.querySelector('app-wake-slider');
    const track = host.querySelector('.wks-track') as HTMLElement;
    const slider = fixture.debugElement.query((d) => d.componentInstance instanceof WakeSliderComponent)
      .componentInstance as WakeSliderComponent;
    return { fixture, host, track, slider, cmp: fixture.componentInstance };
  }

  it('renders bars lit up to the value and exposes slider semantics', () => {
    const { host, track } = setup();
    expect(track.getAttribute('role')).toBe('slider');
    expect(track.getAttribute('aria-valuenow')).toBe('50');
    expect(host.style.getPropertyValue('--wks-ratio')).toBe('0.25');
    const bars = track.querySelectorAll('.wks-bar');
    expect(bars.length).toBe(20);
    // round(0.25 * 19) = 5 → bars 0..5 lit
    expect(track.querySelectorAll('.wks-bar[data-on]').length).toBe(6);
    expect(host.querySelector('.wks-value')?.textContent?.trim()).toBe('50');
  });

  it('clamps an explicit bar count to 12..64', () => {
    const { fixture, track, cmp } = setup();
    cmp.bars.set(4);
    fixture.detectChanges();
    expect(track.querySelectorAll('.wks-bar').length).toBe(12);
  });

  it('steps with the keyboard and commits', () => {
    const { track, fixture, cmp, host } = setup();
    track.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    track.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true }));
    track.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    fixture.detectChanges();
    expect(cmp.committed).toEqual([55, 105, 200]);
    expect(host.classList).toContain('active');
  });

  it('maps a vertical pointer position bottom-up and commits on release', () => {
    const { track, fixture, slider, cmp } = setup();
    cmp.orientation.set('vertical');
    fixture.detectChanges();
    spyOn(track, 'getBoundingClientRect').and.returnValue({
      left: 0, right: 52, top: 0, bottom: 100, width: 52, height: 100,
    } as DOMRect);
    const ev = (clientY: number) =>
      ({ pointerId: 1, pointerType: 'touch', clientX: 10, clientY, currentTarget: track,
        preventDefault() {} }) as unknown as PointerEvent;
    slider.onPointerDown(ev(50));
    expect(slider.dragging()).toBeTrue();
    expect(slider.shownValue()).toBe(100);
    // External updates must not move the reading mid-drag.
    cmp.value.set(10);
    fixture.detectChanges();
    expect(slider.shownValue()).toBe(100);
    slider.onPointerMove(ev(25));
    slider.onPointerUp(ev(25));
    expect(cmp.committed).toEqual([150]);
    expect(slider.dragging()).toBeFalse();
  });
});
