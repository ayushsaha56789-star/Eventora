import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, signal, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { throwError } from 'rxjs';
import { PlannedEvent } from '../../core/api/api.models';
import { ApiError, isEndpointPending, toApiError } from '../../core/api/api-error';
import { TeamApi } from '../../core/api/team-api';
import { EventTeam } from '../../core/api/team.models';
import { PendingFeature } from '../../shared/ui/pending-feature';
import { EmptyState, ErrorState, FormAlert } from '../../shared/ui/status-blocks';
import { PlanningHeader, parseEventId } from '../planning/planning-header';
import { TeamExpenses } from './team-expenses';
import { TeamMembers } from './team-members';
import { TeamShortlist } from './team-shortlist';

/**
 * Planning an event together (`/app/events/:id/team`): the people and their roles, the shared
 * shortlist with votes, and who paid what. Until the server has the members endpoint the page says
 * so and asks for nothing else.
 */
@Component({
  selector: 'ev-team-page',
  imports: [
    RouterLink,
    LucideDynamicIcon,
    TranslatePipe,
    PlanningHeader,
    PendingFeature,
    EmptyState,
    ErrorState,
    FormAlert,
    TeamMembers,
    TeamShortlist,
    TeamExpenses,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './team.page.html',
})
export class TeamPage {
  private readonly teamApi = inject(TeamApi);

  /** Route parameter. */
  readonly id = input<string>();

  protected readonly eventId = computed(() => parseEventId(this.id()));
  /** From the header, for the event's name and city. */
  protected readonly event = signal<PlannedEvent | null>(null);

  protected readonly resource = rxResource({
    params: () => this.eventId(),
    stream: ({ params: id }) =>
      id === null ? throwError(() => new ApiError(404, 'NOT_FOUND', 'Event not found.')) : this.teamApi.team(id),
  });
  /** The team as loaded, then as the server returned it after each change. */
  protected readonly team = linkedSignal<EventTeam | null>(() => (this.resource.hasValue() ? this.resource.value() : null));

  private readonly error = computed<ApiError | null>(() => {
    const err = this.resource.error();
    return err ? toApiError(err) : null;
  });
  protected readonly pending = computed(() => isEndpointPending(this.error()));
  protected readonly loadError = computed(() => (this.pending() ? null : this.error()));

  /** The owner of a cancelled or completed event can't change the team any more. */
  protected readonly closed = computed(() => {
    const t = this.team();
    return t !== null && t.myRole === 'OWNER' && !t.canManage;
  });
}
