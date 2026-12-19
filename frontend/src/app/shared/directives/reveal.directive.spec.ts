import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RevealDirective } from './reveal.directive';

@Component({
  imports: [RevealDirective],
  template: `
    <section evReveal><p>Single</p></section>
    <ul evReveal="stagger"><li>One</li><li>Two</li></ul>
  `,
})
class Host {}

describe('RevealDirective', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  function hidden(el: Element): boolean {
    const style = (el as HTMLElement).style;
    return style.visibility === 'hidden' || style.opacity === '0';
  }

  it('never hides content when the user prefers reduced motion', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query }));
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });

    const root = await render();
    for (const el of root.querySelectorAll('section, li')) {
      expect(hidden(el)).toBe(false);
    }
  });

  it('leaves content visible where IntersectionObserver is missing', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
    vi.stubGlobal('IntersectionObserver', undefined);

    const root = await render();
    for (const el of root.querySelectorAll('section, li')) {
      expect(hidden(el)).toBe(false);
    }
  });

  it('hides content until it scrolls into view when motion is allowed', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
    vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });

    const root = await render();
    expect(hidden(root.querySelector('section')!)).toBe(true);
    expect(Array.from(root.querySelectorAll('li')).every(hidden)).toBe(true);
    // The stagger host itself stays visible; only its children animate.
    expect(hidden(root.querySelector('ul')!)).toBe(false);
  });
});
