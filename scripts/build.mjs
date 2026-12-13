// Only explicit public assets enter the Pages folder. The portable copy stays separate.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { extname, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import site from '../site.config.mjs'
import { renderHTML, backdrop } from './template.mjs'
import { readArchive, requireAccount } from './douban.mjs'
import assert from 'node:assert/strict'
import { localWorks, localCover } from './local-works.mjs'

process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const text = path => readFileSync(path,'utf8')
requireAccount()
const {previous}=await readArchive()
const works = JSON.parse(previous)
assert.ok(works.length,'请先更新豆瓣')
const output=process.env.DOUBAN_SITE_OUTPUT || 'dist'
const page=renderHTML(text('index.html'), process.cwd())
const background=backdrop(process.cwd())
const ids = new Set(works.map(w=>w.id))
assert.equal(ids.size,works.length,'作品 ID 重复')
const assets = ['assets/orbit.svg',...background.files,'assets/fonts/manrope.woff2']
const licenses = ['assets/fonts/manrope-OFL.txt']
const modules = ['app.mjs','ui.mjs','guestbook.mjs','ambient.mjs']
const displayFields = new Set(['id','kind','title','date','rating','url','cover','creator','originalTitle','year'])
for (const w of works) {
  assert.ok(Object.keys(w).every(key=>displayFields.has(key)), '禁止打包个人短评或其他未列入展示范围的字段')
  assert.match(w.id,/^(book|movie|music|game)-\d+$/)
  assert.equal(w.kind,w.id.split('-')[0])
  assert.match(w.date,/^\d{4}-\d{2}-\d{2}$/)
  assert.match(w.url,/^https:\/\/(movie|book|music|www)\.douban\.com\/(subject|game)\/\d+\/$/)
  assert.ok([null,1,2,3,4,5].includes(w.rating),w.title)
}

// Validate IDs, URLs and the local overlay. Only public records are passed to Pages.
const own = localWorks(process.cwd())
const covers = works.map(w=>'assets/covers/'+w.id+'.webp')
for (const file of [...modules,...assets,...licenses,...covers,'styles.css']) {
  const path=resolve(output,file)
  mkdirSync(dirname(path),{recursive:true})
  copyFileSync(file,path)
}
mkdirSync(resolve(output,'data'),{recursive:true})
writeFileSync(resolve(output,'data/works.json'),JSON.stringify(works,null,2)+'\n')
writeFileSync(resolve(output,'index.html'),page)
writeFileSync(resolve(output,'.nojekyll'),'')
writeFileSync(resolve(output,'.douban-site'),'douban-to-personal-site/v1\n')
console.log('已生成静态网站，共 '+works.length+' 条公开记录。')
if(process.argv.includes('--public-only'))process.exit(0)

const types = { '.svg':'image/svg+xml', '.webp':'image/webp', '.woff':'font/woff', '.woff2':'font/woff2' }
function inline(file) {
  return 'data:'+types[extname(file)]+';base64,'+readFileSync(file).toString('base64')
}
// Resolve our small acyclic module graph to data URLs so a file:// preview needs no server.
const urls = new Map()
function moduleUri(path) {
  if(!urls.has(path)) {
    assert.ok(modules.includes(path),path)
    const js=text(path).replaceAll('./assets/orbit.svg',inline('assets/orbit.svg'))
      .replace(/from '\.\/([\w./-]+\.mjs)'/g,(_,dependency)=>"from '"+moduleUri(dependency)+"'")
    urls.set(path,'data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
  }
  return urls.get(path)
}
const css=text('styles.css').replace(/url\('\.\/(assets\/[^']+)'\)/g,(_,path)=>assets.includes(path)?"url('"+inline(path)+"')":"none")
const snapshot = JSON.stringify(own.map(w=>({...w,local:inline(localCover(process.cwd(),w.id) || 'assets/covers/'+w.id+'.webp')}))).replaceAll('<','\\u003c')
const html=page
  .replaceAll('./assets/orbit.svg',inline('assets/orbit.svg'))
  .replace(/  <link rel="preload".*\n/g,'')
  .replace('<link rel="stylesheet" href="./styles.css">',()=>'<style>'+css+'</style>')
  .replace('<script type="module" src="./app.mjs"></script>',()=>`<script type="application/json" id="snapshot">${snapshot}</script>
    <script type="module" src="${moduleUri('app.mjs')}"></script>`)
  .replace('</html>',()=>'<!--\n'+licenses.map(text).join('\n')+'\n-->\n</html>')
writeFileSync('offline.html',html)
if (/^[\w-]+\.html$/.test(site.offlineAlias) && !/^(index|offline)\./i.test(site.offlineAlias)) {
  copyFileSync('offline.html',site.offlineAlias)
}
console.log('本地单文件预览已生成，共 '+own.length+' 件作品，其中本地补充 '+(own.length-works.length)+' 条。')
