// Presentation — the five-part deck.
//
// A light, fixed 16:9 deck that runs the same story as the Diagram board:
// payment, seal, break, migration, provider. The live parts proxy to the
// storefront (Stripe + OBP) and to Seal Lab (toy RSA forgery), so the deck
// itself holds no payment logic.
//
// Run from the hack-the-transaction directory:
//   npm run stripe-mock    # :12111
//   npm run sandbox        # :4010
//   npm run storefront     # :3300
//   npm run seal-lab       # :3200
//   npm run presentation   # :3400

import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const publicDirectory = fileURLToPath(new URL('./public/', import.meta.url));
const port = Number(process.env.DECK_PORT ?? 3400);
const storeUrl = (process.env.STORE_URL ?? 'http://127.0.0.1:3300').replace(/\/$/, '');
const sealUrl = (process.env.SEAL_URL ?? 'http://127.0.0.1:3200').replace(/\/$/, '');

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function proxy(request, response, baseUrl, path) {
  const body = await readBody(request);
  const upstream = await fetch(`${baseUrl}${path}`, {
    method: request.method,
    headers: { 'Content-Type': request.headers['content-type'] ?? 'application/json' },
    body: body.length ? body : undefined,
  });
  const text = await upstream.text();
  response.writeHead(upstream.status, {
    'Content-Type': upstream.headers.get('content-type') ?? 'application/json; charset=utf-8',
  });
  response.end(text);
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(body);
}

async function saveDeck(request, response) {
  const html = (await readBody(request)).toString('utf8');
  if (!html.includes('<html') || !html.includes('</html>')) {
    return sendJson(response, 400, { error: 'not an HTML document' });
  }
  const target = join(publicDirectory, 'index.html');
  await writeFile(`${target}.bak`, await readFile(target));
  await writeFile(target, html);
  sendJson(response, 200, { saved: true, bytes: Buffer.byteLength(html) });
}

const routes = {
  'GET /api/store/state': (request, response) => proxy(request, response, storeUrl, '/api/state'),
  'POST /api/store/checkout': (request, response) => proxy(request, response, storeUrl, '/api/checkout'),
  'POST /api/store/reset': (request, response) => proxy(request, response, storeUrl, '/api/reset'),
  'GET /api/seal/state': (request, response) => proxy(request, response, sealUrl, '/api/state'),
  'POST /api/seal/attack': (request, response) => proxy(request, response, sealUrl, '/api/attack'),
  'POST /api/seal/mode': (request, response) => proxy(request, response, sealUrl, '/api/mode'),
  'POST /api/seal/reset': (request, response) => proxy(request, response, sealUrl, '/api/reset'),
  'POST /api/save-deck': (request, response) => saveDeck(request, response),
};

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
};

async function serveStatic(response, pathname) {
  const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
  const resolved = normalize(join(publicDirectory, relative));
  const root = publicDirectory.endsWith(sep) ? publicDirectory : publicDirectory + sep;
  if (!resolved.startsWith(root)) {
    response.writeHead(403).end('forbidden');
    return;
  }
  try {
    const content = await readFile(resolved);
    response.writeHead(200, { 'Content-Type': mimeTypes[extname(resolved)] ?? 'application/octet-stream' });
    response.end(content);
  } catch {
    response.writeHead(404).end('not found');
  }
}

createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  try {
    const handler = routes[`${request.method} ${pathname}`];
    if (handler) return await handler(request, response);
    if (request.method === 'GET') return await serveStatic(response, pathname);
    sendJson(response, 404, { error: 'not found' });
  } catch (error) {
    console.error('[presentation]', error);
    sendJson(response, 502, { error: error.message });
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`[presentation] http://localhost:${port}`);
  console.log(`[presentation] store ${storeUrl} · seal ${sealUrl}`);
});
