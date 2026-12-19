import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTestUi } from '../../testing/test-providers';
import { SiteHeader } from './site-header';

@Component({ imports: [SiteHeader], template: '<ev-site-header />' })
class Page {}

describe('SiteHeader', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideTestUi(),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: Page },
          { path: 'vendors', component: Page },
        ]),
      ],
    });
  });

  /** Labels of the desktop nav links that show as active. */
  function activeLinks(root: Element | null): string[] {
    return [...(root?.querySelectorAll('nav ul a.bg-lavender') ?? [])].map((a) =>
      a.textContent!.trim(),
    );
  }

  it('marks only Home as active on the home page', async () => {
    const harness = await RouterTestingHarness.create('/');
    expect(activeLinks(harness.routeNativeElement)).toEqual(['Home']);
    const current = harness.routeNativeElement?.querySelectorAll('nav ul a[aria-current="page"]');
    expect([...(current ?? [])].map((a) => a.textContent!.trim())).toEqual(['Home']);
  });

  it('marks only Vendors as active on the vendors page', async () => {
    const harness = await RouterTestingHarness.create('/vendors');
    expect(activeLinks(harness.routeNativeElement)).toEqual(['Vendors']);
  });

  it('never marks section links as active, even at their fragment', async () => {
    const harness = await RouterTestingHarness.create('/#faq');
    expect(activeLinks(harness.routeNativeElement)).not.toContain('FAQ');
  });
});
