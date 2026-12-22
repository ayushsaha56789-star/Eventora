import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AutoplayVideoDirective, canAutoplayVideo } from './autoplay-video.directive';

@Component({
  imports: [AutoplayVideoDirective],
  template: `<video evAutoplay [evAutoplayPaused]="paused()" loop preload="none"></video>`,
})
class Host {
  readonly paused = signal(false);
}

type ObserverCallback = (entries: { isIntersecting: boolean }[]) => void;

describe('AutoplayVideoDirective', () => {
  let play: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let pause: ReturnType<typeof vi.fn<() => void>>;
  let observed: ObserverCallback | null;
  let disconnected: boolean;
  let current: ComponentFixture<Host> | null;

  function allowMotion(reduced = false): void {
    vi.stubGlobal('matchMedia', (query: string) => ({ media: query, matches: query.includes('reduce') && reduced }));
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: ObserverCallback) {
          observed = callback;
        }
        observe() {}
        disconnect() {
          disconnected = true;
        }
      },
    );
  }

  async function render(): Promise<{ fixture: ComponentFixture<Host>; video: HTMLVideoElement }> {
    const fixture = TestBed.createComponent(Host);
    current = fixture;
    await fixture.whenStable();
    return { fixture, video: fixture.nativeElement.querySelector('video') };
  }

  function scroll(intoView: boolean): void {
    observed?.([{ isIntersecting: intoView }]);
  }

  beforeEach(() => {
    observed = null;
    disconnected = false;
    current = null;
    play = vi.fn<() => Promise<void>>(() => Promise.resolve());
    pause = vi.fn<() => void>();
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause);
  });

  afterEach(() => {
    // Tear down while play()/pause() are still mocked (jsdom has no media playback).
    current?.destroy();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps the video muted and inline so browsers allow it to play', async () => {
    const { video } = await render();

    expect(video.muted).toBe(true);
    expect(video.defaultMuted).toBe(true);
    expect(video.playsInline).toBe(true);
  });

  it('plays only while on screen', async () => {
    allowMotion();
    await render();

    expect(play).not.toHaveBeenCalled();
    scroll(true);
    expect(play).toHaveBeenCalledTimes(1);
    scroll(false);
    expect(pause).toHaveBeenCalled();
  });

  it('holds still when the page pause control is on', async () => {
    allowMotion();
    const { fixture } = await render();
    scroll(true);
    play.mockClear();

    fixture.componentInstance.paused.set(true);
    await fixture.whenStable();
    expect(pause).toHaveBeenCalled();

    scroll(true);
    expect(play).not.toHaveBeenCalled();

    fixture.componentInstance.paused.set(false);
    await fixture.whenStable();
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('never plays for people who asked for reduced motion', async () => {
    allowMotion(true);
    await render();

    expect(canAutoplayVideo()).toBe(false);
    expect(observed).toBeNull();
    expect(play).not.toHaveBeenCalled();
  });

  it('never plays when the browser cannot tell what is on screen', async () => {
    allowMotion();
    vi.stubGlobal('IntersectionObserver', undefined);
    await render();

    expect(canAutoplayVideo()).toBe(false);
    expect(play).not.toHaveBeenCalled();
  });

  it('respects Save-Data', () => {
    allowMotion();
    vi.stubGlobal('navigator', { ...navigator, connection: { saveData: true } });

    expect(canAutoplayVideo()).toBe(false);
  });

  it('shows only the poster on a slow (3G or worse) connection', () => {
    allowMotion();
    for (const effectiveType of ['slow-2g', '2g', '3g']) {
      vi.stubGlobal('navigator', { ...navigator, connection: { effectiveType } });
      expect(canAutoplayVideo()).toBe(false);
    }
    vi.stubGlobal('navigator', { ...navigator, connection: { effectiveType: '4g', saveData: false } });
    expect(canAutoplayVideo()).toBe(true);
  });

  it('stops watching and pauses when removed', async () => {
    allowMotion();
    const { fixture } = await render();
    scroll(true);

    fixture.destroy();

    expect(disconnected).toBe(true);
    expect(pause).toHaveBeenCalled();
  });

  it('ignores a play() the browser refuses', async () => {
    allowMotion();
    play.mockImplementation(() => Promise.reject(new DOMException('blocked', 'NotAllowedError')));
    await render();

    expect(() => scroll(true)).not.toThrow();
  });
});
