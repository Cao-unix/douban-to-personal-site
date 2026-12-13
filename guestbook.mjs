import { icon, esc, inPreview, offline } from './ui.mjs'

const repo = document.documentElement.dataset.repo
const web = 'https://github.com/'+repo+'/issues'
const tag = '留言 · '
const api = './api/messages'
const formatter = new Intl.DateTimeFormat('zh-CN',{year:'numeric', month:'2-digit', day:'2-digit',hour:'2-digit',minute:'2-digit'})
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

async function readPage(page) {
  if(offline) return {rows:browserMessages(),more:false}
  const url=inPreview?api:`https://api.github.com/repos/${repo}/issues?state=open&per_page=100&page=${page}`
  const res=await fetch(url,{cache:'no-store',signal:request.signal})
  if(!res.ok) throw Error('加载失败')
  const rows=await res.json()
  if(inPreview) return {rows, more:false}
  return {rows:rows.filter(item=>!item.pull_request && item.title.startsWith(tag)).map(item=>({
    name:item.user?.login||'访客',body:(item.body||'').slice(0,2000),id:item.number,
    workId:item.title.match(/\[(\w+-\d+)\]$/)?.[1]||'',createdAt:item.created_at
  })),more:rows.length===100}
}

export async function loadMessages(get) {
  const box=document.querySelector('#messages')
  if(!box) return
  request?.abort()
  request = new AbortController()
  box.innerHTML='<p class="state">加载中…</p>'
  async function append(page) {
    try {
      const {rows,more}=await readPage(page)
      if(page===1)box.replaceChildren()
      box.querySelector('.more')?.remove()
      for (const m of rows) {
        const work=get(m.workId)
        box.insertAdjacentHTML('beforeend',`<article class="message"><header><b>${esc(m.name)}</b>
          <time>${formatter.format(new Date(m.createdAt))}</time>
          ${inPreview?`<button data-remove="${esc(m.id)}">删除</button>`:`<a href="${web}/${Number(m.id)}" target="_blank" rel="noopener noreferrer">回应 ↗</a>`}</header>
          ${work?`<button class="text-link" data-id="${work.id}">《${esc(work.title)}》</button>`:''}
          <p>${esc(m.body)}</p></article>`)
      }
      if(more) {
        box.insertAdjacentHTML('beforeend','<button class="more">更早的留言 ↓</button>')
        box.querySelector('.more').onclick=e=>{e.target.disabled=true;append(page+1)}
      } else if(!box.children.length) {
        box.innerHTML=`<div class="empty">${icon('mail',34)}<p>暂无留言</p></div>`
      }
    } catch(err) {
      if(err.name==='AbortError')return
      if(page===1) box.replaceChildren()
      box.querySelector('.more')?.remove()
      box.insertAdjacentHTML('beforeend',`<p class="state">暂时无法读取留言，请稍后刷新。${inPreview?'':`<a href="${web}" target="_blank" rel="noreferrer">去 GitHub 看看 ↗</a>`}</p>`)
    }
  }
  await append(1)
}

export function guestbook(main,work,get,toast) {
  main.innerHTML=`<section class="hero secondary"><h1 class="page-title">留言簿</h1></section>
    <div class="guestbook"><form id="message" class="stationery">
      <h2>${icon('edit',22)} 写留言</h2>
      ${work?`<div class="write-for">关于《${esc(work.title)}》 <button type="button" aria-label="移除关联作品">${icon('close',15)}</button></div>`:''}
      <label>署名<input required name="name" autocomplete="nickname" placeholder="昵称" maxlength="20"></label>
      <label>留言<textarea required rows="5" name="body" placeholder="写下留言…" maxlength="500"></textarea></label>
      <small>${inPreview?'仅本地可见':'留言对所有人可见。下一步需登录 GitHub 确认发布，公开显示你的 GitHub 用户名。'}</small>
      <button class="primary">${icon('mail',18)} ${inPreview?'保存预览留言':'去 GitHub 确认发布 ↗'}</button>
    </form>
    <section><div class="board"><h2>${inPreview?'预览留言':'大家的留言'}</h2><button class="text-link">${icon('refresh',17)} 刷新</button></div>
      <div id="messages" aria-live="polite"></div>
    </section></div>`
  const form=main.querySelector('form')
  form.querySelector('.write-for button')?.addEventListener('click',()=>{
    work=null
    form.querySelector('.write-for').remove()
    history.replaceState(null,'','#guestbook')
  })
  main.querySelector('.board button').onclick=()=>loadMessages(get)
  main.querySelector('#messages').onclick=async event=>{
    const id=event.target.closest('[data-remove]')?.dataset.remove
    if(!inPreview || !id || !confirm('删除这条本地预览留言？'))return
    try {
      await changePreview(null,id)
      loadMessages(get)
    } catch {toast('删除未成功，请刷新后再试。')}
  }
  form.onsubmit=async event=>{
    event.preventDefault()
    const name=form.elements.name.value.trim(),body=form.elements.body.value.trim()
    if(!body||!name){toast('请填好署名和留言。');return}
    if(!inPreview) {
      const title=tag+name+(work?` · ${work.title} [${work.id}]`:'')
      const params=new URLSearchParams({title,body:body+'\n\n—— '+name})
      window.open(web+'/new?'+params,'_blank','noopener,noreferrer')
      return
    }
    const submit=form.querySelector('.primary')
    submit.disabled=true
    try {
      await changePreview({name,body,workId:work?.id||''})
      form.reset()
      toast('已保存到本地留言簿')
      loadMessages(get)
    } catch {toast('保存失败，请检查本地预览服务。')}
    finally {submit.disabled=false}
  }
  loadMessages(get)
}
