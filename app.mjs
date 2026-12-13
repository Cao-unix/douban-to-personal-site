import { icon, esc, kinds, months, monthTitle, monthOf, art, thumb, stars } from './ui.mjs'
import { guestbook, loadMessages } from './guestbook.mjs'
import { startAmbient, stopAmbient } from './ambient.mjs'

const $ = s => document.querySelector(s)
const siteName=document.title
const motto=$('#motto').content.textContent.trim()
const main = $('#main'), panel = $('#panel')
const state = { page: 'timeline', kind: 'all', month: '', view: 'grid', batch: 4 }
let works = [], byId = new Map(), activeWork, group, toastTimer
const get = id => byId.get(id)
const workLink = id => location.href.split('#')[0] + '#work/' + id
const starsOnly = () => state.page === 'stars'
const subset = () => works.filter(w => (!starsOnly() || w.rating===5) && (state.kind==='all' || w.kind===state.kind))
const current = () => subset().filter(w => !state.month || monthOf(w) === state.month)
const smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'

function toast(message) {
  $('#toast').textContent = message
  $('#toast').classList.add('show')
  clearTimeout(toastTimer)
  toastTimer=setTimeout(() => $('#toast').classList.remove('show'),2600)
}
function showDialog(kind, html) {
  panel.className = kind
  panel.innerHTML = `<button class="x icon-btn" data-do="close" aria-label="关闭">${icon('close')}</button>${html}`
  if(!panel.open) panel.showModal()
  panel.scrollTop = 0
}
function resetFilters() {
  Object.assign(state,{kind:'all', month:'', batch:4})
}
function dateHeader(first) {
  if(starsOnly()) {
    return `<section class="hero secondary">
      <h1 class="page-title">五星推荐</h1>
      <button class="date-pick" data-do="month" aria-haspopup="dialog">${icon('calendar',18)}${state.month?monthTitle(state.month):'全部月份'}${icon('down',15)}</button>
    </section>`
  }
  const keys=[...new Set(subset().map(monthOf))]
  const year=first.slice(0,4), at=keys.indexOf(first)
  const direction = (key,iconName,label) => `<button class="direction icon-btn" data-jump="${key||''}" aria-label="${label}" title="${key?monthTitle(key):label}" ${key?'':'disabled'}>${icon(iconName,18)}</button>`
  return `<section class="hero">
    ${motto?`<p class="motto" dir="auto">${esc(motto)}</p>`:''}
    <div class="date-row">
      <h1><button class="date-pick" data-do="month" aria-label="选择月份，当前 ${monthTitle(first)}" title="选择年月" aria-haspopup="dialog">
        ${year}<span>.</span>${first.slice(-2)}${icon('down',21)}</button></h1>
      <div class="stepper">${direction(keys[at+1],'left','上个月')}${direction(keys[at-1],'right','下个月')}</div>
    </div>
    <div class="month-track" role="group" aria-label="${year} 年">
      ${months.map((_,i)=>{
        const n=String(i+1).padStart(2,'0'), key=year+'-'+n
        const selected=key===first
        return `<button data-jump="${key}" aria-label="${monthTitle(key)}" ${selected?'aria-current="date"':''} ${keys.includes(key)?'':'disabled'}><i></i>${n}</button>`
      }).join('')}
    </div>
  </section>`
}
function tabBar() {
  const tab = ([key,name]) => `<button data-kind="${key}" aria-pressed="${key===state.kind}">${icon(key)}${name}</button>`
  return `<div class="filters">
      <div class="kinds" role="group" aria-label="按类别筛选">${Object.entries(kinds).map(tab).join('')}</div>
      <div class="arrange">
        ${state.month?`<button class="clear" data-do="reset-month" title="显示全部月份">${state.month.replace('-','.')} ${icon('close',14)}</button>`:''}
        <div class="views" role="group" aria-label="显示方式">
        ${['grid','list'].map((v,i)=>`<button data-view="${v}" aria-label="${i?'列表视图':'封面视图'}" aria-pressed="${state.view===v}">${icon(i?'list':'all',19)}</button>`).join('')}
        </div>
      </div>
    </div>`
}
function card(w) {
  const date=(starsOnly() && !state.month?w.date:w.date.slice(5)).replaceAll('-','.')
  return `<button class="work" data-id="${w.id}">
    ${art(w)}
    <span class="work-info">
      <span class="meta">${icon(w.kind,15)}${kinds[w.kind]}<span class="dot">·</span><time datetime="${w.date}">${date}</time></span>
      <strong>${esc(w.title)}</strong>
      <span class="creator">${esc(w.creator || w.originalTitle || w.year)}</span>
      ${stars(w.rating)}
    </span>
    <span class="trail">${icon('right',16)}</span>
  </button>`
}
function monthSection([key,items],index) {
  const label=key.replace('-','.')
  return `<section class="period" aria-label="${label}">
    ${index>0?`<div class="period-title"><h2>${label}</h2><span></span></div>`:''}
    <div class="works ${state.view}">${items.map(card).join('')}</div>
  </section>`
}
function archive() {
  const items = current()
  if(!items.length) {
    main.innerHTML=tabBar()+'<p class="state">暂无作品</p>'
    return
  }
  const groups = Object.entries(Object.groupBy(items,monthOf))
  let markup=dateHeader(groups[0][0])+tabBar()
  const annual = starsOnly() && !state.month
  if(annual) {
    const years = Object.entries(Object.groupBy(items.slice(0,state.batch*4),w=>w.date.slice(0,4))).reverse()
    markup+=years.map(([year,entries])=>`<section class="period">
      <div class="period-title"><h2>${year}</h2><span></span></div>
      <div class="works ${state.view}">${entries.map(card).join('')}</div></section>`).join('')
  } else markup+=groups.slice(0,state.batch).map(monthSection).join('')
  if(annual?items.length>state.batch*4:groups.length>state.batch) markup+=`<button class="more" data-do="more">${annual?'更多作品':'更早的月份'} ${icon('down',17)}</button>`
  main.innerHTML=markup
}
function chooseMonth() {
  const grouped = Object.groupBy(subset(),monthOf)
  const years = [...new Set(Object.keys(grouped).map(m=>m.slice(0,4)))]
  showDialog('picker',`<h2 id="panel-title">选择月份</h2>
    <button class="alltime" data-month="" aria-pressed="${!state.month}">全部月份</button>
    ${years.map(y=>`<section><h3>${y} 年</h3><div>${months.map((_,i)=>{
      const m= y+'-'+('0'+(i+1)).slice(-2)
      return `<button data-month="${m}" aria-pressed="${m===state.month}" ${grouped[m]?'':'disabled'}>${i+1} 月</button>`
    }).join('')}</div></section>`).join('')}`)
}

