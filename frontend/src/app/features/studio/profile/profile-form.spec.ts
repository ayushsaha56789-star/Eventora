import { FormControl, FormGroup } from '@angular/forms';
import { VendorProfileForm } from '../../../core/api/studio.models';
import { testCategory } from '../../../../testing/fixtures';
import { testProfileForm } from '../../../../testing/studio-fixtures';
import {
  areaNotBase,
  httpsUrl,
  indianMobile,
  instagramHandle,
  listFieldErrors,
  maxItems,
  minTrimmed,
  normalizePhone,
  sameProfile,
  stripAt,
  toRequest,
  valuesOf,
} from './profile-form';

describe('profile form helpers', () => {
  it('accepts Indian mobile numbers with or without +91, 0 and spaces', () => {
    for (const ok of ['', '9876543210', '+91 98765 43210', '098765 43210', '6000000000']) {
      expect(indianMobile(new FormControl(ok))).toBeNull();
    }
    for (const bad of ['12345', '5876543210', '98765432101', '+1 202 555 0101', '98765-43210']) {
      expect(indianMobile(new FormControl(bad))).toEqual({ mobile: true });
    }
  });

  it('normalizes a phone number to its 10 digits', () => {
    expect(normalizePhone('+91 98765 43210')).toBe('9876543210');
    expect(normalizePhone('098765 43210')).toBe('9876543210');
    expect(normalizePhone('  ')).toBeNull();
  });

  it('only accepts full https:// links', () => {
    expect(httpsUrl(new FormControl(''))).toBeNull();
    expect(httpsUrl(new FormControl('https://beat-bazaar.in'))).toBeNull();
    for (const bad of ['http://beat-bazaar.in', 'beat-bazaar.in', 'https://localhost', 'https://beat bazaar.in']) {
      expect(httpsUrl(new FormControl(bad))).toEqual({ https: true });
    }
  });

  it('checks Instagram handles, allowing a leading @', () => {
    expect(instagramHandle(new FormControl('@beat.bazaar_1'))).toBeNull();
    expect(instagramHandle(new FormControl('beat bazaar'))).toEqual({ instagram: true });
    expect(stripAt(' @@beatbazaar ')).toBe('beatbazaar');
  });

  it('counts trimmed length for minimums and list sizes for maximums', () => {
    expect(minTrimmed(2)(new FormControl(' a '))).toEqual({ minlength: { requiredLength: 2, actualLength: 1 } });
    expect(minTrimmed(2)(new FormControl('   '))).toBeNull();
    expect(maxItems(2, 'tooMany')(new FormControl(['a', 'b', 'c']))).toEqual({ tooMany: { max: 2 } });
    expect(maxItems(2, 'tooMany')(new FormControl(['a', 'b']))).toBeNull();
  });

  it('refuses a service area that is the base city', () => {
    const group = new FormGroup({
      city: new FormControl('Delhi'),
      serviceAreas: new FormControl<string[]>(['Noida', ' delhi '], { validators: areaNotBase }),
    });
    // The check needs the parent group, which doesn't exist yet when the control is created.
    group.controls.serviceAreas.updateValueAndValidity();
    expect(group.controls.serviceAreas.errors).toEqual({ areaIsBase: { area: ' delhi ' } });

    group.controls.city.setValue('Gurugram');
    group.controls.serviceAreas.updateValueAndValidity();
    expect(group.controls.serviceAreas.errors).toBeNull();
  });

  it('builds a tidy request: trimmed, empty as null, main category first', () => {
    const values = {
      ...valuesOf(testProfileForm()),
      businessName: '  Beat Bazaar DJs ',
      tagline: '   ',
      phone: '+91 98765 43210',
      instagram: '@beatbazaar',
      categories: ['lighting', 'djs'],
      serviceAreas: ['Gurugram', '  '],
    };
    expect(toRequest(values, 3)).toEqual({
      businessName: 'Beat Bazaar DJs',
      tagline: null,
      description: 'Test description.',
      city: 'Delhi',
      address: '12 Test Street, Delhi',
      locationPrecision: 'AREA',
      phone: '9876543210',
      email: 'hello@beat-bazaar.test',
      website: 'https://beat-bazaar.test',
      instagram: 'beatbazaar',
      yearsInBusiness: 6,
      primaryCategory: 'djs',
      categories: ['djs', 'lighting'],
      serviceAreas: ['Gurugram'],
      cancellationPolicy: null,
      version: 3,
    });
  });

  it('sends the map choice, and starts from a rough area when the server has none', () => {
    expect(toRequest({ ...valuesOf(testProfileForm()), locationPrecision: 'EXACT' }, 1).locationPrecision).toBe('EXACT');
    const older = { ...testProfileForm(), locationPrecision: undefined } as unknown as VendorProfileForm;
    expect(valuesOf(older).locationPrecision).toBe('AREA');
  });

  it('puts the main category into the list when the server left it out', () => {
    const values = valuesOf(testProfileForm({ categories: [testCategory('lighting')] }));
    expect(values.categories).toEqual(['djs', 'lighting']);
  });

  it('treats whitespace, an @ and category order as no change', () => {
    const loaded = valuesOf(testProfileForm());
    expect(sameProfile({ ...loaded, tagline: `${loaded.tagline}  `, instagram: '@beatbazaar' }, loaded)).toBe(true);
    expect(sameProfile({ ...loaded, categories: ['lighting', 'djs'] }, loaded)).toBe(true);
    expect(sameProfile({ ...loaded, yearsInBusiness: 7 }, loaded)).toBe(false);
    expect(sameProfile({ ...loaded, locationPrecision: 'EXACT' }, loaded)).toBe(false);
  });

  it('puts list item errors on the list', () => {
    expect(
      listFieldErrors({ 'serviceAreas[3]': 'Too long.', 'serviceAreas[4]': 'Also bad.', phone: 'Invalid phone.' }),
    ).toEqual({ serviceAreas: 'Too long.', phone: 'Invalid phone.' });
  });
});
