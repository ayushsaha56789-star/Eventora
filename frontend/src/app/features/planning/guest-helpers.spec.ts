import { displayPhone, normalisePhone, parseGuestLines, rsvpLink, whatsappLink } from './guest-helpers';

describe('normalisePhone (same rules as the backend)', () => {
  it('adds India’s code to a 10-digit mobile number however it is typed', () => {
    for (const raw of ['98765 43210', '098765 43210', '91 98765 43210', '+91 98765 43210', '(987) 654-3210']) {
      expect(normalisePhone(raw)).toBe('919876543210');
    }
  });

  it('keeps other countries written with + or 00', () => {
    expect(normalisePhone('+44 20 7946 0958')).toBe('442079460958');
    expect(normalisePhone('0044 20 7946 0958')).toBe('442079460958');
  });

  it('treats blank as no number', () => {
    expect(normalisePhone('   ')).toBe('');
    expect(normalisePhone(null)).toBe('');
  });

  it('refuses numbers WhatsApp could not reach', () => {
    for (const raw of ['12345', '5876543210', '+91 12345 67890', '+0 1234 5678', 'call me', '+1234567']) {
      expect(normalisePhone(raw)).toBeNull();
    }
  });
});

describe('displayPhone', () => {
  it('groups Indian numbers and prefixes others with +', () => {
    expect(displayPhone('919876543210')).toBe('+91 98765 43210');
    expect(displayPhone('442079460958')).toBe('+442079460958');
    expect(displayPhone(null)).toBe('');
  });
});

describe('whatsappLink', () => {
  it('opens the guest’s chat with the text encoded', () => {
    expect(whatsappLink('919876543210', 'Hi & welcome: https://x.test/rsvp/a?b')).toBe(
      'https://wa.me/919876543210?text=Hi%20%26%20welcome%3A%20https%3A%2F%2Fx.test%2Frsvp%2Fa%3Fb',
    );
  });

  it('lets WhatsApp ask for the chat when there is no usable number', () => {
    expect(whatsappLink(null, 'Hi')).toBe('https://wa.me/?text=Hi');
    expect(whatsappLink('12', 'Hi')).toBe('https://wa.me/?text=Hi');
  });
});

describe('rsvpLink', () => {
  it('builds the private link on this site', () => {
    expect(rsvpLink('http://localhost:4200/', 'abc_DEF-123')).toBe('http://localhost:4200/rsvp/abc_DEF-123');
  });
});

describe('parseGuestLines', () => {
  it('reads name, phone, party size and group, with commas or tabs', () => {
    const rows = parseGuestLines('Asha Rao, 98765 43210, 3, Family\n\nRavi\tn/a\t\tFriends, college\n');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      line: 1,
      guest: { name: 'Asha Rao', phone: '98765 43210', email: null, groupLabel: 'Family', partySize: 3 },
      problems: [],
    });
    expect(rows[1].line).toBe(3);
    expect(rows[1].guest.groupLabel).toBe('Friends, college');
    expect(rows[1].problems).toEqual(['planning.guests.bulk.badPhone']);
  });

  it('defaults the party size to 1 and keeps a group that contains commas', () => {
    const [row] = parseGuestLines('Meera,,,Office, Pune');
    expect(row.guest).toEqual({ name: 'Meera', phone: null, email: null, groupLabel: 'Office, Pune', partySize: 1 });
    expect(row.problems).toEqual([]);
  });

  it('flags missing names and impossible party sizes', () => {
    const rows = parseGuestLines(', 98765 43210\nKiran, , 0\nDev, , 2.5\nNina, , 51');
    expect(rows.map((r) => r.problems)).toEqual([
      ['planning.guests.bulk.noName'],
      ['planning.guests.bulk.badSize'],
      ['planning.guests.bulk.badSize'],
      ['planning.guests.bulk.badSize'],
    ]);
  });
});
