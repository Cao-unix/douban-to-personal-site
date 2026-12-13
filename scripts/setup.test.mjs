import test from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// Exercise the real CLI only in an isolated copy, never in the user's project.
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'douban-setup-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, 'scripts'))
  for (const file of ['site.example.mjs', 'scripts/setup.mjs']) {
    copyFileSync(new URL('../' + file, import.meta.url), join(dir, file))
  }
  const file = join(dir, 'site.config.mjs')
  const run = (input = '', ...args) => spawnSync(process.execPath, ['scripts/setup.mjs', ...args],
    { cwd: dir, encoding: 'utf8', input, timeout: 5000, windowsHide: true })
  return { dir, file, run }
}

test('预置测试配置可替换，豆瓣链接和引号能正确保存', async t => {
  const { file, dir, run } = fixture(t)
  assert.equal(run('', '--demo').status, 0)
  assert.match(readFileSync(file, 'utf8'), /demo: true/)
  assert.equal(existsSync(join(dir, 'data')), false)
  const quote = 'A "quote" </script> with \\ and `code`'
  const result = run(['名字', 'https://www.douban.com/people/my.id-123/?ref=test', 'example-user/my-site', quote, ''].join('\n'))
  assert.equal(result.status, 0, result.stderr)
  const site = (await import(pathToFileURL(file))).default
  assert.deepEqual(site, { name: '名字', douban: 'my.id-123', repo: 'example-user/my-site', quote })
  assert.doesNotMatch(readFileSync(file, 'utf8'), /<\/script>/)
})

test('已有配置不会被执行或覆盖', t => {
  const { file, run } = fixture(t)
  const previous = 'throw Error("do not load")'
  writeFileSync(file, previous)
  assert.equal(run('', '--demo').status, 0)
  assert.equal(run().status, 0)
  assert.equal(readFileSync(file, 'utf8'), previous)
})

test('错误值会重试，可用数字 ID 并跳过寄语', async t => {
  const { file, run } = fixture(t)
  const input = ['', 'Demo', 'https://example.org/people/demo/', '..', '123456',
    '../repo', 'example-user/douban-to-personal-site', 'example-user/home', '', ''].join('\n')
  assert.equal(run(input).status, 0)
  assert.deepEqual((await import(pathToFileURL(file))).default,
    { name: 'Demo', douban: '123456', repo: 'example-user/home', quote: '' })
})

test('输入中断不生成半成品文件', t => {
  const { file, run } = fixture(t)
  assert.equal(run('Demo\n123456\n').status, 1)
  assert.equal(existsSync(file), false)
})
