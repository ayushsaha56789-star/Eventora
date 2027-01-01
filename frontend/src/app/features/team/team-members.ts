import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { ApiError, toApiError } from '../../core/api/api-error';
import { TeamApi } from '../../core/api/team-api';
import { EventMember, EventTeam, INVITE_ROLES, InviteRole } from '../../core/api/team.models';
import { NoticeService } from '../../core/notice/notice.service';
import { EvDateTimePipe } from '../../shared/pipes/date-time.pipes';
import { FormAlert } from '../../shared/ui/status-blocks';
import { whatsappLink } from '../planning/guest-helpers';
import {
  alreadyOnTeam,
  initialOf,
  inviteExpired,
  inviteLink,
  mailtoLink,
  placesLeft,
  sortMembers,
} from './team-helpers';

type RowMode = 'link' | 'remove' | 'leave';

/** Replaces the member with the same id, or adds it. */
export function withMember(team: EventTeam, member: EventMember): EventTeam {
  const found = team.members.some((m) => m.id === member.id);
  return {
    ...team,
    members: found ? team.members.map((m) => (m.id === member.id ? member : m)) : [...team.members, member],
  };
}

/**
 * The people planning the event. The owner invites by email, with a role, and shares each private
 * link by copying it, on WhatsApp or from their own mail app (nothing is sent from Eventora).
 * The owner changes roles and removes people; anyone else can leave. Every change shown is the
 * one the server saved.
 */
