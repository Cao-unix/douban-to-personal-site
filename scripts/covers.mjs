// Run after scripts/douban.mjs. Requires Node 20+ and FFmpeg with libwebp.
// Incremental: remove an individual local cover if you want to refresh it.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';
import { user as reader, readArchive, requireAccount } from './douban.mjs';

const run = promisify(execFile);
const root = new URL('../', import.meta.url);
const publicCovers = new URL('assets/covers/', root);
const scratch = new URL('.cache/covers/', root);

async function getCover({ cover, kind, id }, output) {
  if (!/^https:\/\/img\d*\.doubanio\.com\/(?:view\/(?:photo|subject)\/\w+\/public|lpic)\/[ps]\d+\.(?:jpg|webp)$/.test(cover)) {
    throw Error('未找到标准豆瓣封面');
  }
  // Preserve the source of the image as a browser loading the public list does.
  const referrer = kind === 'game' ? `https://www.douban.com/people/${reader}/games?action=collect`
    : `https://${kind}.douban.com/people/${reader}/collect`;
  const size = cover.replace('/s_ratio_poster/', '/m_ratio_poster/').replace('/s/', '/l/');
  const fetchImage = url => fetch(url, {
    headers: { Accept: 'image/webp,image/*' }, referrer,
    referrerPolicy: 'strict-origin-when-cross-origin', redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  let response = await fetchImage(size);
  if (response.status === 404 && size !== cover) response = await fetchImage(cover);
  if (!response.ok) throw Object.assign(Error(`HTTP ${response.status}`), { status: response.status });
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!/^image\/(jpeg|png|webp)\b/.test(response.headers.get('content-type')) ||
      bytes.length < 512 || bytes.length > 8_000_000) throw Error('非有效图片');

  const input = new URL(id + '.img', scratch);
  const tmp = new URL(id + '.webp', scratch);
  try {
    await writeFile(input, bytes);
    await run('ffmpeg', [
      '-nostdin', '-v', 'error', '-y', '-i', fileURLToPath(input),
      '-vf', "scale=w='min(iw,400)':h='min(ih,600)':force_original_aspect_ratio=decrease",
      '-frames:v', '1', '-c:v', 'libwebp', '-quality', '84', fileURLToPath(tmp),
    ], { windowsHide: true, timeout: 15000 });
    await rename(tmp, new URL(id + '.webp', output));
  } finally {
    await Promise.all([input, tmp].map(file => rm(file, { force: true })));
  }
}

export async function cacheCovers(works, output = publicCovers) {
  await mkdir(output, { recursive: true });
  await mkdir(scratch, { recursive: true });
  const seen = new Set();
  const needed = works.filter(({ id, kind }) => {
    if (!/^(movie|book|music|game)-\d+$/.test(id) || !id.startsWith(kind + '-')) {
      throw Error('意外的条目编号 ' + id);
    }
    if (seen.has(id)) return false;
    seen.add(id);
    return !existsSync(new URL(id + '.webp', output));
  });
  if (needed.length) await run('ffmpeg', ['-version'], { windowsHide: true });
  let saved = 0;
  for (const work of needed) {
    // Fetch one at a time. Count processing time toward the interval.
    const begin = Date.now();
    try {
      await getCover(work, output);
      saved++;
      if (saved % 20 === 0) console.log(`已缓存 ${saved}/${needed.length}`);
    } catch (error) {
      console.error(work.id, work.title, error.message);
      if ([401, 403, 418, 429].includes(error.status)) throw error;
    }
    await wait(Math.max(0, 350 - (Date.now() - begin)));
  }
  console.log(`封面共 ${seen.size} 条，已有 ${seen.size - needed.length}，新增 ${saved}，待补 ${needed.length - saved}。`);
  return needed.length - saved;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  requireAccount();
  const { archive } = await readArchive();
  if (await cacheCovers([...archive.values()])) process.exitCode = 1;
  const personal = new URL('.cache/private/owner-movies.json', root);
  if (existsSync(personal)) {
    const rows = JSON.parse(await readFile(personal, 'utf8'));
    if (await cacheCovers(rows, new URL('covers/', personal))) process.exitCode = 1;
  }
}
