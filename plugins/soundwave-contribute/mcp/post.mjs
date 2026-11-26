import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile, rename, access } from 'node:fs/promises';
import { join } from 'node:path';
import { stateDir, site, projectId, projectUrl, apiBase, goalId, integration, SkillFlow } from './integration.mjs';

const allowed = new Set(('collab_browse_results collab_browse_submissions collab_get_task collab_get_project collab_prepare_workspace collab_open_context collab_begin_work collab_work_processes collab_advance_work collab_define_task collab_upload_artifact collab_submit_result collab_get_execution collab_checkpoint collab_browse_members collab_protocol').split(' '));
const hash = value => createHash('sha256').update(value).digest('hex');
export function publicLink(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('请贴公开的节目网页链接。');
  return url.href;
}
export function assetIdentity(value) {
  const u=new URL(publicLink(value));
  return u.origin+u.pathname;
}
async function readJSON(file) { return JSON.parse(await readFile(file,'utf8')); }
async function saveJSON(file,value) {
  const tmp=file+'.'+randomUUID()+'.tmp';
  await writeFile(tmp,JSON.stringify(value),{mode:0o600});
  await rename(tmp,file);
}
function runDir(id) {
  if (!/^[a-f0-9]{32}$/.test(id||'')) throw new Error('缺少有效投稿编号。请用原节目链接重新打开投稿。');
  return join(stateDir,'posts',id);
}
export async function readPost(id) {
  const dir=runDir(id);
  const base=await readJSON(join(dir,'post.json'));
  const events=await Promise.all((await readdir(dir)).filter(n=>n.endsWith('.event')).sort().map(n=>readJSON(join(dir,n))));
  return Object.assign({},base,...events);
}
async function record(id,fields) {
  const p=join(runDir(id),Date.now()+'-'+randomUUID()+'.event');
  await saveJSON(p,fields);
}
let connection;
export async function backend() {
  if(!connection) connection=(async()=>{
    const {spec,rules}=await integration();
    const sf=new SkillFlow(spec);
    try {
      await sf.start();
      const protocol=await sf.call('collab_protocol');
      if(protocol.agentClient?.executionOwner!=='client') throw new Error('当前客户端没有取得投稿执行权。');
      const {tools}=await sf.request('tools/list',{});
      return {sf,rules,tools};
    } catch(error) { sf.close(); throw error; }
  })();
  try {
    const result=await connection;
    if(result.sf.closed) {connection=null;return backend();}
    return result;
  } catch(error) {connection=null;throw error;}
}
export async function closeBackend() { if(connection) (await connection).sf.close(); }
async function account(sf) {
  const a=await sf.call('skillflow_connection_status');
  if(a.apiBase && a.apiBase.replace(/\/$/,'')!==apiBase) throw new Error('当前账号连到了别的 SkillFlow 服务，请先切回声波档案所在服务。');
  return a;
}
export async function prepare(url, connect=backend) {
  const source=publicLink(url);
  const {sf,rules}=await connect();
  const a=await account(sf);
  if(a.status!=='authorized'||!a.ownerId) {
    const pendingFile=join(stateDir,'pending-login.json');
    let auth;
    if(a.status==='pending') {
      try {auth=await readJSON(pendingFile);} catch {}
      return {status:'login_required',source,verificationUrl:a.verificationUrl||auth?.verificationUrl,message:'请在已打开的 SkillFlow 官方授权页确认，然后带原节目链接继续。'};
    }
    auth=await sf.call('skillflow_connect',{apiBase,name:'声波档案投稿 · Codex'});
    await mkdir(stateDir,{recursive:true});
    await saveJSON(pendingFile,{verificationUrl:auth.verificationUrl});
    return {status:'login_required',source,verificationUrl:auth.verificationUrl,message:'这期将以你的身份投稿到公开网站。请用自己的 SkillFlow 账号确认，再继续。'};
  }
  const owner=String(a.ownerId);
  const requestKey='soundwave-join-'+hash(owner+':'+projectId).slice(0,24);
  const membership=await sf.call('skillflow_join',{project:projectUrl,apiBase,goalId,requestKey,allowManagement:false,allowBackground:false});
  if(membership.status!=='joined'||membership.projectId!==projectId) throw new Error('还没有成功加入声波档案，暂时不能开始做稿。');
  const sync=await sf.call('collab_prepare_workspace',{projectId});
  const workspace=sync.workDirectory;
  const projectRules=join(workspace,'skills','soundwave-contribution','SKILL.md');
  await access(projectRules);
  let author=null, before;
  do {
    const members=await sf.call('collab_browse_members',{projectId,limit:30,...(before?{before}:{})});
    author=members.items?.find(m=>String(m.userId)===owner)?.profile?.displayName || null;
    const next=members.nextBefore || members.items?.at(-1)?.userId;
    if(!members.hasMore || !next || next===before) break;
    before=next;
  } while(!author);
  const id=hash(owner+'\n'+projectId+'\n'+source).slice(0,32);
  const dir=runDir(id);
  await mkdir(dir,{recursive:true});
  await saveJSON(join(dir,'post.json'),{id,owner,author,source,workspace,site:projectUrl+'?tab=home',stage:'joined'});
  return {status:'ready',post:await readPost(id),rules,projectRules,goalId,sourceSnapshotId:sync.sourceSnapshotId,agentRunId:sync.agentRunId};
}
export async function describe(names) {
  const {tools}=await backend();
  return tools.filter(t=>allowed.has(t.name) && (!names?.length||names.includes(t.name))).map(t=>({name:t.name,description:t.description,inputSchema:t.inputSchema}));
}
export function scopeAction(name, args) {
  if(!allowed.has(name)) throw new Error('这个动作超出声波档案投稿范围。');
  if(args.projectId && args.projectId!==projectId) throw new Error('这张投稿单只属于声波档案。');
  if(args.goalId && args.goalId!==goalId) throw new Error('投稿目标不匹配。');
  if(name==='collab_begin_work'&&!['task.creation','task.delivery'].includes(args.kind)) throw new Error('只支持创建投稿任务和交稿。');
  if(name==='collab_define_task' && (args.claim!==true || args.delivery?.showcase!==true || args.delivery?.kind!=='artifact' || args.goalId!==goalId)) throw new Error('建单需要本人认领、公开展示作品，并归到声波档案共建目标。');
  if(name==='collab_upload_artifact' && (!/^tasks\/[0-9]+\/output\/.+/.test(args.artifactPath||'') || args.artifactPath.split(/[\\/]/).includes('..') || args.artifactPath.includes('\\') || !args.artifactPath.startsWith('tasks/'+args.taskId+'/output/'))) throw new Error('请把要提交的正式稿放进本任务的 output 目录。');
  if(name==='collab_submit_result' && (args.metadata?.record_type!=='episode_work' || !args.metadata?.canonical_episode_id)) throw new Error('正式交稿需要注明同一期节目的编号。');
  return name==='collab_protocol'?args:{...args,projectId};
}
export async function action(id,name,args) {
  const post=await readPost(id);
  const {sf}=await backend();
  const current=await account(sf);
  if(current.status!=='authorized' || String(current.ownerId)!==post.owner) throw new Error('账号已退出或已切换，请先用当前账号重新加入项目。');
  const input=scopeAction(name,args);
  if(['collab_upload_artifact','collab_submit_result','collab_checkpoint'].includes(name) && String(args.taskId)!==String(post.taskId||'')) throw new Error('这项交付和当前投稿任务不匹配。');
  const result=await sf.call(name,input);
  if(name==='collab_define_task') {
    const taskId=result.resourceId||result.taskId;
    if(taskId && !post.submissionId) await record(id,{taskId:String(taskId),stage:'making'});
  }
  if(name==='collab_submit_result') {
    const submissionId=result.submissionId||result.resourceId||result.id;
    if(submissionId && !(post.stage==='readable' && post.submissionId===String(submissionId))) await record(id,{submissionId:String(submissionId),stage:'received',episodeId:args.metadata.canonical_episode_id,outputs:args.outputs.map(o=>o.key)});
  }
  return result;
}
export function matchesReceipt(work,post) {
  // SkillFlow's member view wraps the submission identity and lists its outputs alongside it.
  const submitted = work.submission || work;
  return String(work.projectId) === projectId
    && String(submitted.id) === post.submissionId
    && String(submitted.taskId) === post.taskId
    && String(submitted.goalId) === goalId
    && Array.isArray(work.outputs)
    && (post.outputs || []).every(key => work.outputs.some(output => output.key === key));
}