function detail(w, list) {
  group = list?.some(item=>item.id===w.id) ? list : works
  activeWork = w
  if(location.hash.startsWith('#work/')) history.replaceState(null,'','#work/'+w.id)
  const idx=group.indexOf(w)
  showDialog('detail',`<div class="detail-wrap">
    <div class="display">${art(w)}</div>
    <div class="detail-content">
      <div class="meta">${icon(w.kind,17)}${kinds[w.kind]} <span>·</span> ${w.date.replaceAll('-','.')}</div>
      <h2 id="panel-title">${esc(w.title)}</h2>
      ${w.originalTitle && w.originalTitle!==w.title?`<div class="original">${esc(w.originalTitle)}</div>`:''}
      <div class="credit">${[w.creator,w.year].filter(Boolean).map(esc).join('　·　')}</div>
      ${stars(w.rating)}
      <div class="detail-links">
        <a class="text-link" href="${esc(w.url)}" target="_blank" rel="noopener noreferrer">豆瓣条目 ${icon('arrow',15)}</a>
        <button class="text-link" data-do="copy">${icon('link',15)}复制链接</button>
        <a class="text-link" href="#guestbook/${w.id}">${icon('edit',15)}留言</a>
      </div>
    </div></div>
    <div class="detail-controls">
      <button data-do="back" ${idx===0?'disabled':''}>${icon('left',16)} 上一件</button>
      <button data-do="random">${icon('shuffle',18)} 随机</button>
      <button data-do="next" ${idx===group.length-1?'disabled':''}>下一件 ${icon('right',16)}</button>
    </div>`)
}
function step(by) {
  const target=group[group.indexOf(activeWork)+by]
  if(target) detail(target,group)
}
function random() {
  const items=works.filter(w=>w!==activeWork)
  detail(items[Math.floor(Math.random()*items.length)] || works[0],works)
}
function search() {
  showDialog('find',`<h2 id="panel-title">搜索作品</h2>
    <label class="field">${icon('search')}<input id="keyword" type="search" placeholder="作品名、创作者或日期…" autocomplete="off" aria-label="输入关键词" maxlength="100"></label>
    <div id="results"></div>`)
  const input=$('#keyword')
  function results() {
    const term=input.value.toLocaleLowerCase().trim()
    const items=term?works.filter(w=>[w.title,w.creator,w.originalTitle,w.date].join(' ').toLocaleLowerCase().includes(term)):works.slice(0,6)
    group=items
    $('#results').innerHTML=`<p role="status">${term ? items.length ? '找到 '+items.length+' 件作品':'没找到相符的作品，换个词试试。' : '最近的标记'}</p>`+
      items.map(w=>`<button data-id="${w.id}">${thumb(w)}<span><b>${esc(w.title)}</b><small>${esc(w.creator||kinds[w.kind])} · ${w.date}</small></span>${icon('right',17)}</button>`).join('')
  }
  input.addEventListener('input',results)
  input.addEventListener('keydown', e=>{
    if(e.key==='Enter' && !e.isComposing && e.keyCode!==229) $('#results button')?.click()
  })
  results()
  input.focus()
}
function about() {
  showDialog('about',`<h2 id="panel-title">收录信息</h2>
    <p>星级来自 <a class="text-link" href="${esc($('footer a').href)}" target="_blank" rel="noreferrer">${esc(siteName)} 的豆瓣 ↗</a>，按标记日期排列。</p>
    <p>${Object.entries(kinds).slice(1).map(([key,label])=>label+' '+works.filter(w=>w.kind===key).length).join(' · ')}</p>
    ${document.documentElement.dataset.scene==='camp'?'<p>壁纸来自 <a href="https://steamcommunity.com/sharedfiles/filedetails/?id=2984500160" target="_blank" rel="noopener noreferrer">Outer Wilds ↗</a></p>':''}`)
}

