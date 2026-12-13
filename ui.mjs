const symbols = {
  search: '<circle cx="10.5" cy="10.5" r="7.4"/><path d="m16 16 5.3 5.3"/>',
  all: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  movie: '<path d="M3 9h18v10q0 2-2 2H5q-2 0-2-2zM3 9l-1-4 18-3 1 4zM6 5l3 3m3-4 3 3"/>',
  book: '<path d="M12 6Q7 3 2 5v15q6-2 10 1 4-3 10-1V5Q17 3 12 6v15"/>',
  music: '<path d="M8 17V5l12-2v13M8 9l12-2"/><ellipse cx="5" cy="17.8" rx="3" ry="2.6"/><ellipse cx="17" cy="15.8" rx="3" ry="2.6"/>',
  game: '<path d="M8 6c-4-1-5 2-6 7s0 9 4 5l2-2h8l2 2c4 4 5 0 4-5S20 5 16 6q-4 1-8 0ZM6 11.5h4m-2-2v4m8-1h.1m2-2h.1"/>',
  shuffle: '<path d="M3 6h2.4c5.5 0 7.7 12 13 12H21m-3-3 3 3-3 3M3 18h2.4c2 0 3.3-1.7 4.5-3.3M14 9c1.2-1.6 2.6-3 4.4-3H21m-3-3 3 3-3 3"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M7 3v4m10-4v4M3 10h18M7 14h1m3 0h1m3 0h1m-9 3h1m3 0h1"/>',
  list: '<path d="M8 5h13M8 12h13M8 19h13M3 5h.3M3 12h.3M3 19h.3" stroke-width="2"/>',
  star: '<path fill="currentColor" stroke-width="1.4" d="m12 2 3 6.5 7 1-5 5 1.2 7.1-6.2-3.4-6.2 3.4L7 14.5l-5-5 7-1Z"/>',
  mail: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="m3 6 9 7 9-7M3 18l6-6m6 0 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  next: '<path d="M3 12h18m-7-7 7 7-7 7"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  arrow: '<path d="M5 19 19 5M7 5h12v12"/>',
  link: '<path d="m10 14 4-4m-5 1 5-6a4 4 0 0 1 6 6l-3 3m-2-1-5 6a4 4 0 0 1-6-6l3-3"/>',
  feather: '<path d="M3 22 17 8M6 19 7 9l6-6a5.67 5.67 0 1 1 8 8l-3 3h-5l2 2-3 3Z"/>',
  refresh: '<path d="M20 10a8 8 0 1 0-2 8M20 4v6h-6"/>',
  edit: '<path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4"/>'
}
export const icon = (name, size = 20) => `<svg width="${size}" height="${size}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${symbols[name]}</svg>`
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]))
export const kinds = { all:'全部',movie:'电影', book:'书籍', music:'音乐', game:'游戏' }
export const months = 'January February March April May June July August September October November December'.split(' ')
export const monthTitle = key => `${key.slice(0,4)} 年 ${Number(key.slice(-2))} 月`
export const monthOf = work => work.date.slice(0,7)
export const offline = location.protocol==='file:'
export const inPreview = offline || ['127.0.0.1','localhost','[::1]'].includes(location.hostname)
export const thumb = w => `<img class="thumb" loading="lazy" src="${w.local || './assets/covers/'+w.id+'.webp'}" alt="">`
export const art = w => `<span class="art ${w.kind}" aria-hidden="true"><span class="object">
  ${w.kind === 'music' ? '<span class="vinyl"></span>' : ''}
  <span class="sleeve"><span class="fallback">${icon(w.kind,30)}${esc(w.title)}</span>${thumb(w)}</span>
  </span></span>`
export const stars = rating => rating ? `<span class="stars" aria-label="个人评分 ${rating} 星">${[1,2,3,4,5].map(i => `<i class="${i>rating?'blank':''}">${icon('star',15)}</i>`).join('')}</span>` : '<span class="muted">未评分</span>'
