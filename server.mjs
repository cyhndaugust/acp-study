import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { QUESTION_BANKS } from './banks.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.md': 'text/plain', '.png': 'image/png', '.jpg': 'image/jpeg' };
const imageManifest = JSON.parse(await readFile(new URL('./data/image-manifest.json', import.meta.url), 'utf8'));
const allowed = new Set(['index.html', 'styles.css', 'app.js', 'core.mjs', 'notes.mjs', 'banks.mjs', 'favicon.svg', ...QUESTION_BANKS.flatMap(bank => [bank.questions, bank.explanations, bank.comparison].filter(Boolean).map(file => file.replace(/^\.\//, ''))), ...Object.keys(imageManifest.images).filter(file => /^\/data\/images\/[a-zA-Z0-9][a-zA-Z0-9._-]*\.(png|jpe?g)$/.test(file)).map(file => file.slice(1))]);
const server = http.createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const file = pathname === '/' ? 'index.html' : pathname.slice(1);
    if (!allowed.has(file)) { res.writeHead(404); res.end('Not found'); return; }
    const data = await readFile(path.join(root, file));
    const contentType = mime[path.extname(file)] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType.startsWith('image/') ? contentType : `${contentType}; charset=utf-8`, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch { res.writeHead(400); res.end('Bad request'); }
});
let port = Number(process.env.PORT || 4173);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 必须是有效端口');
server.on('error', error => {
  if (error.code === 'EADDRINUSE' && port < 4190) { port++; server.listen(port, '127.0.0.1'); }
  else { console.error(error.message); process.exitCode = 1; }
});
server.listen(port, '127.0.0.1', () => console.log(`ACP 顺序刷题已启动：http://127.0.0.1:${port}\n按 Ctrl+C 停止服务。`));
