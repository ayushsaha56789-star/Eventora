import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { provideTestUi } from '../../../testing/test-providers';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { formatInr, priceUnitKey } from './price';

describe('formatInr', () => {
  it('groups rupees the Indian way, without paise', () => {
    expect(formatInr(150000)).toBe('₹1,50,000');
    expect(formatInr(650)).toBe('₹650');
    expect(formatInr(1234.6)).toBe('₹1,235');
  });
});

describe('priceUnitKey', () => {
  it('maps per-unit prices to their suffix key and fixed prices to null', () => {
    expect(priceUnitKey('PER_GUEST')).toBe('price.perGuest');
    expect(priceUnitKey('PER_HOUR')).toBe('price.perHour');
    expect(priceUnitKey('PER_DAY')).toBe('price.perDay');
    expect(priceUnitKey('FIXED')).toBeNull();
    expect(priceUnitKey(null)).toBeNull();
  });
});

describe('PricePipe', () => {
  let pipe: PricePipe;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTestUi(), PricePipe] });
    pipe = TestBed.inject(PricePipe);
  });

  it('formats a fixed price', () => {
    expect(pipe.transform(150000)).toBe('₹1,50,000');
    expect(pipe.transform(150000, 'FIXED')).toBe('₹1,50,000');
  });

  it('adds a translated unit suffix that follows the language', async () => {
    expect(pipe.transform(650, 'PER_GUEST')).toBe('₹650 / guest');
    await firstValueFrom(TestBed.inject(TranslateService).use('hi'));
    expect(pipe.transform(650, 'PER_GUEST')).toBe('₹650 / मेहमान');
  });

  it('renders nothing for a missing amount', () => {
    expect(pipe.transform(null)).toBe('');
    expect(pipe.transform(undefined)).toBe('');
    expect(pipe.transform(Number.NaN)).toBe('');
  });
});
