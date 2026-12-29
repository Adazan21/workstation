import { tasks } from '../app/tasks.mjs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), said = []
const tm = tasks({ here: HERE, say: o => said.push(o), exe: process.execPath, args: [path.join(HERE, 'stand-ins/procs.mjs')], warm: true })
await new Promise(r => setTimeout(r, 4500)); const before = said.filter(o => o.t === 'procs').length
tm.act['procs.on'](); const now = said.filter(o => o.t === 'procs').length
console.log(before === 0 && now >= 1 ? 'warm: nothing sent while closed, the list arrives the instant it opens' : 'FAIL before=' + before + ' now=' + now)
tm.close(); setTimeout(() => process.exit(0), 300)
