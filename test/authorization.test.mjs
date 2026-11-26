import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

process.env.SOUNDWAVE_DATA_DIR=await mkdtemp(join(tmpdir(),'soundwave-auth-test-'));
const {prepare}=await import('../plugins/soundwave-contribute/mcp/post.mjs');
const url='https://example.org/episode/one';

test('未授权时只返回官方授权页；等待期间重用原链接',async()=>{
 const calls=[];
 let state='disconnected';
 const connect=async()=>({sf:{call:async(name)=>{
   calls.push(name);
   if(name==='skillflow_connection_status')return {status:state};
   if(name==='skillflow_connect'){state='pending';return {verificationUrl:'https://example.org/authorize'};}
   assert.fail('登录前不应开始项目或制作');
 }}});
 const start=await prepare(url,connect), resumed=await prepare(url,connect);
 assert.equal(start.status,'login_required');assert.equal(start.verificationUrl,resumed.verificationUrl);
 assert.deepEqual(calls,['skillflow_connection_status','skillflow_connect','skillflow_connection_status']);
});
test('本人已授权但项目拒绝加入时，不能开始做稿',async()=>{
 const calls=[];
 const connect=async()=>({sf:{call:async(name,args)=>{
   calls.push(name);
   if(name==='skillflow_connection_status')return {status:'authorized',ownerId:'102'};
   if(name==='skillflow_join'){assert.equal(args.allowManagement,false);assert.equal(args.allowBackground,false);return {status:'denied'};}
   assert.fail('项目尚未加入');
 }}});
 await assert.rejects(prepare(url,connect),/没有成功加入/);
 assert.deepEqual(calls,['skillflow_connection_status','skillflow_join']);
});
