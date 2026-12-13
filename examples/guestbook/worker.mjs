// Set the public guestbook URL and the site owner's display name before deploying.
const landing='https://your-login.github.io/collection/#guestbook'
const ownerName='Demo'
const site=new URL(landing).origin
const normalizeName=value=>value.normalize('NFKC').replace(/[\s\p{Cf}]/gu,'').toLowerCase()
const columns='id, name, body, work_id AS workId, created_at AS createdAt'
const headers={
  'Access-Control-Allow-Origin':site,
  'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers':'Content-Type',
  'Access-Control-Max-Age':'3600',
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Vary':'Origin',
}
const json=(data,status=200)=>Response.json(data,{status,headers})
const error=(code,status)=>json({error:code},status)
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('')
const text=v=>typeof v==='string'?v.normalize('NFC').trim():''
const unsafe=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/

async function handle(request,db) {
  const {pathname,searchParams}=new URL(request.url)
  const {method}=request
  if(pathname==='/' && method==='GET')return Response.redirect(landing,302)
  const removal=pathname.match(/^\/messages\/([1-9]\d{0,13})\/remove$/)
  if(pathname!=='/messages'&&!removal)return error('not_found',404)
  if(method==='OPTIONS')return new Response(null,{status:204,headers})
  if(method==='GET'&&!removal){
    const before=searchParams.get('before')||'9007199254740991'
    if(!/^[1-9]\d{0,15}$/.test(before)||!Number.isSafeInteger(Number(before)))return error('cursor',400)
    const {results}=await db.prepare('SELECT '+columns+' FROM messages WHERE id < ? ORDER BY id DESC LIMIT 31').bind(Number(before)).all()
    return json({rows:results.slice(0,30),next:results.length>30?results[29].id:null})
  }
  if(method!=='POST')return error('method',405)
  if(request.headers.get('origin')!==site)return error('origin',403)
  if(!/^(text\/plain|application\/json)(;|$)/i.test(request.headers.get('content-type')||''))return error('type',415)
  if(Number(request.headers.get('content-length'))>8192)return error('too_long',413)
  let data
  try {
    const raw=await request.text()
    if(raw.length>8192)return error('too_long',413)
    data=JSON.parse(raw)
  }catch{return error('invalid',400)}
  if(!data||typeof data.deleteKey!=='string'||!/^[a-f0-9]{64}$/.test(data.deleteKey))return error('key',400)
  const hash=await digest(data.deleteKey)
  if(removal){
    const row=await db.prepare('DELETE FROM messages WHERE id=? AND delete_hash=? RETURNING id').bind(Number(removal[1]),hash).first()
    return row?json({ok:true}):error('forbidden',403)
  }
  const name=text(data.name),body=text(data.body),workId=text(data.workId)
  if(data.trap||!name||[...name].length>20||!body||[...body].length>500||unsafe.test(name+body)||/[\r\n\t]/.test(name)
      ||! /^(?:|(?:movie|book|music|game)-\d{1,14})$/.test(workId))return error('invalid',400)
  if(normalizeName(name)===normalizeName(ownerName))return error('reserved_name',403)
  const now=Date.now(),since=ms=>new Date(now-ms).toISOString()
  // Each visitor can append, never edit anyone else's message or assign a host badge.
  const added=await db.prepare(`INSERT INTO messages(name,body,work_id,created_at,delete_hash)
      SELECT ?,?,?,?,?
      WHERE (SELECT count(*) FROM messages WHERE created_at>=?)<24
      AND NOT EXISTS(SELECT 1 FROM messages WHERE created_at>=? AND name=?)
      AND NOT EXISTS(SELECT 1 FROM messages WHERE created_at>=? AND body=? AND work_id=?)
      RETURNING ${columns}`)
    .bind(name,body,workId,since(0),hash,since(60000),since(10000),name,since(300000),body,workId).first()
  if(added)return json(added,201)
  const dupe=await db.prepare('SELECT id FROM messages WHERE created_at>=? AND body=? AND work_id=?').bind(since(300000),body,workId).first()
  return dupe?error('duplicate',409):error('slow_down',429)
}

export default {
  async fetch(request,env){
    try{return await handle(request,env.DB)}
    catch{return error('unavailable',503)}
  }
}
