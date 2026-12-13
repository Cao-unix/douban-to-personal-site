import { existsSync } from 'node:fs'
import { join } from 'node:path'
import site from '../site.config.mjs'

const layers=['planet','stars','aurora','forest','fire'].map(layer=>'assets/wall/'+layer+'.webp')
export function backdrop(root) {
  if(existsSync(join(root,'assets/background.webp'))) return {scene:'custom',files:['assets/background.webp']}
  if(layers.every(file=>existsSync(join(root,file)))) return {scene:'camp',files:layers}
  return {scene:'space',files:['assets/space.webp']}
}

function escape(value) {
  return String(value).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
}
export function renderHTML(text,root,settings=site) {
  const {name,quote='',footerQuote='',douban,repo}=settings
  const {scene,files}=backdrop(root)
  const vars={name,quote,footerQuote,douban,repo,scene,backdrop:files[0]}
  return text.replace(/\{\{(\w+)\}\}/g,(_,key)=>escape(vars[key]))
}
