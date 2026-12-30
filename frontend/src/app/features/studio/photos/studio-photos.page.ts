import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { ApiError, isEndpointPending, toApiError } from '../../../core/api/api-error';
import { VerificationStatus } from '../../../core/api/api.models';
import { StudioApi } from '../../../core/api/studio-api';
import { MEDIA_LIMITS, VendorMedia } from '../../../core/api/studio.models';
import { LanguageService } from '../../../core/i18n/language.service';
import { NoticeService } from '../../../core/notice/notice.service';
import { FieldMessage } from '../../../shared/forms/validators';
import { PendingFeature } from '../../../shared/ui/pending-feature';
import { EmptyState, ErrorState, FormAlert } from '../../../shared/ui/status-blocks';
import { DashboardHeading } from '../../dashboard/dashboard-heading';
import { PhotoCard } from './photo-card';
import { QueueItem, checkFile, formatFileSize, previewOf, revokePreview, sortGallery } from './photo-upload';

/** The tips panel: what makes a photo work on a vendor page. */
const TIPS = [
  { key: 'light', icon: 'sun' },
  { key: 'landscape', icon: 'image' },
  { key: 'clean', icon: 'ban' },
  { key: 'cover', icon: 'star' },
  { key: 'privacy', icon: 'shield-check' },
] as const;

/** Refusals that would be the same for every photo still waiting, so the queue stops. */
const STOPS_THE_QUEUE: ReadonlySet<string> = new Set([
  'MEDIA_LIMIT',
  'MEDIA_STORAGE_FULL',
  'MEDIA_LIMIT_UNTIL_APPROVED',
  'MEDIA_WAITING_STORAGE_FULL',
  'MEDIA_NOT_ALLOWED',
]);

/** Refusals that depend on whether an admin has approved the business, which may have changed. */
const DEPENDS_ON_APPROVAL: ReadonlySet<string> = new Set([
  'MEDIA_LIMIT_UNTIL_APPROVED',
  'MEDIA_WAITING_STORAGE_FULL',
  'MEDIA_NOT_ALLOWED',
]);

/**
 * The vendor's photo gallery: drag photos in (or pick them), watch them go up one at a time, then
 * caption them, choose the cover and tidy up. The browser checks type, size and the photo limit
 * first (24, or 3 until an admin approves the business; none can be added while it is rejected or
 * suspended); the server checks all of that again, plus the real content, and removes location data.
 */
@Component({
  selector: 'ev-studio-photos-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    DashboardHeading,
    PendingFeature,
    ErrorState,
    EmptyState,
    FormAlert,
    PhotoCard,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './studio-photos.page.html',
  host: { '(window:beforeunload)': 'warnBeforeLeaving($event)' },
})
export class StudioPhotosPage {
  private readonly studio = inject(StudioApi);
  private readonly notices = inject(NoticeService);
  private readonly language = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly limits = MEDIA_LIMITS;
  protected readonly accept = MEDIA_LIMITS.types.join(',');
  protected readonly tips = TIPS;
  protected readonly maxSize = computed(() => formatFileSize(MEDIA_LIMITS.maxBytes, this.language.current()));

  // ---- What the vendor may add ----

  /** Whether an admin has approved the business. Until it loads (or if it fails) the full limit shows. */
  private readonly profile = rxResource({ stream: () => this.studio.profile() });
  private readonly status = computed<VerificationStatus | null>(() =>
    this.profile.hasValue() ? this.profile.value().verificationStatus : null,
  );
  /** Waiting for approval: a few photos until an admin approves the business. */
  protected readonly waitingForApproval = computed(() => this.status() === 'PENDING');
  /** Rejected or suspended: photos can be changed and deleted, not added. */
  protected readonly stoppedStatus = computed(() => {
    const status = this.status();
    return status === 'REJECTED' || status === 'SUSPENDED' ? status : null;
  });
  protected readonly maxPhotos = computed(() =>
    this.waitingForApproval() ? MEDIA_LIMITS.maxPhotosWaiting : MEDIA_LIMITS.maxPhotos,
  );

  // ---- The gallery ----

  protected readonly media = rxResource({ stream: () => this.studio.media() });
  private readonly mediaError = computed<ApiError | null>(() => {
    const err = this.media.error();
    return err ? toApiError(err) : null;
  });
  /** The photo endpoints aren't live yet: nothing can be queued. */
  protected readonly pending = computed(() => isEndpointPending(this.mediaError()));
  protected readonly loadError = computed(() => (this.pending() ? null : this.mediaError()));
  /** Cover first, then the newest. */
  protected readonly photos = computed(() => (this.media.hasValue() ? sortGallery(this.media.value()) : []));
  protected readonly capacity = computed(() =>
    Math.min(100, Math.round((this.photos().length / this.maxPhotos()) * 100)),
  );

