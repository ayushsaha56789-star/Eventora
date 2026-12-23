import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LUCIDE_ICONS, LucideDynamicIcon } from '@lucide/angular';
import { FALLBACK_ICON, provideAppIcons } from './icons';

@Component({
  imports: [LucideDynamicIcon],
  template: `<svg [lucideIcon]="name()"></svg>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class IconHost {
  readonly name = signal('cake');
}

describe('provideAppIcons', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ providers: [provideAppIcons()] });
  });

  afterEach(() => warn.mockRestore());

  function draw(name: string): SVGElement {
    const fixture = TestBed.createComponent(IconHost);
    fixture.componentInstance.name.set(name);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('svg') as SVGElement;
  }

  it('draws a registered icon by its name', () => {
    expect(draw('cake').classList).toContain('lucide-cake');
    expect(warn).not.toHaveBeenCalled();
  });

  it('draws registered aliases, as the seed data uses them', () => {
    expect(draw('music').classList).toContain('lucide-eighth-notes');
    expect(draw('building-2').classList).toContain('lucide-building-complex');
    expect(warn).not.toHaveBeenCalled();
  });

  it('draws the fallback for a name it does not know, instead of breaking the page', () => {
    const svg = draw('utensils');

    expect(svg.classList).toContain(`lucide-${FALLBACK_ICON}`);
    expect(svg.querySelectorAll('path').length).toBeGreaterThan(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain("'utensils'");
  });

  it('warns once per unknown name', () => {
    draw('utensils');
    draw('utensils');
    draw('no-such-icon');

    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('leaves names that are not icon names alone, as Angular looks some up itself', () => {
    const icons = TestBed.inject(LUCIDE_ICONS) as Record<string, unknown>;

    expect('ngOnDestroy' in icons).toBe(false);
    expect(icons['ngOnDestroy']).toBeUndefined();
    expect(icons['constructor']).toBe(Object);
    expect(icons['Cake']).toBeUndefined();
    expect('cake' in icons).toBe(true);
    expect('utensils' in icons).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });
});
