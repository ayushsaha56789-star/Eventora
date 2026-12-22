import { EventTeam } from '../../core/api/team.models';
import {
  INVITE_TOKEN_PATTERN,
  alreadyOnTeam,
  compareIds,
  initialOf,
  inviteExpired,
  inviteLink,
  joinedMembers,
  mailtoLink,
  payersSupported,
  placesLeft,
  rankShortlist,
  sortMembers,
  splitCosts,
  topPickIds,
} from './team-helpers';
import { expense, item, member } from './team-testing';

describe('invitation links', () => {
  const token = 'A'.repeat(40) + '_-9';

  it('accepts only 43-character URL-safe codes', () => {
    expect(INVITE_TOKEN_PATTERN.test(token)).toBe(true);
    for (const bad of ['', 'abc', token + 'x', token.slice(1), 'A'.repeat(42) + '/', 'A'.repeat(42) + '=']) {
      expect(INVITE_TOKEN_PATTERN.test(bad)).toBe(false);
    }
  });

  it('builds the join link from the site origin', () => {
    expect(inviteLink('https://eventora.example/', token)).toBe(`https://eventora.example/join/${token}`);
    expect(inviteLink('http://localhost:4200', token)).toBe(`http://localhost:4200/join/${token}`);
  });

  it('encodes every part of a mailto link', () => {
    expect(mailtoLink('a+b@example.com', 'Help me plan "Our wedding"', 'Join: https://x/join/1 & more')).toBe(
      'mailto:a%2Bb%40example.com?subject=Help%20me%20plan%20%22Our%20wedding%22&body=Join%3A%20https%3A%2F%2Fx%2Fjoin%2F1%20%26%20more',
    );
  });
});

describe('members', () => {
  const owner = member(1, { role: 'OWNER', name: 'Zoya', invitedAt: null });
  const joinedB = member(2, { name: 'Bina' });
  const joinedA = member(3, { name: 'Arjun', role: 'VIEWER' });
  const invited = member(4, { status: 'INVITED', name: null, email: 'kabir@example.com', respondedAt: null });
  const declined = member(5, { status: 'DECLINED', name: null, email: 'dev@example.com' });

  it('sorts the owner first, then joined, invited and declined, each by name', () => {
    const sorted = sortMembers([declined, invited, joinedB, owner, joinedA]);
    expect(sorted.map((m) => m.id)).toEqual([1, 3, 2, 4, 5]);
  });

  it('does not count declined invitations against the limit', () => {
    const team: EventTeam = {
      eventId: 7,
      myRole: 'OWNER',
      myMemberId: 1,
      canManage: true,
      memberLimit: 5,
      members: [owner, joinedA, joinedB, invited, declined],
    };
    expect(placesLeft(team)).toBe(1);
    expect(placesLeft({ ...team, memberLimit: 3 })).toBe(0);
  });

  it('knows when an open invitation link has run out', () => {
    const now = new Date('2026-12-22T12:00:00Z');
    expect(inviteExpired({ ...invited, inviteExpiresAt: '2026-12-22T11:59:59Z' }, now)).toBe(true);
    expect(inviteExpired({ ...invited, inviteExpiresAt: '2026-12-22T12:00:01Z' }, now)).toBe(false);
    expect(inviteExpired({ ...invited, inviteExpiresAt: null }, now)).toBe(false);
    expect(inviteExpired({ ...joinedA, inviteExpiresAt: '2026-12-01T00:00:00Z' }, now)).toBe(false);
  });

  it('spots an email already on the team, ignoring case, spaces and declined invitations', () => {
    const members = [owner, invited, declined];
    expect(alreadyOnTeam(members, '  KABIR@example.com ')).toBe(true);
    expect(alreadyOnTeam(members, 'dev@example.com')).toBe(false);
    expect(alreadyOnTeam(members, '')).toBe(false);
  });

  it('lists only the people who joined, in order', () => {
    expect(joinedMembers([invited, joinedB, owner, declined]).map((m) => m.id)).toEqual([1, 2]);
  });

  it('takes the avatar letter from the name, then the email', () => {
    expect(initialOf(joinedA)).toBe('A');
    expect(initialOf(invited)).toBe('K');
    expect(initialOf(member(9, { name: null, email: null }))).toBe('?');
    expect(initialOf(member(9, { name: '  meera ' }))).toBe('M');
  });
});

