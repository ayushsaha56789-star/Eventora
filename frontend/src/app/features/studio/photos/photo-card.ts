import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { ApiError, isEndpointPending } from '../../../core/api/api-error';
import { StudioApi } from '../../../core/api/studio-api';
import { MEDIA_LIMITS, VendorMedia } from '../../../core/api/studio.models';
import { LanguageService } from '../../../core/i18n/language.service';
import { NoticeService } from '../../../core/notice/notice.service';
import { EvDateTimePipe } from '../../../shared/pipes/date-time.pipes';
import { ActionErrorAlert, ActionRunner } from '../../bookings/booking-action';
import { formatFileSize } from './photo-upload';

/**
 * One gallery photo: the picture (with a "Cover" badge), its caption edited in place, "Make cover"
 * and delete behind an inline "Are you sure?" row. Tells the page only what the server confirmed.
 */
@Component({
  selector: 'ev-photo-card',
  imports: [ReactiveFormsModule, LucideDynamicIcon, TranslatePipe, EvDateTimePipe, ActionErrorAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let m = photo();
    @let n = index() + 1;
    @let busy = runner.busy() !== null;
    <article
      tabindex="-1"
      data-card
      class="card group flex h-full flex-col overflow-hidden outline-none focus-visible:ring-4 focus-visible:ring-brand-500/30"
      [class.ring-gradient]="m.cover"
      [attr.aria-labelledby]="base() + '-title'"
      [attr.aria-busy]="busy"
    >
      <div class="relative aspect-[4/3] overflow-hidden bg-lavender">
        @if (!broken()) {
          <img
            [src]="m.url"
            [alt]="m.caption || ('studioPhotos.card.alt' | translate: { n })"
            [attr.width]="m.width"
            [attr.height]="m.height"
            loading="lazy"
            decoding="async"
            class="size-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-105"
            (error)="broken.set(true)"
          />
        } @else {
          <div
            class="grid size-full place-items-center text-ink-mute"
            role="img"
            [attr.aria-label]="m.caption || ('studioPhotos.card.alt' | translate: { n })"
          >
            <span class="flex flex-col items-center gap-2 text-sm" aria-hidden="true">
              <svg lucideIcon="image-off" [size]="30"></svg>
              {{ 'studioPhotos.card.broken' | translate }}
            </span>
          </div>
        }
        @if (m.cover) {
          <span class="badge absolute top-3 left-3 border-0 bg-linear-to-r from-brand-600 to-accent-600 text-white shadow-pop-sm">
            <svg lucideIcon="star" [size]="12"></svg>
            {{ 'studioPhotos.card.cover' | translate }}
          </span>
        }
      </div>

      <div class="flex flex-1 flex-col gap-3 p-4">
        <h3 [id]="base() + '-title'" class="sr-only">
          {{ (m.cover ? 'studioPhotos.card.titleCover' : 'studioPhotos.card.title') | translate: { n } }}
        </h3>

        @if (editing()) {
          <form class="flex flex-col gap-2" novalidate (submit)="saveCaption($event)">
            <div class="flex items-baseline justify-between gap-2">
              <label [for]="base() + '-caption'" class="field-label mb-0">{{ 'studioPhotos.card.caption' | translate }}</label>
              <span
                [id]="base() + '-count'"
                class="text-xs tabular-nums"
                [class]="captionLength() >= captionMax ? 'text-warning' : 'text-ink-mute'"
              >
                {{ 'studioPhotos.card.counter' | translate: { count: captionLength(), max: captionMax } }}
              </span>
            </div>
            <input
              #captionField
              [id]="base() + '-caption'"
              type="text"
              class="input"
              autocomplete="off"
              [formControl]="caption"
              [attr.maxlength]="captionMax"
              [placeholder]="'studioPhotos.card.captionPlaceholder' | translate"
              [attr.aria-describedby]="base() + '-count ' + base() + '-caption-hint'"
              (input)="captionLength.set(captionField.value.length)"
              (keydown.escape)="cancelEdit()"
            />
            <p [id]="base() + '-caption-hint'" class="field-hint">{{ 'studioPhotos.card.captionHint' | translate }}</p>
            <div class="flex flex-wrap gap-2">
              <button type="submit" class="btn btn-primary btn-sm" [disabled]="busy">
                @if (runner.busy() === 'caption') {
                  <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
                } @else {
                  <svg lucideIcon="check" [size]="16"></svg>
                }
                {{ 'studioPhotos.card.saveCaption' | translate }}
              </button>
              <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy" (click)="cancelEdit()">
                {{ 'common.cancel' | translate }}
              </button>
            </div>
          </form>
        } @else if (m.caption) {
          <p class="text-sm font-semibold break-words text-ink">{{ m.caption }}</p>
        } @else {
          <p class="text-sm text-ink-mute italic">{{ 'studioPhotos.card.noCaption' | translate }}</p>
        }

        <p class="text-xs text-ink-mute">{{ meta() }} · {{ m.createdAt | evDateTime: 'relative' }}</p>

        @if (pendingNote()) {
          <p
            role="status"
            class="flex items-start gap-2 rounded-2xl border border-brand-300/60 bg-brand-50 px-3 py-2 text-xs font-medium text-brand-800"
          >
            <svg lucideIcon="hourglass" [size]="14" class="mt-0.5 shrink-0"></svg>
            {{ 'pending.body' | translate }}
          </p>
        }
        @if (runner.error(); as err) {
          <ev-action-error [error]="err" />
        }

        @if (confirming()) {
          <div
            role="group"
            [attr.aria-labelledby]="base() + '-confirm'"
            class="mt-auto flex flex-col gap-3 rounded-2xl border border-danger/40 bg-danger-soft p-3 animate-pop-in motion-reduce:animate-none"
          >
            <div [id]="base() + '-confirm'" class="text-sm">
              <p class="font-bold text-danger">{{ 'studioPhotos.card.confirmDelete' | translate: { n } }}</p>
              <p class="mt-0.5 text-ink-soft">
                {{ (m.cover ? 'studioPhotos.card.confirmDeleteCover' : 'studioPhotos.card.confirmDeleteBody') | translate }}
              </p>
            </div>
            <div class="flex flex-wrap gap-2">
              <button
                type="button"
                data-card-yes
                class="btn btn-sm bg-danger-strong text-white hover:brightness-110"
                [disabled]="busy"
                (click)="remove()"
              >
                @if (runner.busy() === 'delete') {
                  <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
                } @else {
                  <svg lucideIcon="trash-2" [size]="16"></svg>
                }
                {{ 'studioPhotos.card.deleteYes' | translate }}
              </button>
              <button type="button" data-card-keep class="btn btn-secondary btn-sm" [disabled]="busy" (click)="closeConfirm()">
                {{ 'studioPhotos.card.keep' | translate }}
              </button>
            </div>
          </div>
        } @else if (!editing()) {
          <div class="mt-auto flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
            <button type="button" data-card-edit class="btn btn-ghost btn-sm" [disabled]="busy" (click)="startEdit()">
              <svg lucideIcon="square-pen" [size]="16"></svg>
              {{ (m.caption ? 'studioPhotos.card.editCaption' : 'studioPhotos.card.addCaption') | translate }}
              <span class="sr-only">{{ 'studioPhotos.card.forPhoto' | translate: { n } }}</span>
            </button>
            @if (!m.cover) {
              <button type="button" data-card-cover class="btn btn-ghost btn-sm" [disabled]="busy" (click)="makeCover()">
                @if (runner.busy() === 'cover') {
                  <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
                } @else {
                  <svg lucideIcon="star" [size]="16"></svg>
                }
                {{ 'studioPhotos.card.makeCover' | translate }}
                <span class="sr-only">{{ 'studioPhotos.card.forPhoto' | translate: { n } }}</span>
              </button>
            }
            <button
              type="button"
              data-card-delete
              class="btn btn-ghost btn-icon ml-auto size-9 text-danger hover:bg-danger-soft"
              [disabled]="busy"
              [attr.aria-label]="'studioPhotos.card.delete' | translate: { n }"
              (click)="openConfirm()"
            >
              <svg lucideIcon="trash-2" [size]="18"></svg>
            </button>
          </div>
        }
      </div>
    </article>
  `,
})
export class PhotoCard {
  private readonly studio = inject(StudioApi);
  private readonly notices = inject(NoticeService);
  private readonly language = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly photo = input.required<VendorMedia>();
  /** Position in the gallery (0-based), for "Photo 3". */
  readonly index = input(0);
  /** The server sent the photo back with its new caption. */
  readonly updated = output<VendorMedia>();
  /** The server sent the whole gallery back with the new cover. */
  readonly reordered = output<VendorMedia[]>();
  /** The server deleted the photo. */
  readonly deleted = output<VendorMedia>();

  protected readonly runner = new ActionRunner();
  protected readonly captionMax = MEDIA_LIMITS.caption;
  protected readonly caption = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(MEDIA_LIMITS.caption)],
  });
  protected readonly captionLength = signal(0);
  protected readonly editing = signal(false);
  protected readonly confirming = signal(false);
  protected readonly broken = signal(false);
  /** The endpoint isn't live yet: nothing changed. */
  protected readonly pendingNote = signal(false);

  protected readonly base = computed(() => `ph-${this.photo().id}`);
  /** "1600 × 1067 · 234 kB". */
  protected readonly meta = computed(() => {
    const m = this.photo();
    const size = formatFileSize(m.sizeBytes, this.language.current());
    return m.width && m.height ? `${m.width} × ${m.height} · ${size}` : size;
  });

  protected startEdit(): void {
    const current = this.photo().caption ?? '';
    this.caption.setValue(current);
    this.captionLength.set(current.length);
    this.resetNotes();
    this.editing.set(true);
    this.focusAfterRender(`#${this.base()}-caption`);
  }

  protected cancelEdit(): void {
    if (this.runner.busy() !== null) {
      return;
    }
    this.editing.set(false);
    this.focusAfterRender('[data-card-edit]');
  }

  protected saveCaption(event: Event): void {
    event.preventDefault();
    if (this.caption.invalid || this.runner.busy() !== null) {
      return;
    }
    const text = this.caption.value.trim();
    const next = text === '' ? null : text;
    if (next === this.photo().caption) {
      this.editing.set(false);
      this.focusAfterRender('[data-card-edit]');
      return;
    }
    this.resetNotes();
    this.runner.run(
      'caption',
      this.studio.setCaption(this.photo().id, next),
      (saved) => {
        this.editing.set(false);
        this.updated.emit(saved);
        this.notices.show({
          tone: 'success',
          key: next === null ? 'studioPhotos.notices.captionRemoved' : 'studioPhotos.notices.captionSaved',
        });
        this.focusAfterRender('[data-card-edit]');
      },
      (error) => this.failed(error, `#${this.base()}-caption`),
    );
  }

  protected makeCover(): void {
    this.resetNotes();
    this.runner.run(
      'cover',
      this.studio.setCover(this.photo().id),
      (photos) => {
        this.reordered.emit(photos);
        this.notices.show({ tone: 'success', key: 'studioPhotos.notices.coverSaved' });
        // The button is gone (this is the cover now) and the card moves to the front.
        this.focusAfterRender('[data-card]');
      },
      (error) => this.failed(error, '[data-card-cover]'),
    );
  }

  protected openConfirm(): void {
    this.resetNotes();
    this.confirming.set(true);
    this.focusAfterRender('[data-card-keep]');
  }

  protected closeConfirm(): void {
    this.confirming.set(false);
    this.focusAfterRender('[data-card-delete]');
  }

  protected remove(): void {
    const photo = this.photo();
    this.runner.run(
      'delete',
      this.studio.deleteMedia(photo.id),
      () => {
        this.notices.show({ tone: 'success', key: 'studioPhotos.notices.deleted' });
        this.deleted.emit(photo);
      },
      (error) => {
        this.confirming.set(false);
        this.failed(error, '[data-card-delete]');
      },
    );
  }

  /** A pending endpoint gets the "coming soon" note instead of an error; nothing changed. */
  private failed(error: ApiError, focus: string): void {
    if (isEndpointPending(error)) {
      this.runner.clear();
      this.pendingNote.set(true);
    }
    this.focusAfterRender(focus);
  }

  private resetNotes(): void {
    this.pendingNote.set(false);
    this.runner.clear();
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
