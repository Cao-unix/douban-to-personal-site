import { icon, esc, inPreview, offline } from './ui.mjs'

const repo = document.documentElement.dataset.repo
const config = JSON.parse(document.querySelector('#guestbook-settings')?.content.textContent || '{}')
const endpoint = config.endpoint?.replace(/\/+$/, '')
const issues = !inPreview && !endpoint
const web = 'https://github.com/'+repo+'/issues'
const tag = '留言 · '
const api = './api/messages'
const formatter = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
const hostPosts = (config.posts || []).map(post=>`<article class="message host-message">
  <header><b>${esc(post.name)}</b><span class="host-tag">站主</span><time datetime="${esc(post.date)}">${esc(post.date)}</time></header>
  <p>${esc(post.body)}</p></article>`).join('')
let request

const key=repo+'.offline.guestbook'
function browserMessages() {
  return JSON.parse(localStorage.getItem(key)||'[]')
}

async function changePreview(message,id) {
  if(offline) {
    const data=browserMessages()
    if(message) data.unshift({...message,id:crypto.randomUUID(),createdAt:new Date().toISOString()})
    localStorage.setItem(key,JSON.stringify(data.filter(row=>row.id!==id)))
    return
  }
  const res=id ? await fetch(api+'/'+encodeURIComponent(id),{method:'DELETE'})
    : await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(message)})
  if(!res.ok) throw Error('保存失败')
}

// Only the browser that posted a message has its deletion key.
const sessionKeys = new Map()
function deletionKey(id,value) {
  const storageKey=`${repo}.guestbook.${endpoint}.${id}`
  if(value===undefined) {
    try { return sessionKeys.get(id) || localStorage.getItem(storageKey) }
    catch { return sessionKeys.get(id) }
  }
  if(value) sessionKeys.set(id,value)
  else sessionKeys.delete(id)
  try {
    if(value) localStorage.setItem(storageKey,value)
    else localStorage.removeItem(storageKey)
  } catch { /* If storage is unavailable the key lives only until reload. */ }
}

async function write(path,data) {
  const res=await fetch(endpoint+path,{
    method:'POST',credentials:'omit',referrerPolicy:'no-referrer',
    headers:{'Content-Type':'text/plain;charset=utf-8'},
    body:JSON.stringify(data),signal:AbortSignal.timeout(16000)
  })
  if(!res.ok) throw Object.assign(Error('未保存'),{status:res.status})
  const result=await res.json()
  if(path ? result?.ok!==true : res.status!==201 || !Number.isSafeInteger(result?.id)) throw Error('无法确认')
  return result
}

function warning(error) {
  return ({
    400:'请检查署名和留言内容。',
    403:'这次操作未获允许，请刷新后再试。',
    409:'这条留言已提交，请刷新查看。',
    429:'操作太频繁，请稍后再试。'
  })[error.status] || '未能确认结果，请刷新留言列表后再试。'
}

async function readPage(cursor,signal) {
  if(offline) return {rows:browserMessages()}
  let url=api
  if(issues) url=`https://api.github.com/repos/${repo}/issues?state=open&per_page=100&page=${cursor || 1}`
  else if(!inPreview) url=endpoint+(cursor?'?before='+encodeURIComponent(cursor):'')
  const res=await fetch(url,{cache:'no-store',credentials:'omit',signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])})
  if(!res.ok) throw Error('加载失败')
  const data=await res.json()
  if(inPreview) return {rows:data}
  if(!issues) return data
  return {rows:data.filter(item=>!item.pull_request && item.title.startsWith(tag)).map(item=>({
    name:item.user?.login||'访客',body:(item.body||'').slice(0,2000),id:item.number,
    workId:item.title.match(/\[(\w+-\d+)\]$/)?.[1]||'',createdAt:item.created_at
  })),next:data.length===100?(cursor||1)+1:null}
}

function visitorPost(m,get) {
  const work=get(m.workId)
  const when=new Date(m.createdAt)
  const date=Number.isFinite(when.getTime())?formatter.format(when):''
  const action=issues ? `<a href="${esc(web)}/${Number(m.id)}" target="_blank" rel="noopener noreferrer">回应 ↗</a>`
    : inPreview || deletionKey(String(m.id)) ? `<button data-remove="${esc(m.id)}">删除</button>` : ''
  return `<article class="message"><header><b>${esc(m.name)}</b>
    <time>${esc(date)}</time>${action}</header>
    ${work?`<button class="text-link" data-id="${esc(work.id)}">《${esc(work.title)}》</button>`:''}
    <p>${esc(m.body)}</p></article>`
}

export async function loadMessages(get,posted) {
  const box=document.querySelector('#messages')
  if(!box) return
  request?.abort()
  request = new AbortController()
  const {signal}=request
  const seen=new Set()
  box.innerHTML=hostPosts
  if(posted) {
    box.insertAdjacentHTML('beforeend',visitorPost(posted,get))
    seen.add(posted.id)
  }
  async function append(cursor) {
    box.querySelector('.more')?.remove()
    if(!box.children.length)box.innerHTML='<p class="state">加载中…</p>'
    try {
      const {rows,next}=await readPage(cursor,signal)
      if(signal.aborted)return
      box.querySelector('.state')?.remove()
      for(const m of rows) {
        if(seen.has(m.id)) continue
        box.insertAdjacentHTML('beforeend',visitorPost(m,get))
        seen.add(m.id)
      }
      if(next) {
        box.insertAdjacentHTML('beforeend','<button class="more">更早的留言 ↓</button>')
        box.querySelector('.more').onclick=()=>append(next)
      } else if(!box.children.length) {
        box.innerHTML=`<div class="empty">${icon('mail',34)}<p>暂无留言</p></div>`
      }
    } catch {
      if(signal.aborted)return
      box.querySelector('.state')?.remove()
      box.insertAdjacentHTML('beforeend','<button class="more">访客留言加载失败，点击重试</button>')
      box.querySelector('.more').onclick=()=>append(cursor)
    }
  }
  await append()
}

