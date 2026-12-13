import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createManager } from './manage.mjs'

async function setup(t, run) {
  const dir = mkdtempSync(join(tmpdir(), 'douban-manager-'))
  const server = createManager('http://127.0.0.1/', run, dir).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise(resolve => server.close(resolve))
    rmSync(dir, { recursive: true, force: true })
  })
  const base = 'http://127.0.0.1:' + server.address().port
  const html = await (await fetch(base)).text()
  const csrf = html.match(/<script nonce="([a-f0-9]+)">/)[1]
  const post = (path, headers) => fetch(base + path, { method: 'POST', headers: {
    origin: base, 'x-manager': csrf, ...headers,
  } }).then(r => r.status)
  const status = () => fetch(base + '/status').then(r => r.json())
  return { base, post, status }
}

test('管理页拒绝外站、错误令牌、任意命令和未经确认的发布', async t => {
  const runs = []
  const { base, post, status } = await setup(t, args => runs.push(args))
  assert.equal((await status()).total, 0)
  assert.equal((await fetch(base + '/sync')).status, 404)
  assert.equal(await post('/sync', { origin: 'https://example.org' }), 403)
  assert.equal(await post('/sync', { 'x-manager': 'bad' }), 403)
  assert.equal(await post('/sync?args=--full'), 404)
  assert.equal(await post('/publish'), 400)
  assert.deepEqual(runs, [])
  assert.equal(await post('/publish', { 'x-confirm': 'publish' }), 202)
  assert.deepEqual(runs, [['scripts/publish.mjs']])
})

test('管理页任务互斥，更新成功才构建，失败不会自动发布', async t => {
  const calls = []
  let unblock
  const { post, status } = await setup(t, async args => {
    calls.push(args)
    if (args.includes('--full')) throw Error('未能连接豆瓣')
    if (calls.length === 1) await new Promise(resolve => { unblock = resolve })
  })
  assert.equal(await post('/sync'), 202)
  assert.equal((await status()).state, 'running')
  assert.equal(await post('/full'), 409)
  unblock()
  assert.equal((await status()).state, 'done')
  assert.deepEqual(calls, [['scripts/sync.mjs'], ['scripts/build.mjs']])
  assert.equal(await post('/full'), 202)
  assert.equal((await status()).state, 'failed')
  assert.equal(calls.length, 3)
})
