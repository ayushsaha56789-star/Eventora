import { EventMember, EventTeam, MemberStatus, SharedExpense, ShortlistItem } from '../../core/api/team.models';

/** Private link codes: 32 random bytes as URL-safe Base64, like the RSVP links. */
export const INVITE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** The page an invited person opens. */
export function inviteLink(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, '')}/join/${encodeURIComponent(token)}`;
}

/** A free `mailto:` link: the member's own mail app sends it, so nothing is sent from here. */
export function mailtoLink(email: string, subject: string, body: string): string {
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

const STATUS_ORDER: Record<MemberStatus, number> = { ACCEPTED: 0, INVITED: 1, DECLINED: 2 };

/** The owner first, then people who joined, then open invitations, then those who said no. */
export function sortMembers(members: readonly EventMember[]): EventMember[] {
  return [...members].sort((a, b) => {
    const owner = Number(b.role === 'OWNER') - Number(a.role === 'OWNER');
    if (owner !== 0) {
      return owner;
    }
    const status = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (status !== 0) {
      return status;
    }
    return (a.name ?? a.email ?? '').localeCompare(b.name ?? b.email ?? '') || a.id - b.id;
  });
}

/** Places left: declined invitations don't take one. */
export function placesLeft(team: EventTeam): number {
  const taken = team.members.filter((m) => m.status !== 'DECLINED').length;
  return Math.max(0, team.memberLimit - taken);
}

/** An open invitation whose link has run out. */
export function inviteExpired(m: EventMember, now: Date): boolean {
  return m.status === 'INVITED' && m.inviteExpiresAt !== null && new Date(m.inviteExpiresAt).getTime() <= now.getTime();
}

/** True when `email` is already on the team (as far as the owner can see the addresses). */
export function alreadyOnTeam(members: readonly EventMember[], email: string): boolean {
  const e = email.trim().toLowerCase();
  return e !== '' && members.some((m) => m.status !== 'DECLINED' && (m.email ?? '').toLowerCase() === e);
}

/** Members who joined: the people who can pay, vote and share costs. */
export function joinedMembers(members: readonly EventMember[]): EventMember[] {
  return sortMembers(members.filter((m) => m.status === 'ACCEPTED'));
}

/** First letter for the avatar. */
export function initialOf(m: EventMember): string {
  const source = (m.name ?? m.email ?? '?').trim();
  return (source[0] ?? '?').toUpperCase();
}

// ---- Shortlist ----

export function scoreOf(item: ShortlistItem): number {
  return item.up - item.down;
}

/**
 * Best first: options still offered, then by score (likes minus dislikes), then by likes, then the
 * one added first. Ties keep a stable order, so the list doesn't jump around between visits.
 */
export function rankShortlist(items: readonly ShortlistItem[]): ShortlistItem[] {
  return [...items].sort(
    (a, b) =>
      Number(b.available) - Number(a.available) ||
      scoreOf(b) - scoreOf(a) ||
      b.up - a.up ||
      a.addedAt.localeCompare(b.addedAt) ||
      a.id - b.id,
  );
}

/** Items marked as the group's favourite: the highest positive score among options still offered. */
export function topPickIds(items: readonly ShortlistItem[]): Set<number> {
  const available = items.filter((i) => i.available);
  const best = Math.max(0, ...available.map(scoreOf));
  return new Set(best > 0 ? available.filter((i) => scoreOf(i) === best).map((i) => i.id) : []);
}

/** The compare page takes 2 or 3 packages: the best-ranked ones with a package chosen. */
export function compareIds(ranked: readonly ShortlistItem[]): number[] {
  const ids: number[] = [];
  for (const item of ranked) {
    if (item.available && item.package && !ids.includes(item.package.id)) {
      ids.push(item.package.id);
    }
    if (ids.length === 3) {
      break;
    }
  }
  return ids.length >= 2 ? ids : [];
}

// ---- Shared expenses ----

export interface MemberShare {
  memberId: number;
  name: string;
  paid: number;
  share: number;
  /** Positive: gets money back. Negative: owes. */
  balance: number;
}

export interface Transfer {
  fromId: number;
  from: string;
  toId: number;
  to: string;
  amount: number;
}

export interface CostSplit {
  /** Paid by the members sharing the costs. */
  total: number;
  /** Paid with no payer recorded, or by someone not in the split; left out of it. */
  leftOut: number;
  members: MemberShare[];
  transfers: Transfer[];
}

const toPaise = (rupees: number) => Math.round(rupees * 100);
const toRupees = (paise: number) => paise / 100;

/**
 * Splits what has been paid so far equally between `people` and lists who pays whom to settle up,
 * with as few payments as a simple largest-first matching gives. Works in paise so the shares add
 * up exactly; the odd paise go to the first people in the list.
 */
export function splitCosts(
  expenses: readonly SharedExpense[],
  people: readonly { id: number; name: string }[],
): CostSplit {
  const paid = new Map<number, number>(people.map((p) => [p.id, 0]));
  let leftOut = 0;
  for (const e of expenses) {
    const amount = toPaise(e.paidAmount);
    if (amount <= 0) {
      continue;
    }
    const payer = e.paidBy?.memberId;
    if (payer !== undefined && paid.has(payer)) {
      paid.set(payer, (paid.get(payer) ?? 0) + amount);
    } else {
      leftOut += amount;
    }
  }

  const total = [...paid.values()].reduce((a, b) => a + b, 0);
  const n = people.length;
  const base = n > 0 ? Math.floor(total / n) : 0;
  const extra = n > 0 ? total - base * n : 0;

  const balances = people.map((p, i) => {
    const share = base + (i < extra ? 1 : 0);
    const own = paid.get(p.id) ?? 0;
    return { memberId: p.id, name: p.name, paid: own, share, balance: own - share };
  });

  const creditors = balances.filter((b) => b.balance > 0).map((b) => ({ ...b, left: b.balance }));
  const debtors = balances.filter((b) => b.balance < 0).map((b) => ({ ...b, left: -b.balance }));
  const byLeft = (a: { left: number }, b: { left: number }) => b.left - a.left;
  const transfers: Transfer[] = [];
  creditors.sort(byLeft);
  debtors.sort(byLeft);
  let c = 0;
  let d = 0;
  while (c < creditors.length && d < debtors.length) {
    const amount = Math.min(creditors[c].left, debtors[d].left);
    transfers.push({
      fromId: debtors[d].memberId,
      from: debtors[d].name,
      toId: creditors[c].memberId,
      to: creditors[c].name,
      amount: toRupees(amount),
    });
    creditors[c].left -= amount;
    debtors[d].left -= amount;
    if (creditors[c].left === 0) {
      c++;
    }
    if (debtors[d].left === 0) {
      d++;
    }
  }

  return {
    total: toRupees(total),
    leftOut: toRupees(leftOut),
    members: balances.map((b) => ({
      memberId: b.memberId,
      name: b.name,
      paid: toRupees(b.paid),
      share: toRupees(b.share),
      balance: toRupees(b.balance),
    })),
    transfers,
  };
}

/** False when the server doesn't record payers yet: it leaves `paidBy` out of every expense. */
export function payersSupported(expenses: readonly SharedExpense[]): boolean {
  return expenses.length === 0 || expenses.some((e) => e.paidBy !== undefined);
}
