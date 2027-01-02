// Voice typing (Win+H in the whole-desktop edition, typing.js): the listener (app/live.mjs) in dictation types every word as it is said, with
// no wake word, until "stop typing" or it is switched off. Each sentence is said a word at a time, the way the listener reports it.
//   node tests/dictate-test.mjs
import { live } from '../app/live.mjs'
let good = 0, bad = 0
const is = (n, ok, x = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '\n        got  ' + JSON.stringify(x))) }
function session(...sentences) {
  const out = []; let clock = 0; const L = live({ now: () => clock, fire: d => { if (d !== 'wake:') out.push(d) }, think: s => out.push('think:' + s) })
  L.set({ apps: [{ name: 'Notepad' }, { name: 'Google Chrome' }] }); L.dictate(true)
  for (const s of sentences) { if (s === 'OFF') { L.dictate(false); continue } const w = s.split(' '); for (let i = 1; i <= w.length; i++) { clock += 300; L.words({ text: w.slice(0, i).join(' ') }) } clock += 600; L.end({ text: s }) }
  return { out, L }
}
const typed = out => out.filter(d => d.startsWith('type:')).map(d => d.slice(5)).join('')
let r = session('hello there how are you'); is('every word is typed, with no wake word', typed(r.out) === 'hello there how are you', r.out)
is('nothing goes to the AI', !r.out.some(d => d.startsWith('think:')), r.out)
r = session('first sentence', 'second one'); is('the next sentence starts with a space', typed(r.out) === 'first sentence second one', r.out)
r = session('open Notepad please'); is('words that sound like commands are typed, not done', typed(r.out) === 'open Notepad please' && !r.out.some(d => d.startsWith('open:')), r.out)
r = session('Tiffany close the window'); is('even with her name in it', typed(r.out) === 'Tiffany close the window' && !r.out.includes('win:close'), r.out)
r = session('dear Sam press enter thanks for the note'); is('"press enter" makes a new line and typing goes on', r.out.includes('keys:enter') && typed(r.out) === 'dear Samthanks for the note' && r.out.indexOf('keys:enter') < r.out.indexOf('type:thanks'), r.out)
r = session('that is all stop typing open Chrome'); is('"stop typing" ends it, and nothing after it is done', typed(r.out) === 'that is all' && r.out.includes('dictate:off') && !r.out.some(d => d.startsWith('open:')), r.out)
is('and the listener is out of voice typing', r.L.dictating() === false)
r = session('stop typing', 'Tiffany open Chrome'); is('after it ends, she needs her name again and commands work', r.out.includes('dictate:off') && r.out.includes('open:1') && typed(r.out) === '', r.out)
r = session('one two', 'OFF', 'three four'); is('switched off (Win+H again, Stop): nothing more is typed', typed(r.out) === 'one two', r.out)
r = session('a word at a time'); is('a word is typed once the next one shows it is complete (or the sentence ends)', r.out.filter(d => d.startsWith('type:')).length === 5, r.out)
{ const out = []; const L = live({ fire: d => out.push(d), think: () => {} }); L.words({ text: 'hello there' }); L.end({ text: 'hello there' }); is('without voice typing, words are not typed', !out.some(d => d.startsWith('type:')), out) }
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
