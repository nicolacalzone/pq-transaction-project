// Local HTTPS front for the Vite dev server.
//
// Terminates TLS for brainrot.store with the mkcert certificate and proxies
// HTTP + the Vite HMR WebSocket to the dev server on 127.0.0.1:5173.
//
//   node scripts/https-proxy.mjs
//   HTTPS_PORT=443 node scripts/https-proxy.mjs

import https from 'node:https';
import http from 'node:http';
import net from 'node:net';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const certificate = readFileSync(fileURLToPath(new URL('../.certs/brainrot.store.pem', import.meta.url)));
const privateKey = readFileSync(fileURLToPath(new URL('../.certs/brainrot.store-key.pem', import.meta.url)));

const targetHost = process.env.VITE_HOST ?? 'localhost';
const targetPort = Number(process.env.VITE_PORT ?? 5173);
const listenPort = Number(process.env.HTTPS_PORT ?? 8443);

function upstreamHeaders(headers) {
  const forwarded = { ...headers, host: `${targetHost}:${targetPort}` };
  return forwarded;
}

const server = https.createServer({ cert: certificate, key: privateKey }, (request, response) => {
  const upstream = http.request(
    {
      host: targetHost,
      port: targetPort,
      path: request.url,
      method: request.method,
      headers: upstreamHeaders(request.headers),
    },
    (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode, upstreamResponse.headers);
      upstreamResponse.pipe(response);
    },
  );
  upstream.on('error', (error) => {
    response.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end(`upstream error: ${error.message}`);
  });
  request.pipe(upstream);
});

server.on('upgrade', (request, socket, head) => {
  const upstream = net.connect(targetPort, targetHost, () => {
    const headers = Object.entries(upstreamHeaders(request.headers))
      .map(([name, value]) => `${name}: ${value}`)
      .join('\r\n');
    upstream.write(`${request.method} ${request.url} HTTP/1.1\r\n${headers}\r\n\r\n`);
    if (head?.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  upstream.on('error', () => socket.destroy());
});

server.listen(listenPort, '127.0.0.1', () => {
  console.log(`[https-proxy] https://brainrot.store:${listenPort} -> http://${targetHost}:${targetPort}`);
});
