import site from '../site.config.mjs';
import { renderHTML } from './template.mjs';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { readFile, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { localCover, localWorks } from './local-works.mjs';

const projectPath = '/' + site.repo.split('/')[1];
const project = fileURLToPath(new URL('../', import.meta.url));
const mime = {
  '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.avif': 'image/avif',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
const files = /^(?:index\.html|styles\.css|[\w-][\w.-]*\.mjs|data\/works\.json|assets\/[\w-][\w.-]*(?:\/[\w-][\w.-]*)*)$/;
const endpoint = 'api/messages';

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': mime['.json'] });
  res.end(JSON.stringify(data));
}

function messages(file) {
  try {
    const entries = JSON.parse(readFileSync(file, 'utf8'));
    if (!Array.isArray(entries)) throw new Error('留言簿格式有误');
    return entries;
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function readPost(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > 8192) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

async function guestbook(req, res, root, path) {
  const dir = join(root, '.cache');
  const file = join(dir, 'guestbook.json');
  if (req.method === 'GET' && path === endpoint) return json(res, 200, messages(file));
  const post = req.method === 'POST' && path === endpoint;
  const remove = req.method === 'DELETE' && /^api\/messages\/[a-f0-9-]+$/.test(path);
  if (!post && !remove) return json(res, 405, { error: '不支持的留言操作' });
  let entry;
  if (post) {
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
      return json(res, 415, { error: '请使用 JSON 格式' });
    }
    const input = await readPost(req);
    const name = typeof input?.name === 'string' ? input.name.trim() : '';
    const body = typeof input?.body === 'string' ? input.body.trim() : '';
    if (!name || [...name].length > 20 || !body || [...body].length > 500) {
      return json(res, 400, { error: '请填写 1 至 20 字的署名和 1 至 500 字的留言' });
    }
    const { workId = '' } = input;
    if (typeof workId !== 'string' || (workId && !localWorks(root).some(work => work.id === workId))) {
      return json(res, 400, { error: '没有找到这部作品' });
    }
    entry = { id: randomUUID(), name, body, workId, createdAt: new Date().toISOString() };
  }

  // No await in this small read-modify-write section, so concurrent edits cannot overlap.
  const list = messages(file);
  if (post) list.unshift(entry);
  else {
    const index = list.findIndex(item => item.id === path.slice(endpoint.length + 1));
    if (index < 0) return json(res, 404, { error: '没有找到这条留言' });
    list.splice(index, 1);
  }
  mkdirSync(dir, { recursive: true });
  const temp = join(dir, randomUUID() + '.tmp');
  writeFileSync(temp, JSON.stringify(list, null, 2) + '\n', { flag: 'wx' });
  renameSync(temp, file);
  return json(res, post ? 201 : 200, entry ?? { ok: true });
}

export function createPreview(root = project) {
  root = realpathSync(root);
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const { host, origin } = req.headers;
    const port = req.socket.localPort;
    const read = req.method === 'GET' || req.method === 'HEAD';
    if (![ '127.0.0.1:' + port, 'localhost:' + port ].includes(host) ||
        ((!read || origin !== undefined) && origin !== 'http://' + host)) {
      return json(res, 403, { error: '只允许本地预览页访问' });
    }
    try {
      const url = decodeURIComponent(req.url.split('?')[0]);
      if (url === projectPath) return res.writeHead(308, { Location: projectPath + '/' }).end();
      const path = (url.startsWith(projectPath + '/') ? url.slice(projectPath.length + 1) : url.slice(1)) || 'index.html';
      if (path === endpoint || path.startsWith(endpoint + '/')) {
        return await guestbook(req, res, root, path);
      }
      if (!read || !files.test(path)) return json(res, 404, { error: '未找到文件' });
      if (path === 'data/works.json') return json(res, 200, existsSync(join(root, path)) ? localWorks(root) : []);
      if (path === 'site.config.mjs' || path === 'site.example.mjs') return json(res, 404, {});
      const coverId = /^assets\/covers\/(movie-\d+)\.webp$/.exec(path)?.[1];
      const file = (coverId && localCover(root, coverId)) || join(root, path);
      if (await realpath(file) !== file) return json(res, 404, { error: '未找到文件' });
      const data = path === 'index.html' ? Buffer.from(renderHTML(await readFile(file,'utf8'),root)) : await readFile(file);
      res.writeHead(200, {
        'Content-Type': mime[extname(file)] ?? 'application/octet-stream',
        'Content-Length': data.length,
      });
      res.end(data);
    } catch (error) {
      if (error instanceof URIError) return json(res, 400, { error: '路径格式有误' });
      if (['ENOENT', 'EISDIR', 'ENOTDIR'].includes(error.code)) {
        return json(res, 404, { error: '未找到文件' });
      }
      console.error(error);
      return json(res, 500, { error: '本地预览读写失败' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createPreview();
  server.listen(Number(process.env.PORT ?? 4173), '127.0.0.1', () => {
    console.log('仅本地预览 http://127.0.0.1:' + server.address().port + '/');
  });
}