export function guestbook(main,work,get,toast) {
  const notice=inPreview?'仅本地可见':issues?'留言对所有人可见。下一步需登录 GitHub 确认发布，公开显示你的 GitHub 用户名。':'留言对所有人可见。'
  const caption=inPreview?'保存预览留言':issues?'去 GitHub 确认发布 ↗':'发布留言'
  main.innerHTML=`<section class="hero secondary"><h1 class="page-title">留言簿</h1></section>
    <div class="guestbook"><form id="message" class="stationery" novalidate>
      <h2>${icon('edit',22)} 写留言</h2>
      <button type="button" class="compose-toggle" aria-controls="compose-fields" aria-expanded="${Boolean(work)}">${icon('edit',19)} 写留言 ${icon('down',20)}</button>
      <div id="compose-fields">
      ${work?`<div class="write-for">关于《${esc(work.title)}》 <button type="button" aria-label="移除关联作品">${icon('close',15)}</button></div>`:''}
      <label>署名<input required name="name" autocomplete="nickname" placeholder="昵称" maxlength="20"></label>
      <label>留言<textarea required rows="5" name="body" placeholder="写下留言…" maxlength="500"></textarea></label>
      <input type="hidden" name="trap" value="">
      <small role="status">${notice}</small>
      <button class="primary">${icon('mail',18)} ${caption}</button>
      </div>
    </form>
    <section><div class="board"><h2>${inPreview?'预览留言':'大家的留言'}</h2><button class="text-link">${icon('refresh',17)} 刷新</button></div>
      <div id="messages" aria-live="polite"></div>
    </section></div>`
  const form=main.querySelector('form')
  const hint=form.querySelector('small')
  const submit=form.querySelector('.primary')
  const nameField=form.elements.name
  const bodyField=form.elements.body
  const toggle=form.querySelector('.compose-toggle')
  toggle.onclick=()=>{
    const opening=toggle.getAttribute('aria-expanded')==='false'
    toggle.setAttribute('aria-expanded',String(opening))
    if(opening)nameField.focus()
  }
  const host=document.querySelector('.signature').textContent.trim()
  const normalize=value=>value.normalize('NFKC').toLowerCase().replace(/[\s\p{Cf}]/gu,'')
  function invalid(field,text) {
    field.focus()
    field.setAttribute('aria-invalid','true')
    hint.textContent=text
  }
  form.oninput=e=>{
    e.target.removeAttribute('aria-invalid')
    hint.textContent=notice
  }
  form.querySelector('.write-for button')?.addEventListener('click',()=>{
    work=null
    form.querySelector('.write-for').remove()
    history.replaceState(null,'','#guestbook')
  })
  main.querySelector('.board button').onclick=()=>loadMessages(get)
  main.querySelector('#messages').onclick=async event=>{
    const button=event.target.closest('[data-remove]')
    const id=button?.dataset.remove
    if(!id || issues || !confirm(inPreview?'删除这条本地预览留言？':'确定删除你的这条留言？'))return
    button.disabled=true
    try {
      if(inPreview) await changePreview(null,id)
      else {
        await write('/'+encodeURIComponent(id)+'/remove',{deleteKey:deletionKey(id)})
        deletionKey(id,null)
      }
      button.closest('.message')?.remove()
      toast('留言已删除')
      loadMessages(get)
    } catch(error) {
      button.disabled=false
      toast(inPreview?'删除未成功，请刷新后再试。':warning(error))
    }
  }
  form.onsubmit=async event=>{
    event.preventDefault()
    if(submit.disabled)return
    const name=nameField.value.trim(),body=bodyField.value.trim()
    if(!name || [...name].length>20)return invalid(nameField,'请填写 1 至 20 字的署名。')
    if(normalize(name)===normalize(host))return invalid(nameField,'这是站主的名字，请换个署名。')
    if(!body || [...body].length>500)return invalid(bodyField,'请填写 1 至 500 字的留言。')
    if(issues) {
      const title=tag+name+(work?` · ${work.title} [${work.id}]`:'')
      const params=new URLSearchParams({title,body:body+'\n\n—— '+name})
      window.open(web+'/new?'+params,'_blank','noopener,noreferrer')
      return
    }
    const message={name,body,workId:work?.id||''}
    const controls=[...form.elements]
    controls.forEach(el=>el.disabled=true)
    hint.textContent=inPreview?'正在保存…':'正在发布…'
    try {
      let posted
      if(inPreview) await changePreview(message)
      else {
        const bytes=crypto.getRandomValues(new Uint8Array(32))
        const deleteKey=Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('')
        posted=await write('',{...message,deleteKey,trap:form.elements.trap.value})
        deletionKey(String(posted.id),deleteKey)
      }
      form.reset()
      hint.textContent=notice
      if(toggle.offsetWidth) {
        toggle.setAttribute('aria-expanded','false')
        toggle.scrollIntoView({block:'nearest'})
      }
      toast(inPreview?'已保存到本地留言簿':'留言已发布')
      loadMessages(get,posted)
    } catch(error) {
      hint.textContent=inPreview?'保存失败，请检查本地预览服务。':warning(error)
      if(error.status===409)loadMessages(get)
    } finally {controls.forEach(el=>el.disabled=false)}
  }
  loadMessages(get)
}
