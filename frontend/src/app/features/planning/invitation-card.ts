import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { InvitationTemplate } from '../../core/api/planning.models';
import { EvDatePipe, EvTimePipe } from '../../shared/pipes/date-time.pipes';
import { DemoBadge } from '../../shared/ui/demo-badge';

/** Everything the card shows; the RSVP page and the invitation editor's preview both fill it. */
export interface InvitationView {
  templateCode: InvitationTemplate;
  title: string;
  hostNames: string | null;
  message: string | null;
  venueText: string | null;
  dressCode: string | null;
  rsvpDeadline: string | null;
  eventType: string | null;
  /** A listed event type's code, so its name follows the reader's language; null for the host's own type. */
  eventTypeCode: string | null;
  date: string | null;
  startTime: string | null;
  endTime: string | null;
  city: string | null;
  demo: boolean;
}

interface TemplateStyle {
  card: string;
  ornament: string | null;
}

/** Theme tints only, so every template works in all four themes and in dark mode. */
export const INVITATION_STYLES: Record<InvitationTemplate, TemplateStyle> = {
  classic: { card: 'bg-lavender border-edge', ornament: 'gem' },
  floral: { card: 'bg-blush border-edge', ornament: 'flower-2' },
  festive: { card: 'bg-peach border-edge', ornament: 'sparkles' },
  minimal: { card: 'bg-surface border-line', ornament: null },
};

/**
 * The invitation as a guest sees it. Text written by the host is shown as plain text (Angular
 * escapes it), keeping its line breaks.
 */
@Component({
  selector: 'ev-invitation-card',
  imports: [LucideDynamicIcon, TranslatePipe, EvDatePipe, EvTimePipe, DemoBadge],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let v = view();
    <article
      class="relative overflow-hidden rounded-4xl border-2 px-6 py-10 text-center shadow-card sm:px-10"
      [class]="style().card"
    >
      @if (style().ornament; as icon) {
        <span class="pointer-events-none absolute top-4 left-4 text-brand-500/70" aria-hidden="true">
          <svg [lucideIcon]="icon" [size]="28"></svg>
        </span>
        <span class="pointer-events-none absolute right-4 bottom-4 text-brand-500/70" aria-hidden="true">
          <svg [lucideIcon]="icon" [size]="28"></svg>
        </span>
      }
      @if (v.templateCode !== 'minimal') {
        <div class="pointer-events-none absolute inset-3 rounded-3xl border border-brand-300/60" aria-hidden="true"></div>
      }

      <div class="relative mx-auto flex max-w-xl flex-col items-center gap-3">
        @if (v.demo) {
          <ev-demo-badge />
        }
        @if (v.eventType) {
          <p class="eyebrow">{{ v.eventTypeCode ? ('cat.event.' + v.eventTypeCode | translate: { fallback: v.eventType }) : v.eventType }}</p>
        }
        @if (guestName(); as name) {
          <p class="text-ink-soft">{{ 'planning.card.dear' | translate: { name } }}</p>
        }
        @if (v.hostNames) {
          <p class="text-ink-soft">{{ 'planning.card.invites' | translate: { hosts: v.hostNames } }}</p>
        }
        <p
          role="heading"
          [attr.aria-level]="headingLevel()"
          class="font-display text-3xl leading-tight font-semibold tracking-tight break-words text-ink sm:text-4xl"
        >
          {{ v.title || ('planning.card.untitled' | translate) }}
        </p>
        @if (v.message) {
          <p class="max-w-prose break-words whitespace-pre-line text-ink-soft">{{ v.message }}</p>
        }

        <dl class="mt-3 grid w-full gap-3 text-left sm:grid-cols-2">
          @if (v.date) {
            <div class="flex items-start gap-3 rounded-2xl bg-surface/80 p-3">
              <svg lucideIcon="calendar-days" [size]="20" class="mt-0.5 shrink-0 text-brand-700" aria-hidden="true"></svg>
              <div>
                <dt class="text-xs font-bold tracking-wide text-ink-mute uppercase">{{ 'planning.card.when' | translate }}</dt>
                <dd class="font-semibold text-ink">{{ v.date | evDate: 'long' }}</dd>
                @if (v.startTime) {
                  <dd class="text-sm text-ink-soft">
                    @if (v.endTime) {
                      {{ 'planning.card.timeRange' | translate: { start: (v.startTime | evTime), end: (v.endTime | evTime) } }}
                    } @else {
                      {{ v.startTime | evTime }}
                    }
                  </dd>
                }
              </div>
            </div>
          }
          @if (v.venueText || v.city) {
            <div class="flex items-start gap-3 rounded-2xl bg-surface/80 p-3">
              <svg lucideIcon="map-pin" [size]="20" class="mt-0.5 shrink-0 text-brand-700" aria-hidden="true"></svg>
              <div class="min-w-0">
                <dt class="text-xs font-bold tracking-wide text-ink-mute uppercase">{{ 'planning.card.where' | translate }}</dt>
                <dd class="font-semibold break-words whitespace-pre-line text-ink">{{ v.venueText || v.city }}</dd>
                @if (v.venueText && v.city) {
                  <dd class="text-sm text-ink-soft">{{ v.city }}</dd>
                }
              </div>
            </div>
          }
          @if (v.dressCode) {
            <div class="flex items-start gap-3 rounded-2xl bg-surface/80 p-3 sm:col-span-2">
              <svg lucideIcon="shirt" [size]="20" class="mt-0.5 shrink-0 text-brand-700" aria-hidden="true"></svg>
              <div class="min-w-0">
                <dt class="text-xs font-bold tracking-wide text-ink-mute uppercase">{{ 'planning.card.dress' | translate }}</dt>
                <dd class="font-semibold break-words text-ink">{{ v.dressCode }}</dd>
              </div>
            </div>
          }
        </dl>

        @if (v.rsvpDeadline) {
          <p class="mt-2 text-sm font-semibold text-brand-800">
            {{ 'planning.card.replyBy' | translate: { date: (v.rsvpDeadline | evDate: 'long') } }}
          </p>
        }
      </div>
    </article>
  `,
})
export class InvitationCard {
  readonly view = input.required<InvitationView>();
  /** The guest's name for "Dear …" (the RSVP page); left out in the host's preview. */
  readonly guestName = input<string | null>(null);
  readonly headingLevel = input(2);

  protected readonly style = computed(() => INVITATION_STYLES[this.view().templateCode] ?? INVITATION_STYLES.classic);
}
