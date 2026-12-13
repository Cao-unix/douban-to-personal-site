// Node >= 20. Run with no arguments to refresh public lists and the interest feed.
// A local copy of a Douban grid page can also be imported:
//   node scripts/douban.mjs --import movie saved-page.html another-page.html
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import site from '../site.config.mjs';

export const user = String(site.douban ?? '').trim();
export function requireAccount() {
  if (site.demo) throw Error('当前为演示站点，请先运行 npm run setup 设置自己的豆瓣账号。');
}
const home = 'https://www.douban.com/people/' + user + '/';
const lists = {
  movie: 'https://movie.douban.com/people/' + user + '/collect',
  book: 'https://book.douban.com/people/' + user + '/collect',
  music: 'https://music.douban.com/people/' + user + '/collect',
  game: home + 'games?action=collect',
};
export const labels = { movie: '看过的影视', book: '读过的书', music: '听过的音乐', game: '玩过的游戏' };
const project = new URL('../', import.meta.url);

async function optional(file, empty) {
  try { return await readFile(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return empty; throw error; }
}

export async function readArchive(root = project) {
  if (!/^[\w.-]+$/.test(user) || /^\.+$/.test(user)) throw Error('请先在 site.config.mjs 填写豆瓣 ID。');
  const owner = (await optional(new URL('data/owner.txt', root), '')).trim();
  const previous = await optional(new URL('data/works.json', root), '[]');
  const rows = JSON.parse(previous);
  const privateRows = JSON.parse(await optional(new URL('.cache/private/owner-movies.json', root), '[]'));
  if ((owner || rows.length || privateRows.length) && owner !== user) {
    throw Error('目录中的数据与豆瓣 ID 不匹配。切换账号请使用新的项目目录。');
  }
  const excluded = new Set(privateRows.map(row => row.id));
  if (rows.some(w => excluded.has(w.id))) throw Error('公开清单中包含本机补充条目，请先移除。');
  return { previous, archive: new Map(rows.map(w => [w.id, w])), excluded };
}

const entities = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
function decode(text = '') {
  return text.replace(/&(amp|quot|apos|lt|gt|nbsp|#\d+|#x[\da-f]+);/gi, (_, key) =>
    entities[key] ?? String.fromCodePoint(Number(key.slice(1).replace(/^x/i, '0x'))));
}

function plain(text = '') {
  return decode(text.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')).replace(/\r\n?/g, '\n').trim();
}

function readCover(html) {
  return html.match(/<img [^>]*src="(https:\/\/img\d*\.doubanio\.com\/[^"]+)"/)?.[1] ?? '';
}

// Douban uses localized countries as the boundary between cast and directors.
// Keep historical and local labels that differ from modern ISO region names.
const regions = new Set(['中国大陆', '中国香港', '中国澳门', '中国台湾', '苏联', '西德', '东德', '南斯拉夫']);
const regionNames = new Intl.DisplayNames('zh-Hans', { type: 'region', fallback: 'none' });
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
for (const a of alphabet) for (const b of alphabet) {
  const label = regionNames.of(a + b);
  if (label) regions.add(label);
}

export function movieCredits(title, intro) {
  const parts = intro.split(' / ').map(part => part.trim());
  const end = parts.findIndex(part => /^\d+\s*分钟/.test(part));
  if (end < 0) return '';
  const before = parts.slice(0, end);
  const country = before.findLastIndex(part => regions.has(part));
  if (country < 0) return '';
  // This range can also contain a website, a release date or a series name.
  return before.slice(country + 1).filter(part =>
    part && !/^(?:https?:|www\.|\d{4}-)|[a-z0-9]\.[a-z]{2,}/i.test(part) &&
    title !== part && !title.startsWith(part + ' ')
  ).join('、');
}

function parseEntry(kind, html) {
  const game = kind === 'game';
  const book = kind === 'book';
  const movie = kind === 'movie';
  const prefix = game ? 'https://www.douban.com/game/' : 'https://' + kind + '.douban.com/subject/';
  const number = html.split('href="' + prefix)[1]?.match(/^\d+/)?.[0];
  const date = html.match(/class="date">\s*(\d{4}-\d{2}-\d{2})/)?.[1];
  const titleText = book ? html.match(/<h2>[\s\S]*?title="([^"]+)"/)?.[1]
    : game ? html.match(/class="game-title"><a [^>]*>(.*?)<\/a>/)?.[1]
    : html.match(/<em>([\s\S]*?)<\/em>/)?.[1];
  if (!number || !date || !titleText) throw Error('无法解析' + labels[kind] + '条目，请检查列表页面。');
  const name = plain(titleText).replace(/\s+/g, ' ');
  const [title, originalTitle] = movie ? name.split(' / ')
    : game ? name.split(/(?<=[\p{Script=Han}！]) (?=[A-Za-z])/u, 2) : [name];
  const intro = plain(book ? html.match(/class="pub">([\s\S]*?)<\/div>/)?.[1]
    : game ? html.match(/class="game-meta">(.*?)<\/div>/)?.[1]
    : html.match(/class="intro">([\s\S]*?)<\/li>/)?.[1]);
  const parts = intro.split(' / ');
  const year = intro.match(/\b(?:19|20)\d{2}\b/)?.[0] || '';
  let creator = '';
  if (movie) {
    creator = movieCredits(title, intro);
  } else if (!game) {
    creator = parts[0].replace(/^\[.*?\]\s*/, '');
  }
  const stars = game ? html.match(/class="rating-star allstar([1-5])0"/)?.[1]
    : html.match(/class="rating([1-5])-t"/)?.[1];
  return {
    id: kind + '-' + number, kind, title, date, rating: Number(stars) || null,
    url: prefix + number + '/', cover: readCover(html), creator,
    ...(originalTitle && originalTitle !== title ? { originalTitle } : {}), year,
  };
}

function pageSize(kind, html) {
  const heading = plain(html.match(/<h1[^>]*>([\s\S]+?)<\/h1>/)?.[1]);
  if (!html.includes('/people/' + user + '/') || !heading.includes(labels[kind])) {
    throw Error('请使用本账号的' + labels[kind] + '网格页面。');
  }
  return Number(heading.match(/[（(]\s*(\d+)\s*[)）]\s*$/)?.[1]);
}

export function parsePage(kind, html) {
  const total = pageSize(kind, html);
  const separator = kind === 'book' ? /<li class="subject-item">/ :
    kind === 'game' ? /<a class="game-poster" / : /<div class="item comment-item"[^>]*>/;
  const rows = html.split(separator).slice(1).map(part => parseEntry(kind, part));
  if (!rows.length && total !== 0) throw Error('此页未找到条目。');
  return rows;
}

// The public interests RSS is partial. Keep previously imported films, and
// never mix in "wish", "doing", theatre or podcast activity.
export function parseFeed(xml) {
  if (!xml.includes('<link>' + home + '</link>')) throw Error('订阅源与账号不匹配。');
  const entries = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const title = plain(item.match(/<title>看过([\s\S]+?)<\/title>/)?.[1]);
    const link = item.match(/<link>(https:\/\/movie\.douban\.com\/subject\/(\d+)\/)<\/link>/);
    if (!title || !link) continue;
    const time = Date.parse(item.match(/<pubDate>(.*?)<\/pubDate>/)?.[1]);
    if (!Number.isFinite(time)) throw Error('电影标记时间缺失。');
    const stars = plain(item.match(/<p>推荐[:：]\s*(.*?)<\/p>/)?.[1]);
    entries.push({
      id: 'movie-' + link[2], kind: 'movie', title,
      date: new Date(time + 8 * 3600_000).toISOString().slice(0, 10),
      rating: { 很差: 1, 较差: 2, 还行: 3, 推荐: 4, 力荐: 5 }[stars] ?? null,
      url: link[1], cover: readCover(item), creator: '', year: '',
    });
  }
  return entries;
}