function route() {
  if(panel.open) panel.close()
  let [page, arg] = location.hash.slice(1).split('/')
  const item=page==='work'?get(arg):null
  if(!['stars','guestbook'].includes(page)) page='timeline'
  state.page=page
  resetFilters()
  document.body.dataset.page = page
  document.querySelectorAll('nav a').forEach(a=>{
    if(a.hash==='#'+page) a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  })
  document.title=page==='timeline'?siteName:$('nav [aria-current]').textContent+' · '+siteName
  if(page==='guestbook') guestbook(main, get(arg), get, toast)
  else archive()
  if(location.hash==='#main') main.focus()
  else window.scrollTo(0,0)
  if(item) detail(item,works)
}
function setMonth(value) {
  state.month=value
  state.batch=4
  panel.close()
  archive()
  window.scrollTo({top:0,behavior:smooth})
}
async function copy() {
  const url=workLink(activeWork.id)
  try{
    await navigator.clipboard.writeText(url)
    const btn=panel.querySelector('[data-do="copy"]')
    btn.textContent='已复制'
    setTimeout(()=>btn.innerHTML=icon('link',15)+'复制链接',2000)
  } catch { window.prompt('复制这件作品的链接',url) }
}
function onClick(e) {
  const link=e.target.closest('a')
  if(link && link.hash===location.hash && link.origin===location.origin && link.pathname===location.pathname && !e.ctrlKey && !e.metaKey) {
    e.preventDefault()
    route()
    return
  }
  const btn=e.target.closest('button')
  if(!btn || btn.disabled) return
  const data=btn.dataset
  if(data.id) {
    const work=get(data.id)
    if(work) detail(work,panel.open && panel.className==='find'?group:main.querySelector('.works')?current():works)
  } else if(data.kind) {
    state.kind=data.kind
    state.batch=4
    if(!current().length) {
      toast('这个月没有'+kinds[state.kind]+'标记，已显示全部月份')
      state.month=''
    }
    archive()
  } else if(data.jump) setMonth(data.jump===state.month?'':data.jump)
  else if('month' in data) setMonth(data.month)
  else if(data.view) {state.view=data.view; archive()}
  else {
    switch(data.do) {
      case 'about': about(); break
      case 'top': window.scrollTo({top:0,behavior:smooth}); break
      case 'close': panel.close(); break
      case 'month': chooseMonth(); break
      case 'more': state.batch+=4; archive(); break
      case 'back': step(-1); break
      case 'next': step(1); break
      case 'random': random(); break
      case 'copy': copy(); break
      case 'reset-month': setMonth(''); break
    }
  }
}
function sound(enabled) {
  $('#listen').setAttribute('aria-pressed',enabled)
  $('#listen').title=enabled?'暂停环境音':'播放环境音'
  $('#listen').setAttribute('aria-label',$('#listen').title)
  if(enabled) startAmbient().catch(()=>{sound(false);toast('环境音未能启动，请再试一次。')})
  else stopAmbient()
}
function wallpaper() {
  if(document.documentElement.dataset.scene!=='camp') return
  const stage=$('.universe')
  if(matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const rand=(a,b)=>a+(b-a)*Math.random()
  for (const [target,amount] of [['.embers',28],['.fireflies',20]]) {
    const area=$(target)
    for(let i=0;i<amount;i++){
      const spark=document.createElement('i')
      const fire=target==='.embers'
      const dur=fire?rand(1.7,4.2):rand(6,14)
      const drift=fire?rand(-75,-9):rand(-58,70)
      const rise=fire?rand(-140,-22):rand(-39,17)
      const x=fire?rand(-1.6,1.2):rand(0,100)
      const y=fire?0:rand(0,100)
      spark.style.cssText=`left:${x}%;top:${y}%;--size:${rand(.9,2.7)}px;--dx:${drift}px;--dy:${rise}px;animation-duration:${dur}s;animation-delay:${-dur*Math.random()}s`
      area.append(spark)
    }
  }
  const watch=new IntersectionObserver(([view])=>stage.classList.toggle('paused',!view.isIntersecting))
  watch.observe(stage)
}
function decorate() {
  wallpaper()
  document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon,21))
  const sky=$('.sky'),glints=$('.sparkles')
  const layers=Array.from({length:3},()=>[])
  for(let i=0;i<480;i++) {
    const x=Math.random()*100, y=Math.random()*100
    const hue=205+Math.random()*25
    const opacity=.18+Math.random()*.52
    layers[i%3].push(`${x}vw ${y}vh hsl(${hue} 92% 82% / ${opacity})`)
  }
  layers.forEach(dots=>{
    const layer=document.createElement('i')
    layer.style.boxShadow=dots.join(',')
    sky.append(layer)
  })
  for(let i=0;i<25;i++) {
    const s=document.createElement('i')
    s.style.cssText=`left:${Math.random()*98}%;top:${Math.random()*96}%;animation-delay:-${Math.random()*11}s;--d:${5+6*Math.random()}s`
    glints.append(s)
  }
}
async function init() {
  decorate()
  const snapshot=$('#snapshot')
  works=snapshot ? JSON.parse(snapshot.textContent) : await fetch('./data/works.json').then(r=>r.json())
  works.sort((a,b)=>b.date.localeCompare(a.date))
  byId=new Map(works.map(w=>[w.id,w]))
  if(!works.length) {
    main.innerHTML='<p class="state">暂无作品。请在本地管理页点击“更新豆瓣”。</p>'
    return
  }
  document.addEventListener('error',e=>{
    if(e.target.matches?.('.thumb')) e.target.classList.add('failed')
  },true)
  $('#search').onclick=search
  $('#wander').onclick=random
  $('#listen').onclick=()=>sound($('#listen').getAttribute('aria-pressed')!=='true')
  panel.addEventListener('click', e=>{
    if(e.target!==panel) return
    const r=panel.getBoundingClientRect()
    if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) panel.close()
  })
  panel.addEventListener('close',()=>{
    if(!panel.open && location.hash.startsWith('#work/')) history.replaceState(null,'','#timeline')
  })
  document.addEventListener('click',onClick)
  window.addEventListener('keydown',e=>{
    if(e.altKey || e.ctrlKey || e.metaKey || ['INPUT','TEXTAREA'].includes(e.target.tagName)) return
    if(e.key==='/' && !panel.open){e.preventDefault(); search()}
    if(panel.open && panel.className==='detail') {
      if(e.key==='ArrowLeft') step(-1)
      if(e.key==='ArrowRight') step(1)
    }
  })
  window.addEventListener('hashchange',route)
  window.addEventListener('pagehide',()=>sound(false))
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden && state.page==='guestbook') loadMessages(get)
  })
  route()
}
init().catch(err=>{
  console.error(err)
  main.innerHTML='<p class="state">无法加载作品。<button onclick="location.reload()">重新加载</button>。</p>'
})
