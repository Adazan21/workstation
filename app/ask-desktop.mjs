// Claude Code runs this whenever it is about to ask you for permission (see "Approvals" in README.txt). It shows the same question on the
// desktop. The usual question in the Claude app stays open all along, and whichever is answered first counts. This only passes on a button
// you press: with the desktop closed, switched off or not answering it says nothing at all, which leaves the usual question as it was.
import net from 'node:net'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
if (/^sdk/.test(process.env.CLAUDE_CODE_ENTRYPOINT ?? '')) process.exit(0) // the desktop's own chats, and scripts nobody is sitting at
const DOORS = path.join(process.env.WORKSTATION_DATA || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data'), 'doors')
const HOURS = 3600e3, GRACE = 30e3, open = new Set(), refused = new Set(); let text = '', lost = 0
const bye = out => { if (out) process.stdout.write(JSON.stringify(out), () => process.exit(0)); else process.exit(0) }
const doors = () => { try { return fs.readdirSync(DOORS).filter(f => f.endsWith('.json')) } catch { return [] } }
const knock = f => new Promise(done => {
  let d; try { d = JSON.parse(fs.readFileSync(path.join(DOORS, f), 'utf8')) } catch { return done() }
  let b = ''; const s = net.connect(d.pipe); s.setEncoding('utf8')
  s.on('connect', () => { open.add(f); s.write(JSON.stringify({ token: d.token, ask }) + '\n'); done() })
  s.on('data', x => { b += x }); s.on('error', () => {})
  s.on('close', () => { open.delete(f); done(); let r; try { r = JSON.parse(b) } catch { return } if (r.answer) bye(r.answer); else refused.add(f) })
})
for await (const d of process.stdin) text += d
let ask; try { ask = JSON.parse(text) } catch { bye() }
await Promise.all(doors().map(knock)); if (!open.size) bye()
setTimeout(bye, HOURS - 10e3)
// If the desktop restarts meanwhile, find it again.
setInterval(() => { if (open.size) { lost = 0; return } const left = doors().filter(f => !refused.has(f)); if (!left.length && refused.size) bye(); lost ||= Date.now(); if (Date.now() - lost > GRACE) bye(); left.forEach(knock) }, 1000)
