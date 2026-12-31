import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTestUi } from '../../../testing/test-providers';
import { MODE_STORAGE_KEY, THEME_STORAGE_KEY, ThemeService } from '../../core/theme/theme.service';
import { ThemePicker } from './theme-picker';

describe('ThemePicker', () => {
  let fixture: ComponentFixture<ThemePicker>;

  function render(): HTMLElement {
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function trigger(): HTMLButtonElement {
    return render().querySelector('button[aria-label="Theme and colours"]') as HTMLButtonElement;
  }

  function panel(): HTMLElement | null {
    return render().querySelector('[role="group"][aria-label="Look and feel"]');
  }

  function radio(label: string): HTMLInputElement {
    const match = [...render().querySelectorAll('label')].find((el) => el.textContent?.trim() === label);
    return match?.querySelector('input[type="radio"]') as HTMLInputElement;
  }

  function choose(label: string): void {
    const input = radio(label);
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    TestBed.tick();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideTestUi()] });
    fixture = TestBed.createComponent(ThemePicker);
    document.body.append(fixture.nativeElement);
  });

  afterEach(() => {
    fixture.destroy();
    localStorage.clear();
    document.documentElement.classList.remove('dark', 'theme-switching');
    document.documentElement.removeAttribute('data-theme');
  });

  it('opens a labelled panel from the header button', () => {
    const button = trigger();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(panel()).toBeNull();

    button.click();

    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    const open = panel();
    expect(open).not.toBeNull();
    expect(trigger().getAttribute('aria-controls')).toBe(open!.id);
    expect(open!.textContent).toContain('Saved on this device');
    expect([...open!.querySelectorAll('legend')].map((l) => l.textContent?.trim())).toEqual(['Mode', 'Colour']);
  });

  it('marks the current choices', () => {
    trigger().click();

    expect(radio('Auto').checked).toBe(true);
    expect(radio('Grape').checked).toBe(true);
    expect(radio('Dark').checked).toBe(false);
  });

  it('switches to dark mode and remembers it', () => {
    trigger().click();
    choose('Dark');

    expect(TestBed.inject(ThemeService).mode()).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem(MODE_STORAGE_KEY)).toBe('dark');
  });

  it('switches the colour theme', () => {
    trigger().click();
    choose('Ocean');

    expect(document.documentElement.getAttribute('data-theme')).toBe('ocean');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('ocean');
    expect(radio('Ocean').checked).toBe(true);
  });

  it('closes on Escape and gives focus back to the button', () => {
    trigger().click();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it('closes on a click outside but not on a click inside', () => {
    trigger().click();

    panel()!.click();
    expect(panel()).not.toBeNull();

    document.body.click();
    expect(panel()).toBeNull();
  });

  it('shows the controls directly when inline', () => {
    fixture.componentRef.setInput('inline', true);

    expect(render().querySelector('button')).toBeNull();
    expect(panel()).not.toBeNull();
    expect(radio('Light')).toBeTruthy();
    expect(radio('Matcha')).toBeTruthy();
  });
});
