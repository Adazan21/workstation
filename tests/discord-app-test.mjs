// Discord is the person's own Discord app: the built-in web Discord is gone, and every way in asks the window to bring the app forward or
// start it. Three parts, none of which starts Discord or opens a window on the person's screen:
//   1. by the text: nothing of the web Discord is left (its panel, its tools, its sign-in, its look), and each way in asks for the app.
//   2. the window's choice (src/Discord.cs, built here into a tiny program, never shown): how it starts Discord for the shell core
//      (apps.launch by its Start menu entry, else its own launcher with --processStart), and that no Discord means "not installed".
//   3. the real page in headless Edge (real engine, temp data, a stand-in window): the bar's Discord key and "Tiffany, open Discord" ask the
//      window to start the app, and "not installed" offers Discord's download page in the desktop's browser.
//   node tests/discord-app-test.mjs   (part 3 needs Microsoft Edge)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import readline from 'node:readline'; import { fileURLToPath } from 'node:url'
if (typeof WebSocket === 'undefined') { const r = spawnSync(process.execPath, ['--experimental-websocket', ...process.argv.slice(1)], { stdio: 'inherit' }); process.exit(r.status ?? 1) }
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app'), LOOKS = path.join(APP, 'looks')
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + String(x).slice(0, 500))) }
const nap = ms => new Promise(r => setTimeout(r, ms)), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8'), gone = f => !fs.existsSync(path.join(ROOT, f))

