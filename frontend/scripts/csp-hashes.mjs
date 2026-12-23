// Prints the Content-Security-Policy hashes of the inline scripts in the built index.html,
// ready to paste into script-src. Run it after every `npm run build`: the hashes change whenever
// index.html or Angular's stylesheet loader changes. See docs/DEPLOYMENT.md.
//
//   node scripts/csp-hashes.mjs [path/to/index.html]
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = process.argv[2] ?? fileURLToPath(new URL('../dist/eventora-frontend/browser/index.html', import.meta.url));
// Browsers hash a script as they parsed it, with every line break as a single "\n". A checkout on
// Windows can have "\r\n" line breaks in index.html, so normalise them first.
const html = readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');
const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
  ([, body]) => `'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`,
);

if (hashes.length === 0) {
  console.error(`No inline scripts found in ${file}. Build the frontend first: npm run build`);
  process.exit(1);
}
console.log(hashes.join(' '));
