/**
 * Vendors type their own website and Instagram values, so they are checked before they become
 * links: only http(s) addresses are allowed (never `javascript:` or `data:`).
 */

/** An http(s) URL for a vendor's website, or null when the value is not a safe web address. */
export function websiteUrl(value: string | null | undefined): string | null {
  const text = value?.trim();
  if (!text) {
    return null;
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !url.hostname.includes('.')) {
    return null;
  }
  if (url.username || url.password) {
    return null;
  }
  return url.href;
}

/** Host name shown as the link text, without "www.". */
export function displayHost(href: string): string {
  try {
    return new URL(href).hostname.replace(/^www\./, '');
  } catch {
    return href;
  }
}

const HANDLE = /^[A-Za-z0-9._]{1,30}$/;

/** Instagram profile link and handle from "@name", "name" or an instagram.com URL. */
export function instagramLink(value: string | null | undefined): { href: string; handle: string } | null {
  const text = value?.trim();
  if (!text) {
    return null;
  }
  const bare = text.replace(/^@/, '');
  if (HANDLE.test(bare)) {
    return { href: `https://www.instagram.com/${bare}/`, handle: `@${bare}` };
  }
  const href = websiteUrl(text);
  if (!href) {
    return null;
  }
  const url = new URL(href);
  if (url.hostname !== 'instagram.com' && url.hostname !== 'www.instagram.com') {
    return null;
  }
  const handle = url.pathname.split('/').filter(Boolean)[0] ?? '';
  if (!HANDLE.test(handle)) {
    return null;
  }
  return { href: `https://www.instagram.com/${handle}/`, handle: `@${handle}` };
}
