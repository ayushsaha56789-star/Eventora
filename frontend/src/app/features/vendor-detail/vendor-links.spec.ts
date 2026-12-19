import { displayHost, instagramLink, websiteUrl } from './vendor-links';

describe('websiteUrl', () => {
  it('adds https to a bare domain and keeps http(s) addresses', () => {
    expect(websiteUrl('example.in')).toBe('https://example.in/');
    expect(websiteUrl('  www.example.in/about ')).toBe('https://www.example.in/about');
    expect(websiteUrl('http://example.in')).toBe('http://example.in/');
    expect(websiteUrl('https://example.in/path?q=1')).toBe('https://example.in/path?q=1');
  });

  it('refuses scripts, data, other schemes and odd hosts', () => {
    for (const value of [
      'javascript:alert(1)',
      'JavaScript:alert(1)',
      'data:text/html,<b>x</b>',
      'ftp://example.in',
      'mailto:a@example.in',
      'localhost',
      'https://user:pass@example.in',
      'not a url',
      '',
      '   ',
      null,
      undefined,
    ]) {
      expect(websiteUrl(value)).toBeNull();
    }
  });
});

describe('displayHost', () => {
  it('shows the host without www', () => {
    expect(displayHost('https://www.example.in/about')).toBe('example.in');
    expect(displayHost('https://studio.example.in/')).toBe('studio.example.in');
  });
});

describe('instagramLink', () => {
  it('reads a handle with or without @', () => {
    expect(instagramLink('@beat.bazaar')).toEqual({
      href: 'https://www.instagram.com/beat.bazaar/',
      handle: '@beat.bazaar',
    });
    expect(instagramLink('beat_bazaar')).toEqual({
      href: 'https://www.instagram.com/beat_bazaar/',
      handle: '@beat_bazaar',
    });
  });

  it('reads an instagram.com profile URL', () => {
    expect(instagramLink('https://instagram.com/beatbazaar?igsh=abc')).toEqual({
      href: 'https://www.instagram.com/beatbazaar/',
      handle: '@beatbazaar',
    });
    expect(instagramLink('www.instagram.com/beatbazaar/')?.handle).toBe('@beatbazaar');
  });

  it('refuses other sites, scripts and malformed handles', () => {
    for (const value of [
      'https://evil.example/beatbazaar',
      'https://instagram.com.evil.example/x',
      'javascript:alert(1)',
      'https://instagram.com/',
      'bad handle!',
      '',
      null,
    ]) {
      expect(instagramLink(value)).toBeNull();
    }
  });
});
