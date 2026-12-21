import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { TranslateService } from '@ngx-translate/core';
import { provideTestUi } from '../../../testing/test-providers';
import { RatingStars, formatRating } from './rating-stars';
import { StarInput } from './star-input';

@Component({
  imports: [RatingStars, StarInput, ReactiveFormsModule],
  template: `
    <ev-rating-stars id="shown" [value]="value()" />
    <ev-star-input name="pick" labelledBy="pick-label" [formControl]="rating" />
  `,
})
class Host {
  readonly value = signal<number | null>(4.5);
  readonly rating = new FormControl<number | null>(3);
}

describe('rating stars', () => {
  let fixture: ComponentFixture<Host>;
  const t = (key: string, params?: Record<string, unknown>) =>
    TestBed.inject(TranslateService).instant(key, params) as string;

  async function render(): Promise<HTMLElement> {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTestUi()] });
    fixture = TestBed.createComponent(Host);
  });

  it('formats a rating with at most one decimal', () => {
    expect(formatRating(4.5, 'en-IN')).toBe('4.5');
    expect(formatRating(4, 'en-IN')).toBe('4');
    expect(formatRating(4.66, 'en-IN')).toBe('4.7');
  });

  it('reads the value out loud, and says when there is none', async () => {
    let root = await render();
    const img = root.querySelector('#shown [role="img"]')!;
    expect(img.getAttribute('aria-label')).toBe(t('reviews.stars.label', { value: '4.5' }));
    expect((root.querySelector('#shown [aria-hidden="true"].absolute') as HTMLElement).style.width).toBe('90%');

    fixture.componentInstance.value.set(null);
    root = await render();
    expect(root.querySelector('#shown [role="img"]')!.getAttribute('aria-label')).toBe(t('reviews.stars.none'));
  });

  it('picks stars like a native radio group, both ways', async () => {
    let root = await render();
    const radios = Array.from(root.querySelectorAll<HTMLInputElement>('ev-star-input input[type="radio"]'));
    expect(radios.map((r) => r.checked)).toEqual([false, false, true, false, false]);
    expect(root.querySelector('[role="radiogroup"]')!.getAttribute('aria-labelledby')).toBe('pick-label');
    expect(root.querySelector('[role="radiogroup"]')!.textContent).toContain(t('reviews.stars.word.3'));

    radios[4].checked = true;
    radios[4].dispatchEvent(new Event('change'));
    root = await render();
    expect(fixture.componentInstance.rating.value).toBe(5);
    expect(root.querySelector('[role="radiogroup"]')!.textContent).toContain(t('reviews.stars.word.5'));

    fixture.componentInstance.rating.disable();
    root = await render();
    expect(radios.every((r) => r.disabled)).toBe(true);
  });
});
