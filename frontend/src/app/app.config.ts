import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withRouterConfig,
  withViewTransitions,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { provideMissingTranslationHandler, provideTranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { firstValueFrom } from 'rxjs';
import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { LanguageService } from './core/i18n/language.service';
import { FallbackMissingTranslationHandler } from './core/i18n/missing-translation';
import { languageInterceptor } from './core/i18n/language.interceptor';
import { TranslatedTitleStrategy } from './core/i18n/translated-title.strategy';
import { provideAppIcons } from './core/icons';
import { setUpSectionLinks } from './core/scroll/section-links';
import { ThemeService } from './core/theme/theme.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withFetch(), withInterceptors([languageInterceptor, authInterceptor])),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
      withRouterConfig({ paramsInheritanceStrategy: 'always' }),
      // Pages cross-fade (turned off for reduced motion in styles.css).
      withViewTransitions({ skipInitialTransition: true }),
    ),
    { provide: TitleStrategy, useExisting: TranslatedTitleStrategy },
    provideTranslateService({
      fallbackLang: 'en',
      // Translation files are static assets: load them without the auth interceptor.
      loader: provideTranslateHttpLoader({ prefix: '/i18n/', suffix: '.json', useHttpBackend: true }),
      missingTranslationHandler: provideMissingTranslationHandler(FallbackMissingTranslationHandler),
    }),
    // App icons; a name the app doesn't know draws a fallback instead of breaking the page.
    provideAppIcons(),
    // Installable app (PWA): production builds only. It keeps the app's own files for offline use,
    // never API data (see ngsw-config.json). Registered once the app settles, or after 30 s.
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    // Load the starting language before first render so no raw keys flash on screen.
    // Start following the saved theme and the device's light/dark setting.
    provideAppInitializer(() => {
      inject(ThemeService);
    }),
    provideAppInitializer(() => {
      const language = inject(LanguageService);
      return firstValueFrom(language.use(language.initialLanguage()));
    }),
    // Section links ("/#faq") stop below the sticky header and stay on their section while the
    // page fills in around it.
    provideAppInitializer(setUpSectionLinks),
  ],
};
