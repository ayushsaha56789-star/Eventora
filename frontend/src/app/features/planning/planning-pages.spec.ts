import { PlannedEvent } from '../../core/api/api.models';
import { fileNameOf } from '../../core/api/planning-api';
import { ChecklistTask, Guest, RsvpPage } from '../../core/api/planning.models';
import { invitationViewOf } from '../rsvp/rsvp.page';
import { usageTone } from './budget.page';
import { dueThisWeek, filterTasks } from './checklist.page';
import { filterGuests, matchesGuest } from './guests.page';
import { canEditPlans } from './invitation.page';
import { parseEventId } from './planning-header';

function task(over: Partial<ChecklistTask>): ChecklistTask {
  return {
    id: 1,
    title: 'Book the caterer',
    note: null,
    dueDate: null,
    priority: 'MEDIUM',
    service: null,
    done: false,
    doneAt: null,
    suggested: false,
    overdue: false,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...over,
  };
}

function guest(over: Partial<Guest>): Guest {
  return {
    id: 1,
    name: 'Asha Rao',
    phone: null,
    email: null,
    groupLabel: null,
    partySize: 1,
    response: 'PENDING',
    attendeeCount: null,
    dietary: null,
    rsvpNote: null,
    respondedAt: null,
    invitedAt: null,
    rsvpToken: null,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...over,
  };
}

function plannedEvent(over: Partial<PlannedEvent>): PlannedEvent {
  return {
    id: 7,
    title: 'Our wedding',
    eventType: { code: 'wedding', name: 'Wedding', icon: 'heart' },
    customCategoryName: null,
    description: null,
    eventDate: '2027-02-14',
    startTime: null,
    endTime: null,
    city: 'Pune',
    venueAddress: null,
    guestCount: 150,
    totalBudget: null,
    status: 'PLANNING',
    myRole: 'OWNER',
    demo: false,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...over,
  };
}

describe('parseEventId', () => {
  it('accepts positive whole numbers', () => {
    expect(parseEventId('7')).toBe(7);
    expect(parseEventId('123456')).toBe(123456);
  });

  it('rejects anything else', () => {
    for (const bad of [undefined, '', '0', '-3', '1.5', '1e3', ' 7', 'abc', '99999999999999999999']) {
      expect(parseEventId(bad)).toBeNull();
    }
  });
});

describe('dueThisWeek', () => {
  const today = '2026-12-21';

  it('counts open tasks due today up to six days ahead', () => {
    expect(dueThisWeek(task({ dueDate: '2026-12-21' }), today)).toBe(true);
    expect(dueThisWeek(task({ dueDate: '2026-12-27' }), today)).toBe(true);
  });

  it('leaves out later, undated, done and overdue tasks', () => {
    expect(dueThisWeek(task({ dueDate: '2026-12-28' }), today)).toBe(false);
    expect(dueThisWeek(task({ dueDate: null }), today)).toBe(false);
    expect(dueThisWeek(task({ dueDate: '2026-12-22', done: true }), today)).toBe(false);
    expect(dueThisWeek(task({ dueDate: '2026-12-20', overdue: true }), today)).toBe(false);
  });

  it('works across a month and year end', () => {
    expect(dueThisWeek(task({ dueDate: '2027-01-02' }), '2026-12-29')).toBe(true);
  });
});

describe('filterTasks', () => {
  const today = '2026-12-21';
  const open = task({ id: 1, dueDate: '2026-12-23' });
  const later = task({ id: 2, dueDate: '2027-01-30' });
  const late = task({ id: 3, dueDate: '2026-12-10', overdue: true });
  const done = task({ id: 4, done: true, doneAt: '2026-12-20T09:00:00Z' });
  const all = [open, later, late, done];
  const ids = (list: ChecklistTask[]) => list.map((t) => t.id);

  it('filters by state', () => {
    expect(ids(filterTasks(all, 'ALL', today))).toEqual([1, 2, 3, 4]);
    expect(ids(filterTasks(all, 'OPEN', today))).toEqual([1, 2, 3]);
    expect(ids(filterTasks(all, 'OVERDUE', today))).toEqual([3]);
    expect(ids(filterTasks(all, 'WEEK', today))).toEqual([1]);
    expect(ids(filterTasks(all, 'DONE', today))).toEqual([4]);
  });

  it('returns a copy for ALL', () => {
    expect(filterTasks(all, 'ALL', today)).not.toBe(all);
  });
});

