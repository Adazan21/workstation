// The chat's Markdown (link.js md) and code colours (code.js), in plain Node with a tiny stand-in for the page. node tests/md-test.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL } from 'node:url'
const SH = path.join(import.meta.dirname, '../app/looks/shared'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'md-'))
fs.copyFileSync(path.join(SH, 'code.js'), path.join(tmp, 'code.mjs')); fs.writeFileSync(path.join(tmp, 'link.mjs'), fs.readFileSync(path.join(SH, 'link.js'), 'utf8').replace("from './code.js'", "from './code.mjs'")); fs.writeFileSync(path.join(tmp, 'polish.mjs'), fs.readFileSync(path.join(SH, 'polish.js'), 'utf8').replace("from './link.js'", "from './link.mjs'"))
// just enough of a page: elements that remember what they were given, and a CSP like the Tiffany look's
class N { constructor(t) { this.tagName = t.toUpperCase(); this.kids = []; this.attrs = {}; this.className = ''; this.style = { cssText: '' }; const c = () => this.className.split(' ').filter(Boolean); this.classList = { add: x => { this.className = [...c(), x].join(' ') }, contains: x => c().includes(x), toggle: (x, on) => { this.className = (on ?? !c().includes(x)) ? [...c().filter(y => y !== x), x].join(' ') : c().filter(y => y !== x).join(' ') }, remove: x => { this.className = c().filter(y => y !== x).join(' ') } } }
  append(...k) { this.kids.push(...k) } setAttribute(k, v) { this.attrs[k] = String(v) } get textContent() { return this.kids.map(k => typeof k === 'string' ? k : k.textContent).join('') } }
const sent = [], ears = []
globalThis.window = { chrome: { webview: { postMessage: m => sent.push(m), addEventListener: (t, f) => ears.push(f) } } }; window.parent = window
globalThis.location = { href: 'https://workstation.local/jarvis/index.html', origin: 'https://workstation.local' }
let CSP = "default-src 'none'; script-src 'self'; img-src 'self' data: https://shared.cloudflare.steamstatic.com http://127.0.0.1:* https://*.epicgames.com"
globalThis.document = { createElement: t => new N(t), createElementNS: (_, t) => new N(t), querySelector: q => /Content-Security-Policy/.test(q) ? { content: CSP } : null, querySelectorAll: () => [] }
const { md, loads } = await import(pathToFileURL(path.join(tmp, 'link.mjs'))), { tokens, langOf } = await import(pathToFileURL(path.join(tmp, 'code.mjs')))
const html = n => typeof n === 'string' ? n : `<${n.tagName.toLowerCase()}${n.className ? ` class="${n.className}"` : ''}${Object.entries(n.attrs).map(([k, v]) => ` ${k}="${v}"`).join('')}${n.src ? ` src="${n.src}"` : ''}${n.href ? ` href="${n.href}"` : ''}>${n.kids.map(html).join('')}</${n.tagName.toLowerCase()}>`
let good = 0, bad = 0; const is = (name, ok, got) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + name + (ok ? '' : '\n        got ' + String(got).slice(0, 600))) }
const H = t => html(md(t))

