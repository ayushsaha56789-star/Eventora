import { TestBed } from '@angular/core/testing';
import { NOTICE_DURATION_MS, NoticeService } from './notice.service';

describe('NoticeService', () => {
  let notices: NoticeService;

  beforeEach(() => {
    vi.useFakeTimers();
    notices = TestBed.inject(NoticeService);
  });

  afterEach(() => vi.useRealTimers());

  it('shows one notice and hides it after the duration', () => {
    const id = notices.show({ tone: 'success', key: 'favourites.saved', params: { name: 'Lumen' } });
    expect(notices.current()).toEqual({ id, tone: 'success', key: 'favourites.saved', params: { name: 'Lumen' } });

    vi.advanceTimersByTime(NOTICE_DURATION_MS - 1);
    expect(notices.current()).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(notices.current()).toBeNull();
  });

  it('replaces the current notice and restarts the timer', () => {
    notices.show({ tone: 'info', key: 'first' });
    vi.advanceTimersByTime(NOTICE_DURATION_MS - 100);
    const second = notices.show({ tone: 'danger', key: 'second' });

    vi.advanceTimersByTime(200);
    expect(notices.current()?.id).toBe(second);
    vi.advanceTimersByTime(NOTICE_DURATION_MS);
    expect(notices.current()).toBeNull();
  });

  it('only dismisses the notice it was asked to', () => {
    const first = notices.show({ tone: 'info', key: 'first' });
    const second = notices.show({ tone: 'info', key: 'second' });

    notices.dismiss(first);
    expect(notices.current()?.id).toBe(second);
    notices.dismiss();
    expect(notices.current()).toBeNull();
  });
});
