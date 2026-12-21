import { testMedia } from '../../../../testing/studio-fixtures';
import { checkFile, formatFileSize, sortGallery } from './photo-upload';

function file(name: string, type: string, size: number): File {
  const f = new File([new Uint8Array(1)], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
}

describe('photo upload helpers', () => {
  it('formats file sizes in megabytes or kilobytes', () => {
    expect(formatFileSize(5 * 1024 * 1024, 'en')).toBe('5 MB');
    expect(formatFileSize(4.34 * 1024 * 1024, 'en')).toBe('4.3 MB');
    expect(formatFileSize(240_000, 'en')).toBe('234 kB');
    expect(formatFileSize(10, 'en')).toBe('1 kB');
  });

  it('checks the type, the size and empty files before anything is sent', () => {
    expect(checkFile(file('a.jpg', 'image/jpeg', 2048), 'en')).toBeNull();
    expect(checkFile(file('a.webp', 'image/webp', 2048), 'en')).toBeNull();
    expect(checkFile(file('a.gif', 'image/gif', 2048), 'en')).toEqual({ key: 'studioPhotos.errors.type' });
    expect(checkFile(file('a.heic', '', 2048), 'en')).toEqual({ key: 'studioPhotos.errors.type' });
    expect(checkFile(file('a.png', 'image/png', 6 * 1024 * 1024), 'en')).toEqual({
      key: 'studioPhotos.errors.size',
      params: { size: '6 MB', max: '5 MB' },
    });
    expect(checkFile(file('a.png', 'image/png', 0), 'en')).toEqual({ key: 'studioPhotos.errors.empty' });
  });

  it('puts the cover first, then the newest', () => {
    const sorted = sortGallery([
      testMedia(2, { createdAt: '2026-12-19T06:30:00Z' }),
      testMedia(1, { createdAt: '2026-12-18T06:30:00Z' }),
      testMedia(3, { createdAt: '2026-12-20T06:30:00Z' }),
      testMedia(4, { createdAt: '2026-12-20T06:30:00Z' }),
    ]);
    expect(sorted.map((m) => m.id)).toEqual([1, 4, 3, 2]);
  });
});
