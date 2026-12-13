import test from 'node:test'
import assert from 'node:assert/strict'
import { checkTarget } from './publish.mjs'
import { renderHTML } from './template.mjs'
import { tmpdir } from 'node:os'

test('发布前核对仓库名称、账号、默认分支和公开状态',()=>{
  const site = {repo:'Example/pages'}
  const remote = {full_name:'Example/pages',default_branch:'main'}
  checkTarget(site,'example',remote)
  for (const change of [{private:true},{fork:true},{archived:true},{default_branch:'dev'},{full_name:'Example/other'}]){
    assert.throws(()=>checkTarget(site,'Example',{...remote,...change}))
  }
  assert.throws(()=>checkTarget(site,'other',remote))
  assert.throws(()=>checkTarget({...site,demo:true},'Example',remote))
  assert.throws(()=>checkTarget({repo:'Example/douban-to-personal-site'},'Example',{...remote,full_name:'Example/douban-to-personal-site'}))
})

test('只写入展示配置，并转义标题和句子',()=>{
  const html=renderHTML('<h1>{{name}}</h1><template>{{quote}}</template>',tmpdir(),
    {name:'<B>',quote:'</template> & "test"',secret:'private'})
  assert.equal(html,'<h1>&lt;B&gt;</h1><template>&lt;/template&gt; &amp; &quot;test&quot;</template>')
})

test('首页和页脚的句子分别设置，旧配置不显示页脚句子',()=>{
  const template='<template>{{quote}}</template><p>{{footerQuote}}</p>'
  const settings={quote:'At the top'}
  assert.equal(renderHTML(template,tmpdir(),settings),'<template>At the top</template><p></p>')
  assert.equal(renderHTML(template,tmpdir(),{...settings,footerQuote:'A & B'}),'<template>At the top</template><p>A &amp; B</p>')
})

test('站主留言只显示在留言簿，转义后可以还原，且只包含公开字段',()=>{
  const template='<header>{{quote}}</header><template id="guestbook-settings">{{guestbook}}</template><footer>{{footerQuote}}</footer>'
  const name='Demo & "Guest"'
  const endpoint='https://example.org/messages'
  const posts=[
    {date:'2026-01-01',body:'</template><script>1</script> & "test"'},
    {date:'2026-01-02',body:"It's a test\n{{quote}} &amp;"}
  ]
  const html=renderHTML(template,tmpdir(),{name,guestbook:{endpoint,token:'private',
    posts:posts.map(post=>({...post,name:'other',deleteKey:'private'}))}})
  const match=html.match(/^<header><\/header><template id="guestbook-settings">([^<>]+)<\/template><footer><\/footer>$/)
  assert.ok(match)
  assert.doesNotMatch(match[1],/["']/)
  const entities={amp:'&',lt:'<',gt:'>',quot:'"', '#39':"'"}
  const json=match[1].replace(/&(amp|lt|gt|quot|#39);/g,(_,key)=>entities[key])
  assert.deepEqual(JSON.parse(json),{endpoint,posts:posts.map(post=>({name,...post}))})
})

test('旧站点不继承其他站点的留言或接口，可单独设置留言接口',()=>{
  const endpoint='https://example.org/messages'
  const render=settings=>JSON.parse(renderHTML('{{guestbook}}',tmpdir(),settings).replaceAll('&quot;','"'))
  assert.deepEqual(render({guestbook:{endpoint}}),{endpoint,posts:[]})
  assert.deepEqual(render({name:'Demo'}),{endpoint:'',posts:[]})
})

test('留言接口拒绝无效地址、非 HTTPS、凭据、查询参数和片段',()=>{
  for(const endpoint of ['/messages','http://example.org/messages','https://demo@example.org/messages',
    'https://:demo@example.org/messages','https://example.org/messages?key=demo','https://example.org/messages#test']){
    assert.throws(()=>renderHTML('{{guestbook}}',tmpdir(),{guestbook:{endpoint}}),/URL|HTTPS/)
  }
})
