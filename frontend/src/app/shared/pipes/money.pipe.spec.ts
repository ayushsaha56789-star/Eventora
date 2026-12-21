import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MoneyPipe } from './money.pipe';

@Component({
  imports: [MoneyPipe],
  template: `<p>{{ amount() | money }}</p>`,
})
class Host {
  readonly amount = signal<number | null>(13_500);
}

describe('MoneyPipe', () => {
  const pipe = new MoneyPipe();

  it('formats whole rupees and amounts with paise', () => {
    expect(pipe.transform(13_500)).toBe('₹13,500');
    expect(pipe.transform(1250.5)).toBe('₹1,250.50');
    expect(pipe.transform(150_000)).toBe('₹1,50,000');
    expect(pipe.transform(0)).toBe('₹0');
  });

  it('rounds to paise', () => {
    expect(pipe.transform(99.999)).toBe('₹100');
    expect(pipe.transform(0.1 + 0.2)).toBe('₹0.30');
  });

  it('renders nothing for a missing amount', () => {
    expect(pipe.transform(null)).toBe('');
    expect(pipe.transform(undefined)).toBe('');
    expect(pipe.transform(Number.NaN)).toBe('');
  });

  it('updates in a template when the amount changes', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const p = (fixture.nativeElement as HTMLElement).querySelector('p')!;
    expect(p.textContent).toBe('₹13,500');

    fixture.componentInstance.amount.set(1250.5);
    fixture.detectChanges();
    expect(p.textContent).toBe('₹1,250.50');

    fixture.componentInstance.amount.set(null);
    fixture.detectChanges();
    expect(p.textContent).toBe('');
  });
});
