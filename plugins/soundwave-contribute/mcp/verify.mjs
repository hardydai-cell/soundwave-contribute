import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {status,browserEvidence} from './post.mjs';

const exec=promisify(execFile);
const reader=fileURLToPath(new URL('../tools/verify_site.py',import.meta.url));
async function browserPython() {
  const choices=process.platform==='win32'?[['python',[]],['py',['-3']],['py',['-3.12']],['python3',[]]]:[['python3',[]],['python',[]]];
  for(const [command,prefix] of choices) {
    try {
      await exec(command,[...prefix,'-c','from playwright.sync_api import sync_playwright'],{timeout:12000,windowsHide:true});
      return {command,prefix};
    } catch {}
  }
  throw Error('本机没有可用的 Python Playwright。请用 Codex 已连接的浏览器打开公开主页，核对桌面和手机的正文，再调用 soundwave_confirm_reading。');
}
export async function verifySite(id,search,channel) {
  const post=await status(id);
  if(!post.submissionId)throw Error('还没收到正式作品号，网站验收尚未开始。');
  const {command,prefix}=await browserPython();
  const args=[...prefix,'-X','utf8',reader,'--submission',post.submissionId];
  if(search)args.push('--search',search);
  if(channel){
    if(!['chrome','msedge'].includes(channel))throw Error('可选本机 Chrome 或 Edge。');
    args.push('--channel',channel);
  }
  let stdout;
  try {({stdout}=await exec(command,args,{timeout:300000,maxBuffer:262144,windowsHide:true}));}
  catch(error) {
    let diagnostic=(error.stderr||error.message).trim().split('\n').filter(line=>line.trim()).at(-1)||'浏览器检查失败';
    // The browser may mention a short-lived signed asset address. Do not include it in receipts.
    diagnostic=diagnostic.replace(/https?:\/\/[^\s]+/g, text=>text.split('?')[0]).slice(0,360);
    throw Error('平台已收稿，公开网页尚待核验。'+diagnostic+'。可指定本机 chrome 或 msedge，或用 Codex 的浏览器继续。');
  }
  const evidence=JSON.parse(stdout);
  const verified=await browserEvidence(id,evidence);
  return {id:verified.id,author:verified.author,submissionId:verified.submissionId,site:verified.site,stage:verified.stage,views:evidence.views};
}