describe('shortlist ranking', () => {
  it('puts options still offered first, then by score, then by likes, then oldest', () => {
    const items = [
      item(1, { up: 1 }),
      item(2, { up: 3, down: 1 }),
      item(3, { up: 2 }),
      item(4, { up: 5, available: false }),
      item(5, { up: 1 }),
    ];
    expect(rankShortlist(items).map((i) => i.id)).toEqual([2, 3, 1, 5, 4]);
  });

  it('marks every option tied on the best positive score as a top pick', () => {
    expect([...topPickIds([item(1, { up: 2 }), item(2, { up: 3, down: 1 }), item(3, { up: 1 })])]).toEqual([1, 2]);
  });

  it('has no top pick when nothing has a positive score or the best is no longer offered', () => {
    expect(topPickIds([item(1), item(2, { up: 1, down: 1 })]).size).toBe(0);
    expect([...topPickIds([item(1, { up: 9, available: false }), item(2, { up: 1 })])]).toEqual([2]);
  });

  it('compares two or three distinct packages, best first', () => {
    const ranked = [
      item(1),
      item(2, { package: null }),
      item(3, { package: item(1).package }),
      item(4, { available: false }),
      item(5),
      item(6),
      item(7),
    ];
    expect(compareIds(ranked)).toEqual([101, 105, 106]);
    expect(compareIds([item(1), item(2, { package: null })])).toEqual([]);
    expect(compareIds([item(1), item(2)])).toEqual([101, 102]);
  });
});

describe('splitCosts', () => {
  const people = [
    { id: 1, name: 'Asha' },
    { id: 2, name: 'Bina' },
    { id: 3, name: 'Chetan' },
  ];

  it('splits evenly and says who pays whom', () => {
    const split = splitCosts([expense(1, 900, 1), expense(2, 300, 2)], people);
    expect(split.total).toBe(1200);
    expect(split.leftOut).toBe(0);
    expect(split.members).toEqual([
      { memberId: 1, name: 'Asha', paid: 900, share: 400, balance: 500 },
      { memberId: 2, name: 'Bina', paid: 300, share: 400, balance: -100 },
      { memberId: 3, name: 'Chetan', paid: 0, share: 400, balance: -400 },
    ]);
    expect(split.transfers).toEqual([
      { fromId: 3, from: 'Chetan', toId: 1, to: 'Asha', amount: 400 },
      { fromId: 2, from: 'Bina', toId: 1, to: 'Asha', amount: 100 },
    ]);
  });

  it('works in paise, so shares add up exactly', () => {
    const split = splitCosts([expense(1, 100, 1)], people);
    expect(split.members.map((m) => m.share)).toEqual([33.34, 33.33, 33.33]);
    expect(split.members.reduce((a, m) => a + Math.round(m.share * 100), 0)).toBe(10000);
    const paidBack = split.transfers.reduce((a, t) => a + Math.round(t.amount * 100), 0);
    expect(paidBack).toBe(6666);
  });

  it('leaves out payments with no payer or by someone not in the split, and unpaid expenses', () => {
    const split = splitCosts(
      [expense(1, 600, 1), expense(2, 250, null), expense(3, 150, 9), expense(4, 0, 2)],
      people.slice(0, 2),
    );
    expect(split.total).toBe(600);
    expect(split.leftOut).toBe(400);
    expect(split.transfers).toEqual([{ fromId: 2, from: 'Bina', toId: 1, to: 'Asha', amount: 300 }]);
  });

  it('needs no transfers when everyone is even or nobody paid', () => {
    expect(splitCosts([expense(1, 200, 1), expense(2, 200, 2)], people.slice(0, 2)).transfers).toEqual([]);
    const none = splitCosts([], people);
    expect(none.total).toBe(0);
    expect(none.transfers).toEqual([]);
  });
});

describe('payersSupported', () => {
  it('is false only when the server leaves paidBy out of every expense', () => {
    expect(payersSupported([])).toBe(true);
    expect(payersSupported([expense(1, 100, undefined), expense(2, 100, undefined)])).toBe(false);
    expect(payersSupported([expense(1, 100, undefined), expense(2, 100, null)])).toBe(true);
  });
});
