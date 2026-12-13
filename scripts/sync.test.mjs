import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { collect, labels, user } from './douban.mjs';
import { sync } from './sync.mjs';

const heading = (kind, n) => '<a href="/people/' + user + '/"></a><h1>' + labels[kind] + '(' + n + ')</h1>';
const movie = n => '<div class="item comment-item"><a href="https://movie.douban.com/subject/' +
  n + '/"><em>作品</em></a><span class="date">2026-12-02</span><span class="comment">私人笔记</span></div>';
const quiet = () => {};
const page = url => url.host === 'movie.douban.com' ? heading('movie', 1) + movie(1) :
  heading(({ www: 'game', book: 'book', music: 'music' })[url.hostname.split('.')[0]], 0);

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'douban-sync-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = pathToFileURL(dir + sep);
  return { root, page, pause: quiet, covers: quiet, report: quiet };
}

test('首次导入允许部分分类为空，不保存短评，切换用户时保护已有数据', async t => {
  const opts = await fixture(t);
  const [work] = await sync(opts);
  assert.equal(work.id, 'movie-1');
  assert.ok(!JSON.stringify(work).includes('私人笔记'));
  const owner = new URL('data/owner.txt', opts.root);
  assert.equal((await readFile(owner, 'utf8')).trim(), user);
  await writeFile(owner, user + '-other');
  await assert.rejects(sync(opts), /不匹配/);
});

test('列表请求或封面失败时原清单保持不变，本机补充记录不会混入公开数据', async t => {
  const opts = await fixture(t);
  await sync(opts);
  const file = new URL('data/works.json', opts.root);
  const before = await readFile(file, 'utf8');
  const update = url => url.hostname.startsWith('movie.')
    ? heading('movie', 3) + movie(3) + movie(2) + movie(1) : page(url);
  await assert.rejects(sync({ ...opts, page: url => url.hostname.startsWith('book.') ? '请登录' : update(url) }), /同步失败/);
  await assert.rejects(sync({ ...opts, page: update, covers: () => 1 }), /封面/);
  assert.equal(await readFile(file, 'utf8'), before);
  await mkdir(new URL('.cache/private/', opts.root), { recursive: true });
  await writeFile(new URL('.cache/private/owner-movies.json', opts.root), '[{"id":"movie-2"}]');
  const rows = await sync({ ...opts, page: update });
  assert.deepEqual(rows.map(w => w.id), ['movie-1', 'movie-3']);
  assert.ok(!(await readFile(file, 'utf8')).includes('movie-2'));
});

test('快速同步在总数匹配且有重叠时停止，完整同步会核对余页', async () => {
  const known = new Set(Array.from({ length: 15 }, (_, i) => 'movie-' + (i + 1)));
  const opts = { known, report: quiet, pause: quiet, page: url => heading('movie', 16) +
    (url.searchParams.has('start') ? movie(1) :
      '<link rel="next" href="?start=15">' + Array.from({ length: 15 }, (_, i) => movie(16 - i)).join('')) };
  assert.equal((await collect('movie', { ...opts, full: false })).length, 15);
  assert.equal((await collect('movie', opts)).length, 16);
  await assert.rejects(collect('movie', { ...opts, page }), /旧条目/);
});
