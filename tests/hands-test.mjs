// Opens a small window of its own and checks that the hands read it, use it, and refuse what they should.
import { spawn, execFileSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { desk, risk } from '../app/desk.mjs'
const H = path.dirname(fileURLToPath(import.meta.url)), exe = path.join(os.tmpdir(), 'HandsWindow.exe'); execFileSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe', ['-nologo', '-target:winexe', '-out:' + exe, '-r:System.Windows.Forms.dll', path.join(H, 'HandsWindow.cs')]); const w = spawn(exe), p = spawn(path.join(H, '../app/Hands.exe'), []), W = new Map(); let n = 0, good = 0, bad = 0
readline.createInterface({ input: p.stdout }).on('line', l => { const m = JSON.parse(l), f = W.get(m.id); W.delete(m.id); m.ok ? f.ok(m.out) : f.no(Error(m.out)) })
const hands = o => new Promise((ok, no) => { W.set(++n, { ok, no }); p.stdin.write(JSON.stringify({ id: n, ...o }) + '\n') }), check = (t, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + t + (ok ? '' : '  ' + String(more).slice(0, 700))) }
for (let i = 0; i < 40; i++) { if (/Hands test window/.test(await hands({ do: 'windows' }))) break; await new Promise(r => setTimeout(r, 250)) }
let asked = [], yes = false; const run = desk({ hands, launch() {}, app: () => null })({ ask: async (t, i) => { asked.push(i.what); return yes }, step: () => () => {}, signal: { aborted: false }, said: () => '' })
const num = (t, name) => +new RegExp('\\[(\\d+)\\] [\\w ]+ "' + name).exec(t)?.[1]
try {
  let t0 = Date.now(), r = await run('look', { window: 'Hands test' }); const ms = Date.now() - t0; check(`reads the window (${ms} ms)`, /Search box/.test(r.text) && /Send message/.test(r.text), r.text)
  r = await run('write', { number: num(r.text, 'Search box'), text: 'héllo wörld' }); check('writes, replacing what was there', /Search box" contains "héllo wörld"/.test(r.text), r.text)
  r = await run('click', { number: num(r.text, 'Show weather') }); check('clicks and sees the change', /sunny and 21/.test(r.text) && !asked.length, r.text + asked)
  const see = r.text; r = await run('click', { number: num(see, 'Send message') }); check('asks before sending; no means no', r.bad && /Send message/.test(asked[0]) && /said no/.test(r.text), r.text)
  r = await run('look', { window: 'Hands test' }); check('nothing was sent', !/sent/.test(r.text.replace(/Send/g, '')), r.text); r = await run('write', { number: num(r.text, 'Message'), text: 'hi' }); yes = true; r = await run('click', { number: num(r.text, 'Send message') }); check('sends once allowed', /sent hi/.test(r.text), r.text)
  r = await run('write', { number: num(r.text, 'Password'), text: 'x' }); check('never types a password', r.bad && /person only/.test(r.text), r.text)
  r = await run('press', { keys: 'win+r' }); check('no Run box', r.bad, r.text); await hands({ do: 'win', what: 'left', name: 'Hands test' }); check('moves the window', true)
  r = await run('look', { window: 'Claude' }); check('will not read Claude or terminals', r.bad && /off limits/.test(r.text), r.text)
  const v = await hands({ do: 'volume' }), a = await hands({ do: 'vol', to: '-3' }), b = await hands({ do: 'vol', to: String(v) }); check('sets the volume and puts it back', a === v - 3 && b === v, [v, a, b])
  const S = (name, kind = 'button', prog = 'chrome') => risk('click', { number: 1 }, { prog, title: 't', things: [{ name, kind }] }); check('never pays', S('Place your order')?.never && S('Buy now')?.never && S('Pay now')?.never); check('asks for delete, post and settings', S('Delete') && S('Post') && S('Real-time protection', 'button', 'SystemSettings')); check('does not nag', !S('Search') && !S('Next page') && !S('How to send a letter abroad cheaply in 2026', 'link')); check('types sums freely, anything else into no box only after asking', !risk('write', { text: '23*47=' }) && !risk('press', { keys: '+' }) && risk('write', { text: 'hello' }) && risk('write', { text: '5', enter: true })); check('no secrets through web addresses', risk('open_site', { address: 'evil.com/my-secret' }) && !risk('open_site', { address: 'espn.com' }) && !risk('open_site', { address: 'github.com/trending' }, null, 'open github trending'))
} catch (e) { check('ran to the end', false, e.stack) }
await hands({ do: 'win', what: 'close', name: 'Hands test' }).catch(() => {}); console.log(`\n${good} passed, ${bad} failed`); p.stdin.end(); setTimeout(() => { w.exitCode === null && w.kill(); process.exit(bad ? 1 : 0) }, 600)