let h = H('one\ntwo\n\nthree'); is('a single line break stays a line', h.includes('<p>one\ntwo</p><p>three</p>'), h)
h = H('# Big\n## Mid ##\n### Small\n#### Least'); is('headings keep their level', h.includes('<h1>Big</h1><h2>Mid</h2><h3>Small</h3><h4>Least</h4>'), h)
h = H('this is ~~gone~~ now'); is('strikethrough', h.includes('<s>gone</s>'), h)
h = H('- [ ] buy milk\n- [x] post it\n- plain'); is('task lists get tick boxes', /<ul class="mtasks"><li class="mtask"><i class="mtick" role="img" aria-label="To do"><\/i><span>buy milk<\/span><\/li><li class="mtask done"><i class="mtick on" role="img" aria-label="Done"><\/i><span>post it<\/span><\/li><li>plain<\/li><\/ul>/.test(h), h)
h = H('```js\nconst a = 1 // one\n```'); is('a code block names its language and has a copy chip', h.includes('<div class="mcode"><div class="mchead"><span class="mlang">JavaScript</span><button class="fchip copy"') && h.includes('<span class="hk">const</span>') && h.includes('<span class="hc">// one</span>'), h)
h = H('```rust\nfn main() {}\n```'); is('a language it does not know stays plain', h.includes('<span class="mlang">rust</span>') && h.includes('<code>fn main() {}</code>'), h)
h = H('~~~\nplain text\n~~~'); is('no language: plain, no name', h.includes('<span class="mlang"></span>') && h.includes('<code>plain text</code>'), h)
h = H('Open `C:\\work\\notes.txt` or [the site](https://example.com) or https://a.b/c'); is('paths and links still work', h.includes('<code class="path" title="Show it" data-path="C:\\work\\notes.txt">') && h.includes('href="https://example.com">the site</a>') && h.includes('href="https://a.b/c">https://a.b/c</a>'), h)
h = H('| A | B |\n|---|---|\n| 1 | **2** |'); is('tables still work', h.includes('<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td><b>2</b></td></tr></table>'), h)
h = H('**bold** and *soft* and `x*y*z`'); is('bold, italics and code', h.includes('<b>bold</b>') && h.includes('<em>soft</em>') && h.includes('<code>x*y*z</code>'), h)
h = H('![cover](https://shared.cloudflare.steamstatic.com/a.jpg)'); is('a picture the page may load shows', h.includes('<img class="mdpic"') && h.includes('alt="cover"') && h.includes('src="https://shared.cloudflare.steamstatic.com/a.jpg"') && h.includes('referrerPolicy="no-referrer"'), h)
h = H('![cover](https://tracker.example.com/a.jpg)'); is('a picture the page may not load becomes a link', h.includes('<a href="https://tracker.example.com/a.jpg">cover</a>') && !h.includes('<img'), h)
h = H('![dot](data:image/png;base64,iVBORw0KGgo=)'); is('a picture written into the reply shows', h.includes('<img class="mdpic"'), h)
sent.length = 0; h = H('![shot](C:\\Users\\me\\Pictures\\a b.png)'); H('again ![shot](C:\\Users\\me\\Pictures\\a b.png)')
is('a picture on this PC is asked for once', sent.length === 1 && JSON.parse(sent[0].slice(1)).t === 'md.pic' && JSON.parse(sent[0].slice(1)).path === 'C:\\Users\\me\\Pictures\\a b.png' && h.includes('<code class="path mpic"') && h.includes('data-pic="C:\\Users\\me\\Pictures\\a b.png"'), sent.join() + h)
ears.forEach(f => f({ data: { t: 'md.pic', path: 'C:\\Users\\me\\Pictures\\a b.png', data: 'data:image/png;base64,AAAA' } })); h = H('![shot](C:\\Users\\me\\Pictures\\a b.png)'); is('and shown from then on', h.includes('src="data:image/png;base64,AAAA"') && sent.length === 1, h)
h = H('![notes](C:\\work\\notes.txt)'); is('a file that is not a picture stays a path', h.includes('<code class="path" title="Show it" data-path="C:\\work\\notes.txt">notes</code>') && !h.includes('<img'), h)
is('the page rules are read the way the browser reads them', loads('http://127.0.0.1:47921/x.png') && loads('https://cdn.epicgames.com/x.png') && !loads('https://epicgames.com.evil.net/x.png') && !loads('https://example.com/x.png') && loads('https://workstation.local/a.png') && !loads('javascript:alert(1)'))

