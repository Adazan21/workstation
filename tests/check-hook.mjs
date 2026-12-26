// Shows whether the approvals add-on is in the Claude Code settings, and that nothing else there changed since the backup named on the command line.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const f=path.join(os.homedir(),'.claude','settings.json'), s=JSON.parse(fs.readFileSync(f,'utf8')), h=s.hooks?.PermissionRequest?.flatMap(x=>x.hooks).find(x=>x.args?.[0]?.endsWith('ask-desktop.mjs'))
console.log(h?'installed: '+h.command+' '+h.args[0]:'not installed', h?[h.command,h.args[0]].every(p=>fs.existsSync(p)):'')
if(process.argv[2]){const b=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),{hooks,...rest}=s,{hooks:_,...was}=b;console.log('everything else unchanged:',JSON.stringify(rest)===JSON.stringify(was))}
