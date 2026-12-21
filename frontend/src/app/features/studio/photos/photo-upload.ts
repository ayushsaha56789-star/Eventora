import { Language } from '../../../core/api/api.models';
import { MEDIA_LIMITS, VendorMedia } from '../../../core/api/studio.models';
import { localeOf } from '../../../core/format/dates';
import { FieldMessage } from '../../../shared/forms/validators';

/** A file waiting for its turn, on its way up, or refused (with the reason). */
export interface QueueItem {
  id: number;
  file: File;
  name: string;
  size: number;
  /** A local `blob:` URL for the thumbnail, revoked when the item leaves the queue. */
  preview: string | null;
  state: 'queued' | 'uploading' | 'failed';
  percent: number;
  error: FieldMessage | null;
  /** A network or server hiccup can be tried again; a refused file can't. */
  retryable: boolean;
}

const MB = 1024 * 1024;

/** "4.3 MB", "512 kB" in the page language. */
export function formatFileSize(bytes: number, lang: Language): string {
  const locale = localeOf(lang);
  if (bytes >= MB) {
    return new Intl.NumberFormat(locale, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 }).format(bytes / MB);
  }
  return new Intl.NumberFormat(locale, { style: 'unit', unit: 'kilobyte', maximumFractionDigits: 0 }).format(
    Math.max(1, Math.round(bytes / 1024)),
  );
}

/**
 * The checks the browser can make before sending: the type it reports and the size. The server
 * checks the real content again.
 */
export function checkFile(file: File, lang: Language): FieldMessage | null {
  if (!MEDIA_LIMITS.types.includes(file.type)) {
    return { key: 'studioPhotos.errors.type' };
  }
  if (file.size > MEDIA_LIMITS.maxBytes) {
    return {
      key: 'studioPhotos.errors.size',
      params: { size: formatFileSize(file.size, lang), max: formatFileSize(MEDIA_LIMITS.maxBytes, lang) },
    };
  }
  if (file.size === 0) {
    return { key: 'studioPhotos.errors.empty' };
  }
  return null;
}

/** A thumbnail URL for a local file, or null where the browser can't make one. */
export function previewOf(file: File): string | null {
  return typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null;
}

export function revokePreview(url: string | null): void {
  if (url !== null && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

/** The gallery order the server uses: the cover first, then the newest. */
export function sortGallery(photos: readonly VendorMedia[]): VendorMedia[] {
  return [...photos].sort((a, b) => {
    if (a.cover !== b.cover) {
      return a.cover ? -1 : 1;
    }
    return b.createdAt.localeCompare(a.createdAt) || b.id - a.id;
  });
}