  // ---- The upload queue ----

  protected readonly queue = signal<QueueItem[]>([]);
  /** The upload endpoint isn't live yet: nothing was sent, and nothing more can be queued. */
  protected readonly uploadPending = signal(false);
  protected readonly dragging = signal(false);
  /** Read out by screen readers (the queue changes without focus moving). */
  protected readonly announcement = signal<FieldMessage | null>(null);

  protected readonly waiting = computed(() => this.queue().filter((i) => i.state !== 'failed'));
  protected readonly failedCount = computed(() => this.queue().length - this.waiting().length);
  protected readonly slotsLeft = computed(() =>
    this.stoppedStatus() ? 0 : Math.max(0, this.maxPhotos() - this.photos().length - this.waiting().length),
  );
  protected readonly canQueue = computed(
    () => this.media.hasValue() && !this.uploadPending() && this.stoppedStatus() === null,
  );
  protected readonly full = computed(() => this.media.hasValue() && this.slotsLeft() === 0);

  private nextId = 1;
  private current: Subscription | null = null;
  /** Photos the server saved since the queue was last empty (for one toast per batch). */
  private savedInBatch = 0;
  private dragDepth = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.current?.unsubscribe();
      for (const item of this.queue()) {
        revokePreview(item.preview);
      }
    });
  }

  // ---- Choosing files ----

  protected picked(input: HTMLInputElement): void {
    this.addFiles(input.files);
    // Picking the same file again should still fire `change`.
    input.value = '';
  }

  protected onDragEnter(event: DragEvent): void {
    event.preventDefault();
    this.dragDepth++;
    this.dragging.set(true);
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = this.canQueue() && !this.full() ? 'copy' : 'none';
    }
  }

  protected onDragLeave(): void {
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) {
      this.dragging.set(false);
    }
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragDepth = 0;
    this.dragging.set(false);
    this.addFiles(event.dataTransfer?.files ?? null);
  }

  /** Checks each file, queues the good ones and starts sending. Refused files stay listed with the reason. */
  protected addFiles(files: FileList | readonly File[] | null): void {
    if (files === null || files.length === 0 || !this.canQueue()) {
      return;
    }
    const lang = this.language.current();
    let slots = this.slotsLeft();
    let accepted = 0;
    const items: QueueItem[] = [];
    for (const file of Array.from(files)) {
      let error = checkFile(file, lang);
      if (error === null && slots <= 0) {
        error = this.limitMessage();
      }
      if (error === null) {
        slots--;
        accepted++;
      }
      items.push({
        id: this.nextId++,
        file,
        name: file.name,
        size: file.size,
        preview: error === null ? previewOf(file) : null,
        state: error === null ? 'queued' : 'failed',
        percent: 0,
        error,
        retryable: false,
      });
    }
    this.queue.update((q) => [...q, ...items]);
    this.announcement.set({
      key: 'studioPhotos.queue.added',
      params: { accepted, refused: items.length - accepted },
    });
    this.pump();
  }

  // ---- The queue ----

  protected cancel(item: QueueItem): void {
    if (item.state !== 'queued') {
      return;
    }
    this.drop(item);
    this.announcement.set({ key: 'studioPhotos.queue.cancelled', params: { name: item.name } });
    this.focusAfterRender('#ph-choose');
    this.finishBatchIfIdle();
  }

  protected retry(item: QueueItem): void {
    if (!item.retryable || !this.canQueue()) {
      return;
    }
    if (this.slotsLeft() === 0) {
      this.patch(item.id, { error: this.limitMessage(), retryable: false });
      return;
    }
    this.patch(item.id, { state: 'queued', percent: 0, error: null, retryable: false });
    this.pump();
  }

  protected dismiss(item: QueueItem): void {
    this.drop(item);
    this.focusAfterRender('#ph-choose');
  }

  protected clearFailed(): void {
    for (const item of this.queue()) {
      if (item.state === 'failed') {
        revokePreview(item.preview);
      }
    }
    this.queue.update((q) => q.filter((i) => i.state !== 'failed'));
    this.focusAfterRender('#ph-choose');
  }

  /** Sends the next queued file, one at a time. */
  private pump(): void {
    if (this.current !== null || this.uploadPending()) {
      return;
    }
    const next = this.queue().find((i) => i.state === 'queued');
    if (next === undefined) {
      this.finishBatchIfIdle();
      return;
    }
    this.patch(next.id, { state: 'uploading', percent: 0, error: null });
    const sub = this.studio.upload(next.file, null).subscribe({
      next: (event) => {
        if (event.kind === 'progress') {
          this.patch(next.id, { percent: event.percent });
        } else {
          this.current = null;
          this.saved(next, event.media);
          this.pump();
        }
      },
      error: (err: unknown) => {
        this.current = null;
        this.failed(next, toApiError(err));
      },
    });
    if (!sub.closed && this.current === null) {
      this.current = sub;
    }
  }

  private saved(item: QueueItem, photo: VendorMedia): void {
    revokePreview(item.preview);
    this.queue.update((q) => q.filter((i) => i.id !== item.id));
    this.media.update((list) => [...(list ?? []).filter((p) => p.id !== photo.id), photo]);
    this.savedInBatch++;
  }

  private failed(item: QueueItem, error: ApiError): void {
    if (isEndpointPending(error)) {
      // Nothing went up; say so for every file still waiting instead of pretending.
      this.uploadPending.set(true);
      this.queue.update((q) =>
        q.map((i) =>
          i.state === 'failed'
            ? i
            : { ...i, state: 'failed', percent: 0, error: { key: 'studioPhotos.queue.notSent' }, retryable: false },
        ),
      );
      this.focusAfterRender('#ph-upload-pending');
      return;
    }
    if (STOPS_THE_QUEUE.has(error.code)) {
      // The server's count is the truth: stop here and load the gallery again. When the server's
      // photo storage is full, or the business can't add more yet, the photos still waiting would
      // fail the same way.
      const full: FieldMessage = { key: `errors.${error.code}` };
      this.queue.update((q) =>
        q.map((i) => (i.state === 'failed' ? i : { ...i, state: 'failed', percent: 0, error: full, retryable: false })),
      );
      this.media.reload();
      if (DEPENDS_ON_APPROVAL.has(error.code)) {
        // An admin may have changed the business's status since the page loaded.
        this.profile.reload();
      }
      this.finishBatchIfIdle();
      return;
    }
    this.patch(item.id, { state: 'failed', percent: 0, ...this.describe(error) });
    this.pump();
  }

  /** Why a photo didn't fit in the gallery. */
  private limitMessage(): FieldMessage {
    return this.waitingForApproval()
      ? { key: 'studioPhotos.errors.limitWaiting', params: { max: this.maxPhotos() } }
      : { key: 'studioPhotos.errors.limit', params: { max: this.maxPhotos() } };
  }

  private describe(error: ApiError): Pick<QueueItem, 'error' | 'retryable'> {
    switch (error.code) {
      case 'FILE_TOO_LARGE':
      case 'IMAGE_TOO_LARGE':
        return { error: { key: `errors.${error.code}` }, retryable: false };
      case 'UNSUPPORTED_MEDIA_TYPE':
        return { error: { key: 'studioPhotos.errors.UNSUPPORTED_MEDIA_TYPE' }, retryable: false };
      default:
        return { error: { key: error.i18nKey, params: { fallback: error.message } }, retryable: true };
    }
  }

  /** One toast for the whole batch, once the server has saved the photos. */
  private finishBatchIfIdle(): void {
    if (this.current !== null || this.waiting().length > 0 || this.savedInBatch === 0) {
      return;
    }
    const count = this.savedInBatch;
    this.savedInBatch = 0;
    this.notices.show(
      count === 1
        ? { tone: 'success', key: 'studioPhotos.notices.uploadedOne' }
        : { tone: 'success', key: 'studioPhotos.notices.uploadedMany', params: { count } },
    );
  }

  private patch(id: number, changes: Partial<QueueItem>): void {
    this.queue.update((q) => q.map((i) => (i.id === id ? { ...i, ...changes } : i)));
  }

  private drop(item: QueueItem): void {
    revokePreview(item.preview);
    this.queue.update((q) => q.filter((i) => i.id !== item.id));
  }

  // ---- What the photo cards report ----

  protected onUpdated(photo: VendorMedia): void {
    this.media.update((list) => (list ?? []).map((p) => (p.id === photo.id ? photo : p)));
  }

  protected onReordered(photos: VendorMedia[]): void {
    this.media.set(photos);
  }

  protected onDeleted(photo: VendorMedia): void {
    const rest = this.photos().filter((p) => p.id !== photo.id);
    this.media.set(rest);
    if (photo.cover && rest.length > 0) {
      // The server promoted the next photo to cover; fetch it so the badge moves.
      this.media.reload();
    }
    this.focusAfterRender('#ph-gallery-title');
  }

  protected warnBeforeLeaving(event: Event): void {
    if (this.waiting().length > 0) {
      event.preventDefault();
    }
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