@Component({
  selector: 'ev-team-members',
  imports: [ReactiveFormsModule, LucideDynamicIcon, TranslatePipe, EvDateTimePipe, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card p-5 sm:p-6" aria-labelledby="ev-team-people">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="ev-team-people" class="font-display text-lg font-medium text-ink">{{ 'team.members.title' | translate }}</h2>
          <p class="mt-1 text-sm text-ink-soft">
            {{ 'team.members.places' | translate: { used: team().memberLimit - left(), limit: team().memberLimit } }}
          </p>
        </div>
        @if (team().canManage && !showInvite()) {
          <button type="button" class="btn btn-primary btn-sm" [disabled]="left() === 0" (click)="openInvite()">
            <svg lucideIcon="user-plus" [size]="16"></svg>
            {{ 'team.members.invite' | translate }}
          </button>
        }
      </div>

      @if (team().canManage && left() === 0) {
        <p class="mt-3 text-sm text-ink-soft">{{ 'team.members.full' | translate }}</p>
      }

      @if (showInvite()) {
        <form
          [formGroup]="form"
          (ngSubmit)="invite()"
          novalidate
          class="mt-4 flex flex-col gap-4 rounded-card border border-line bg-raised p-4"
          [attr.aria-label]="'team.members.inviteTitle' | translate"
        >
          @if (inviteError(); as err) {
            <ev-form-alert tone="danger">{{ err.i18nKey | translate: { fallback: err.message } }}</ev-form-alert>
          }
          <div class="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
            <div>
              <label for="ev-invite-email" class="field-label">{{ 'team.members.email' | translate }}</label>
              <input
                id="ev-invite-email"
                class="input"
                type="email"
                inputmode="email"
                autocomplete="off"
                maxlength="254"
                formControlName="email"
                placeholder="name@example.com"
                [attr.aria-invalid]="emailMessage() !== null"
                [attr.aria-describedby]="emailMessage() ? 'ev-invite-email-error' : 'ev-invite-email-hint'"
              />
              @if (emailMessage(); as key) {
                <p id="ev-invite-email-error" class="field-error">{{ key | translate }}</p>
              } @else {
                <p id="ev-invite-email-hint" class="field-hint">{{ 'team.members.emailHint' | translate }}</p>
              }
            </div>
            <div>
              <label for="ev-invite-role" class="field-label">{{ 'team.members.role' | translate }}</label>
              <select id="ev-invite-role" class="input" formControlName="role" aria-describedby="ev-invite-role-hint">
                @for (r of roles; track r) {
                  <option [value]="r">{{ 'events.role.' + r | translate }}</option>
                }
              </select>
              <p id="ev-invite-role-hint" class="field-hint">{{ 'team.roleHelp.' + form.controls.role.value | translate }}</p>
            </div>
          </div>
          <div class="flex flex-wrap gap-2">
            <button type="submit" class="btn btn-primary btn-sm" [disabled]="inviting()">
              @if (inviting()) {
                <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
              } @else {
                <svg lucideIcon="send" [size]="16"></svg>
              }
              {{ 'team.members.sendInvite' | translate }}
            </button>
            <button type="button" class="btn btn-ghost btn-sm" (click)="closeInvite()">{{ 'common.cancel' | translate }}</button>
          </div>
        </form>
      }

      <ul class="mt-4 flex flex-col divide-y divide-line">
        @for (m of members(); track m.id) {
          @let expired = isExpired(m);
          <li class="py-4 first:pt-0 last:pb-0" [attr.data-member]="m.id">
            <div class="flex flex-wrap items-center gap-3">
              <span
                class="grid size-10 shrink-0 place-items-center rounded-full font-medium"
                [class]="m.status === 'ACCEPTED' ? 'bg-brand-100 text-brand-700' : 'bg-raised text-ink-mute ring-1 ring-line'"
                aria-hidden="true"
              >{{ initial(m) }}</span>
              <div class="min-w-0 flex-1">
                <p class="flex flex-wrap items-center gap-2 font-medium text-ink">
                  <span class="truncate">{{ m.name || m.email || ('team.members.someone' | translate) }}</span>
                  @if (m.you) {
                    <span class="badge bg-brand-50 text-brand-800">{{ 'team.members.you' | translate }}</span>
                  }
                </p>
                @if (m.name && m.email) {
                  <p class="truncate text-sm text-ink-soft">{{ m.email }}</p>
                }
                <p class="mt-0.5 text-xs text-ink-mute">
                  @switch (m.status) {
                    @case ('INVITED') {
                      @if (expired) {
                        {{ 'team.members.expiredOn' | translate: { date: (m.inviteExpiresAt | evDateTime) } }}
                      } @else {
                        {{ 'team.members.invitedOn' | translate: { date: (m.invitedAt | evDateTime) } }}
                      }
                    }
                    @case ('DECLINED') {
                      {{ 'team.members.declinedOn' | translate: { date: (m.respondedAt | evDateTime) } }}
                    }
                    @default {
                      @if (m.role === 'OWNER') {
                        {{ 'team.members.organiser' | translate }}
                      } @else if (m.respondedAt) {
                        {{ 'team.members.joinedOn' | translate: { date: (m.respondedAt | evDateTime) } }}
                      }
                    }
                  }
                </p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                @if (m.status === 'INVITED') {
                  <span class="badge" [class]="expired ? 'bg-danger-soft text-danger' : 'bg-peach text-ink'">
                    {{ (expired ? 'team.members.expired' : 'team.status.INVITED') | translate }}
                  </span>
                } @else if (m.status === 'DECLINED') {
                  <span class="badge bg-raised text-ink-soft ring-1 ring-line">{{ 'team.status.DECLINED' | translate }}</span>
                }
                @if (canChangeRole(m)) {
                  <label class="sr-only" [for]="'ev-role-' + m.id">{{ 'team.members.roleOf' | translate: { name: m.name || m.email } }}</label>
                  <select
                    class="input h-9 w-auto py-1 text-sm"
                    [id]="'ev-role-' + m.id"
                    [value]="m.role"
                    [disabled]="busy() === m.id"
                    (change)="changeRole(m, $any($event.target))"
                  >
                    @for (r of roles; track r) {
                      <option [value]="r" [selected]="r === m.role">{{ 'events.role.' + r | translate }}</option>
                    }
                  </select>
                } @else {
                  <span class="badge" [class]="m.role === 'OWNER' ? 'bg-brand-100 text-brand-800' : 'bg-raised text-ink-soft ring-1 ring-line'">
                    {{ 'events.role.' + m.role | translate }}
                  </span>
                }
              </div>
            </div>

            @if (rowError()?.id === m.id) {
              <div class="mt-3">
                <ev-form-alert tone="danger">{{ rowError()!.error.i18nKey | translate: { fallback: rowError()!.error.message } }}</ev-form-alert>
              </div>
            }

            @if (team().canManage && m.role !== 'OWNER') {
              <div class="mt-3 flex flex-wrap gap-2 pl-13">
                @if (m.status === 'INVITED' && m.inviteToken && !expired) {
                  <button type="button" class="btn btn-secondary btn-sm" (click)="copy(m)">
                    <svg lucideIcon="copy" [size]="16"></svg>
                    {{ 'team.members.copyLink' | translate }}
                  </button>
                  <a class="btn btn-secondary btn-sm" [href]="whatsappHref(m)" target="_blank" rel="noopener noreferrer">
                    <svg lucideIcon="message-circle" [size]="16"></svg>
                    {{ 'team.members.whatsapp' | translate }}
                  </a>
                  @if (m.email) {
                    <a class="btn btn-ghost btn-sm" [href]="mailHref(m)">
                      <svg lucideIcon="mail" [size]="16"></svg>
                      {{ 'team.members.mail' | translate }}
                    </a>
                  }
                }
                @if (m.status !== 'ACCEPTED') {
                  <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy() === m.id" (click)="renew(m)">
                    <svg lucideIcon="refresh-cw" [size]="16"></svg>
                    {{ (m.status === 'DECLINED' ? 'team.members.inviteAgain' : 'team.members.newLink') | translate }}
                  </button>
                }
                <button type="button" class="btn btn-ghost btn-sm text-danger" (click)="openRow(m, 'remove')">
                  <svg lucideIcon="trash-2" [size]="16"></svg>
                  {{ (m.status === 'ACCEPTED' ? 'team.members.remove' : 'team.members.cancelInvite') | translate }}
                </button>
              </div>
            } @else if (m.you && m.role !== 'OWNER' && m.status === 'ACCEPTED') {
              <div class="mt-3 pl-13">
                <button type="button" class="btn btn-ghost btn-sm text-danger" (click)="openRow(m, 'leave')">
                  <svg lucideIcon="log-out" [size]="16"></svg>
                  {{ 'team.members.leave' | translate }}
                </button>
              </div>
            }

            @if (isActive(m, 'link') && m.inviteToken) {
              <div class="mt-3 rounded-control border border-line bg-raised p-4">
                <label [for]="'ev-link-' + m.id" class="field-label">{{ 'team.members.linkLabel' | translate }}</label>
                <input [id]="'ev-link-' + m.id" class="input font-mono text-xs" readonly [value]="linkOf(m)" (focus)="$any($event.target).select()" />
                <p class="field-hint">{{ 'team.members.linkHint' | translate }}</p>
              </div>
            } @else if (isActive(m, 'remove') || isActive(m, 'leave')) {
              <div class="mt-3 rounded-control border border-danger/30 bg-danger-soft p-4" role="alertdialog" [attr.aria-labelledby]="'ev-rm-' + m.id">
                <p [id]="'ev-rm-' + m.id" class="font-medium text-ink">
                  {{ confirmKey(m) | translate: { name: m.name || m.email } }}
                </p>
                <div class="mt-3 flex flex-wrap gap-2">
                  <button type="button" class="btn btn-sm btn-primary" [disabled]="busy() === m.id" (click)="remove(m)">
                    @if (busy() === m.id) {
                      <svg lucideIcon="loader-circle" [size]="16" class="animate-spin"></svg>
                    }
                    {{ (isActive(m, 'leave') ? 'team.members.leaveYes' : 'team.members.removeYes') | translate }}
                  </button>
                  <button type="button" class="btn btn-sm btn-ghost" (click)="closeRow()">{{ 'common.cancel' | translate }}</button>
                </div>
              </div>
            }
          </li>
        }
      </ul>

      @if (!team().canManage && team().myRole !== 'OWNER') {
        <p class="mt-4 flex items-start gap-2 text-xs text-ink-mute">
          <svg lucideIcon="info" [size]="14" class="mt-0.5 shrink-0"></svg>
          {{ 'team.members.ownerManages' | translate }}
        </p>
      }
    </section>
  `,
})
export class TeamMembers {
  private readonly teamApi = inject(TeamApi);
  private readonly notices = inject(NoticeService);
  private readonly translate = inject(TranslateService);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly team = input.required<EventTeam>();
  /** For the message sent with a link. */
  readonly eventTitle = input<string | null>(null);
  readonly teamChange = output<EventTeam>();

  protected readonly roles = INVITE_ROLES;
  protected readonly members = computed(() => sortMembers(this.team().members));
  protected readonly left = computed(() => placesLeft(this.team()));
  private readonly now = new Date();

  protected readonly showInvite = signal(false);
  protected readonly inviting = signal(false);
  protected readonly inviteError = signal<ApiError | null>(null);
  protected readonly triedInvite = signal(false);
  protected readonly duplicate = signal(false);
  protected readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    role: this.fb.control<InviteRole>('EDITOR'),
  });

  protected readonly active = signal<{ id: number; mode: RowMode } | null>(null);
  protected readonly busy = signal<number | null>(null);
  protected readonly rowError = signal<{ id: number; error: ApiError } | null>(null);

  protected readonly emailMessage = computed<string | null>(() => {
    if (!this.triedInvite()) {
      return null;
    }
    if (this.duplicate()) {
      return 'team.members.alreadyOnTeam';
    }
    const c = this.form.controls.email;
    if (c.hasError('required')) {
      return 'validation.emailRequired';
    }
    return c.invalid ? 'validation.email' : null;
  });

  protected initial(m: EventMember): string {
    return initialOf(m);
  }

  protected isExpired(m: EventMember): boolean {
    return inviteExpired(m, this.now);
  }

  protected canChangeRole(m: EventMember): boolean {
    return this.team().canManage && m.role !== 'OWNER' && m.status === 'ACCEPTED';
  }

  protected isActive(m: EventMember, mode: RowMode): boolean {
    const a = this.active();
    return a !== null && a.id === m.id && a.mode === mode;
  }

  protected openRow(m: EventMember, mode: RowMode): void {
    this.rowError.set(null);
    this.active.set({ id: m.id, mode });
  }

  protected closeRow(): void {
    this.active.set(null);
  }

  protected confirmKey(m: EventMember): string {
    if (this.isActive(m, 'leave')) {
      return 'team.members.leaveConfirm';
    }
    return m.status === 'ACCEPTED' ? 'team.members.removeConfirm' : 'team.members.cancelConfirm';
  }

  // ---- Inviting ----

  protected openInvite(): void {
    this.form.reset({ email: '', role: 'EDITOR' });
    this.triedInvite.set(false);
    this.duplicate.set(false);
    this.inviteError.set(null);
    this.showInvite.set(true);
  }

  protected closeInvite(): void {
    this.showInvite.set(false);
  }

  protected invite(): void {
    if (this.inviting()) {
      return;
    }
    this.triedInvite.set(true);
    const { email, role } = this.form.getRawValue();
    const address = email.trim();
    this.form.controls.email.setValue(address);
    this.duplicate.set(alreadyOnTeam(this.team().members, address));
    if (this.form.invalid || this.duplicate()) {
      return;
    }
    const eventId = this.team().eventId;
    this.inviting.set(true);
    this.inviteError.set(null);
    this.teamApi
      .invite(eventId, { email: address, role })
      .pipe(finalize(() => this.inviting.set(false)))
      .subscribe({
        next: (member) => {
          this.teamChange.emit(withMember(this.team(), member));
          this.showInvite.set(false);
          this.notices.show({ tone: 'success', key: 'team.members.invited', params: { email: member.email ?? address } });
          if (member.inviteToken) {
            this.active.set({ id: member.id, mode: 'link' });
          }
        },
        error: (err: unknown) => this.inviteError.set(toApiError(err)),
      });
  }

  // ---- Changing people ----

  protected changeRole(m: EventMember, select: HTMLSelectElement): void {
    const role = select.value as InviteRole;
    if (role === m.role || !INVITE_ROLES.includes(role)) {
      return;
    }
    this.busy.set(m.id);
    this.rowError.set(null);
    this.teamApi
      .changeRole(this.team().eventId, m.id, role)
      .pipe(finalize(() => this.busy.set(null)))
      .subscribe({
        next: (saved) => {
          this.teamChange.emit(withMember(this.team(), saved));
          this.notices.show({
            tone: 'success',
            key: 'team.members.roleChanged',
            params: { name: saved.name ?? saved.email ?? '', role: this.translate.instant(`events.role.${saved.role}`) },
          });
        },
        error: (err: unknown) => {
          this.rowError.set({ id: m.id, error: toApiError(err) });
          // Put the select back to the saved role.
          select.value = m.role;
        },
      });
  }

  protected remove(m: EventMember): void {
    const leaving = this.isActive(m, 'leave');
    this.busy.set(m.id);
    this.rowError.set(null);
    this.teamApi
      .remove(this.team().eventId, m.id)
      .pipe(finalize(() => this.busy.set(null)))
      .subscribe({
        next: () => {
          this.active.set(null);
          if (leaving) {
            this.notices.show({ tone: 'success', key: 'team.members.leftNotice', params: { title: this.eventTitle() ?? '' } });
            void this.router.navigateByUrl('/app/events');
            return;
          }
          this.teamChange.emit({ ...this.team(), members: this.team().members.filter((x) => x.id !== m.id) });
          this.notices.show({
            tone: 'success',
            key: m.status === 'ACCEPTED' ? 'team.members.removed' : 'team.members.inviteCancelled',
            params: { name: m.name ?? m.email ?? '' },
          });
        },
        error: (err: unknown) => this.rowError.set({ id: m.id, error: toApiError(err) }),
      });
  }

  protected renew(m: EventMember): void {
    this.busy.set(m.id);
    this.rowError.set(null);
    this.teamApi
      .renewLink(this.team().eventId, m.id)
      .pipe(finalize(() => this.busy.set(null)))
      .subscribe({
        next: (saved) => {
          this.teamChange.emit(withMember(this.team(), saved));
          this.notices.show({ tone: 'success', key: 'team.members.linkRenewed', params: { name: saved.email ?? '' } });
          if (saved.inviteToken) {
            this.active.set({ id: saved.id, mode: 'link' });
          }
        },
        error: (err: unknown) => this.rowError.set({ id: m.id, error: toApiError(err) }),
      });
  }

  // ---- Sharing a link ----

  protected linkOf(m: EventMember): string {
    return m.inviteToken ? inviteLink(this.document.location.origin, m.inviteToken) : '';
  }

  private message(m: EventMember): string {
    return this.translate.instant('team.members.shareText', { title: this.eventTitle() ?? '', link: this.linkOf(m) }) as string;
  }

  protected whatsappHref(m: EventMember): string {
    return whatsappLink(null, this.message(m));
  }

  protected mailHref(m: EventMember): string {
    const subject = this.translate.instant('team.members.mailSubject', { title: this.eventTitle() ?? '' }) as string;
    return mailtoLink(m.email ?? '', subject, this.message(m));
  }

  protected async copy(m: EventMember): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.linkOf(m));
      this.notices.show({ tone: 'success', key: 'team.members.linkCopied', params: { name: m.email ?? '' } });
    } catch {
      // Clipboard access can be refused; show the link so it can be copied by hand.
      this.active.set({ id: m.id, mode: 'link' });
    }
  }
}
