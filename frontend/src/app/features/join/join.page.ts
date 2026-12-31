import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Meta } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize, throwError } from 'rxjs';
import { ApiError, isEndpointPending, toApiError } from '../../core/api/api-error';
import { InviteApi } from '../../core/api/team-api';
import { InvitePreview } from '../../core/api/team.models';
import { AuthService } from '../../core/auth/auth.service';
import { NoticeService } from '../../core/notice/notice.service';
import { EvDatePipe } from '../../shared/pipes/date-time.pipes';
import { DateTile } from '../../shared/ui/date-tile';
import { DemoBadge } from '../../shared/ui/demo-badge';
import { PendingFeature } from '../../shared/ui/pending-feature';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import { INVITE_TOKEN_PATTERN } from '../team/team-helpers';

/** Who is looking at the link. */
export type Viewer = 'GUEST' | 'CUSTOMER' | 'OTHER_ROLE';

/**
 * The page an invited person opens (`/join/:token`). Anyone with the link sees which event it is,
 * who invited them and with what role, and can say no without an account. Joining needs a customer
 * account with the invited email address; the server checks that, and the page shows its answer.
 */
@Component({
  selector: 'ev-join-page',
  imports: [RouterLink, LucideDynamicIcon, TranslatePipe, EvDatePipe, DateTile, DemoBadge, PendingFeature, EmptyState, ErrorState, FormAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './join.page.html',
})
export class JoinPage implements OnDestroy {
  private readonly inviteApi = inject(InviteApi);
  private readonly auth = inject(AuthService);
  private readonly notices = inject(NoticeService);
  private readonly router = inject(Router);
  private readonly meta = inject(Meta);

  /** Route parameter. */
  readonly token = input<string>();

  protected readonly validToken = computed(() => {
    const t = this.token() ?? '';
    return INVITE_TOKEN_PATTERN.test(t) ? t : null;
  });

  protected readonly preview = rxResource({
    params: () => this.validToken(),
    stream: ({ params: token }) =>
      token === null ? throwError(() => new ApiError(404, 'NOT_FOUND', 'Invitation not found.')) : this.inviteApi.preview(token),
  });
  /** The invitation as loaded, or as the server returned it after declining. */
  protected readonly data = linkedSignal<InvitePreview | null>(() => (this.preview.hasValue() ? this.preview.value() : null));

  private readonly error = computed<ApiError | null>(() => {
    const err = this.preview.error();
    return err ? toApiError(err) : null;
  });
  protected readonly pending = computed(() => isEndpointPending(this.error()));
  protected readonly loadError = computed(() => (this.pending() ? null : this.error()));

  protected readonly user = this.auth.user;
  protected readonly viewer = computed<Viewer>(() => {
    const role = this.auth.role();
    if (role === null) {
      return 'GUEST';
    }
    return role === 'CUSTOMER' ? 'CUSTOMER' : 'OTHER_ROLE';
  });
  /** Sends people back here after logging in or registering. */
  protected readonly here = computed(() => `/join/${this.validToken() ?? ''}`);

  protected readonly accepting = signal(false);
  protected readonly confirmDecline = signal(false);
  protected readonly declining = signal(false);
  protected readonly actionError = signal<ApiError | null>(null);
  protected readonly declinedNow = signal(false);

  constructor() {
    // The link is private: keep it out of search engines and out of the Referer header.
    this.meta.updateTag({ name: 'robots', content: 'noindex, nofollow' });
    this.meta.updateTag({ name: 'referrer', content: 'no-referrer' });
  }

  ngOnDestroy(): void {
    this.meta.removeTag('name="robots"');
    this.meta.removeTag('name="referrer"');
  }

  protected accept(): void {
    const token = this.validToken();
    const d = this.data();
    if (!token || !d || this.accepting()) {
      return;
    }
    this.accepting.set(true);
    this.actionError.set(null);
    this.inviteApi
      .accept(token)
      .pipe(finalize(() => this.accepting.set(false)))
      .subscribe({
        next: (joined) => {
          this.notices.show({ tone: 'success', key: 'join.joined', params: { title: d.event.title } });
          void this.router.navigate(['/app/events', joined.eventId]);
        },
        error: (err: unknown) => {
          const e = toApiError(err);
          this.actionError.set(e);
          // Someone answered or the event closed meanwhile: show the invitation as it is now.
          if (e.code === 'INVITE_CLOSED') {
            this.preview.reload();
          }
        },
      });
  }

  protected decline(): void {
    const token = this.validToken();
    if (!token || this.declining()) {
      return;
    }
    this.declining.set(true);
    this.actionError.set(null);
    this.inviteApi
      .decline(token)
      .pipe(finalize(() => this.declining.set(false)))
      .subscribe({
        next: (saved) => {
          this.confirmDecline.set(false);
          this.declinedNow.set(true);
          this.data.set(saved);
        },
        error: (err: unknown) => {
          const e = toApiError(err);
          this.confirmDecline.set(false);
          this.actionError.set(e);
          if (e.code === 'INVITE_CLOSED') {
            this.preview.reload();
          }
        },
      });
  }

  /** For a person signed in with another account: sign out and come back to this link. */
  protected switchAccount(): void {
    this.auth.logout(null);
    void this.router.navigate(['/login'], { queryParams: { returnUrl: this.here() } });
  }
}
