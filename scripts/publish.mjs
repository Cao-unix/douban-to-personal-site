import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import site from '../site.config.mjs'

const project=fileURLToPath(new URL('../', import.meta.url))

function run(bin,args,cwd,extra={}) {
  const result=spawnSync(bin,args,{
    cwd, windowsHide:true, encoding:'utf8', timeout:180000,
    env:{...process.env,GIT_TERMINAL_PROMPT:'0',GH_PROMPT_DISABLED:'1',...extra},
    stdio:['ignore','pipe','pipe'],
  })
  if(result.error?.code==='ENOENT') throw Error('请先安装 '+bin+'，然后重新打开管理页。')
  if(result.status!==0) throw Error(result.error?.message || result.stderr.trim() || bin+' 执行失败。')
  return result.stdout.trim()
}

export function checkTarget(settings,login,repository) {
  const target=settings.repo.toLowerCase()
  if(settings.demo || !/^[\w-]+\/[\w.-]+$/.test(target) || target.endsWith('/douban-to-personal-site'))
    throw Error('请在 site.config.mjs 设置独立的网站仓库。')
  if(target.split('/')[0]!==login.toLowerCase() || repository.full_name.toLowerCase()!==target)
    throw Error('请核对 gh 当前登录账号和网站仓库的所有者。')
  if(repository.private || repository.fork || repository.archived || repository.default_branch!=='main')
    throw Error('请使用公开、非分叉、默认分支为 main 的独立网站仓库。')
}

export function publish() {
  const {repo,demo}=site
  if(demo || !/^[\w-]+\/[\w.-]+$/.test(repo) || /^\.+$/.test(repo.split('/')[1]))throw Error('请先运行 npm run setup。')
  const temp=mkdtempSync(join(tmpdir(),'douban-pages-'))
  try {
    const api=(path,...args)=>JSON.parse(run('gh',['api',path,...args],temp))
    const git=(...args)=>run('git',['-c','core.sshCommand=ssh -o BatchMode=yes -o ConnectTimeout=20','-c','core.autocrlf=false','-c','credential.helper=','-c','credential.helper=!gh auth git-credential',...args],temp)
    console.log('检查网站仓库 '+repo)
    const user=api('user')
    const endpoint='repos/'+repo
    const remote=api(endpoint)
    checkTarget(site,user.login,remote)
    if(remote.has_pages){
      const {source,build_type}=api(endpoint+'/pages')
      if(source?.branch!=='main'||source?.path!=='/'||build_type==='workflow')throw Error('该仓库已有其他 Pages 来源，已停止。')
    }
    console.log(run(process.execPath,['scripts/build.mjs','--public-only'],project,{DOUBAN_SITE_OUTPUT:temp}))
    git('init','-q','--initial-branch=main')
    let protocol='https'
    try{protocol=run('gh',['config','get','git_protocol','--host','github.com'],temp)}catch{ /* gh defaults to HTTPS */ }
    const origin=protocol==='ssh'?'git@github.com:':'https://github.com/'
    git('remote','add','origin',origin+repo+'.git')
    const branches=git('ls-remote','--heads','origin')
    if(branches){
      if(!branches.includes('refs/heads/main'))throw Error('目标仓库不是空仓库，且没有 main 分支。')
      git('fetch','-q','--filter=blob:limit=1024','--depth=1','origin','main')
      let marker=''
      try{marker=git('show','FETCH_HEAD:.douban-site')}catch{}
      if(marker!=='douban-to-personal-site/v1')throw Error('目标仓库已有其他内容。请创建独立空仓库，以免覆盖现有项目。')
      // Attach the previous deployment as the parent without checking out untrusted files.
      git('update-ref','refs/heads/main','FETCH_HEAD')
      git('read-tree','HEAD')
    }
    git('add','-f','-A','--','.')
    if(git('diff','--cached','--name-only')){
      console.log('正在上传静态网站…')
      git('-c','user.name='+user.login,'-c','user.email='+user.id+'+'+user.login+'@users.noreply.github.com',
        'commit','-q','-m','Update public collection')
      // A concurrent push will cause a non-fast-forward error, never a force push.
      git('push','origin','HEAD:refs/heads/main')
      console.log('已上传 '+git('rev-parse','--short','HEAD'))
    }else console.log('线上文件已是最新。')
    if(!remote.has_pages){
      api(endpoint+'/pages','--method','POST','-f','source[branch]=main','-f','source[path]=/')
    }
    if(!site.guestbook?.endpoint && !remote.has_issues)console.log('如需接收访客留言，请配置 guestbook.endpoint 或在仓库中启用 Issues。')
    const [owner,projectName]=repo.split('/')
    console.log('https://'+owner.toLowerCase()+'.github.io/'+(projectName.toLowerCase()===owner.toLowerCase()+'.github.io'?'':projectName+'/'))
  }finally{
    rmSync(temp,{recursive:true,force:true,maxRetries:3})
  }
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  try{publish()}catch(err){console.error(err.message);process.exitCode=1}
}
