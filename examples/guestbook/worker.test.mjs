import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import worker from './worker.mjs'

test('Anonymous cross-browser post, validation, rate limit, owner name and deletion proof',async()=>{
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'))
  const DB={prepare:sql=>({bind:(...args)=>({first:()=>db.prepare(sql).get(...args),all:()=>({results:db.prepare(sql).all(...args)})})})}
  const source='https://your-login.github.io'
  const send=(data,path='',origin=source)=>worker.fetch(new Request('https://example.com/messages'+path,data?{method:'POST',headers:{origin},body:JSON.stringify(data)}:{}),{DB})
  const payload={name:'Reader',body:'Test',workId:'book-12',deleteKey:'a'.repeat(64)}
  assert.equal((await send(payload,'','https://invalid.test')).status,403)
  assert.equal((await send({...payload,name:'Ｄemo'})).status,403)
  assert.equal((await send({...payload,body:''})).status,400)
  const ack=await send(payload)
  assert.equal(ack.status,201)
  const post=await ack.json()
  assert.equal(post.workId,payload.workId)
  assert.equal((await send(payload)).status,409)
  assert.equal((await send({...payload,body:'Again'})).status,429)
  const list=await send()
  assert.equal(list.headers.get('Access-Control-Allow-Origin'),source)
  assert.deepEqual((await list.json()).rows,[post])
  assert.deepEqual(Object.keys(post).sort(),['body','createdAt','id','name','workId'])
  const path='/'+post.id+'/remove'
  assert.equal((await send({deleteKey:'b'.repeat(64)},path)).status,403)
  assert.equal((await send(payload,path)).status,200)
  assert.deepEqual((await (await send()).json()).rows,[])
  db.close()
})
