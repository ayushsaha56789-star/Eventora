import { GuestRequest, PARTY_SIZE_MAX } from '../../core/api/planning.models';

/**
 * Guest-list helpers. Phone numbers follow the backend's rules (guest/Phones.java) so mistakes are
 * caught while typing; the server still checks and stores them as digits with the country code.
 */

const SEPARATORS = /[\s().-]/g;

function indianMobile(digits: string, from: number): boolean {
  const first = digits.charAt(from);
  return first >= '6' && first <= '9';
}

function international(digits: string): string | null {
  if (digits.length < 8 || digits.length > 15 || digits.charAt(0) === '0') {
    return null;
  }
  if (digits.startsWith('91') && !(digits.length === 12 && indianMobile(digits, 2))) {
    return null;
  }
  return digits;
}

/**
 * `98765 43210`, `098765 43210`, `91 98765 43210` and `+91 98765 43210` → `919876543210`;
 * `+44 20 7946 0958` → `442079460958`. Blank gives `''`; anything else null (invalid).
 */
export function normalisePhone(raw: string | null | undefined): string | null {
  const s = (raw ?? '').trim();
  if (s === '') {
    return '';
  }
  const plus = s.startsWith('+');
  const digits = (plus ? s.slice(1) : s).replace(SEPARATORS, '');
  if (!/^\d+$/.test(digits)) {
    return null;
  }
  if (plus) {
    return international(digits);
  }
  if (digits.startsWith('00')) {
    return international(digits.slice(2));
  }
  if (digits.length === 10 && indianMobile(digits, 0)) {
    return `91${digits}`;
  }
  if (digits.length === 11 && digits.charAt(0) === '0' && indianMobile(digits, 1)) {
    return `91${digits.slice(1)}`;
  }
  if (digits.length === 12 && digits.startsWith('91') && indianMobile(digits, 2)) {
    return digits;
  }
  return null;
}

/** `919876543210` → `+91 98765 43210`; other countries `+<digits>`. */
export function displayPhone(digits: string | null | undefined): string {
  if (!digits) {
    return '';
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return `+${digits}`;
}

/**
 * A free WhatsApp share link. With a phone number it opens that chat; without one WhatsApp asks
 * which chat to send the text to.
 */
export function whatsappLink(phoneDigits: string | null | undefined, text: string): string {
  const to = phoneDigits && /^\d{8,15}$/.test(phoneDigits) ? phoneDigits : '';
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

/** The guest's private RSVP page on this site. */
export function rsvpLink(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, '')}/rsvp/${encodeURIComponent(token)}`;
}

export interface ParsedGuestLine {
  /** 1-based line number in the pasted text. */
  line: number;
  guest: GuestRequest;
  /** i18n keys of problems found before sending (the server checks again). */
  problems: string[];
}

/**
 * Pasted guests, one per line: `Name, phone, party size, group` (commas or tabs; only the name is
 * needed). Blank lines are skipped. A line is kept even when it has problems, so they can be shown
 * next to the line number.
 */
export function parseGuestLines(text: string): ParsedGuestLine[] {
  const result: ParsedGuestLine[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    if (raw.trim() === '') {
      return;
    }
    const parts = raw.split(raw.includes('\t') ? '\t' : ',').map((p) => p.trim());
    const [name = '', phone = '', size = '', ...rest] = parts;
    const group = rest.join(', ').trim();
    const problems: string[] = [];

    if (name === '') {
      problems.push('planning.guests.bulk.noName');
    } else if (name.length > 120) {
      problems.push('planning.guests.bulk.nameTooLong');
    }
    if (phone !== '' && normalisePhone(phone) === null) {
      problems.push('planning.guests.bulk.badPhone');
    }
    let partySize = 1;
    if (size !== '') {
      const n = Number(size);
      if (!Number.isInteger(n) || n < 1 || n > PARTY_SIZE_MAX) {
        problems.push('planning.guests.bulk.badSize');
      } else {
        partySize = n;
      }
    }
    if (group.length > 60) {
      problems.push('planning.guests.bulk.groupTooLong');
    }

    result.push({
      line: index + 1,
      guest: { name, phone: phone || null, email: null, groupLabel: group || null, partySize },
      problems,
    });
  });
  return result;
}