// each look's own rules, read from its page: pictures written into a reply always show, a stranger's server never does
for (const look of fs.readdirSync(path.join(SH, '..')).filter(l => fs.existsSync(path.join(SH, '..', l, 'index.html')))) {
  CSP = /Content-Security-Policy" content="([^"]+)"/.exec(fs.readFileSync(path.join(SH, '..', look, 'index.html'), 'utf8'))?.[1] ?? ''; const L = await import(pathToFileURL(path.join(tmp, 'link.mjs')) + '?' + look)
  is(`${look}: its page rules decide which pictures load`, L.loads('data:image/png;base64,AAAA') && !L.loads('https://tracker.example.com/a.png') && L.loads('https://workstation.local/x.png') === /img-src[^;]*'self'/.test(CSP) && L.loads('https://shared.cloudflare.steamstatic.com/a.jpg') === CSP.includes('https://shared.cloudflare.steamstatic.com'), CSP)
}
{ const { nice } = await import(pathToFileURL(path.join(tmp, 'polish.mjs'))), got = ['claude-opus-4-5-20251101', 'claude-sonnet-4-5', 'claude-3-5-sonnet-20241022', 'claude-opus-4-20250514', 'claude-haiku-4-5-20251001', 'qwen2.5-coder', '<synthetic>', undefined].map(nice)
  is('model names read plainly', JSON.stringify(got) === JSON.stringify(['Opus 4.5', 'Sonnet 4.5', 'Sonnet 3.5', 'Opus 4', 'Haiku 4.5', 'qwen2.5-coder', '', '']), JSON.stringify(got)) }

// code colours
const S = { js: 'const x = await go("a", 1.5) // c\nclass Foo {}', ts: 'let n: number = 0 as any', py: 'def f(s="x"):  # c\n    return None', cs: 'public class A { void M() { var s = $"{1}"; } }', json: '{"a": [1, true, "s"]}', css: '.a:hover { color: #fff; --x: 2px }', html: '<a href="x">don\'t</a><!-- c -->', sh: 'if [ -f "$HOME" ]; then echo ${A} --v; fi', ps1: '$x = Get-ChildItem -Path "C:\\a" # c', md: '# T\n- `c` **b**' }
for (const [l, src] of Object.entries(S)) is(`${l}: colours cover every character`, tokens(src, l).map(t => t[1]).join('') === src, JSON.stringify(tokens(src, l)))
const kinds = (src, l) => tokens(src, l).filter(t => t[0]).map(t => t[0] + ':' + t[1]).join(' ')
is('js kinds', kinds(S.js, 'js') === 'k:const k:await f:go s:"a" n:1.5 c:// c k:class t:Foo', kinds(S.js, 'js'))
is('json keys stand apart from text', kinds(S.json, 'json') === 'f:"a" n:1 n:true s:"s"', kinds(S.json, 'json'))
is('python names, notes and None', kinds(S.py, 'py') === 'k:def f:f s:"x" c:# c k:return n:None', kinds(S.py, 'py'))
is('powershell variables, commands and switches', kinds(S.ps1, 'ps1') === 'v:$x f:Get-ChildItem t:-Path s:"C:\\a" c:# c', kinds(S.ps1, 'ps1'))
is('css selectors, properties, colours', kinds(S.css, 'css') === 'f:.a t:color n:#fff v:--x n:2px', kinds(S.css, 'css'))
is('html tags and attributes; an apostrophe in text is not a string', kinds(S.html, 'html') === 'k:<a f:href s:"x" k:> k:</a k:> c:<!-- c -->', kinds(S.html, 'html'))
is('names for languages', langOf('JavaScript') === 'js' && langOf('tsx') === 'ts' && langOf('PowerShell') === 'ps1' && langOf('c#') === 'cs' && langOf('bash') === 'sh' && langOf('yaml') === null && langOf('') === null)
is('a language it does not know is one plain piece', JSON.stringify(tokens('a "b"', null)) === '[["","a \\"b\\""]]')
{ const big = 'const a = foo(bar, "baz") /* x */ + 12; // ok\n'.repeat(6000), t0 = performance.now(); tokens(big, 'js'); const ms = performance.now() - t0; is(`fast on a long reply (${Math.round(ms)} ms for ${Math.round(big.length / 1024)} KB)`, ms < 400, ms) }
{ const t0 = performance.now(); for (let i = 0; i < 200; i++) md('Some **text** with `code` and a [link](https://x.y).\n\n```py\ndef f():\n    return 1\n```\n- [ ] a\n- [x] b\n'); const ms = performance.now() - t0; is(`quick to draw again while a reply streams (${Math.round(ms)} ms for 200)`, ms < 1500, ms) }
fs.rmSync(tmp, { recursive: true, force: true }); console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
