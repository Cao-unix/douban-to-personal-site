import site from '../site.config.mjs';
const prefixPath = '/' + site.repo.split('/')[1] + '/';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createPreview } from './preview.mjs';
import { localWorks } from './local-works.mjs';

function film(id, date = '2026-09-01') {
  return {
    id: 'movie-' + id, kind: 'movie', title: '电影 ' + id, date, rating: 5,
    url: 'https://movie.douban.com/subject/' + id + '/',
    cover: 'https://img3.doubanio.com/view/photo/s_ratio_poster/public/p' + id + '.jpg',
    year: '2000', creator: '导演',
  };
}

async function preview(t) {
  const root = mkdtempSync(join(tmpdir(), 'douban-preview-'));
  mkdirSync(join(root, 'data'));
  mkdirSync(join(root, 'assets/covers'), { recursive: true });
  const files = {
    'index.html': '<h1>漫游</h1>', 'styles.css': '', 'app.mjs': 'export {}',
    'data/works.json': JSON.stringify([film(1)]),
    'assets/covers/movie-1.webp': 'cover', 'data/private.json': '{}',
  };
  for (const [name, value] of Object.entries(files)) writeFileSync(join(root, name), value);
  const server = createPreview(root).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const endpoint = base + prefixPath + 'api/messages';
  const post = (data, headers) => fetch(endpoint, {
    method: 'POST', headers: { origin: base, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(data),
  });
  return { base, endpoint, root, post };
}

test('两个预览路径只提供页面所需的文件', async t => {
  const { base } = await preview(t);
  for (const prefix of ['/', prefixPath]) {
    assert.equal(await (await fetch(base + prefix)).text(), '<h1>漫游</h1>');
    for (const path of ['styles.css', 'data/works.json', 'assets/covers/movie-1.webp', 'app.mjs?v=1']) {
      assert.equal((await fetch(base + prefix + path)).status, 200);
    }
    const module = await fetch(base + prefix + 'app.mjs', { method: 'HEAD' });
    assert.match(module.headers.get('content-type'), /^text\/javascript/);
    assert.equal(await module.text(), '');
    for (const path of ['data/private.json', 'assets/..%2Fdata%2Fprivate.json', '.cache/guestbook.json']) {
      assert.equal((await fetch(base + prefix + path)).status, 404);
    }
  }
});

test('本人片单只合并预览字段，去重后按日期排列，支持对应封面和留言', async t => {
  const { root, base, post } = await preview(t);
  const dir = join(root, '.cache/private');
  mkdirSync(join(dir, 'covers'), { recursive: true });
  const newer = { ...film(2, '2026-12-01'), originalTitle: 'Film 2' };
  const older = { ...film(3, '2025-04-30'), rating: null };
  const rows = [
    older, { ...film(1), title: '重复' },
    { ...newer, comment: '短评', review: '影评', notes: '私密笔记', hidden: '其他' },
    { ...newer, title: '重复' },
  ];
  writeFileSync(join(dir, 'owner-movies.json'), JSON.stringify(rows));
  for (const id of [1, 2, 4]) writeFileSync(join(dir, 'covers/movie-' + id + '.webp'), 'local-' + id);
  const url = base + prefixPath;
  const result = await (await fetch(url + 'data/works.json')).json();
  assert.deepEqual(result, [newer, film(1), older]);
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'data/works.json'), 'utf8')), [film(1)]);
  assert.equal(await (await fetch(url + 'assets/covers/movie-1.webp')).text(), 'cover');
  assert.equal(await (await fetch(url + 'assets/covers/movie-2.webp')).text(), 'local-2');
  for (const path of ['assets/covers/movie-4.webp', '.cache/private/owner-movies.json', '.cache/private/covers/movie-2.webp']) {
    assert.equal((await fetch(url + path)).status, 404);
  }
  assert.equal((await post({ name: '阿秋', body: '海风', workId: 'movie-2' })).status, 201);
  assert.equal((await post({ name: '阿秋', body: '海风', workId: 'movie-4' })).status, 400);
});

test('本人片单只允许有效的电影条目', async t => {
  const { root } = await preview(t);
  const dir = join(root, '.cache/private');
  mkdirSync(dir, { recursive: true });
  for (const changes of [
    { kind: 'book', id: 'book-2', url: 'https://book.douban.com/subject/2/' },
    { id: ['movie-2'] }, { rating: 6 }, { title: '' }, { date: '2026' },
    { url: 'https://movie.douban.com/subject/1/' }, { creator: { notes: '私密' } },
  ]) {
    writeFileSync(join(dir, 'owner-movies.json'), JSON.stringify([{ ...film(2), ...changes }]));
    assert.throws(() => localWorks(root), /格式有误/);
  }
});

test('本地留言可关联作品、按最新排列和删除，且并发写入不丢失', async t => {
  const { base, endpoint, root, post } = await preview(t);
  assert.deepEqual(await (await fetch(endpoint)).json(), []);
  const first = await post({ name: ' 阿秋 ', body: ' 海风 ', workId: 'movie-1' });
  assert.equal(first.status, 201);
  const item = await first.json();
  assert.equal(item.name, '阿秋');
  assert.equal(item.body, '海风');
  assert.equal(item.workId, 'movie-1');
  assert.ok(Date.parse(item.createdAt));
  const second = await (await post({ name: '🌊'.repeat(20), body: '风'.repeat(500), workId: '' })).json();
  assert.deepEqual(await (await fetch(base + '/api/messages')).json(), [second, item]);
  const remove = () => fetch(endpoint + '/' + item.id, { method: 'DELETE', headers: { origin: base } });
  assert.equal((await remove()).status, 200);
  assert.equal((await remove()).status, 404);
  assert.deepEqual(JSON.parse(readFileSync(join(root, '.cache/guestbook.json'), 'utf8')), [second]);
  await Promise.all([1, 2, 3, 4].map(i => post({ name: '风', body: String(i) })));
  assert.equal((await (await fetch(endpoint)).json()).length, 5);
});

test('拒绝跨域访问、伪造 Host 和无效留言', async t => {
  const { base, endpoint, post } = await preview(t);
  const data = { name: '阿秋', body: '海风' };
  const host = await new Promise((resolve, reject) => {
    request(endpoint, { headers: { host: 'example.org' } }, res => {
      res.resume();
      resolve(res.statusCode);
    }).on('error', reject).end();
  });
  assert.equal(host, 403);
  assert.equal((await post(data, { origin: 'https://example.org' })).status, 403);
  assert.equal((await fetch(endpoint, { method: 'DELETE' })).status, 403);
  assert.equal((await post(data, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await fetch(endpoint, {
    method: 'POST', headers: { origin: base, 'content-type': 'application/json' }, body: '{',
  })).status, 400);
  for (const bad of [{ name: ' ' }, { name: 'a'.repeat(21) }, { body: ' ' }, { body: 'a'.repeat(501) },
    { workId: 'movie-2' }, { workId: null }, { extra: 'x'.repeat(8500) }]) {
    assert.equal((await post({ ...data, ...bad })).status, 400);
  }
  assert.deepEqual(await (await fetch(endpoint)).json(), []);
});