describe('matchesGuest and filterGuests', () => {
  const asha = guest({ id: 1, name: 'Asha Rao', groupLabel: 'Family', phone: '919876543210', invitedAt: null });
  const vikram = guest({
    id: 2,
    name: 'Vikram Shah',
    email: 'vikram@example.com',
    groupLabel: 'Office',
    response: 'ATTENDING',
    invitedAt: '2026-12-10T08:00:00Z',
  });
  const meera = guest({ id: 3, name: 'Meera', response: 'DECLINED', invitedAt: '2026-12-10T08:00:00Z' });
  const all = [asha, vikram, meera];
  const ids = (list: Guest[]) => list.map((g) => g.id);

  it('matches name, group and email without caring about case', () => {
    expect(matchesGuest(asha, '  ASHA ')).toBe(true);
    expect(matchesGuest(asha, 'family')).toBe(true);
    expect(matchesGuest(vikram, 'EXAMPLE.com')).toBe(true);
    expect(matchesGuest(vikram, 'asha')).toBe(false);
    expect(matchesGuest(meera, '')).toBe(true);
  });

  it('matches phone digits when at least three are typed, ignoring spaces', () => {
    expect(matchesGuest(asha, '98765 43210')).toBe(true);
    expect(matchesGuest(asha, '98')).toBe(false);
    expect(matchesGuest(vikram, '987')).toBe(false);
  });

  it('filters by reply and by whether the invitation was sent', () => {
    expect(ids(filterGuests(all, 'ALL', ''))).toEqual([1, 2, 3]);
    expect(ids(filterGuests(all, 'PENDING', ''))).toEqual([1]);
    expect(ids(filterGuests(all, 'ATTENDING', ''))).toEqual([2]);
    expect(ids(filterGuests(all, 'DECLINED', ''))).toEqual([3]);
    expect(ids(filterGuests(all, 'NOT_INVITED', ''))).toEqual([1]);
  });

  it('combines the filter with the search', () => {
    expect(ids(filterGuests(all, 'ALL', 'office'))).toEqual([2]);
    expect(ids(filterGuests(all, 'DECLINED', 'office'))).toEqual([]);
  });
});

describe('canEditPlans', () => {
  it('lets owners and editors change open events', () => {
    expect(canEditPlans(plannedEvent({ myRole: 'OWNER' }))).toBe(true);
    expect(canEditPlans(plannedEvent({ myRole: 'EDITOR', status: 'CONFIRMED' }))).toBe(true);
  });

  it('keeps viewers, closed events and a missing event read-only', () => {
    expect(canEditPlans(plannedEvent({ myRole: 'VIEWER' }))).toBe(false);
    expect(canEditPlans(plannedEvent({ status: 'CANCELLED' }))).toBe(false);
    expect(canEditPlans(plannedEvent({ status: 'COMPLETED' }))).toBe(false);
    expect(canEditPlans(null)).toBe(false);
  });
});

describe('usageTone', () => {
  it('is over past 100% or when the server says so', () => {
    expect(usageTone(100.5, false)).toBe('over');
    expect(usageTone(50, true)).toBe('over');
    expect(usageTone(null, true)).toBe('over');
  });

  it('is near from 90% up to 100%', () => {
    expect(usageTone(90, false)).toBe('near');
    expect(usageTone(100, false)).toBe('near');
  });

  it('is fine below 90% or with no limit', () => {
    expect(usageTone(89.9, false)).toBe('ok');
    expect(usageTone(0, false)).toBe('ok');
    expect(usageTone(null, false)).toBe('ok');
  });
});

describe('fileNameOf', () => {
  it('reads quoted, bare and encoded file names', () => {
    expect(fileNameOf('attachment; filename="eventora-budget-7.csv"')).toBe('eventora-budget-7.csv');
    expect(fileNameOf('attachment; filename=eventora-tasks-7.ics')).toBe('eventora-tasks-7.ics');
    expect(fileNameOf("attachment; filename*=UTF-8''budget%20plan.csv")).toBe('budget plan.csv');
  });

  it('never returns a path', () => {
    expect(fileNameOf('attachment; filename="../../etc/passwd"')).toBe('.._.._etc_passwd');
    expect(fileNameOf('attachment; filename="a\\b.csv"')).toBe('a_b.csv');
  });

  it('keeps a name that is not valid percent-encoding', () => {
    expect(fileNameOf('attachment; filename="100%.csv"')).toBe('100%.csv');
  });

  it('returns null without a file name', () => {
    expect(fileNameOf(null)).toBeNull();
    expect(fileNameOf('')).toBeNull();
    expect(fileNameOf('inline')).toBeNull();
  });
});

describe('invitationViewOf', () => {
  it('puts the invitation and the event details together for the card', () => {
    const page: RsvpPage = {
      guestName: 'Asha',
      partySize: 2,
      response: 'PENDING',
      attendeeCount: null,
      dietary: null,
      note: null,
      respondedAt: null,
      open: true,
      closedReason: null,
      invitation: {
        templateCode: 'floral',
        title: 'Riya weds Arjun',
        hostNames: 'The Mehta family',
        message: null,
        venueText: 'Green Lawns, Pune',
        dressCode: null,
        rsvpDeadline: '2027-02-01',
        collectDietary: true,
      },
      event: {
        eventType: 'Wedding',
        date: '2027-02-14',
        startTime: '18:00',
        endTime: null,
        city: 'Pune',
        demo: true,
      },
    };

    expect(invitationViewOf(page)).toEqual({
      templateCode: 'floral',
      title: 'Riya weds Arjun',
      hostNames: 'The Mehta family',
      message: null,
      venueText: 'Green Lawns, Pune',
      dressCode: null,
      rsvpDeadline: '2027-02-01',
      collectDietary: true,
      eventType: 'Wedding',
      eventTypeCode: null,
      date: '2027-02-14',
      startTime: '18:00',
      endTime: null,
      city: 'Pune',
      demo: true,
    });

    // A listed type's code, so the card can name it in the guest's language.
    const coded = { ...page, event: { ...page.event, eventTypeCode: 'WEDDING' } };
    expect(invitationViewOf(coded).eventTypeCode).toBe('WEDDING');
    expect(invitationViewOf({ ...page, event: { ...page.event, eventTypeCode: null } }).eventTypeCode).toBeNull();
  });
});
