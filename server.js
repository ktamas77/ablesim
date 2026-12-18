#!/usr/bin/env node
// ablesim's bridge. abledump connects to TCP_PORT and sends its log from the first line; a browser
// cannot listen on TCP, so this serves the page and passes the lines on at /events (server-sent
// events). Node's standard library only.
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const VERSION = JSON.parse(fs.readFileSync(new URL('package.json', import.meta.url))).version;
if (process.argv.includes('--version')) {
  console.log(VERSION);
  process.exit(0);
}

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT ?? 9101);
const TCP_PORT = Number(process.env.TCP_PORT ?? 9100);
const ROOTS = [
  ['/dumps/', process.env.DUMPS || path.join(os.homedir(), 'abledump')], // logs, for ?file=/dumps/<name>
  ['/', import.meta.dirname],
];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.jsonl': 'application/jsonl', '.png': 'image/png' };
const MAX_LINE = 64e6; // a snapshot of a large set is under 1 MB: more than this is not abledump

let lines = []; // the log so far: a browser that connects late gets all of it
let source = null;
const browsers = new Set();
const sse = (ls) => ls.map((l) => `data: ${l}`).join('\n') + '\n\n';

const tcp = net.createServer((sock) => {
  // abledump sends the whole file again on every connection, so a new one replaces what we have
  source?.destroy();
  source = sock;
  lines = [];
  let rest = '';
  sock.setEncoding('utf8');
  sock.on('data', (chunk) => {
    const parts = (rest + chunk).split('\n');
    rest = parts.pop();
    if (rest.length > MAX_LINE) return sock.destroy();
    const got = parts.filter(Boolean);
    if (!got.length) return;
    for (const line of got) lines.push(line);
    // ponytail: no backpressure. A browser that stops reading makes node buffer for it; fine for
    // one OBS on a LAN. Drop slow clients if this ever serves many.
    for (const res of browsers) res.write(sse(got));
  });
  sock.on('error', () => {}); // a reset is a normal end: abledump connects again
});

const web = http.createServer((req, res) => {
  try {
    const url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (url === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      if (lines.length) res.write(sse(lines));
      browsers.add(res);
      req.on('close', () => browsers.delete(res));
      return;
    }
    const [prefix, root] = ROOTS.find(([p]) => url.startsWith(p));
    const file = path.join(root, url.slice(prefix.length) || 'index.html');
    // only files under the root, and no dotfiles (.git)
    if (!file.startsWith(root + path.sep) || url.includes('/.')) return res.writeHead(403).end();
    fs.readFile(file, (err, data) => {
      if (err) return res.writeHead(404).end();
      // no-cache: OBS keeps pages for a long time, and an upgrade should show
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(data);
    });
  } catch {
    res.writeHead(400).end();
  }
});

for (const server of [tcp, web]) {
  server.on('error', (err) => {
    console.error(`ablesim: ${err.code === 'EADDRINUSE' ? `port ${err.port} is in use (is nc or another ablesim listening?)` : err.message}`);
    process.exit(1);
  });
}
tcp.listen(TCP_PORT, HOST, () => {
  web.listen(PORT, HOST, () => {
    console.log(`ablesim ${VERSION}`);
    console.log(`  page      http://${HOST}:${web.address().port}/`);
    console.log(`  abledump  ${HOST}:${tcp.address().port}  (host and port in ~/abledump/config.json)`);
  });
});
