import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { LucideDynamicIcon } from '@lucide/angular';
import { TranslatePipe } from '@ngx-translate/core';
import { AutoplayVideoDirective } from '../../shared/directives/autoplay-video.directive';
import { prefersReducedMotion } from '../../shared/directives/motion';

/** One photo on the moving wall, labelled with an `auth.side.words.*` key. */
interface WallTile {
  src: string;
  word: string;
}

/** Small 480×360 copies of the event photos (see images/CREDITS.md), so the sign-in page stays light. */
const thumb = (name: string): string => `/images/events/thumbs/${name}.webp`;

/** Three columns of event photos: every kind of celebration, not one wedding. */
export const AUTH_WALL: readonly (readonly WallTile[])[] = [
  [
    { src: thumb('birthday'), word: 'birthday' },
    { src: thumb('college-fest'), word: 'fest' },
    { src: thumb('haldi'), word: 'haldi' },
    { src: thumb('office-party'), word: 'office' },
  ],
  [
    { src: thumb('concert'), word: 'concert' },
    { src: thumb('diwali'), word: 'diwali' },
    { src: thumb('graduation'), word: 'graduation' },
    { src: thumb('sangeet'), word: 'sangeet' },
  ],
  [
    { src: thumb('freshers'), word: 'freshers' },
    { src: thumb('wedding'), word: 'shaadi' },
    { src: thumb('navratri'), word: 'garba' },
    { src: thumb('private-party'), word: 'houseParty' },
  ],
];

/** The big word in the headline cycles through these (`auth.side.words.*`). */
export const AUTH_WORDS = [
  'birthday',
  'shaadi',
  'fest',
  'diwali',
  'garba',
  'office',
  'freshers',
  'houseParty',
] as const;

/** The two short muted reels that float over the wall. */
const REELS = [
  {
    video: '/videos/reel-party.mp4',
    poster: '/videos/reel-party-poster.webp',
    tag: 'home.vibes.party.tag',
  },
  {
    video: '/videos/reel-festival.mp4',
    poster: '/videos/reel-festival-poster.webp',
    tag: 'home.vibes.festive.tag',
  },
] as const;

const WORD_INTERVAL_MS = 2400;
const WIDE_QUERY = '(min-width: 64rem)';

/**
 * Two-column frame shared by the sign-in and registration pages: form on the left, and on large
 * screens a moving wall of celebrations (photos, two reels, a rotating headline) on the right.
 * Small screens get a slim photo strip above the form instead. All motion stops for
 * prefers-reduced-motion and with the pause button (WCAG 2.2.2).
 */
