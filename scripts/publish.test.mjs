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
