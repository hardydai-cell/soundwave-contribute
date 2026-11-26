import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { matchesReceipt,publicLink,scopeAction } from '../plugins/soundwave-contribute/mcp/post.mjs';
import {goalId,projectId} from '../plugins/soundwave-contribute/mcp/integration.mjs';

test('投稿必须归到正确项目、目标和本人可展示作品',()=>{
 const valid={claim:true,goalId,delivery:{showcase:true,kind:'artifact'}};
 assert.equal(scopeAction('collab_define_task',valid).projectId,projectId);
 for(const change of [{claim:false},{projectId:'wrong'},{goalId:'wrong'},{delivery:{showcase:false,kind:'artifact'}}]) assert.throws(()=>scopeAction('collab_define_task',{...valid,...change}));
 assert.throws(()=>scopeAction('collab_publish_workspace',{}));
 assert.throws(()=>scopeAction('collab_begin_work',{kind:'project.homepage'}));
 assert.throws(()=>scopeAction('collab_submit_result',{metadata:{record_type:'other'}}));
});
test('成员回执和访客详情都要指向本人这次提交的任务和文件',()=>{
 const post={taskId:'101',submissionId:'202',outputs:['transcript_html']};
 const submission={id:'202',taskId:'101',goalId};
 const outputs=[{key:'transcript_html'}];
 assert.ok(matchesReceipt({projectId,submission,outputs},post));
 assert.ok(matchesReceipt({projectId,...submission,outputs},post));
 assert.equal(matchesReceipt({projectId,submission:{...submission,taskId:'999'},outputs},post),false);
 assert.equal(matchesReceipt({projectId,submission,outputs:[]},post),false);
});
test('只提交本任务 output 下的正式作品',()=>{
 const args={taskId:'102',artifactPath:'tasks/102/output/逐字稿.md'};
 assert.equal(scopeAction('collab_upload_artifact',args).taskId,'102');
 for(const path of ['tasks/103/output/a.html','tasks/102/output/../notes/private.txt','../.env']) assert.throws(()=>scopeAction('collab_upload_artifact',{...args,artifactPath:path}));
 assert.throws(()=>publicLink('file:///private'));assert.throws(()=>publicLink('https://alice:pwd@example.com/'));
});
test('Codex 市场、插件清单、工具、看板及回退网页',async()=>{
 const base=new URL('../plugins/soundwave-contribute/',import.meta.url);
 const market=JSON.parse(await readFile(new URL('../.agents/plugins/marketplace.json',import.meta.url)));
 const plugin=JSON.parse(await readFile(new URL('.codex-plugin/plugin.json',base)));assert.equal(market.plugins[0].name,plugin.name);
 const child=spawn(process.execPath,['mcp/server.mjs'],{cwd:base,stdio:['pipe','pipe','inherit']});
 const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 async function rpc(id,method,params={}){child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');return JSON.parse((await lines.next()).value).result;}
 try{
  assert.equal((await rpc(1,'initialize',{protocolVersion:'2025-06-18'})).serverInfo.name,plugin.name);
  const ls=await rpc(2,'tools/list');assert.equal(ls.tools.length,8);
  const widget=(await rpc(3,'resources/list')).resources[0];assert.match((await rpc(4,'resources/read',{uri:widget.uri})).contents[0].text,/开始投稿/);
  const board=(await rpc(5,'tools/call',{name:'soundwave_dashboard',arguments:{}})).structuredContent;
  const resp=await fetch(board.dashboardUrl);assert.match(await resp.text(),/授权并加入项目/);
  assert.equal(await (await fetch(board.dashboardUrl+'status')).json(),null);
  assert.equal((await rpc(6,'tools/call',{name:'soundwave_board_progress',arguments:{boardId:board.boardId}})).structuredContent.post,null);
  assert.equal((await fetch(board.dashboardUrl.replace(/board\/[^/]+/,'board/wrong'))).status,404);
 }finally{const exit=once(child,'exit');child.stdin.end();await exit;}
});
