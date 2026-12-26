import fs from 'node:fs'
const { intent } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(new URL('../app/looks/shared/intent.js', import.meta.url), 'utf8'))); let bad = 0
const W=2560,H=1392,zone=(x,y)=>{const u=x/W,v=y/H;if(v>.925)return null;if(u<.29)return v<.36?'chat':v<.655?'files':'term';if(u>.71)return v<.235?'pc':v<.45?'use':v<.665?'runs':'apps';return v<.27?'projects':v>.82?'skills':'core'}
const mj=k=>k*k*k*(k*(k*6-15)+10)
function run(name,start,cur,legs,want){const I=intent(zone,{width:()=>W});let t=0,[x,y]=start,c=cur,ev=[];I.move(x,y,0)
 for(const [tx,ty,ms,hold=0,jit=0] of legs){const sx=x,sy=y,t0=t;while(t-t0<ms+hold){t+=1000/60;const k=Math.min(1,(t-t0)/ms),h=t-t0>ms;if(!h||jit){x=sx+(tx-sx)*mj(k)+(jit?Math.sin(t/37)*jit:0);y=sy+(ty-sy)*mj(k)+(jit?Math.cos(t/53)*jit:0);I.move(x,y,t)}const g=I.tick(t,c);if(g){c=g;ev.push(g+'@'+Math.round(t)+(t-t0<ms?' (before arriving)':''))}}}
 const got=ev.map(e=>e.split('@')[0]).join(',');if(got!==want)bad++;console.log((got===want?'ok  ':'FAIL'),name.padEnd(46),ev.join(' ')||'no change')}
const C=[1280,650]
run('aim at This PC',C,'core',[[2300,150,450,300]],'pc')
run('aim at Tokens',C,'core',[[2300,480,450,300]],'use')
run('Tokens to Coming up, one step down',[2300,480],'use',[[2300,770,320,400]],'runs')
run('quick flick to Files',C,'core',[[250,700,260,300]],'files')
run('slow deliberate drift to Terminal',C,'core',[[300,1150,1300,300]],'term')
run('left to right, straight across the middle',[250,700],'files',[[2300,700,600,300]],'runs')
run('chat to apps, diagonal',[250,150],'chat',[[2300,1150,650,300]],'apps')
run('down to the command bar',C,'core',[[1280,1340,420,600]],'')
run('wobble on the border of Files and Terminal',[300,900],'files',[[300,915,300,900,9]],'')
run('hand tremor at rest',C,'core',[[1284,652,200,1500,4]],'')
run('overshoot and come back',C,'core',[[2150,1000,380,0],[2250,700,260,400]],'runs')
run('return to the middle and rest',[250,150],'chat',[[1280,650,500,500]],'core')
run('your example: to Apps, clipping Coming up',[1500,300],'core',[[2350,1180,520,400]],'apps')
run('Projects to Terminal, clipping Files',[1280,120],'projects',[[300,1180,650,400]],'term')
run('slow pass over Files to Terminal',[300,200],'chat',[[300,1150,900,400]],'term')
run('stops on Files on the way, then Terminal',[300,200],'chat',[[300,720,400,500],[300,1150,400,400]],'files,term')
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0)