@Component({
  selector: 'ev-auth-shell',
  imports: [TranslatePipe, LucideDynamicIcon, AutoplayVideoDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  styles: `
    .wall {
      position: absolute;
      inset: -22% -14%;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.75rem;
      transform: rotate(-8deg);
    }
    .wall-track {
      display: flex;
      flex-direction: column;
      animation: wall-up var(--wall-speed, 40s) linear infinite;
      will-change: transform;
    }
    .wall-track.down {
      animation-direction: reverse;
    }
    /* Each tile carries its own bottom gap, so moving by exactly half the track loops seamlessly. */
    .wall-tile {
      padding-bottom: 0.75rem;
    }
    .strip-track {
      display: flex;
      width: max-content;
      animation: strip-left 36s linear infinite;
      will-change: transform;
    }
    .strip-tile {
      padding-right: 0.625rem;
    }
    .reel {
      animation: reel-float 6s ease-in-out infinite;
    }
    .reel.late {
      animation-delay: -3s;
    }
    .glow {
      animation: glow-drift 14s ease-in-out infinite alternate;
    }
    .glow.late {
      animation-delay: -7s;
    }
    .word {
      animation: word-in 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) both;
    }
    .motion-paused :is(.wall-track, .strip-track, .reel, .glow, .sticker) {
      animation-play-state: paused;
    }
    @keyframes wall-up {
      to {
        transform: translateY(-50%);
      }
    }
    @keyframes strip-left {
      to {
        transform: translateX(-50%);
      }
    }
    @keyframes reel-float {
      0%,
      100% {
        transform: translateY(0) rotate(var(--tilt, 0deg));
      }
      50% {
        transform: translateY(-12px) rotate(var(--tilt, 0deg));
      }
    }
    @keyframes glow-drift {
      from {
        transform: translate3d(0, 0, 0) scale(1);
      }
      to {
        transform: translate3d(12%, 10%, 0) scale(1.15);
      }
    }
    @keyframes word-in {
      from {
        opacity: 0;
        transform: translateY(0.4em) scale(0.96);
        filter: blur(6px);
      }
      to {
        opacity: 1;
        transform: none;
        filter: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .wall-track,
      .strip-track,
      .reel,
      .glow,
      .word {
        animation: none;
      }
      .reel {
        transform: rotate(var(--tilt, 0deg));
      }
    }
  `,
  template: `
    <div class="container-page grid gap-10 py-8 lg:grid-cols-[1fr_0.95fr] lg:gap-14 lg:py-14">
      <div class="mx-auto w-full min-w-0 max-w-lg lg:mx-0 lg:pt-6">
        @if (!wide()) {
          <!-- Small screens: a slim moving strip of celebrations above the form. -->
          <div class="relative -mx-5 mb-7" [class.motion-paused]="paused()">
            <div
              class="overflow-hidden py-1 [mask-image:linear-gradient(90deg,transparent,#000_6%,#000_88%,transparent)]"
              aria-hidden="true"
              data-testid="auth-strip"
            >
              <ul class="strip-track">
                @for (tile of stripTiles; track $index) {
                  <li class="strip-tile">
                    <span
                      class="relative block h-24 w-20 overflow-hidden rounded-2xl bg-night shadow-pop-sm"
                    >
                      <img
                        [src]="tile.src"
                        alt=""
                        width="480"
                        height="360"
                        decoding="async"
                        class="size-full object-cover"
                      />
                      <span
                        class="absolute inset-0 bg-linear-to-t from-night/80 to-transparent"
                      ></span>
                      <span
                        class="absolute inset-x-1.5 bottom-1.5 truncate text-[0.6875rem] font-bold text-white"
                      >
                        {{ 'auth.side.words.' + tile.word | translate }}
                      </span>
                    </span>
                  </li>
                }
              </ul>
            </div>
            @if (motionAllowed) {
              <button
                type="button"
                class="glass absolute top-1/2 right-3 grid size-9 -translate-y-1/2 place-items-center rounded-full border border-line text-ink shadow-pop-sm"
                [attr.aria-label]="(paused() ? 'auth.side.play' : 'auth.side.pause') | translate"
                [attr.aria-pressed]="paused()"
                (click)="togglePaused()"
              >
                <svg [lucideIcon]="paused() ? 'play' : 'pause'" [size]="15"></svg>
              </button>
            }
          </div>
        }

        <h1
          class="font-display text-4xl leading-tight font-semibold tracking-tight text-ink sm:text-5xl"
        >
          {{ titleKey() | translate }}
        </h1>
        <p class="mt-3 text-lg text-ink-soft">{{ leadKey() | translate }}</p>
        <div class="mt-8">
          <ng-content />
        </div>
      </div>

      <aside class="relative hidden lg:block" aria-labelledby="auth-side-title">
        @if (wide()) {
          <div class="sticky top-24">
            <div
              class="dark @container relative isolate flex h-[min(46rem,calc(100dvh-8rem))] min-h-[36rem] flex-col overflow-hidden rounded-5xl border-2 border-edge bg-night p-6 shadow-pop"
              [class.motion-paused]="paused()"
              data-testid="auth-wall"
            >
              <!-- Moving wall of event photos (decorative). -->
              <div class="absolute inset-0 -z-10" aria-hidden="true">
                <div class="wall">
                  @for (column of wallLoops; track $index; let odd = $odd) {
                    <div
                      class="wall-track"
                      [class.down]="odd"
                      [style.--wall-speed]="speeds[$index]"
                    >
                      @for (tile of column; track $index) {
                        <div class="wall-tile">
                          <div class="relative aspect-[4/5] overflow-hidden rounded-3xl bg-ink/10">
                            <img
                              [src]="tile.src"
                              alt=""
                              width="480"
                              height="360"
                              decoding="async"
                              class="size-full object-cover"
                            />
                            <span
                              class="absolute bottom-2.5 left-2.5 rounded-full bg-night/70 px-2.5 py-1 text-xs font-bold text-white backdrop-blur-sm"
                            >
                              {{ 'auth.side.words.' + tile.word | translate }}
                            </span>
                          </div>
                        </div>
                      }
                    </div>
                  }
                </div>
                <div
                  class="glow absolute -top-1/4 -left-1/4 size-[70%] rounded-full bg-brand-600/35 blur-3xl"
                ></div>
                <div
                  class="glow late absolute -right-1/4 -bottom-1/4 size-[70%] rounded-full bg-accent-600/30 blur-3xl"
                ></div>
                <div
                  class="absolute inset-0 bg-linear-to-b from-night/90 via-night/35 to-night/95"
                ></div>
              </div>

              <div class="flex items-start justify-between gap-3">
                <p class="chip glass border-line text-sm text-ink">
                  <svg lucideIcon="sparkles" [size]="15" class="text-pop-400"></svg>
                  {{ 'home.hero.eyebrow' | translate }}
                </p>
                @if (motionAllowed) {
                  <button
                    type="button"
                    class="glass grid size-10 shrink-0 place-items-center rounded-full border border-line text-ink transition-transform hover:scale-105"
                    [attr.aria-label]="
                      (paused() ? 'auth.side.play' : 'auth.side.pause') | translate
                    "
                    [attr.aria-pressed]="paused()"
                    (click)="togglePaused()"
                    data-testid="auth-pause"
                  >
                    <svg [lucideIcon]="paused() ? 'play' : 'pause'" [size]="16"></svg>
                  </button>
                }
              </div>

              <p class="sr-only">{{ 'auth.side.summary' | translate }}</p>
              <div class="mt-6" aria-hidden="true">
                <p class="text-lg font-bold text-ink-soft">{{ 'auth.side.kicker' | translate }}</p>
                <p
                  class="mt-1 font-display text-[clamp(2rem,10cqi,3.6rem)] leading-[0.95] font-extrabold tracking-[-0.04em]"
                >
                  @for (word of [currentWord()]; track word) {
                    <span class="word text-gradient block pb-[0.08em] whitespace-nowrap">{{
                      'auth.side.words.' + word | translate
                    }}</span>
                  }
                  <span class="block text-ink">{{ 'auth.side.sorted' | translate }}</span>
                </p>
              </div>

              <!-- Two floating reels. -->
              <div
                class="relative flex min-h-0 flex-1 items-center justify-center gap-5 py-5"
                aria-hidden="true"
              >
                @for (reel of reels; track reel.video; let first = $first) {
                  <div
                    class="reel relative aspect-[9/16] h-full max-h-60 overflow-hidden rounded-3xl border-2 border-white/25 bg-night shadow-glow"
                    [class.late]="!first"
                    [class.mt-10]="!first"
                    [style.--tilt]="first ? '-5deg' : '6deg'"
                  >
                    <video
                      class="size-full object-cover"
                      [poster]="reel.poster"
                      preload="none"
                      loop
                      muted
                      playsinline
                      disablepictureinpicture
                      tabindex="-1"
                      evAutoplay
                      [evAutoplayPaused]="paused()"
                    >
                      <source [src]="reel.video" type="video/mp4" />
                    </video>
                    <span
                      class="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-night/80 to-transparent"
                    ></span>
                    <span
                      class="sticker absolute bottom-3 left-2 animate-none text-xs"
                      style="--sticker-tilt: -4deg"
                      >{{ reel.tag | translate }}</span
                    >
                  </div>
                }
                <span class="sticker absolute top-4 right-0 text-xs" style="--sticker-tilt: 8deg">
                  <svg lucideIcon="party-popper" [size]="14" class="text-brand-700"></svg>
                  {{ 'home.cta.sticker' | translate }}
                </span>
              </div>

              <div class="glass rounded-3xl border border-line p-5">
                <p id="auth-side-title" class="flex items-center gap-2 font-bold text-ink">
                  <svg lucideIcon="sparkles" [size]="18" class="text-pop-400"></svg>
                  {{ 'auth.side.title' | translate }}
                </p>
                <ul class="mt-3 flex flex-col gap-2 text-sm text-ink-soft">
                  @for (point of ['one', 'two', 'three']; track point) {
                    <li class="flex items-start gap-2">
                      <svg
                        lucideIcon="check"
                        [size]="16"
                        class="mt-0.5 shrink-0 text-success"
                      ></svg>
                      {{ 'auth.side.' + point | translate }}
                    </li>
                  }
                </ul>
              </div>
            </div>
          </div>
        }
      </aside>
    </div>
  `,
})
export class AuthShell {
  readonly titleKey = input.required<string>();
  readonly leadKey = input.required<string>();

  /** Each column twice in a row: the track moves by half its length, then starts over unnoticed. */
  protected readonly wallLoops = AUTH_WALL.map(twice);
  protected readonly reels = REELS;
  /** Different speeds per column so the wall never moves in lockstep. */
  protected readonly speeds = ['46s', '38s', '52s'];
  /** A shorter mix of the wall for the small-screen strip, repeated once for a seamless loop. */
  protected readonly stripTiles = twice(AUTH_WALL.flat().filter((_, i) => i % 2 === 0));

  /** Without motion (OS setting, or no matchMedia in tests) nothing moves, so no pause button. */
  protected readonly motionAllowed = !prefersReducedMotion();
  protected readonly paused = signal(false);
  protected readonly wide = signal(matchesWide());

  private readonly wordIndex = signal(0);
  protected readonly currentWord = computed(() => AUTH_WORDS[this.wordIndex() % AUTH_WORDS.length]);

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const query =
        typeof globalThis.matchMedia === 'function' ? globalThis.matchMedia(WIDE_QUERY) : null;
      const onChange = (event: MediaQueryListEvent): void => this.wide.set(event.matches);
      query?.addEventListener('change', onChange);

      const timer = this.motionAllowed
        ? setInterval(() => {
            if (!this.paused() && this.wide()) {
              this.wordIndex.update((i) => i + 1);
            }
          }, WORD_INTERVAL_MS)
        : undefined;

      destroyRef.onDestroy(() => {
        query?.removeEventListener('change', onChange);
        clearInterval(timer);
      });
    });
  }

  protected togglePaused(): void {
    this.paused.update((paused) => !paused);
  }
}

function twice<T>(items: readonly T[]): T[] {
  return [...items, ...items];
}

/** Large screens show the photo wall beside the form; small ones show the strip instead. */
function matchesWide(): boolean {
  return typeof globalThis.matchMedia === 'function'
    ? globalThis.matchMedia(WIDE_QUERY).matches
    : true;
}

/**
 * Only same-app paths are accepted as a post-login destination, so a crafted
 * `?returnUrl=https://evil.example` link cannot send users off-site.
 */
export function safeReturnUrl(value: string | null | undefined): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return null;
  }
  if (value.startsWith('/login') || value.startsWith('/register')) {
    return null;
  }
  return value;
}
