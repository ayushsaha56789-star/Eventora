import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * The app's own translation files, so the tests find buttons and headings by the words a user
 * reads, and keep passing when the wording changes.
 */
type Messages = { [key: string]: string | Messages };

function load(lang: 'en' | 'hi'): Messages {
  const file = fileURLToPath(new URL(`../../../frontend/public/i18n/${lang}.json`, import.meta.url));
  return JSON.parse(readFileSync(file, 'utf8')) as Messages;
}

const messages = { en: load('en'), hi: load('hi') };

/** The text for a key, with `{{ name }}` placeholders filled in, as ngx-translate does. */
export function t(key: string, params: Record<string, string | number> = {}, lang: 'en' | 'hi' = 'en'): string {
  let node: string | Messages | undefined = messages[lang];
  for (const part of key.split('.')) {
    node = typeof node === 'object' ? node[part] : undefined;
  }
  if (typeof node !== 'string') {
    throw new Error(`No ${lang} translation for "${key}"`);
  }
  return node.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name: string) => String(params[name] ?? `{{${name}}}`));
}

/** A regular expression matching the text exactly, for role and label lookups. */
export function exact(key: string, params: Record<string, string | number> = {}, lang: 'en' | 'hi' = 'en'): RegExp {
  return new RegExp(`^\\s*${escape(t(key, params, lang))}\\s*$`);
}

export function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
