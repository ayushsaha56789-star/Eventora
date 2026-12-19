import { Injectable, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';

/**
 * Route `title` values are i18n keys (for example `titles.vendors`). This strategy translates them,
 * appends the brand, and re-applies the title when the language changes.
 *
 * A page that shows a named thing (a vendor, an event type) can call {@link setPageTitle} once its
 * data has loaded; the name then replaces the route title until the next navigation.
 */
@Injectable({ providedIn: 'root' })
export class TranslatedTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly translate = inject(TranslateService);
  private lastKey: string | undefined;
  private pageTitle: string | null = null;

  constructor() {
    super();
    this.translate.onLangChange.subscribe(() => this.apply());
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.lastKey = this.buildTitle(snapshot);
    this.pageTitle = null;
    this.apply();
  }

  /** Shows `text` (already translated, or a proper name) as the page title; null restores the route title. */
  setPageTitle(text: string | null): void {
    this.pageTitle = text?.trim() || null;
    this.apply();
  }

  private apply(): void {
    const brand = 'Eventora';
    if (this.pageTitle) {
      this.title.setTitle(`${this.pageTitle} · ${brand}`);
      return;
    }
    if (!this.lastKey) {
      this.title.setTitle(brand);
      return;
    }
    const text = this.translate.instant(this.lastKey);
    const page = typeof text === 'string' && text !== this.lastKey ? text : '';
    this.title.setTitle(page ? `${page} · ${brand}` : brand);
  }
}