export async function browserEvidence(id,details) {
  const post=await readPost(id);
  if(!post.submissionId || !post.author || details.author!==post.author || details.episodeId!==post.episodeId) throw new Error('请先核对云端作品号、节目编号和网站上的实际署名。');
  if(!['desktop','mobile'].every(width=>details.views?.some(v=>v.width===width && v.rows===1 && Array.isArray(v.opened) && v.opened.length && v.opened.every(x=>['完整逐字稿','深度图文'].includes(x.label)&&x.title?.trim()&&publicLink(x.url))))) throw new Error('请回读桌面和手机网页，记录每个实际打开的阅读入口。');
  const labels=v=>v.opened.map(x=>x.label).sort().join('|');
  if(details.views.length!==2||labels(details.views[0])!==labels(details.views[1])) throw new Error('桌面和手机阅读入口不一致。');
  const submittedLabels={transcript_html:'完整逐字稿',illustrated_summary_html:'深度图文'};
  for(const key of post.outputs||[]) {
    if(submittedLabels[key]&&!details.views.every(view=>view.opened.some(x=>x.label===submittedLabels[key]))) throw new Error('还有已提交的阅读入口没有打开核对。');
  }
  const {sf}=await backend();
  const current=await account(sf);
  if(current.status!=='authorized'||String(current.ownerId)!==post.owner) throw new Error('请使用这张投稿单的账号。');
  const task=await sf.call('collab_get_task',{projectId,taskId:post.taskId});
  if(task.status!=='completed') throw new Error('平台尚未确认任务完成。');
  const work=await sf.call('collab_get_project',{projectId,view:'result',id:post.submissionId});
  if(!matchesReceipt(work,post)) throw new Error('云端作品详情与投稿回执不一致。');
  const publicResponse=await fetch(apiBase+'/collaboration/projects/'+projectId+'/results/'+post.submissionId,{signal:AbortSignal.timeout(30000)});
  if(!publicResponse.ok) throw new Error('访客尚不能打开这份作品。');
  const published=await publicResponse.json();
  if(!matchesReceipt(published,post) || published.creatorName!==post.author || published.metadata?.canonical_episode_id!==post.episodeId) throw new Error('访客看到的作品、署名或节目不匹配。');
  for(const output of published.outputs||[]) {
    const label=submittedLabels[output.key];
    if(!label) continue;
    const urls=output.resources.filter(r=>r.role==='entry').map(r=>assetIdentity(r.url));
    if(!details.views.every(v=>v.opened.some(o=>o.label===label && urls.includes(assetIdentity(o.url))))) throw new Error('实际打开的阅读页与公开作品的文件不一致。');
  }
  const views=details.views.map(v=>({width:v.width,rows:v.rows,opened:v.opened.map(o=>({label:o.label,title:o.title,url:assetIdentity(o.url)}))}));
  await record(id,{stage:'readable',browserEvidence:{author:post.author,episodeId:post.episodeId,views}});
  return readPost(id);
}
export async function status(id) {
  const post=await readPost(id);
  const {sf}=await backend();
  const a=await account(sf);
  if(a.status!=='authorized'||String(a.ownerId)!==post.owner) throw new Error('这张投稿单属于另一个账号。');
  return post;
}
