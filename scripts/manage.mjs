import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import site from '../site.config.mjs'
import { localWorks } from './local-works.mjs'
import { createPreview } from './preview.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const plan = new Map([
  ['sync', [['scripts/sync.mjs'], ['scripts/build.mjs']]],
  ['full', [['scripts/sync.mjs', '--full'], ['scripts/build.mjs']]],
  ['publish', [['scripts/publish.mjs']]],
])
const template = readFileSync(new URL('./manage.html', import.meta.url), 'utf8')
const address = server => 'http://127.0.0.1:' + server.address().port

function summary(dir) {
  const path = join(dir, 'data/works.json')
  const rows = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : []
  const local = rows.length ? localWorks(dir) : []
  const counts = Object.fromEntries(['movie','book','music','game'].map(k =>
    [k, local.filter(w => w.kind === k).length]))
  return { total: local.length, publicCount: rows.length, counts }
}

async function run(args, log) {
  const child = spawn(process.execPath, args, {
    cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GH_PROMPT_DISABLED: '1' },
  })
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', log)
  const [code] = await once(child, 'close')
  if (code !== 0) throw Error('任务未完成，请检查上面的提示。')
}

export function createManager(preview, execute = run, directory = root) {
  const csrf = randomBytes(24).toString('hex')
  const page = template.replaceAll('MANAGER_NONCE', csrf)
  let action = '', state = 'idle', logs = ''
  function log(chunk) {
    // No credentials from CLI errors should appear in the activity panel.
    logs = (logs + chunk).slice(-9000)
  }
  async function start(task) {
    state = 'running'
    action = task
    logs = ''
    try {
      for (const args of plan.get(task)) await execute(args, log)
      state = 'done'
    } catch (error) {
      log('\n' + error.message)
      state = 'failed'
    }
  }
  return createServer((req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'nonce-" + csrf +
      "'; script-src 'nonce-" + csrf + "'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    function json(code, data) {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    const host = '127.0.0.1:' + req.socket.localPort
    const { origin } = req.headers
    if (req.headers.host !== host || (origin && origin !== 'http://' + host)) return json(403, {})
    if (req.method === 'GET' && req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      return res.end(page)
    }
    if (req.method === 'GET' && req.url === '/status') {
      try {
        const safeLog = logs.replace(/https?:\/\/[^/\s@]+@/gi, 'https://***@')
          .replace(/(?:gh\w_|github_pat_)\w+|(?:authorization|token|cookie|password)[:= ]+[^\r\n]*/gi, '***')
        return json(200, { ...summary(directory), state, action, logs: safeLog, preview,
          name: site.name, repo: site.repo, douban: site.douban })
      } catch {
        return json(500, { error: '作品数据有误，请检查 data/works.json 和账号设置。' })
      }
    }
    if (req.method !== 'POST') return json(404, {})
    if (origin !== 'http://' + host || req.headers['x-manager'] !== csrf) return json(403, {})
    const task = req.url.slice(1)
    if (!plan.has(task)) return json(404, {})
    if (state === 'running') return json(409, { error: '请等待当前操作完成。' })
    if (task === 'publish' && req.headers['x-confirm'] !== 'publish') return json(400, {})
    start(task)
    json(202, { task })
  })
}

function openBrowser(url) {
  const [command, ...args] = process.platform === 'win32'
    ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', url]
  const opener = spawn(command, args, { detached: true, windowsHide: true, stdio: 'ignore' })
  opener.on('error', () => console.log('请用浏览器打开上面的本地地址。'))
  opener.unref()
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const preview = createPreview().listen(0, '127.0.0.1')
  await once(preview, 'listening')
  const manager = createManager(address(preview) + '/').listen(0, '127.0.0.1')
  await once(manager, 'listening')
  console.log('本地管理网站  ' + address(manager) + '/')
  console.log('更新时请保持窗口开启。按 Ctrl+C 可停止服务。')
  if (!process.argv.includes('--no-open')) openBrowser(address(manager) + '/')
}
