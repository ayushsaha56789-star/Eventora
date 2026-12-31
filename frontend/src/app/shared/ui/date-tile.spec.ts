import { TestBed } from '@angular/core/testing';
import { provideTestUi } from '../../../testing/test-providers';
import { DateTile } from './date-tile';

describe('DateTile', () => {
  function render(date: string): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideTestUi()] });
    const fixture = TestBed.createComponent(DateTile);
    fixture.componentRef.setInput('date', date);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the month and day of a calendar date without shifting it', () => {
    const el = render('2027-01-09');
    const time = el.querySelector('time') as HTMLTimeElement;
    expect(time.getAttribute('datetime')).toBe('2027-01-09');
    const visible = [...time.querySelectorAll('[aria-hidden="true"]')].map((s) => s.textContent?.trim());
    expect(visible).toContain('Jan');
    expect(visible).toContain('9');
    expect(time.querySelector('.sr-only')?.textContent).toContain('Saturday');
  });

  it('renders nothing for a value that is not a date', () => {
    expect(render('soon').querySelector('time')).toBeNull();
  });
});
