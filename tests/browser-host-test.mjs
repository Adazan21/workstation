// The desktop's own browser, live: the real Browser class (src/Browser.cs, with Dock.cs) in a small program of its own, in a fresh WebView2 user data
// folder under temp (never the desktop's), with a local server standing in for the web (WebView2's own --host-resolver-rules point test names at it).
// It checks that the browser's profile shares the desktop's browser process but not its cookies, that the blocker stops the listed hosts (and lets
// them through when the shield is off), that Tiffany's hands work in the page's isolated world, that a purchase waits for the confirm card and only
// the person's yes sends it, that password boxes and bot checks are refused, that downloads land in the Downloads folder, that unpacked extensions
// work at this SDK, that tabs come back after Quit, and that the profile never signed in to an account by itself.
// node tests/browser-host-test.mjs   (needs the C# compiler and the WebView2 runtime; skipped without them)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; import { spawn, spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, '..'), APP = path.join(ROOT, 'app')
let good = 0, bad = 0; const check = (n, v, x = '') => { v ? good++ : bad++; console.log((v ? 'pass  ' : 'FAIL  ') + n + (v ? '' : '  ' + x)) }
const CSC = ['C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\Roslyn\\csc.exe', 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'].find(f => fs.existsSync(f))
if (!CSC) { console.log('skip  no C# compiler'); process.exit(0) }

/* ---- the stand-in web: every request is written down (host, path, cookie) */
const seen = [], page = (title, body) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`
const server = http.createServer((q, s) => {
  const host = (q.headers.host ?? '').split(':')[0], u = new URL(q.url, 'http://x'); seen.push({ host, path: u.pathname, method: q.method, cookie: q.headers.cookie ?? '' })
  const send = (type, body, extra = {}) => s.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', ...extra }).end(body)
  if (u.pathname === '/setcookie') return send('text/html', page('Desk', 'set'), { 'set-cookie': 'desk=1; Path=/; Max-Age=3600' })
  if (u.pathname === '/check') return send('text/html', page('Check', 'ok'))
  if (u.pathname === '/page.html') return send('text/html', page('The Weekend Planner', `<main><h1>Ten quiet things to do by the sea</h1><p>Brighton in winter is a different town, and the tide goes out a long way.</p><img src="http://ads.doubleclick.net:${port}/pixel.gif" alt=""><img src="/ok.gif" alt=""><script src="http://www.google-analytics.com:${port}/analytics.js"></script><script>document.documentElement.dataset.ga = window.ga && window.ga.loaded ? 'stand-in' : 'none'</script><p><a href="/file.zip">The walks map</a></p></main>`))
  if (/\.(gif)$/.test(u.pathname)) return send('image/gif', Buffer.from('R0lGODlhAQABAAAAACw=', 'base64'))
  if (u.pathname === '/analytics.js') return send('text/javascript', 'window.REAL_GA = 1')
  if (u.pathname === '/shop.html') return send('text/html', page('Checkout', `<h1>Checkout</h1><form method="post" action="/order"><label>Search the shop <input name="q"></label><label>Password <input type="password" name="pw"></label><button type="submit">Place order</button></form>`))
  if (u.pathname === '/order') return send('text/html', page('Thank you', '<h1>Thank you</h1>'))
  if (u.pathname === '/bot.html') return send('text/html', page('Check', `<p>One moment.</p><iframe src="/recaptcha/api2/anchor?k=x" width="304" height="78" title="reCAPTCHA"></iframe>`))
  if (u.pathname.startsWith('/recaptcha/')) return send('text/html', page('anchor', 'I am not a robot'))
  if (u.pathname === '/file.zip') return send('application/zip', Buffer.from('PK\x05\x06' + '\0'.repeat(18), 'binary'), { 'content-disposition': 'attachment; filename="walks.zip"' })
  s.writeHead(404).end()
})
await new Promise(r => server.listen(0, '127.0.0.1', r)); const port = server.address().port

/* ---- the program: Browser.cs driven as the desktop drives it */
const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'ws-browser-host-'))), exe = path.join(dir, 'Probe.exe'), main = path.join(dir, 'Probe.cs'), sb = path.join(dir, 'studio', 'browser'), ext = path.join(dir, 'ext')
for (const f of ['Microsoft.Web.WebView2.Core.dll', 'WebView2Loader.dll']) fs.copyFileSync(path.join(APP, f), path.join(dir, f))
fs.mkdirSync(sb, { recursive: true }); for (const f of ['page.js', 'find.js', 'block.txt']) fs.copyFileSync(path.join(APP, 'studio', 'browser', f), path.join(sb, f))
fs.mkdirSync(ext, { recursive: true }); fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Probe extension', version: '1.0', content_scripts: [{ matches: ['http://*/*'], js: ['cs.js'], run_at: 'document_end' }] })); fs.writeFileSync(path.join(ext, 'cs.js'), "document.documentElement.dataset.wsext = 'on'")
fs.writeFileSync(main, `using System; using System.Collections.Generic; using System.Drawing; using System.IO; using System.Linq; using System.Threading.Tasks; using System.Web.Script.Serialization; using System.Windows.Forms; using Microsoft.Web.WebView2.Core;
static class Probe {
  static void R(string k, object v) { Console.WriteLine("R " + k + "=" + Convert.ToString(v).Replace("\\r", " ").Replace("\\n", " ")); Console.Out.Flush(); }
  static readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 32 << 20 };
  static long Until() { return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + 30000; }
  static Dictionary<string, object> Q(params object[] kv) { var d = new Dictionary<string, object> { { "until", Until() } }; for (int i = 0; i < kv.Length; i += 2) d[(string)kv[i]] = kv[i + 1]; return d; }
  static Dictionary<string, object> P(string s) { try { return json.Deserialize<Dictionary<string, object>>(s); } catch { return new Dictionary<string, object>(); } }
  static async Task Nav(CoreWebView2 w, string u) { var t = new TaskCompletionSource<bool>(); EventHandler<CoreWebView2NavigationCompletedEventArgs> h = null; h = (a, b) => { w.NavigationCompleted -= h; t.TrySetResult(b.IsSuccess); }; w.NavigationCompleted += h; w.Navigate(u); await Task.WhenAny(t.Task, Task.Delay(15000)); }
  [STAThread] static void Main(string[] a) {
    var f = new Form { StartPosition = FormStartPosition.Manual, Location = new Point(-4000, -4000), Size = new Size(1400, 1000), ShowInTaskbar = false, FormBorderStyle = FormBorderStyle.None };
    f.Load += async (s, e) => { try { await Run(f, int.Parse(a[0]), a[1]); } catch (Exception x) { R("error", x.ToString()); } finally { Application.Exit(); } };
    Application.Run(f);
  }
  static string RefOf(Dictionary<string, object> read, string label) { var els = read.ContainsKey("els") ? read["els"] as System.Collections.ArrayList : null; if (els == null) return null; foreach (Dictionary<string, object> e in els) if (Convert.ToString(e["label"]).Contains(label)) return (string)e["ref"]; return null; }
  static async Task Run(Form f, int port, string dir) {
    var o = new CoreWebView2EnvironmentOptions(); o.AllowSingleSignOnUsingOSPrimaryAccount = false; o.AreBrowserExtensionsEnabled = true;
    o.AdditionalBrowserArguments = "--host-resolver-rules=\\"MAP *.test 127.0.0.1, MAP doubleclick.net 127.0.0.1, MAP *.doubleclick.net 127.0.0.1, MAP www.google-analytics.com 127.0.0.1\\"";
    R("sso", o.AllowSingleSignOnUsingOSPrimaryAccount);
    var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(dir, "udf"), o); Browser.Extensions = true; Browser.DownloadsTo = Path.Combine(dir, "Downloads"); Directory.CreateDirectory(Browser.DownloadsTo);
    var desk = await env.CreateCoreWebView2ControllerAsync(f.Handle); desk.Bounds = new Rectangle(0, 0, 400, 300); var D = desk.CoreWebView2;
    await Nav(D, "http://news.test:" + port + "/setcookie"); await Nav(D, "http://news.test:" + port + "/check");
    R("deskprofile", D.Profile.ProfileName); R("deskpid", D.BrowserProcessId); R("deskpath", D.Profile.ProfilePath);
    var said = new List<string>(); var eng = new List<string>();
    var b = new Browser(f, l => said.Add(l), l => eng.Add(l), () => { }, () => { }, u => R("elsewhere", u), Path.Combine(dir, "browsing"), true);
    b.Place(new Rectangle(0, 0, 1400, 1000), new Rectangle(0, 0, 1400, 1000), 0, true);
    await b.Show(env, true, false, "http://news.test:" + port + "/page.html"); await Task.Delay(800);
    var rd = P(await b.Do(Q("op", "read"))); R("read.ok", rd.ContainsKey("ok")); R("read.text", rd.ContainsKey("text") ? rd["text"] : json.Serialize(rd));
    R("test", await b.Test("document.documentElement.dataset.ga", Path.Combine(dir, "shot.png")));
    var tabs = said.LastOrDefault(l => l.Contains("\\"browser.tabs\\"")); R("tabs", tabs);
    // the shield off for this site: the ad host gets through; on again
    b.Use(new Dictionary<string, object> { { "shield", false } }); await Task.Delay(2500); R("shieldoff", said.LastOrDefault(l => l.Contains("\\"browser.tabs\\"")));
    b.Use(new Dictionary<string, object> { { "shield", true } }); await Task.Delay(1500);
    // downloads: a link to a file, clicked by Tiffany; never opened
    var dr = P(await b.Do(Q("op", "read"))); var dref = RefOf(dr, "walks map"); R("dlref", dref);
    if (dref != null) R("dlclick", await b.Do(Q("op", "click", "ref", dref))); await Task.Delay(2500); R("dl", said.LastOrDefault(l => l.Contains("\\"browser.dl\\"")));
    // the checkout: password refused, Place order waits for the card, only the yes sends it
    R("go", await b.Do(Q("op", "go", "url", "http://shop.test:" + port + "/shop.html")));
    var sr = P(await b.Do(Q("op", "read"))); var pw = RefOf(sr, "Password"); var buy = RefOf(sr, "Place order"); R("refs", pw + "," + buy);
    R("pw", await b.Do(Q("op", "type", "ref", pw, "text", "hunter2")));
    var c = P(await b.Do(Q("op", "click", "ref", buy))); R("click", json.Serialize(c)); await Task.Delay(800); R("afterclick", "x");
    R("card", said.LastOrDefault(l => l.Contains("\\"browser.confirm\\"")));
    var c2 = P(await b.Do(Q("op", "click", "ref", buy, "sure", true))); R("sneaky", json.Serialize(c2)); /* the engine cannot say sure: still a card */
    if (c2.ContainsKey("nonce")) b.Use(new Dictionary<string, object> { { "confirm", c2["nonce"] }, { "ok", false } });
    await Task.Delay(300); R("no", eng.LastOrDefault(l => l.Contains("browser.decided")));
    if (c.ContainsKey("nonce")) b.Use(new Dictionary<string, object> { { "confirm", c["nonce"] }, { "ok", true } });
    for (int i = 0; i < 60 && eng.Count(l => l.Contains("browser.decided")) < 2; i++) await Task.Delay(200); await Task.Delay(1200); R("yes", eng.LastOrDefault(l => l.Contains("browser.decided")));
    // a bot check: everything stops, no picture
    R("botgo", await b.Do(Q("op", "go", "url", "http://bot.test:" + port + "/bot.html"))); await Task.Delay(500);
    R("botread", await b.Do(Q("op", "read"))); var snap = await b.Do(Q("op", "snap")); R("botsnap", snap.Length > 300 ? snap.Substring(0, 300) : snap);
    // the visits went to the engine for history
    R("visits", eng.Count(l => l.Contains("\\"browser.visit\\"")));
    // extensions, in the browser's own profile, from a folder
    try { var op = env.CreateCoreWebView2ControllerOptions(); op.ProfileName = "browser"; var xc = await env.CreateCoreWebView2ControllerAsync(f.Handle, op); var X = xc.CoreWebView2; R("xpath", X.Profile.ProfilePath); R("xpid", X.BrowserProcessId);
      var added = await X.Profile.AddBrowserExtensionAsync(Path.Combine(dir, "ext")); R("extname", added.Name); await Nav(X, "http://news.test:" + port + "/check"); await Task.Delay(500);
      R("extran", await X.ExecuteScriptAsync("document.documentElement.dataset.wsext || 'no'")); var l = await X.Profile.GetBrowserExtensionsAsync(); R("extcount", l.Count); R("extnames", string.Join("|", l.Select(e => e.Name))); await added.RemoveAsync(); xc.Close(); } catch (Exception x) { R("exterr", x.Message); }
    // Quit browser: the pages are let go, the tabs come back next time
    b.Quit(); await Task.Delay(500); R("tabsfile", File.ReadAllText(Path.Combine(dir, "browsing", "tabs.json")));
    var said2 = new List<string>(); var b2 = new Browser(f, l => said2.Add(l), l => { }, () => { }, () => { }, u => { }, Path.Combine(dir, "browsing"), true);
    R("restored", await b2.Do(Q("op", "tabs"))); b2.Dispose(); desk.Close(); await Task.Delay(1500); R("done", 1);
  }
}`)
const c = spawnSync(CSC, ['-nologo', '-langversion:5', '-target:winexe', '-platform:x86', '-out:' + exe, '-r:' + path.join(dir, 'Microsoft.Web.WebView2.Core.dll'), '-r:System.Web.Extensions.dll', '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll', main, path.join(ROOT, 'src', 'Browser.cs'), path.join(ROOT, 'src', 'Dock.cs')], { encoding: 'utf8' })
check('the probe compiles with Browser.cs and Dock.cs (C# 5)', c.status === 0, (c.stdout + c.stderr).slice(0, 900))
if (c.status !== 0) { server.close(); process.exit(1) }
const out = await new Promise(ok => { const p = spawn(exe, [String(port), dir], { stdio: ['ignore', 'pipe', 'pipe'] }); let o = ''; p.stdout.on('data', d => { o += d }); p.stderr.on('data', d => { o += d }); const t = setTimeout(() => { p.kill(); o += '\nR timeout=1' }, 150000); p.on('exit', () => { clearTimeout(t); ok(o) }) })
const R = {}; for (const l of out.split(/\r?\n/)) { const m = /^R ([\w.]+)=(.*)$/.exec(l); if (m) R[m[1]] = m[2] }
const J = k => { try { return JSON.parse(R[k]) } catch { return null } }
if (R.error || R.timeout) console.log(out.slice(0, 3000))
check('the environment never signs in with the Windows account', R.sso === 'False')
const pid = /pid (\d+)/.exec(R.test ?? '')?.[1]
check("the browser's tabs use their own profile", /profile browser /.test(R.test ?? '') && R.deskprofile !== 'browser', R.test)
check("and share the desktop's browser process (lighter)", pid && pid === R.deskpid, `browser ${pid} desk ${R.deskpid}`)
const pg = seen.filter(s => s.path === '/page.html'), deskCheck = seen.find(s => s.path === '/check')
check("but not its cookies: the desktop's cookie never reached the browser", deskCheck?.cookie.includes('desk=1') && pg.length > 0 && pg.every(s => !s.cookie.includes('desk=1')), JSON.stringify([deskCheck, pg[0]]))
check("Tiffany's hands read the page, in its isolated world", R['read.ok'] === 'True' && /Ten quiet things to do by the sea/.test(R['read.text']), R['read.text'])
const firstAd = seen.findIndex(s => s.host === 'ads.doubleclick.net'), shieldOffAt = seen.findIndex((s, i) => s.path === '/page.html' && i > seen.findIndex(x => x.path === '/page.html'))
check('the blocker: the ad host was never asked while the shield was on', firstAd === -1 || firstAd > shieldOffAt, JSON.stringify(seen.slice(0, 12)))
check('the blocker: the analytics script got the stand-in, the real one was never asked', /\| "stand-in"$/.test(R.test ?? '') && !seen.slice(0, shieldOffAt > 0 ? shieldOffAt : seen.length).some(s => s.host === 'www.google-analytics.com'), R.test)
check("the blocker: the site's own picture still loaded", seen.some(s => s.path === '/ok.gif'))
check('the blocker counts what it stopped', (JSON.parse(R.tabs ?? '{}').blocked ?? 0) >= 2, R.tabs)
check('the shield off for the site: the ad host gets through', firstAd > 0 && JSON.parse(R.shieldoff ?? '{}').shield === false, JSON.stringify([firstAd, R.shieldoff?.slice(0, 200)]))
const dl = J('dl'), files = fs.existsSync(path.join(dir, 'Downloads')) ? fs.readdirSync(path.join(dir, 'Downloads')) : []
check('a download lands in the Downloads folder and shows in the strip', files.includes('walks.zip') && dl?.strip === true && dl.list?.[0]?.state === 'done' && dl.list[0].open === true, JSON.stringify([files, dl, R.dlclick]))
check('Tiffany refuses to type into the password box', J('pw')?.bad === 'secret' && J('pw').kind === 'password', R.pw)
const ck = J('click')
check('Place order is not pressed: a confirm card comes back instead', ck?.bad === 'confirm' && /^[0-9a-f]{24}$/.test(ck.nonce), R.click)
check('the card goes up in the desktop with what and where', /"browser\.confirm"/.test(R.card ?? '') && /Place order/.test(R.card) && /shop\.test/.test(R.card), R.card)
check('the engine saying sure changes nothing: still a card', J('sneaky')?.bad === 'confirm', R.sneaky)
check('No on the card: nothing pressed, the engine told', /"ok":false/.test(R.no ?? '') && /"bad":"no"/.test(R.no), R.no)
const orders = seen.filter(s => s.path === '/order' && s.method === 'POST')
check("Yes on the card: pressed once (never before, never twice), and the engine told", orders.length === 1 && /"ok":true,"r":\{"ok":true/.test(R.yes ?? ''), JSON.stringify([orders.length, R.yes]))
check('a bot check stops reading, and no picture is taken', J('botread')?.bad === 'captcha' && /"bad":"captcha"/.test(R.botsnap ?? '') && !/image/.test(R.botsnap ?? ''), R.botread + ' ' + R.botsnap)
check('visits go to the engine for history', +R.visits >= 3, R.visits)
check('extensions from a folder work at this SDK, in the browser profile', R.extname === 'Probe extension' && R.extran === '"on"' && (R.extnames ?? '').split('|').includes('Probe extension'), JSON.stringify([R.extname, R.extran, R.extnames, R.exterr]))
check('the extension profile is the same as the tabs\' and shares the process', R.xpid === R.deskpid && /browser$/i.test(R.xpath ?? ''), JSON.stringify([R.xpath, R.xpid]))
const tf = J('tabsfile'), rs = J('restored')
check('Quit browser keeps the tabs for next time', tf?.tabs?.length >= 1 && tf.tabs.some(t => /bot\.test/.test(t.url)), R.tabsfile)
check('they come back asleep (no page loaded until looked at)', rs?.ok && rs.tabs?.some(t => /bot\.test/.test(t.url) && t.asleep), R.restored)
/* the profiles never signed in by themselves: nothing about an account in their Preferences */
for (const [n, p] of [['desktop', R.deskpath], ['browser', R.xpath]]) { const f = p && path.join(p, 'Preferences'); let t = ''; try { t = fs.readFileSync(f, 'utf8') } catch {}
  const o = (() => { try { return JSON.parse(t) } catch { return null } })()
  check(`the ${n} profile shows no signed-in account`, !!o && !(o.account_info?.length) && !/"(email|last_username|account_id|gaia_id)":"[^"]+"/.test(t) && !o.signin?.allowed_on_next_startup === false || (!!o && !(o.account_info?.length) && !/"(email|last_username|account_id|gaia_id)":"[^"]+"/.test(t)), (t.match(/"account_info":[^\]]*\]/)?.[0] ?? (t ? 'no account_info' : 'no Preferences at ' + f))) }
check('the probe finished cleanly', R.done === '1' && !R.error && !R.timeout, R.error ?? '')
server.close(); await new Promise(r => setTimeout(r, 1500)); try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
