import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { COMPARE_LIMIT, CompareItem, CompareStore } from '../../core/compare/compare.store';
import { NoticeService } from '../../core/notice/notice.service';

/** Adds a package to (or removes it from) the compare tray. */
@Component({
  selector: 'ev-compare-toggle',
  imports: [LucideDynamicIcon, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    <button
      type="button"
      class="btn btn-sm relative z-10"
      [class]="added() ? 'btn-primary' : 'btn-secondary'"
      [attr.aria-pressed]="added()"
      [attr.aria-label]="'compare.toggleNamed' | translate: { name: item().name }"
      (click)="toggle()"
    >
      <svg [lucideIcon]="added() ? 'check' : 'git-compare-arrows'" [size]="16"></svg>
      {{ 'compare.toggle' | translate }}
    </button>
  `,
})
export class CompareToggle {
  private readonly store = inject(CompareStore);
  private readonly notices = inject(NoticeService);
  readonly item = input.required<CompareItem>();

  protected readonly added = computed(() => this.store.ids().includes(this.item().id));

  protected toggle(): void {
    const item = this.item();
    if (this.added()) {
      this.store.remove(item.id);
      return;
    }
    if (this.store.add(item) === 'full') {
      this.notices.show({
        tone: 'info',
        key: 'compare.full',
        params: { max: COMPARE_LIMIT },
        action: { key: 'compare.openNow', link: '/compare', queryParams: { ids: this.store.ids().join(',') } },
      });
    }
  }
}
