// TikTok while Claude works (app/looks/shared/tiktok.js) against a stand-in window: it opens and closes only its own page. node tests/tiktok-test.mjs
import { tiktok } from '../app/looks/shared/tiktok.js'
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + x)) }
const make = (store = {}) => { const ears = {}, sent = []; let clock = 0; const set = tiktok({ on: (t, f) => { ears[t] = f }, host: m => sent.push(m), store, now: () => clock }); return { set, sent, store, tell: (t, m) => ears[t](m), later: ms => { clock += ms } } }
const tab = (url, more = {}) => ({ tabs: [{ id: 1, url, ...more }], active: 1 }), FEED = 'https://www.tiktok.com/foryou'
let w = make(); w.set(false, false); check('off: nothing is asked of the window', w.sent.length === 0)
w.set(true, false); check('work starts: it opens quietly on the feed', w.sent.length === 1 && w.sent[0].on === true && w.sent[0].quiet === true && w.sent[0].url === FEED, JSON.stringify(w.sent))
w.set(true, false); check('asked again: nothing more', w.sent.length === 1)
w.tell('browser', { on: true, n: 1 }); w.tell('browser.tabs', tab(FEED)); check('sound off: its tab is muted, once', w.sent.filter(m => m.mute === 1).length === 1); w.later(100); w.set(true, false); check('and not switched back while it waits', w.sent.filter(m => m.mute === 1).length === 1)
w.tell('browser.tabs', tab(FEED, { muted: true })); w.set(false, false); check('work ends: it is put away', w.sent.at(-1).on === false, JSON.stringify(w.sent.at(-1)))
w = make(); w.tell('browser', { on: true, n: 1 }); w.tell('browser.tabs', tab('https://example.com/')); w.set(true, true); w.set(false, true); check('you are using the browser: it is left alone', w.sent.length === 0, JSON.stringify(w.sent))
w = make(); w.set(true, true); w.tell('browser', { on: true, n: 1 }); w.tell('browser.tabs', tab('https://example.com/')); w.set(false, true); check('you went to another site: it is not closed', !w.sent.some(m => m.on === false), JSON.stringify(w.sent))
w = make(); w.set(true, true); w.tell('browser', { on: true, n: 1 }); w.tell('browser.tabs', tab('https://www.tiktok.com/login')); w.set(false, true); check('halfway through signing in: it stays', !w.sent.some(m => m.on === false))
w = make(); w.set(true, true); w.tell('browser', { on: true, n: 1 }); w.tell('browser', { on: false, n: 1 }); const n = w.sent.length; w.set(true, true); check('you closed it: it stays closed until the next piece of work', w.sent.length === n && !w.store.tiktok); w.set(false, true); w.set(true, true); check('then it opens again', w.sent.at(-1).on === true)
w = make(); w.set(true, true); w.tell('browser', { on: true, n: 1 }); w.tell('browser.tabs', tab('https://nottiktok.com/')); w.set(false, true); check('a look-alike address is not TikTok', !w.sent.some(m => m.on === false))
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)