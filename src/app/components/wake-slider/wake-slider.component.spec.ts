import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { WakeSliderComponent, WakeSliderOrientation } from './wake-slider.component';

@Component({
  standalone: true,
  imports: [WakeSliderComponent],
  template: `<app-wake-slider
    [value]="value()"
    [max]="200"
    [keyStep]="5"
    [orientation]="orientation()"
    (committed)="committed.push($event)"
  />`,
})
class HostComponent {
  value = signal(50);
  orientation = signal<WakeSliderOrientation>('horizontal');
  committed: number[] = [];
}

describe('WakeSliderComponent', () => {
  function setup() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement.querySelector('app-wake-slider');
    const slider = fixture.debugElement.children[0].componentInstance as WakeSliderComponent;
    return { fixture, el, slider, host: fixture.componentInstance };
  }

  it('exposes slider semantics and ratio', () => {
    const { el } = setup();
    expect(el.getAttribute('role')).toBe('slider');
    expect(el.getAttribute('aria-valuenow')).toBe('50');
    expect(el.style.getPropertyValue('--ws-ratio')).toBe('0.25');
  });

  it('steps with the keyboard and commits', () => {
    const { el, fixture, host } = setup();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    fixture.detectChanges();
    expect(host.committed).toEqual([55, 200]);
    expect(el.classList).toContain('active');
  });

  it('maps a vertical pointer position bottom-up and commits on release', () => {
    const { el, fixture, slider, host } = setup();
    host.orientation.set('vertical');
    fixture.detectChanges();
    spyOn(el, 'getBoundingClientRect').and.returnValue(
      { left: 0, right: 20, top: 0, bottom: 100, width: 20, height: 100 } as DOMRect,
    );
    spyOn(el, 'setPointerCapture');
    const ev = (clientY: number) => ({ pointerId: 1, pointerType: 'touch', clientX: 10, clientY, preventDefault() {} }) as unknown as PointerEvent;
    slider.onPointerDown(ev(50));
    expect(slider.dragging()).toBeTrue();
    expect(slider.shownValue()).toBe(100);
    // External updates must not move the thumb mid-drag.
    host.value.set(10);
    fixture.detectChanges();
    expect(slider.shownValue()).toBe(100);
    slider.onPointerUp(ev(25));
    expect(host.committed).toEqual([150]);
    expect(slider.dragging()).toBeFalse();
  });
});
