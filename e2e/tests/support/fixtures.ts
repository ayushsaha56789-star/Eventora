import { test as base, expect, type APIRequestContext, type APIResponse, type Page } from '@playwright/test';

/** The demo accounts from the demo data (README, "Demo accounts"). They are fictional samples. */
export const DEMO_PASSWORD = 'Demo@12345';
export const DEMO = {
  admin: 'admin@eventora.test',
  customer: 'customer@eventora.test',
  vendor: 'vendor@eventora.test',
} as const;

export interface Account {
  email: string;
  password: string;
  fullName: string;
}

interface AuthResponse {
  accessToken: string;
  expiresAt: string;
  user: { id: number; role: string; fullName: string; email: string };
}

/** A new, unique customer account for one test, so tests never depend on each other's data. */
export function newAccount(label = 'customer'): Account {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  return {
    email: `e2e-${label}-${id}@example.test`,
    password: 'E2eTest123',
    fullName: `Test ${label[0].toUpperCase()}${label.slice(1)} ${id.slice(-4)}`,
  };
}

async function unwrap<T>(response: APIResponse): Promise<T> {
  const body = await response.json();
  if (!response.ok() || body?.success === false) {
    throw new Error(`${response.url()} answered ${response.status()}: ${JSON.stringify(body)}`);
  }
  return body.data as T;
}

export async function registerCustomer(request: APIRequestContext, account = newAccount()): Promise<Account> {
  await unwrap(
    await request.post('/api/auth/register', {
      data: { accountType: 'CUSTOMER', fullName: account.fullName, email: account.email, password: account.password },
    }),
  );
  return account;
}

export async function apiLogin(request: APIRequestContext, email: string, password: string): Promise<AuthResponse> {
  return unwrap<AuthResponse>(await request.post('/api/auth/login', { data: { email, password } }));
}

/**
 * Signs in through the API and stores the session the way the app does, before the app starts.
 * Used where signing in is not what the test is about; auth.spec.ts signs in through the form.
 */
export async function signIn(page: Page, email: string, password = DEMO_PASSWORD): Promise<AuthResponse> {
  const auth = await apiLogin(page.request, email, password);
  const session = { token: auth.accessToken, expiresAt: auth.expiresAt, user: auth.user };
  await page.addInitScript((value) => {
    if (!sessionStorage.getItem('e2e.signedIn')) {
      localStorage.setItem('ev.session', value);
      sessionStorage.setItem('e2e.signedIn', '1');
    }
  }, JSON.stringify(session));
  return auth;
}

export interface Problems {
  /** Console errors and uncaught exceptions in the page. */
  errors: string[];
  /** Responses with a 5xx status. */
  serverErrors: string[];
}

/** Console lines that are not app problems: the browser's own note about a 4xx answer. */
const IGNORED_CONSOLE = [/Failed to load resource: the server responded with a status of 4\d\d/];

/**
 * Collects console errors, uncaught exceptions and 5xx answers from a page. The `problems` fixture
 * does this for the test's own page; call it for any other page a test opens.
 */
export function trackProblems(page: Page): Problems {
  const problems: Problems = { errors: [], serverErrors: [] };
  page.on('console', (message) => {
    if (message.type() === 'error' && !IGNORED_CONSOLE.some((pattern) => pattern.test(message.text()))) {
      problems.errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => problems.errors.push(`${error.name}: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 500) {
      problems.serverErrors.push(`${response.status()} ${response.request().method()} ${response.url()}`);
    }
  });
  return problems;
}

export function expectNoProblems(problems: Problems, where = 'the page'): void {
  expect(problems.errors, `console errors in ${where}`).toEqual([]);
  expect(problems.serverErrors, `server errors in ${where}`).toEqual([]);
}

export const test = base.extend<{ problems: Problems }>({
  problems: [
    async ({ page }, use) => {
      const problems = trackProblems(page);
      await use(problems);
      expectNoProblems(problems);
    },
    { auto: true },
  ],
});

export { expect };

/** The page has no sideways scrolling: nothing is wider than the screen. */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'page is wider than the screen').toBeLessThanOrEqual(0);
}

/** A date `days` from today as yyyy-mm-dd, in the browser's time zone (Asia/Kolkata). */
export function isoDateFromToday(days: number): string {
  const date = new Date(Date.now() + days * 86_400_000);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  return parts;
}
