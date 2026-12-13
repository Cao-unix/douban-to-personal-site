import { readFile, writeFile, rename, mkdir, stat } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { parsePage, readArchive, requireAccount, writeArchive, user } from './douban.mjs'
import { localWorks } from './local-works.mjs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const root=fileURLToPath(new URL('../',import.meta.url))
requireAccount()
const folder=resolve(root,'.cache/movies')
const watched='https://movie.douban.com/people/'+user+'/collect'
const { previous: original, archive, excluded }=await readArchive()
// Default to staging only. --merge writes public records after the final page.
// --offline replays cached pages without issuing any network requests.
const offline=process.argv.includes('--offline')
const resume=offline || process.argv.includes('--resume')
await mkdir(folder,{recursive:true})
const local=file=>resolve(folder,file)
async function save(name,data) {
  await writeFile(local(name+'.tmp'),JSON.stringify(data,null,2)+'\n')
  await rename(local(name+'.tmp'),local(name))
}
const items=new Map(), pages=[]
let url=new URL(watched), total=0, start=0, previous, lastRequest=0
while(url) {
  if(url.origin+url.pathname!==watched || Number(url.searchParams.get('start')||0)!==start || start>10000) throw Error('页码或地址异常')
  const path=local('movie'+start+'.html')
  let html
  if(resume && (await stat(path).catch(()=>null))?.isFile()) html=await readFile(path,'utf8')
  else {
    if(offline) throw Error('本地缺少分页文件：'+path)
    const delay = lastRequest+5200-Date.now()
    if(delay>0) await sleep(delay)
    lastRequest=Date.now()
    const response=await fetch(url,{referrer:previous?.href,redirect:'manual',signal:AbortSignal.timeout(30000)})
    if(!response.ok) throw Error('豆瓣第 '+(pages.length+1)+' 页返回 '+response.status+'，已停止并保留进度')
    html=await response.text()
  }
  const count=Number(html.match(/<h1[^>]*>[^<>]*看过的影视\((\d+)\)/)?.[1])
  if(!count || total && total!==count) throw Error('豆瓣页面未显示当前账号的稳定总数')
  total=count
  const rows=parsePage('movie',html)
  if(!resume || !(await stat(path).catch(()=>null))) await writeFile(path,html.replace(/<span class="comment">[\s\S]*?<\/span>/g,''))
  const before=items.size
  for(const {comment,...w} of rows) items.set(w.id,w)
  const expected=Math.min(15,total-start)
  pages.push({start,expected,received:rows.length,added:items.size-before})
  if(rows.length>expected || items.size-before!==rows.length) throw Error('分页记录重复或超出预期，请重新核对分页。')
  await save('collected.json',[...items.values()])
  await save('summary.json',{total,pages,unique:items.size})
  console.log('页',pages.length, '本页',rows.length,'已核实', items.size, '/',total)
  const next=html.match(/<link rel="next" href="([^"]+)"/)?.[1]?.replaceAll('&amp;','&')
  if(!next && start+expected<total)throw Error('尚有余页但未收到下一页链接')
  previous=url
  url=next?new URL(next,url):null
  start+=expected
}
await save('complete',{total,unique:items.size})
if(items.size!==total) console.log('公开清单与总数相差',total-items.size,'条，详情见 .cache/movies/summary.json')
if(process.argv.includes('--merge')) {
  if(start!==total || !items.size) throw Error('未能完整读取所有分页，未修改原有记录。')
  // Guard against erasing an earlier import on transiently incomplete pages.
  if([...archive.values()].some(w=>w.kind==='movie' && !items.has(w.id))) {
    throw Error('本次公开片单缺少已收录的电影，已保留原有记录，请先核对差异。')
  }
  for(const [id,work] of items) if(!excluded.has(id)) archive.set(id,work)
  await writeArchive(archive,original)
  const count=localWorks(resolve(root)).filter(w=>w.kind==='movie').length
  console.log('去重后本机影片共', count, '/', total, '条，其中公开页面可读',items.size,'条。')
  if(count!==total) console.warn('本地标记数与豆瓣不同，请核对本人页面和差额页。')
}