async function getPage(url, referer) {
  const response = await fetch(url, {
    headers: { referer }, redirect: 'error', signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw Error('HTTP ' + response.status + ' ' + url);
  return response.text();
}

export async function collect(kind, { known = new Set(), excluded = new Set(), full = true,
    page = getPage, pause = wait, report = console.log } = {}) {
  const first = new URL(lists[kind]);
  const entries = [];
  const seen = new Set();
  const combined = new Set([...known, ...excluded]);
  let url = first, from = home, total, start = 0;
  while (url) {
    if (url.origin !== first.origin || url.pathname !== first.pathname ||
        (kind === 'game' && url.searchParams.get('action') !== 'collect') ||
        Number(url.searchParams.get('start') || 0) !== start || start > 100000) throw Error('分页链接异常。');
    const html = await page(url, from);
    const count = pageSize(kind, html);
    if (!Number.isSafeInteger(count) || total !== undefined && count !== total) {
      throw Error('未获得稳定的收藏总数，已停止同步。');
    }
    total = count;
    const rows = parsePage(kind, html);
    const overlap = rows.some(w => known.has(w.id));
    for (const row of rows) {
      if (seen.has(row.id)) throw Error('分页包含重复条目，请稍后重试。');
      seen.add(row.id);
      combined.add(row.id);
      if (!excluded.has(row.id)) entries.push(row);
    }
    if (rows.length > Math.min(total - start, 15)) throw Error('分页条数异常。');
    report(labels[kind] + ' · 第 ' + (1 + start / 15) + ' 页，本页 ' + rows.length + ' 条');
    const next = decode(html.match(/<link rel="next" href="([^"]+)"/)?.[1]);
    start += 15;
    if (Boolean(next) !== (start < total)) throw Error('分页不完整，已停止同步。');
    if (next && !full && overlap && combined.size === total) return entries;
    from = url.href;
    url = next ? new URL(next, url) : null;
    if (url) await pause(5200);
  }
  if ([...known].some(id => !seen.has(id))) {
    throw Error('有旧条目不再出现在公开列表，请先核对删除或可见性变更。');
  }
  if (entries.length < total) report('豆瓣显示 ' + total + ' 条，可公开收录 ' + entries.length + ' 条。');
  return entries;
}

export function merge(archive, entries) {
  for (const row of entries) {
    const old = archive.get(row.id);
    // RSS has no author/year. Preserve fields that are present in the saved grid.
    archive.set(row.id, {
      ...old, ...row, creator: row.creator || old?.creator || '', year: row.year || old?.year || '',
      cover: row.cover || old?.cover || '',
    });
  }
}

export function publicationRows(archive, excluded = new Set()) {
  const fields = new Set(['id', 'kind', 'title', 'date', 'rating', 'url', 'cover', 'creator', 'originalTitle', 'year']);
  return [...archive.values()].filter(w => !excluded.has(w.id))
    .map(w => Object.fromEntries(Object.entries(w).filter(([key]) => fields.has(key))))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function writeArchive(archive, previous, root = project) {
  const current = await readArchive(root);
  if (current.previous !== previous) throw Error('同步期间数据发生变更，请重试。');
  const rows = publicationRows(archive, current.excluded);
  const json = JSON.stringify(rows, null, 2) + '\n';
  const output = new URL('data/works.json', root);
  await mkdir(new URL('data/', root), {recursive: true});
  const owner = new URL('data/owner.txt', root);
  if (!(await optional(owner, '')).trim()) await writeFile(owner, user + '\n');
  if (previous !== json) {
    const temporary = new URL('works.json.tmp', output);
    await writeFile(temporary, json);
    await rename(temporary, output);
  }
  console.log('本地收藏共', rows.length, '条。');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  requireAccount();
  const [action, kind, ...files] = process.argv.slice(2);
  const { previous, archive } = await readArchive();
  if (action === '--import' && Object.hasOwn(labels, kind) && files.length) {
    for (const file of files) merge(archive, parsePage(kind, await readFile(file, 'utf8')));
  } else if (!action) {
    for (const key of Object.keys(labels)) {
      try {
        const rows = key === 'movie' ? parseFeed(await getPage('https://www.douban.com/feed/people/' + user + '/interests', home)) : await collect(key);
        merge(archive, rows);
        console.log(labels[key] + (key === 'movie' ? '（最近的公开 RSS）' : ''), rows.length);
      } catch (error) {
        console.error(labels[key] + '同步失败，保留已有记录。', error.message);
        process.exitCode = 1;
        break;
      }
    }
  } else {
    throw Error('用法：node scripts/douban.mjs [--import movie|book|music|game 文件1.html 文件2.html ...]');
  }

  if (!process.exitCode) await writeArchive(archive, previous);
}
