import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createInterface } from 'node:readline';
import { homedir } from 'node:os';
import { join, relative, dirname, resolve, isAbsolute, sep } from 'node:path';
import { access, readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const exec = promisify(execFile);
export const projectId = '117872416168846336';
export const goalId = '117922910350320640';
export const site = 'https://collab.skillflow.run';
export const apiBase = site + '/cloud/api';
export const projectUrl = site + '/projects/' + projectId;
export const stateDir = process.env.SOUNDWAVE_DATA_DIR || join(homedir(), '.soundwave-contribute');

async function runCli(args) {
  const managed = process.env.SOUNDWAVE_CLI_LAUNCHER || join(homedir(), '.skillflow-collab', 'installation', 'bin', 'launch.mjs');
  let command, prefix;
  try { await access(managed); command = process.execPath; prefix = [managed]; }
  catch {
    command = 'skillflow'; prefix = [];
    if(process.platform==='win32') {
      try {
        const {stdout}=await exec('where.exe',['skillflow.cmd'],{windowsHide:true});
        const launcher=join(dirname(stdout.trim().split(/\r?\n/)[0]),'launch.mjs');
        await access(launcher);
        command=process.execPath;prefix=[launcher];
      } catch {}
    }
  }
  try {
    const { stdout } = await exec(command, [...prefix, ...args], { timeout: 120000, maxBuffer: 4_194_304, windowsHide: true });
    const result = JSON.parse(stdout);
    if (!result.ok) throw new Error();
    return result.result;
  } catch {
    throw new Error('SkillFlow 协作工具不可用。请先按 README 安装或修复正式版 CLI，然后重新打开插件。');
  }
}

export async function integration() {
  const spec = await runCli(['integration', 'describe', '--json']);
  if (spec.schemaVersion !== 2 || spec.executionOwner !== 'client' || !spec.mcp?.command || !/^[a-f0-9]{64}$/.test(spec.contentDigest)) {
    throw new Error('这套 SkillFlow 接入方式不兼容，请更新正式版。');
  }
  const root = join(stateDir, 'integration', spec.contentDigest);
  for (const entry of spec.files) {
    const destination = resolve(root, entry.path);
    if (!destination.startsWith(root + sep)) throw new Error('协作说明文件路径无效。');
    let data;
    try { data = await readFile(destination); } catch {}
    if (data && createHash('sha256').update(data).digest('hex') === entry.sha256) continue;
    data = await readFile(join(spec.contentRoot, entry.path));
    if (createHash('sha256').update(data).digest('hex') !== entry.sha256) throw new Error('协作说明版本不一致，请更新 CLI。');
    await mkdir(dirname(destination), {recursive:true});
    await writeFile(destination, data);
  }
  const verified = await runCli(['integration','verify','--path',root,'--json']);
  if (verified.status !== 'content_verified') throw new Error('协作工具完整性检查失败。');
  const skill = relative(spec.contentRoot,spec.skillPath);
  if (skill.startsWith('..') || isAbsolute(skill)) throw new Error('协作说明位置无效。');
  return { spec, rules:join(root,skill) };
}

export class SkillFlow {
  constructor(spec) {
    this.seq = 0;
    this.pending = new Map();
    // The contract may contain machine-local credentials. Never log or persist its environment.
    this.child = spawn(spec.mcp.command, spec.mcp.args, {
      cwd:stateDir, env:{ ...process.env, ...spec.mcp.env }, stdio:['pipe','pipe','ignore'], windowsHide:true
    });
    const fail = () => {
      this.closed = true;
      for(const waiting of this.pending.values()) waiting.reject(new Error('与 SkillFlow 的连接已断开，请先查原投稿回执。'));
      this.pending.clear();
    };
    this.child.on('error',fail);
    this.child.on('exit',fail);
    this.child.stdin.on('error',fail);
    createInterface({input:this.child.stdout}).on('line', line=>{
      let message;
      try { message = JSON.parse(line); } catch { return; }
      const item=this.pending.get(message.id);
      if(!item) return;
      this.pending.delete(message.id);
      if(message.error) item.reject(new Error(message.error.message));
      else item.resolve(message.result);
    });
  }
  async request(method,params) {
    if(this.closed) throw new Error('SkillFlow 连接已关闭。');
    const id=++this.seq;
    return new Promise((resolveRequest,reject)=>{
      const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error('SkillFlow 尚未返回结果，请先查同一请求的回执。'));},600000);
      this.pending.set(id,{resolve:v=>{clearTimeout(timer);resolveRequest(v);},reject:e=>{clearTimeout(timer);reject(e);}});
      this.send({jsonrpc:'2.0',id,method,params});
    });
  }
  send(message) { this.child.stdin.write(JSON.stringify(message)+'\n'); }
  async start() {
    await this.request('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'soundwave-contribute',version:'0.1.2'}});
    this.send({jsonrpc:'2.0',method:'notifications/initialized'});
  }
  async call(name,args={}) {
    const raw=await this.request('tools/call',{name,arguments:args});
    const t=raw.content?.find(c=>c.type==='text')?.text;
    if(raw.isError) throw new Error(t || 'SkillFlow 操作失败。');
    let data=raw.structuredContent || (t ? JSON.parse(t) : {});
    // Official MCP spills large responses to a local file.
    if(typeof data.resultFile==='string' && isAbsolute(data.resultFile)) data=JSON.parse(await readFile(data.resultFile,'utf8'));
    return data;
  }
  close() { this.child.kill(); }
}
