import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { Booking } from '../../../core/api/api.models';
import { isEndpointPending } from '../../../core/api/api-error';
import { StudioApi } from '../../../core/api/studio-api';
import { BLOCK_NOTE_MAX, MyBusyDay } from '../../../core/api/studio.models';
import { formatDate } from '../../../core/format/dates';
import { LanguageService } from '../../../core/i18n/language.service';
import { NoticeService } from '../../../core/notice/notice.service';
import { applyServerErrors, describeErrors, FieldMessage } from '../../../shared/forms/validators';
import { EvDatePipe, EvTimePipe } from '../../../shared/pipes/date-time.pipes';
import { DemoBadge } from '../../../shared/ui/demo-badge';
import { ActionErrorAlert, ActionRunner } from '../../bookings/booking-action';
import { DayState, sortSlots } from './calendar-days';

/** Icon for each day state, so a state never depends on colour alone. */
export const STATE_ICONS: Record<DayState, string> = {
  free: 'circle-dashed',
  booked: 'calendar-check',
  blocked: 'lock',
  past: 'history',
};

/**
 * One day of the vendor's calendar: what is booked, and (for a day still ahead) blocking it with
 * a private note or unblocking it. Nothing is shown as saved until the server says so.
 */
@Component({
  selector: 'ev-calendar-day-panel',
  imports: [ReactiveFormsModule, RouterLink, LucideDynamicIcon, TranslatePipe, EvDatePipe, EvTimePipe, DemoBadge, ActionErrorAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section class="card animate-pop-in overflow-hidden" [attr.aria-labelledby]="ids.title">
      <div class="relative px-5 pt-5 pb-4" [class]="headerTone()">
        <p class="eyebrow">{{ 'studioCalendar.panel.eyebrow' | translate }}</p>
        <h2 [id]="ids.title" tabindex="-1" class="mt-1 font-display text-xl leading-snug font-semibold text-ink outline-none">
          {{ date() | evDate: 'long' }}
        </h2>
        <p class="mt-2 inline-flex items-center gap-1.5 rounded-full bg-surface/80 px-3 py-1 text-xs font-bold text-ink shadow-card">
          <svg [lucideIcon]="stateIcon()" [size]="14" [class]="stateIconTone()"></svg>
          {{ 'studioCalendar.state.' + state() | translate }}
        </p>
      </div>

      <div class="flex flex-col gap-5 px-5 pt-4 pb-5">
        <p class="text-sm text-ink-soft">{{ 'studioCalendar.panel.' + state() + 'Text' | translate }}</p>

        @if (state() === 'blocked' && !editable() && day()?.note) {
          <p class="rounded-2xl bg-cream px-4 py-3 text-sm text-ink">{{ day()?.note }}</p>
        }

        @if (slots().length > 0) {
          <div>
            <h3 class="text-sm font-bold text-ink">{{ 'studioCalendar.panel.slotsTitle' | translate }}</h3>
            <ul class="mt-2 flex flex-wrap gap-2">
              @for (slot of slots(); track $index) {
                <li class="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-xs font-bold text-success">
                  <svg lucideIcon="clock" [size]="13"></svg>
                  @if (slot.allDay || !slot.startTime) {
                    {{ 'studioCalendar.allDay' | translate }}
                  } @else {
                    {{ slot.startTime | evTime }} –
                    {{ slot.endTime ? (slot.endTime | evTime) : ('studioCalendar.midnight' | translate) }}
                  }
                </li>
              }
            </ul>
          </div>
        }

        @if (bookings().length > 0) {
          <div>
            <h3 class="text-sm font-bold text-ink">{{ 'studioCalendar.panel.whoTitle' | translate }}</h3>
            <ul class="mt-2 flex flex-col gap-2">
              @for (b of bookings(); track b.id) {
                <li>
                  <a
                    [routerLink]="['/vendor/bookings', b.id]"
                    class="group flex items-center gap-3 rounded-2xl border border-line bg-cream/60 px-3 py-2.5 text-sm transition-colors hover:border-brand-300 hover:bg-brand-50"
                  >
                    <span class="grid size-9 shrink-0 place-items-center rounded-full bg-success-soft text-success">
                      <svg lucideIcon="users" [size]="16"></svg>
                    </span>
                    <span class="min-w-0 flex-1">
                      <span class="block truncate font-bold text-ink">{{ b.customer.name }}</span>
                      <span class="block truncate text-xs text-ink-soft">{{ b.event.title }} · {{ b.bookingRef }}</span>
                    </span>
                    @if (b.demo) {
                      <ev-demo-badge />
                    }
                    <svg lucideIcon="chevron-right" [size]="16" class="shrink-0 text-ink-mute transition-transform group-hover:translate-x-0.5"></svg>
                  </a>
                </li>
              }
            </ul>
          </div>
        }

        @if (slots().length > 0 || state() === 'booked') {
          <a routerLink="/vendor/bookings" [queryParams]="{ status: 'CONFIRMED' }" class="btn btn-secondary btn-sm self-start">
            <svg lucideIcon="calendar-check" [size]="16"></svg>
            {{ 'studioCalendar.panel.viewBookings' | translate }}
          </a>
        }

        @if (state() !== 'past') {
          @if (editable()) {
            <form [formGroup]="form" (ngSubmit)="save()" novalidate class="flex flex-col gap-3 border-t border-line pt-5">
              @if (runner.error(); as err) {
                <div [id]="ids.alert" tabindex="-1" class="outline-none">
                  <ev-action-error [error]="err" [showServerMessage]="true" />
                </div>
              }
              @if (pendingSave()) {
                <p
                  [id]="ids.pending"
                  tabindex="-1"
                  role="status"
                  class="flex items-start gap-2 rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50/70 px-4 py-3 text-sm text-ink-soft outline-none"
                >
                  <svg lucideIcon="hourglass" [size]="16" class="mt-0.5 shrink-0 text-brand-700"></svg>
                  <span>
                    <span class="badge mb-1 bg-lavender text-brand-800">{{ 'pending.badge' | translate }}</span>
                    <span class="block">{{ 'pending.body' | translate }}</span>
                  </span>
                </p>
              }

              @let noteMsg = noteError();
              <div>
                <label [for]="ids.note" class="field-label">
                  {{ 'studioCalendar.panel.noteLabel' | translate }}
                  <span class="font-normal text-ink-mute">({{ 'common.optional' | translate }})</span>
                </label>
                <textarea
                  [id]="ids.note"
                  class="input min-h-20"
                  rows="3"
                  formControlName="note"
                  [placeholder]="'studioCalendar.panel.notePlaceholder' | translate"
                  [attr.aria-invalid]="!!noteMsg"
                  [attr.aria-describedby]="ids.noteHint + (noteMsg ? ' ' + ids.noteError : '')"
                ></textarea>
                <div class="mt-1 flex items-start justify-between gap-3 text-xs">
                  <p [id]="ids.noteHint" class="text-ink-mute">
                    <svg lucideIcon="eye-off" [size]="12" class="mr-1 inline-block align-[-1px]"></svg>
                    {{ 'studioCalendar.panel.noteHint' | translate }}
                  </p>
                  <p class="shrink-0 font-bold tabular-nums" [class]="noteLength() > max ? 'text-danger' : 'text-ink-mute'" aria-hidden="true">
                    {{ noteLength() }}/{{ max }}
                  </p>
                </div>
                @if (noteMsg) {
                  <p [id]="ids.noteError" class="field-error">{{ noteMsg.key | translate: noteMsg.params }}</p>
                }
              </div>

              <div class="flex flex-wrap gap-2">
                <button type="submit" class="btn btn-primary btn-sm" [disabled]="runner.busy() !== null || unchanged()">
                  @if (runner.busy() === 'save') {
                    <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
                  } @else {
                    <svg [lucideIcon]="state() === 'blocked' ? 'save' : 'lock'" [size]="16"></svg>
                  }
                  {{ (state() === 'blocked' ? 'studioCalendar.panel.saveNote' : 'studioCalendar.panel.block') | translate }}
                </button>
                @if (state() === 'blocked' && !confirming()) {
                  <button type="button" class="btn btn-secondary btn-sm" [id]="ids.unblock" [disabled]="runner.busy() !== null" (click)="askUnblock()">
                    <svg lucideIcon="lock-open" [size]="16"></svg>
                    {{ 'studioCalendar.panel.unblock' | translate }}
                  </button>
                }
              </div>

              @if (confirming()) {
                <div class="flex flex-col gap-3 rounded-2xl border border-danger/40 bg-danger-soft px-4 py-3" role="group" [attr.aria-labelledby]="ids.confirm">
                  <p [id]="ids.confirm" class="text-sm font-bold text-ink">
                    {{ 'studioCalendar.panel.unblockConfirm' | translate: { date: (date() | evDate: 'long') } }}
                  </p>
                  <div class="flex flex-wrap gap-2">
                    <button type="button" class="btn btn-sm bg-danger-strong text-white" [disabled]="runner.busy() !== null" (click)="unblock()">
                      @if (runner.busy() === 'unblock') {
                        <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
                      } @else {
                        <svg lucideIcon="lock-open" [size]="16"></svg>
                      }
                      {{ 'studioCalendar.panel.unblockYes' | translate }}
                    </button>
                    <button type="button" class="btn btn-ghost btn-sm" [id]="ids.keep" [disabled]="runner.busy() !== null" (click)="keepBlocked()">
                      {{ 'studioCalendar.panel.keep' | translate }}
                    </button>
                  </div>
                </div>
              }
            </form>
          } @else {
            <p class="flex items-start gap-2 rounded-2xl bg-lavender/70 px-4 py-3 text-sm text-ink-soft">
              <svg lucideIcon="hourglass" [size]="16" class="mt-0.5 shrink-0 text-brand-700"></svg>
              {{ 'studioCalendar.panel.readOnly' | translate }}
            </p>
          }
        }

        <p class="flex items-start gap-2 text-xs text-ink-mute">
          <svg lucideIcon="info" [size]="14" class="mt-0.5 shrink-0"></svg>
          {{ 'studioCalendar.panel.explain' | translate }}
        </p>
      </div>
    </section>
  `,
})
export class CalendarDayPanel implements OnInit {
  private readonly studio = inject(StudioApi);
  private readonly notices = inject(NoticeService);
  private readonly language = inject(LanguageService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly date = input.required<string>();
  readonly state = input.required<DayState>();
  /** The server's record of the day, if anything is booked or blocked. */
  readonly day = input<MyBusyDay | null>(null);
  /** The vendor's confirmed bookings on this day (from the bookings list). */
  readonly bookings = input<readonly Booking[]>([]);
  /** False while blocking days isn't live on the server: the panel is read-only. */
  readonly editable = input(true);

  /** The server saved a block or a note; the value is its answer. */
  readonly saved = output<MyBusyDay>();
  /** The server removed the block on this date. */
  readonly unblocked = output<string>();

  protected readonly max = BLOCK_NOTE_MAX;
  protected readonly runner = new ActionRunner();
  protected readonly tried = signal(false);
  protected readonly confirming = signal(false);
  protected readonly pendingSave = signal(false);
  private readonly noteText = signal('');

  protected readonly form = inject(NonNullableFormBuilder).group({
    note: ['', [Validators.maxLength(BLOCK_NOTE_MAX)]],
  });

  private static nextId = 0;
  protected readonly ids = (() => {
    const p = `ev-day-${CalendarDayPanel.nextId++}`;
    return {
      title: `${p}-title`,
      note: `${p}-note`,
      noteHint: `${p}-note-hint`,
      noteError: `${p}-note-error`,
      alert: `${p}-alert`,
      pending: `${p}-pending`,
      unblock: `${p}-unblock`,
      keep: `${p}-keep`,
      confirm: `${p}-confirm`,
    };
  })();

  protected readonly slots = computed(() => sortSlots(this.day()?.booked ?? []));
  protected readonly noteLength = computed(() => this.noteText().length);
  /** A blocked day whose note hasn't changed has nothing to save. */
  protected readonly unchanged = computed(
    () => this.state() === 'blocked' && this.noteText().trim() === (this.day()?.note ?? ''),
  );
  protected readonly stateIcon = computed(() => STATE_ICONS[this.state()]);
  protected readonly stateIconTone = computed(() => {
    switch (this.state()) {
      case 'blocked':
        return 'text-danger';
      case 'booked':
        return 'text-success';
      case 'past':
        return 'text-ink-mute';
      default:
        return 'text-brand-700';
    }
  });
  protected readonly headerTone = computed(() => {
    switch (this.state()) {
      case 'blocked':
        return 'bg-linear-to-br from-danger-soft via-blush/70 to-surface';
      case 'booked':
        return 'bg-linear-to-br from-success-soft via-lavender/60 to-surface';
      case 'past':
        return 'bg-cream';
      default:
        return 'bg-linear-to-br from-lavender via-blush/60 to-peach/60';
    }
  });

  ngOnInit(): void {
    this.form.controls.note.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => this.noteText.set(value));
    this.resetNote(this.day()?.note ?? '');
  }

  protected noteError(): FieldMessage | null {
    const c = this.form.controls.note;
    return c.invalid && (c.touched || c.dirty || this.tried()) ? describeErrors(c.errors, 'validation.invalid') : null;
  }

  protected save(): void {
    this.tried.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focus(`#${this.ids.note}`);
      return;
    }
    const note = this.form.controls.note.value.trim() || null;
    const wasBlocked = this.state() === 'blocked';
    this.pendingSave.set(false);
    this.runner.run(
      'save',
      this.studio.blockDay(this.date(), note),
      (day) => {
        this.notices.show({
          tone: 'success',
          key: wasBlocked ? 'studioCalendar.panel.noteSavedNotice' : 'studioCalendar.panel.blockedNotice',
          params: { date: this.longDate() },
        });
        this.resetNote(day.note ?? '');
        this.saved.emit(day);
      },
      (error) => {
        if (isEndpointPending(error)) {
          this.runner.clear();
          this.pendingSave.set(true);
          this.focusAfterRender(`#${this.ids.pending}`);
          return;
        }
        if (applyServerErrors(this.form, error.fields)) {
          this.runner.clear();
          this.focusAfterRender(`#${this.ids.note}`);
        } else {
          this.focusAfterRender(`#${this.ids.alert}`);
        }
      },
    );
  }

  protected askUnblock(): void {
    this.confirming.set(true);
    this.focusAfterRender(`#${this.ids.keep}`);
  }

  protected keepBlocked(): void {
    this.confirming.set(false);
    this.focusAfterRender(`#${this.ids.unblock}`);
  }

  protected unblock(): void {
    this.pendingSave.set(false);
    this.runner.run(
      'unblock',
      this.studio.unblockDay(this.date()),
      () => {
        this.notices.show({ tone: 'success', key: 'studioCalendar.panel.unblockedNotice', params: { date: this.longDate() } });
        this.confirming.set(false);
        this.tried.set(false);
        this.resetNote('');
        this.unblocked.emit(this.date());
        this.focusAfterRender(`#${this.ids.title}`);
      },
      (error) => {
        this.confirming.set(false);
        if (isEndpointPending(error)) {
          this.runner.clear();
          this.pendingSave.set(true);
          this.focusAfterRender(`#${this.ids.pending}`);
        } else {
          this.focusAfterRender(`#${this.ids.alert}`);
        }
      },
    );
  }

  private resetNote(note: string): void {
    this.form.reset({ note });
    this.noteText.set(note);
  }

  private longDate(): string {
    return formatDate(this.date(), this.language.current(), 'long');
  }

  private focus(selector: string): void {
    this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus();
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.focus(selector), { injector: this.injector });
  }
}