/* ---- 1. by the text */
const ws = read('src/Workstation.cs'), dc = read('src/Discord.cs'), dock = read('app/looks/shared/dock.js'), appjs = read('app/looks/shared/app.js'), games = read('app/looks/games/look.js'), eng = read('app/engine.mjs'), sai = read('app/studio/ai.mjs')
check('the web Discord\'s files are gone', ['app/looks/shared/discord.css', 'app/studio/discord.mjs', 'app/studio/discord/page.js'].every(gone))
check('Discord.cs holds no browser: no WebView2, no sign-in, no page scripts', !/WebView2|CoreWebView2|GlassPane|ExecuteScript|Navigate/.test(dc) && /static class DiscordApp/.test(dc))
check('the window keeps no web Discord: no panel, no tools, no peek, no tint, no dev hook', !/discordFrame|PeekDiscord|QuitDiscord|DiscordDo|"discord\.do"|"discord\.tint"|\/\/discord|new Discord\(/.test(ws))
check('the page draws no Discord panel and passes no Discord tool calls', !/discordpane|discord\.do|discord\.dock|CLYDE/.test(dock) && !/t: 'discord', frame/.test(dock))
check('the engine has no Discord tools and no Discord studio', !/studioDiscord|discord_read|discord_go|discord_draft|discord_snapshot/.test(eng + sai) && !/\bdiscord: \{/.test(sai))
check('Tiffany says plainly she no longer reads or drafts Discord messages', /I don't read or draft Discord messages any more\./.test(read('app/tiffany.md')) && /you never post there/.test(read('app/tiffany.md')))
check('the bar\'s Discord key asks for the app', /id: 'chat2'[^\n]*onclick: \(\) => host\(\{ t: 'discord', on: true \}\)/.test(appjs))
check('"Tiffany, open Discord" and "put Discord away" ask the window', /if \(text\.startsWith\('discord'\)\) return host\(\{ t: 'discord', on: !text\.endsWith\('off'\) \}\)/.test(appjs) && /open discord[^\n]*=page:discord/.test(read('app/live.mjs')))
check('game mode\'s Discord button asks for the app', /\$\('#discord'\)\.onclick = \(\) => host\(\{ t: 'discord', on: true \}\)/.test(games))
check('Settings\' Open asks for the app', /row\('Discord', [^\n]*host\(\{ t: 'discord', on: true \}\)/.test(read('app/looks/shared/settings.js')))
check('the setup\'s Discord step opens the app (after the setup), and the found-apps scene counts Discord as ready with nothing to open', /"id": "connect-discord",\s*"say": "Discord stays your own app\./.test(read('app/looks/setup/script.json')) && !/does-discord/.test(read('app/looks/setup/script.json')) && /id: 'discord'[^\n]*done: x => !!x\.app/.test(read('app/looks/shared/connect.js')) && !/discord/.test(read('app/looks/shared/openfor.js').replace(/\/\/\/ \(Discord is not one[^\n]*/, '')))
check('the window: an open Discord window comes forward; else the shell core starts it by its Start menu entry; else Windows does', /void UseDiscord\(/.test(ws) && /var h = DiscordApp\.Window\(\)/.test(ws) && /"do", "window\.focus"/.test(ws) && /if \(shell && link != null\) ShellDo\(DiscordApp\.Ask\(how\)/.test(ws) && /Process\.Start\(new ProcessStartInfo\(how\[0\], how\[1\]\)/.test(ws))
check('the window: not installed is told to the page that asked alone', /reply\(json\.Serialize\(new \{ t = "discord\.missing", url = DiscordApp\.Download \}\)\)/.test(ws) && /discord\.missing\\""\)\);/.test(ws) && /case "discord": UseDiscord\(q, bar\.Own\); return;/.test(ws) && /case "discord": if \(index == 0\) UseDiscord\(q, Own\); break;/.test(ws))
check('the window: putting it away only minimises (a call carries on); nothing closes Discord', /Win\.ShowWindow\(h, 6\)/.test(ws) && !/CloseMainWindow|\.Kill\(\)/.test(dc))
check('the old profile data is left alone (nothing deletes it)', !/Directory\.Delete[^\n]*discord/i.test(ws + dc))

/* ---- 2. the window's choice, built from src/Discord.cs */
const CSC = ['C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\Roslyn\\csc.exe', 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'].find(f => fs.existsSync(f))
if (!CSC) console.log('skip  no C# compiler'); else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-discord-app-')), exe = path.join(dir, 'pick.exe'), main = path.join(dir, 'Pick.cs')
  fs.writeFileSync(main, `using System; using System.IO; using System.Linq;
static class Pick { static int bad; static void Check(string n, bool v, string x = "") { if (!v) bad++; Console.WriteLine((v ? "pass  " : "FAIL  ") + n + (v ? "" : "  " + x)); }
  static string S(string[] a) { return a == null ? "null" : string.Join(" | ", a); }
  static int Main(string[] args) {
    string root = args[0], local = Path.Combine(root, "Local"), roaming = Path.Combine(root, "Roaming"); Directory.CreateDirectory(local); Directory.CreateDirectory(roaming);
    Check("no Discord here: not installed", DiscordApp.Start(local, roaming) == null); Check("no folders at all: not installed", DiscordApp.Start(null, null) == null);
    Directory.CreateDirectory(Path.Combine(local, "Discord", "app-1.0.9175")); File.WriteAllText(Path.Combine(local, "Discord", "app-1.0.9175", "Discord.exe"), "");
    Check("a version folder without its launcher is not an install", DiscordApp.Start(local, roaming) == null);
    File.WriteAllText(Path.Combine(local, "Discord", "Update.exe"), ""); var a = DiscordApp.Start(local, roaming);
    Check("installed, no Start menu entry: its own launcher with --processStart Discord.exe", a != null && a[0] == Path.Combine(local, "Discord", "Update.exe") && a[1] == "--processStart Discord.exe", S(a));
    var q = DiscordApp.Ask(a); Check("the shell core is asked apps.launch with the launcher and its arguments", (string)q["do"] == "apps.launch" && (string)q["path"] == a[0] && (string)q["args"] == "--processStart Discord.exe" && (string)q["id"] == "discord.open", string.Join(",", q.Select(kv => kv.Key + "=" + kv.Value)));
    var menu = Path.Combine(roaming, "Microsoft", "Windows", "Start Menu", "Programs", "Discord Inc"); Directory.CreateDirectory(menu); File.WriteAllText(Path.Combine(menu, "Discord.lnk"), "");
    a = DiscordApp.Start(local, roaming); Check("with its Start menu entry: that entry, as the launcher starts it", a != null && a[0] == Path.Combine(menu, "Discord.lnk") && a[1] == "", S(a));
    q = DiscordApp.Ask(a); Check("the shell core is asked apps.launch with the Start menu entry and no arguments", (string)q["do"] == "apps.launch" && (string)q["path"] == a[0] && !q.ContainsKey("args"));
    Directory.Delete(Path.Combine(local, "Discord"), true); Directory.CreateDirectory(Path.Combine(local, "DiscordPTB")); File.WriteAllText(Path.Combine(local, "DiscordPTB", "Update.exe"), "");
    a = DiscordApp.Start(local, roaming); Check("only Discord PTB: it is started instead", a != null && a[0] == Path.Combine(local, "DiscordPTB", "Update.exe") && a[1] == "--processStart DiscordPTB.exe", S(a));
    Check("the download page is Discord's own", DiscordApp.Download == "https://discord.com/download");
    return bad; } }`)
  const c = spawnSync(CSC, ['-nologo', '-target:exe', '-out:' + exe, '-r:System.Core.dll', path.join(ROOT, 'src', 'Discord.cs'), main], { encoding: 'utf8' })
  check('Discord.cs builds on its own', c.status === 0, c.stdout.slice(0, 1500))
  if (c.status === 0) { const r = spawnSync(exe, [path.join(dir, 'home')], { encoding: 'utf8', timeout: 30000, windowsHide: true }); process.stdout.write(r.stdout + r.stderr); good += (r.stdout.match(/^pass/gm) ?? []).length; bad += (r.stdout.match(/^FAIL/gm) ?? []).length; if (r.status !== 0 && !/^FAIL/m.test(r.stdout)) check('it ran to the end', false, String(r.status ?? r.error)) }
  fs.rmSync(dir, { recursive: true, force: true })
}

/* ---- 3. the real page */
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(f => fs.existsSync(f))
if (!EDGE) console.log('skip  Microsoft Edge is not installed'); else {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'discord-app-page-')), data = path.join(tmp, 'data'); fs.mkdirSync(data)
  fs.writeFileSync(path.join(data, 'prefs.json'), JSON.stringify({ v: 3, setupDone: true }))
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.ogg': 'audio/ogg' }
  const web = http.createServer((q, s) => { const f = path.join(LOOKS, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(LOOKS) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end() } s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s) }).listen(0)
  const E = spawn(process.execPath, [path.join(APP, 'engine.mjs')], { env: { ...process.env, WORKSTATION_DATA: data, WORKSTATION_EAR_URL: 'http://127.0.0.1:9/none', WORKSTATION_FAKE_CLAUDE: path.join(HERE, 'stand-ins/claude-ctl.mjs'), WORKSTATION_BRAIN: path.join(tmp, 'brain'), APPDATA: tmp, LOCALAPPDATA: tmp, USERPROFILE: tmp, HOME: tmp, HOMEPATH: tmp }, stdio: ['pipe', 'pipe', 'pipe'] })
  const hostSaid = []; let errs = ''; E.stderr.on('data', d => { errs += d })
  const prof = path.join(tmp, 'edge'); fs.mkdirSync(path.join(prof, 'Default'), { recursive: true }); fs.writeFileSync(path.join(prof, 'Default', 'Preferences'), JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }))
  const ed = spawn(EDGE, ['--headless=new', '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--disable-sync', '--disable-features=msImplicitSignin', '--window-size=1920,1080', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' })
  try {
    let port; for (let i = 0; i < 100 && !port; i++) { await nap(100); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0] } catch {} }
    const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'), sock = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => sock.onopen = r)
    let n = 0; const wait = new Map(); sock.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id) } else onEvent(m) }
    const cdp = (method, params = {}) => new Promise(r => { const id = ++n; wait.set(id, r); sock.send(JSON.stringify({ id, method, params })) })
    const js = async x => { const r = await cdp('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw Error(r.result.exceptionDetails.exception?.description ?? 'page error'); return r.result?.result?.value }
    const toPage = m => cdp('Runtime.evaluate', { expression: `(window.__wvL||[]).forEach(f => f({ data: ${JSON.stringify(m)} }))` })
    const logs = []; function onEvent(m) { if (m.method === 'Runtime.bindingCalled' && m.params.name === 'wsOut') { const s = m.params.payload; if (s[0] === 'E') E.stdin.write(s.slice(1) + '\n'); else hostSaid.push(JSON.parse(s.slice(1))) } if (m.method === 'Runtime.exceptionThrown') logs.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) }
    await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Runtime.addBinding', { name: 'wsOut' })
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `window.chrome = window.chrome || {}; window.chrome.webview = { postMessage: m => wsOut(String(m)), addEventListener: (t, f) => { if (t === 'message') (window.__wvL ??= []).push(f) } }` })
    readline.createInterface({ input: E.stdout }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } toPage(m) })
    await cdp('Page.navigate', { url: `http://127.0.0.1:${web.address().port}/jarvis/index.html` })
    await nap(1500); E.stdin.write('{"t":"hello"}\n')
    const until = async (f, ms = 30000) => { for (let i = 0; i < ms / 200; i++) { const v = await js(f).catch(() => null); if (v) return v; await nap(200) } return null }
    const up = await until(`!!document.querySelector('#chat2') && !document.querySelector('#setup') ? 1 : 0`)
    check('the desktop starts, with its Discord key', !!up, logs.join('\n') + errs.slice(-400))
    check('no Discord panel on the page, and nothing asks for one', await js(`!document.querySelector('#discordpane') && !document.querySelector('.dockpane.discord')`) && !hostSaid.some(m => m.t === 'discord' && (m.frame || m.peek || m.tint !== undefined || m.esc !== undefined)), JSON.stringify(hostSaid.filter(m => m.t === 'discord')))
    let h0 = hostSaid.length; await js(`document.querySelector('#chat2').click()`); await nap(300)
    check('the bar\'s Discord key asks the window to start the Discord app (or bring it forward)', hostSaid.slice(h0).some(m => m.t === 'discord' && m.on === true), JSON.stringify(hostSaid.slice(h0)))
    h0 = hostSaid.length; await toPage({ t: 'voicedo', kind: 'command', text: 'discord' }); await nap(200); await toPage({ t: 'voicedo', kind: 'command', text: 'discord off' }); await nap(300)
    check('"Tiffany, open Discord" asks for the app too, and "put Discord away" asks it to go down', hostSaid.slice(h0).some(m => m.t === 'discord' && m.on === true) && hostSaid.slice(h0).some(m => m.t === 'discord' && m.on === false), JSON.stringify(hostSaid.slice(h0)))
    await toPage({ t: 'discord', on: true, count: 0, app: true, installed: true }); await nap(200)
    check('the window\'s word that Discord is running changes nothing on the page', await js(`!document.querySelector('.dlg-wrap') && !document.querySelector('#discordpane')`))
    h0 = hostSaid.length; await toPage({ t: 'discord.missing', url: 'https://discord.com/download' })
    const dlg = await until(`(d => d && /Discord isn\u2019t installed/.test(d.textContent) && /Get Discord/.test(d.textContent) ? d.textContent : 0)(document.querySelector('.dlg-wrap.on .dlg'))`, 5000)
    check('not installed: the page says so plainly and offers Discord\'s download page', !!dlg, await js(`document.querySelector('.dlg-wrap')?.outerHTML ?? 'no dialog'`))
    await js(`[...document.querySelectorAll('.dlg-wrap.on .dlg .btn')].find(b => b.textContent === 'Get Discord')?.click()`); await nap(400)
    check('Get Discord opens the download page in the desktop\'s browser', hostSaid.slice(h0).some(m => m.t === 'browser' && m.on === true && m.url === 'https://discord.com/download') && await js(`!document.querySelector('.dlg-wrap.on')`), JSON.stringify(hostSaid.slice(h0)))
    h0 = hostSaid.length; await toPage({ t: 'discord.missing', url: 'https://discord.com/download' }); await until(`document.querySelector('.dlg-wrap.on .dlg') ? 1 : 0`, 5000)
    await js(`[...document.querySelectorAll('.dlg-wrap.on .dlg .btn')].find(b => b.textContent === 'Not now')?.click()`); await nap(400)
    check('Not now opens nothing', !hostSaid.slice(h0).some(m => m.t === 'browser') && await js(`!document.querySelector('.dlg-wrap.on')`), JSON.stringify(hostSaid.slice(h0)))
    check('no page errors', !logs.length, logs.join('\n'))
    await cdp('Browser.close').catch(() => {}); sock.close()
  } catch (e) { check('the page checks ran', false, e.stack) } finally { ed.kill(); E.kill(); web.close(); await nap(400); try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch {} }
}
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
