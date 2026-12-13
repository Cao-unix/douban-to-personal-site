import { pathToFileURL } from 'node:url';
import { collect, labels, publicationRows, readArchive, requireAccount, writeArchive } from './douban.mjs';
import { cacheCovers } from './covers.mjs';

// Always fetch anonymously. Keep the previous archive intact until all four
// collections and their covers have been verified.
export async function sync({ root = new URL('../', import.meta.url), full = false,
    page, pause, covers = cacheCovers, report = console.log } = {}) {
  const { previous, archive, excluded } = await readArchive(root);
  const initial = archive.size;
  for (const [kind, label] of Object.entries(labels)) {
    const known = new Set([...archive.values()].filter(w => w.kind === kind).map(w => w.id));
    try {
      const entries = await collect(kind, {
        known, excluded: kind === 'movie' ? excluded : new Set(), full, page, pause, report,
      });
      for (const row of entries) archive.set(row.id, row);
    } catch (error) {
      throw Error(label + '同步失败，' + error.message, { cause: error });
    }
  }
  const rows = publicationRows(archive, excluded);
  if (!rows.length) throw Error('没有可收录的公开作品，请核对账号和收藏可见性。');
  if (await covers(rows, new URL('assets/covers/', root))) {
    throw Error('部分封面未能下载，已缓存成功的封面，请稍后重试。');
  }
  await writeArchive(archive, previous, root);
  report('本次新增 ' + (rows.length - initial) + ' 条，共 ' + rows.length + ' 条公开记录。');
  return rows;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    requireAccount();
    await sync({ full: process.argv.includes('--full') });
  } catch (error) {
    console.error('未覆盖原有清单。' + (error.code === 'ENOENT' && error.path === 'ffmpeg'
      ? '找不到 FFmpeg，请安装后重新打开终端。' : error.message));
    process.exitCode = 1;
  }
}
