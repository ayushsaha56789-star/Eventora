import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { provideTestUi } from '../../../testing/test-providers';
import { ApiError } from '../../core/api/api-error';
import { LanguageService } from '../../core/i18n/language.service';
import { ActionErrorAlert } from './booking-action';

const OVERPAYMENT = new ApiError(
  409,
  'OVERPAYMENT',
  'This would take the total above the agreed ₹12,500. The most that can be recorded now is ₹2,000.',
);

describe('ActionErrorAlert', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideTestUi()] });
  });

  afterEach(() => localStorage.clear());

  async function shown(error: ApiError, showServerMessage: boolean): Promise<string> {
    const fixture = TestBed.createComponent(ActionErrorAlert);
    fixture.componentRef.setInput('error', error);
    fixture.componentRef.setInput('showServerMessage', showServerMessage);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  }

  it("adds the server's explanation on English pages when asked to", async () => {
    expect(await shown(OVERPAYMENT, true)).toContain('The most that can be recorded now is ₹2,000.');
    expect(await shown(OVERPAYMENT, false)).not.toContain('The most that can be recorded');
  });

  it('leaves the English explanation out on Hindi pages', async () => {
    await firstValueFrom(TestBed.inject(LanguageService).use('hi'));
    const text = await shown(OVERPAYMENT, true);

    expect(text).not.toContain('The most that can be recorded');
    expect(text.trim().length).toBeGreaterThan(0);
    expect(text).not.toContain('errors.OVERPAYMENT');
  });
});
