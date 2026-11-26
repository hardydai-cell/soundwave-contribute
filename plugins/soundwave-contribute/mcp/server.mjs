import {createInterface} from 'node:readline';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {prepare,describe,action,browserEvidence,status,closeBackend} from './post.mjs';
import {verifySite} from './verify.mjs';

const widget='ui://soundwave-contribute/dashboard.html';
const html=await readFile(new URL('../dashboard/index.html',import.meta.url),'utf8');
const str={type:'string'}, obj={type:'object'}, inputs=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false});
const list=[
  ['soundwave_dashboard','打开声波档案投稿看板。可传已有投稿编号。',inputs({id:str})],
  ['soundwave_prepare','核对本人账号，加入项目、同步最新制作要求。用看板返回的 boardId 关联进度。返回 ready 才可开始做稿。',inputs({url:str,boardId:str},['url'])],
  ['soundwave_actions','查看本机官方 SkillFlow 投稿工具的参数。',inputs({names:{type:'array',items:str}})],
  ['soundwave_action','在已加入的项目中调用正式投稿工具。重试沿用同一 requestKey。',inputs({id:str,name:str,arguments:obj},['id','name','arguments'])],
  ['soundwave_status','回读本人的投稿进度。',inputs({id:str},['id'])],
  ['soundwave_verify_site','用未登录的真实浏览器从节目列表打开已交稿的每个入口，验桌面和手机、署名、内容以及云端回执。',inputs({id:str,search:str,channel:{type:'string',enum:['chrome','msedge']}},['id'])],
  ['soundwave_board_progress','给已经打开的看板刷新进度。',inputs({boardId:str},['boardId'])],
  ['soundwave_confirm_reading','实际用浏览器打开桌面和手机的阅读页后，记录页面所见并回查正式任务。',inputs({id:str,author:str,episodeId:str,views:{type:'array',items:inputs({width:{enum:['desktop','mobile'],type:'string'},rows:{type:'integer'},opened:{type:'array',items:inputs({label:str,title:str,url:str},['label','title','url'])}},['width','rows','opened'])}},['id','author','episodeId','views'])]
].map(([name,description,inputSchema])=>({name,description,inputSchema,...(name==='soundwave_dashboard'?{_meta:{ui:{resourceUri:widget},'openai/outputTemplate':widget}}:{}),...(name==='soundwave_board_progress'?{_meta:{ui:{visibility:['app'],resourceUri:widget}},annotations:{readOnlyHint:true}}:{})}));

let listener;
const boards=new Map();
async function localBoard(id) {
  if(!listener){listener=createServer(async(req,res)=>{
    const [,prefix,token,endpoint]=new URL(req.url,'http://127.0.0.1').pathname.split('/');
    if(req.method!=='GET'||prefix!=='board'||!boards.has(token)||!['','status'].includes(endpoint)){res.writeHead(404);res.end();return}
    res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');
    try{if(endpoint==='status'){res.setHeader('Content-Type','application/json');const postId=boards.get(token);res.end(JSON.stringify(postId?display(await status(postId)):null));}
    else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);}}catch{res.writeHead(403);res.end()}
  });await new Promise((resolve,reject)=>{listener.once('error',reject);listener.listen(0,'127.0.0.1',resolve)})}
  const token=randomBytes(20).toString('hex');boards.set(token,id||null);
  return {boardId:token,dashboardUrl:'http://127.0.0.1:'+listener.address().port+'/board/'+token+'/'};
}
function display(post){if(!post)return null;const {id,source,author,stage,taskId,submissionId}=post;return {id,source,author,stage,taskId,submissionId};}
async function tool(name,a) {
  switch(name) {
    case 'soundwave_dashboard':return {post:a.id?display(await status(a.id)):null,...await localBoard(a.id)};
    case 'soundwave_prepare': {
      const result=await prepare(a.url);
      if(result.status==='ready' && boards.has(a.boardId)) boards.set(a.boardId,result.post.id);
      return result;
    }
    case 'soundwave_actions':return {tools:await describe(a.names)};
    case 'soundwave_action':return {result:await action(a.id,a.name,a.arguments)};
    case 'soundwave_status':return {post:await status(a.id)};
    case 'soundwave_verify_site':return verifySite(a.id,a.search,a.channel);
    case 'soundwave_board_progress':{
      if(!boards.has(a.boardId)) throw Error('请重新打开投稿看板。');
      const id=boards.get(a.boardId);
      return {post:id?display(await status(id)):null};
    }
    case 'soundwave_confirm_reading':return {post:await browserEvidence(a.id,a)};
    default:throw Error('未知投稿工具。');
  }
}
const send=o=>process.stdout.write(JSON.stringify(o)+'\n');
async function message(m){
  if(m.id===undefined)return;
  const ok=result=>send({jsonrpc:'2.0',id:m.id,result});
  try {
    switch(m.method) {
      case 'initialize':return ok({protocolVersion:['2024-11-05','2025-03-26','2025-06-18','2025-11-25'].includes(m.params.protocolVersion)?m.params.protocolVersion:'2025-06-18',capabilities:{tools:{},resources:{}},serverInfo:{name:'soundwave-contribute',version:'0.1.2'}});
      case 'ping':return ok({});
      case 'tools/list':return ok({tools:list});
      case 'resources/templates/list':return ok({resourceTemplates:[]});
      case 'resources/list':return ok({resources:[{uri:widget,name:'声波档案投稿看板',mimeType:'text/html;profile=mcp-app'}]});
      case 'resources/read':
        if(m.params.uri!==widget)throw Error('找不到页面');
        return ok({contents:[{uri:widget,mimeType:'text/html;profile=mcp-app',text:html,_meta:{ui:{prefersBorder:true}}}]});
      case 'tools/call': {
        try{const data=await tool(m.params.name,m.params.arguments||{});return ok({structuredContent:data,content:[{type:'text',text:JSON.stringify(data)}]})}
        catch(e){return ok({isError:true,content:[{type:'text',text:e.message||'投稿工具出错。'}]})}
      }
      default: return send({jsonrpc:'2.0',id:m.id,error:{code:-32601,message:'Method not found'}});
    }
  }catch(e){send({jsonrpc:'2.0',id:m.id,error:{code:-32602,message:e.message}})}
}
const lines=createInterface({input:process.stdin});
lines.on('line',line=>{try{void message(JSON.parse(line));}catch{}});
lines.on('close',async()=>{listener?.closeAllConnections();listener?.close();try{await closeBackend()}catch{}});
