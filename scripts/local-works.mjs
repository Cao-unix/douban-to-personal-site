import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
import site from '../site.config.mjs';

function readRows(file, optional = false) {
  if (optional && !existsSync(file)) return [];
  if (realpathSync(file) !== file) throw new Error('不允许作品数据使用重定向路径');
  const rows = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(rows)) throw new Error('作品数据应为数组');
  return rows;
}

// Copy only the display fields. Never pass through review text or source-page metadata.
function displayWork(row, ownerOnly) {
  const { id, kind, title, date, rating, url, cover, creator, originalTitle, year } = row;
  const match = typeof id === 'string' && /^(movie|book|music|game)-(\d+)$/.exec(id);
  const base = kind === 'game' ? 'www.douban.com/game' : kind + '.douban.com/subject';
  if (!match || match[1] !== kind || (ownerOnly && kind !== 'movie') ||
      typeof title !== 'string' || !title.trim() ||
      typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      ![null, 1, 2, 3, 4, 5].includes(rating) || url !== 'https://' + base + '/' + match[2] + '/' ||
      [cover, creator, originalTitle, year].some(x => x !== undefined && typeof x !== 'string')) {
    throw new Error('作品数据格式有误');
  }
  return { id, kind, title, date, rating, url, cover, creator, originalTitle, year };
}

function catalog(root) {
  const owner = resolve(root, 'data/owner.txt');
  if (existsSync(owner) && readFileSync(owner, 'utf8').trim() !== String(site.douban).trim()) {
    throw Error('当前站点的豆瓣 ID 与已有数据不符。');
  }
  const byId = new Map();
  const ownerIds = new Set();
  for (const [file, ownerOnly] of [['data/works.json', false], ['.cache/private/owner-movies.json', true]]) {
    for (const row of readRows(resolve(root, file), ownerOnly)) {
      const work = displayWork(row, ownerOnly);
      if (byId.has(work.id)) continue;
      byId.set(work.id, work);
      if (ownerOnly) ownerIds.add(work.id);
    }
  }
  return { byId, ownerIds };
}

export function localWorks(root) {
  return [...catalog(root).byId.values()].sort((a, b) => b.date.localeCompare(a.date));
}

export function localCover(root, id) {
  if (!/^movie-\d+$/.test(id)) return null;
  const file = join(root, '.cache/private/covers', id + '.webp');
  return existsSync(file) && catalog(root).ownerIds.has(id) ? file : null;
}
