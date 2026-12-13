import { lstatSync, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const file = new URL('../site.config.mjs', import.meta.url)
const example = readFileSync(new URL('../site.example.mjs', import.meta.url), 'utf8')

function configState() {
  const stat = lstatSync(file, { throwIfNoEntry: false })
  if (!stat) return 'empty'
  // Never execute an existing config or overwrite a hand-edited file.
  if (stat.isFile() && readFileSync(file, 'utf8').replaceAll('\r\n', '\n') === example.replaceAll('\r\n', '\n')) {
    return 'demo'
  }
  return 'configured'
}

function doubanId(value) {
  const id = value.match(/^https?:\/\/(?:www\.)?douban\.com\/people\/([\w.-]+)\/?(?:[?#].*)?$/i)?.[1] ?? value
  if (!/^[\w.-]+$/.test(id) || /^\.+$/.test(id)) throw Error('请填写豆瓣 ID 或个人主页完整地址。')
  return id
}

function repository(value) {
  const parts = /^([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)\/([a-z0-9_.-]{1,100})$/i.exec(value)
  if (!parts || /^\.+$|\.git$/i.test(parts[2]) || parts[1].includes('--')) {
    throw Error('请使用 用户名/仓库名 的格式，例如 example-user/my-site。')
  }
  if (parts[2].toLowerCase() === 'douban-to-personal-site') {
    throw Error('请为网站使用独立的仓库名，避免覆盖开源程序。')
  }
  return value
}

async function setup() {
  const state = configState()
  if (process.argv.includes('--demo')) {
    if (state === 'empty') writeFileSync(file, example, { flag: 'wx' })
    return
  }
  if (state === 'configured') {
    console.log('已有 site.config.mjs，已保留原配置。如需修改，请直接编辑这个文件。')
    return
  }

  console.log('创建个人网站\n这些信息将公开展示，请勿输入密码或令牌。')
  const input = createInterface({ input: process.stdin, output: process.stdout, crlfDelay: Infinity })
  const lines = input[Symbol.asyncIterator]()
  async function ask(prompt, parse) {
    while (true) {
      process.stdout.write(prompt + '  ')
      const { done, value } = await lines.next()
      if (done) throw Error('设置已取消。原有配置未更改。')
      try { return parse(value.trim()) } catch (error) { console.log(error.message) }
    }
  }
  try {
    const name = await ask('网站显示名', value => {
      if (!value) throw Error('请填写一个显示名。')
      return value
    })
    const douban = await ask('豆瓣 ID 或个人主页链接', doubanId)
    const repo = await ask('GitHub 网站仓库（用户名/仓库名）', repository)
    const quote = await ask('首页的一句话（回车跳过）', value => value)
    const content = JSON.stringify({ name, douban, repo, quote }, null, 2)
      .replaceAll('<', '\\u003c').replaceAll('>', '\\u003e')
    if (configState() !== state) throw Error('检测到配置文件已变更，没有覆盖。')
    writeFileSync(file, 'export default ' + content + '\n', { flag: state === 'empty' ? 'wx' : 'w' })
    console.log('已保存到 site.config.mjs。运行 npm run manage，点击“更新豆瓣”即可开始。')
  } finally {
    input.close()
  }
}

setup().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
