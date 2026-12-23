// Serves the production build of the frontend for the browser tests, the way a deployment would:
// static files with a fallback to index.html for app routes, and /api passed to the backend.
// It has no dependencies and listens on 127.0.0.1 only. It is a test helper, not a production server.
//
//   node serve.mjs            builds the frontend first (npm run build in ../frontend), then serves it
//   E2E_SKIP_BUILD=1 node serve.mjs   serves the existing build (CI builds it in an earlier step)
//
// Ports: E2E_WEB_PORT (default 4300) for the site, E2E_API_PORT (default 8091) for the backend.
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const frontendDir = resolve(here, '../frontend');
const root = resolve(frontendDir, 'dist/eventora-frontend/browser');
const webPort = Number(process.env.E2E_WEB_PORT ?? 4300);
const apiPort = Number(process.env.E2E_API_PORT ?? 8091);

if (process.env.E2E_SKIP_BUILD !== '1') {
  console.log('Building the frontend (set E2E_SKIP_BUILD=1 to use the existing build)…');
  // A fixed command with no user input; the shell finds npm (npm.cmd on Windows).
  const build = spawnSync('npm run build', { cwd: frontendDir, stdio: 'inherit', shell: true });
  if (build.status !== 0) {
    console.error('The frontend build failed.');
    process.exit(1);
  }
}
if (!existsSync(join(root, 'index.html'))) {
  console.error(`No build found in ${root}. Run "npm run build" in frontend/ first.`);
  process.exit(1);
}

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.txt': 'text/plain; charset=utf-8',
};

function proxy(req, res) {
  const upstream = request(
    { host: '127.0.0.1', port: apiPort, path: req.url, method: req.method, headers: req.headers },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    },
  );
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
    res.end('The backend is not reachable.');
  });
  req.pipe(upstream);
}

function sendFile(res, file, status = 200) {
  const type = types[extname(file).toLowerCase()] ?? 'application/octet-stream';
  // index.html must never be cached, so a new build is always picked up.
  const cache = file.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600';
  res.writeHead(status, { 'content-type': type, 'cache-control': cache, 'x-content-type-options': 'nosniff' });
  createReadStream(file).pipe(res);
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    proxy(req, res);
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD' });
    res.end();
    return;
  }
  let path;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    res.end();
    return;
  }
  const file = normalize(join(root, path));
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(404);
    res.end();
    return;
  }
  if (existsSync(file) && statSync(file).isFile()) {
    sendFile(res, file);
    return;
  }
  // A path with a file extension that doesn't exist is a real 404; anything else is an app route.
  if (extname(path)) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
    return;
  }
  sendFile(res, join(root, 'index.html'));
});

server.listen(webPort, '127.0.0.1', () => {
  console.log(`Eventora build on http://localhost:${webPort} (API → http://localhost:${apiPort})`);
});
