import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { integration, apiBase } from './mcp/integration.mjs';

try { await integration(); console.log('SkillFlow 协作工具已就绪。回到 Codex，贴节目链接即可。'); }
catch (error) {
  if(!process.argv.includes('--install')) {
    console.error(error.message+'\n要安装官方协作工具，请在本脚本后加 --install。');
    process.exitCode=1;
  } else {
    const config=await fetch(apiBase+'/collaboration/client-config');
    if(!config.ok) throw Error('没有读到项目官方安装地址。');
    const envelope=await config.json();
    const base=new URL((envelope.data || envelope.result || envelope).cliReleaseBaseUrl);
    if(base.protocol!=='https:') throw Error('官方安装地址无效。');
    const windows=process.platform==='win32', script=windows?'install.ps1':'install.sh';
    const response=await fetch(base.href.replace(/\/$/,'')+'/'+script);
    if(!response.ok) throw Error('无法下载官方安装程序。');
    const dir=await mkdtemp(join(tmpdir(),'soundwave-setup-')), file=join(dir,script);
    await writeFile(file,Buffer.from(await response.arrayBuffer()),{mode:0o700});
    const result=spawnSync(windows?'powershell.exe':'sh',windows?['-NoProfile','-ExecutionPolicy','Bypass','-File',file,'-Source',base.href]:[file,'--source',base.href],{stdio:'inherit',windowsHide:true});
    if(result.error||result.status!==0) throw Error('官方安装程序没有成功完成。请查看上面的说明。');
    await integration(); console.log('安装和校验完成。回到 Codex，继续原投稿。');
  }
}
