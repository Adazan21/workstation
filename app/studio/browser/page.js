/* Tiffany's hands inside Workstation's own browser (src/Browser.cs). Browser.cs reads this file afresh for each call and runs it once in the open
   page, in an isolated world of its own ('tiffany'): the page's own scripts cannot see it or change what it sees, and it sees the real page and the
   browser's own built-ins even when the page has patched its own. The answer is JSON text: { ok: true, ... } or { bad: <why>, ... }.
   op: 'gate' (only the checks below), 'read' { max, els }, 'click' { ref, sure }, 'type' { ref, text, enter, sure }.

   HARD RULES. She acts for the person, so she never does what they have not asked for, and never what only they may do:
   - It runs ONLY when one of her tools is called: nothing stays behind, watches or repeats (no repeating timers, no observers or listeners left
     running). The one thing kept between calls is what the last 'read' found, on this world's own globalThis.__tiffany, which the page cannot see.
   - It never touches cookies or storage of any kind, never makes a network call, never navigates by itself, never runs or reads the page's own code.
   - It clicks only in 'click' (one .click() in the whole file), types only in 'type', submits only with Enter in 'type' (form.requestSubmit, after
     every check below), and sends no key but that Enter. No made-up mouse, paste or drag events.
   - Secrets are never typed and never read: password, card and one-time-code boxes are refused even when the person said yes, and their values
     never leave the page.
   - Money moves (send, transfer, withdraw, trade, bet, ...) are never pressed, even when the person said yes: those they do themselves.
   - Buying and account changes need the person's yes on the confirm card in the desktop (sure: true from Browser.cs). This script never says yes by
     itself: without it the answer is { bad: 'confirm' } and nothing is pressed or sent.
   - A bot check on screen (reCAPTCHA, hCaptcha, Cloudflare, ...) stops every op before anything else: those are for the person, never for her. */
async (op, arg) => {
  const say = o => JSON.stringify(o)
  try {
    arg = arg && typeof arg === 'object' && !Array.isArray(arg) ? arg : {}
    const T = globalThis.__tiffany ??= { refs: new Map() }
    const wait = ms => new Promise(r => setTimeout(r, ms))
    const sq = s => String(s ?? '').replace(/\s+/g, ' ').trim(), clip = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s

    /* ---- the page as drawn: the flat tree (open shadow roots and their slots included), what is on screen, what each thing is called */
    const up = n => n.parentElement ?? (n.parentNode?.nodeType === 11 ? n.parentNode.host ?? null : null)
    const kids = n => { if (n.shadowRoot) return n.shadowRoot.childNodes; if (n.localName === 'slot') { const a = n.assignedNodes({ flatten: true }); if (a.length) return a } return n.childNodes }
    const role = el => (el.getAttribute('role') ?? '').trim().split(/\s+/)[0].toLowerCase()
    const big = el => { const r = el.getBoundingClientRect(); return r.width >= 1 && r.height >= 1 }
    const drawn = el => !!el?.isConnected && el.ownerDocument === document && (el.checkVisibility ? el.checkVisibility({ checkVisibilityCSS: true, visibilityProperty: true }) : el.getClientRects().length > 0) && (big(el) || [...el.children].some(big))
    const shown = el => { if (!drawn(el)) return false; for (let n = el; n; n = up(n)) if (n.hidden || n.inert || n.getAttribute('aria-hidden') === 'true') return false; return true }
    const spot = el => shown(el) ? el : el.localName === 'input' && /^(checkbox|radio)$/.test(el.type) ? [...(el.labels ?? [])].find(shown) ?? null : null /* a styled tick box hides its input: its label is what you press */
    const BTNIN = el => el.localName === 'input' && /^(submit|button|reset|image)$/.test(el.type)
    const FIELD = el => el.localName === 'input' ? !/^(hidden|submit|button|reset|image|checkbox|radio|file|range|color)$/.test(el.type) : el.localName === 'textarea' || el.localName === 'select' || el.isContentEditable || /^(textbox|searchbox|combobox)$/.test(role(el))
    const isBox = el => { const t = el.localName; if (t === 'input') return /^(text|search|email|url|tel|number|password)$/.test(el.type); if (t === 'textarea') return true; if (t === 'select' || t === 'button') return false; return (el.isContentEditable && !up(el)?.isContentEditable) || /^(textbox|searchbox|combobox)$/.test(role(el)) }
    const dis = el => el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true'
    const ro = el => el.readOnly === true || el.getAttribute('aria-readonly') === 'true'
    const inner = el => sq(el.innerText) || sq([...el.querySelectorAll('img[alt], [aria-label], svg title')].map(n => n.getAttribute('alt') ?? n.getAttribute('aria-label') ?? n.textContent).join(' '))
    const labelText = l => { let s = ''; const w = n => { for (const c of n.childNodes) { if (c.nodeType === 3) s += c.nodeValue; else if (c.nodeType === 1 && !/^(input|select|textarea|button|script|style|option)$/.test(c.localName) && !c.isContentEditable) w(c) } }; w(l); return s } /* a label's own words, never the box inside it */
    const named = el => { /* the accessible name: aria-labelledby, aria-label, its label, its words (or a button's value), title, alt, placeholder */
      const root = el.getRootNode(), by = (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean).map(id => root.getElementById?.(id) ?? document.getElementById(id)).filter(Boolean)
      let s = sq(by.map(n => n.innerText || n.textContent).join(' ')) || sq(el.getAttribute('aria-label'))
      const field = /^(input|textarea|select)$/.test(el.localName) || el.isContentEditable || /^(textbox|searchbox)$/.test(role(el)) /* a box's words are what is typed in it, never its name */
      if (!s && field && !BTNIN(el) && el.labels?.length) s = sq([...el.labels].map(labelText).join(' '))
      if (!s && BTNIN(el)) s = sq(el.type === 'image' ? el.getAttribute('alt') || 'Submit' : el.value || (el.type === 'submit' ? 'Submit' : el.type === 'reset' ? 'Reset' : ''))
      if (!s && !field) s = inner(el)
      if (!s) s = sq(el.getAttribute('title'))
      if (!s && (el.localName === 'img' || el.localName === 'area')) s = sq(el.getAttribute('alt'))
      if (!s) s = sq(el.getAttribute('placeholder') ?? el.getAttribute('aria-placeholder') ?? el.getAttribute('data-placeholder'))
      return clip(s, 80)
    }

    /* ---- secrets: never typed into, their values never read */
    const PW = /pass(word|code|phrase)?\b|passw(or)?d|passwort|kennwort|mot de passe|contrase(ñ|n)a|senha|wachtwoord|pwd|\bpw\b|\bpin( ?code)?\b/i
    const CARD = /card.?(number|no|num)|cc.?(num|number)|\bcvv|\bcvc|\bcsc\b|security.?code|expir|exp.?(month|year|date)|\biban\b|sort.?code|account.?number|routing|\bmm ?\/ ?yy/i
    const CODE = /\botp\b|one.?time|2fa|totp|mfa|verification.?code|auth(entication)?.?code|sms.?code|security.?code|two.?factor|\b(6|six)[ -]digit/i
    const ident = s => String(s ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-.:[\]]+/g, ' ') /* newPassword, card_number, cc-exp: words */
    const secretOf = el => {
      if (!FIELD(el)) return null
      const ac = (el.getAttribute('autocomplete') ?? '').toLowerCase()
      const s = [el.getAttribute('name'), el.id, ac].map(ident).join(' ') + ' ' + [named(el), el.getAttribute('placeholder'), el.getAttribute('aria-label'), el.getAttribute('aria-placeholder'), el.getAttribute('data-placeholder')].join(' ')
      if ((el.localName === 'input' && el.type === 'password') || /\b(current|new)-password\b/.test(ac) || PW.test(s)) return 'password'
      if (/\bone-time-code\b/.test(ac)) return 'code'
      if (/(^|\s)cc-/.test(ac) || CARD.test(s)) return 'card'
      if (CODE.test(s)) return 'code'
      return null
    }

    /* ---- risk: buying and account changes wait for the person's yes; money moves are theirs alone */
    const MONEY = /\b(send money|send [$€£]\s?\d+|transfer( money| funds)?|withdraw|deposit|trade|sell|place (a |your )?bet|bet now|wager|cash out|buy (btc|bitcoin|eth|ethereum|crypto|stocks?|shares))\b/i
    const ACCT = /\b((delete|deactivate|close|remove|cancel)( my| your| the)? (account|profile|subscription|membership|plan)|change( my| your)? (password|email|e-mail|phone( number)?|username|plan)|update( my| your)? (password|email|e-mail|payment|billing|card|plan)|reset (my |your )?password|sign out (of )?all|log out (of )?all|delete (all|everything)|permanently delete)\b/i
    const BUY = /\b(buy( it| now)?|pay( now| with| [$€£]?\d+)?|purchase|checkout|check out|place( your| my)? order|order now|complete( your| my)? (order|purchase|payment)|submit (order|payment)|confirm( and)? (order|purchase|payment|pay|booking)|subscribe|start (your |my )?(free )?(trial|membership|subscription)|upgrade( now| plan)?|donate|book now|reserve|rent now|bid|add (a )?(card|payment method)|save (card|payment)|1-click|one-click)\b/i
    const ONWARD = /\b(add(ed)? to (the |your |my )?(basket|cart|bag|trolley)|(proceed|continue|go) to (the )?(checkout|basket|cart|bag)|view (your )?(basket|cart|bag))\b/gi /* these only move you on */
    const SIGNIN = /\b(sign|log)[ -]?(in|on)\b|\blogin\b/i, PAYPATH = /checkout|payment|billing|purchase|\/order|subscribe/i
    const submitty = el => el.localName === 'button' || (el.localName === 'input' && /^(submit|image|button)$/.test(el.type)) || role(el) === 'button'
    const formOf = el => el.form ?? el.closest('form')
    const fieldsOf = f => f ? [...f.elements].filter(x => !/^(button|fieldset|output|object)$/.test(x.localName) && !(x.localName === 'input' && /^(hidden|submit|button|reset|image|checkbox|radio)$/.test(x.type))) : []
    const submitterOf = f => [...f.elements].find(x => (x.localName === 'button' && x.type === 'submit') || (x.localName === 'input' && /^(submit|image)$/.test(x.type))) ?? null
    const riskWords = el => [named(el), FIELD(el) ? '' : clip(sq(el.innerText), 300), BTNIN(el) ? el.value : '', el.getAttribute('title'), el.getAttribute('aria-label'), el.getAttribute('alt')].join(' ')
    const judge = (w, press, f) => { /* w: everything the control says it is; press: a button-like control; f: its form */
      if (MONEY.test(w)) return 'money'
      if (ACCT.test(w)) return 'account'
      const rest = w.replace(ONWARD, ' '), onward = rest !== w
      if (BUY.test(rest)) return 'buy'
      if (!press) return null
      const fs = fieldsOf(f)
      if (fs.some(x => secretOf(x) === 'card')) return 'buy'
      if (!onward && PAYPATH.test(location.pathname)) return 'buy'
      const pw = fs.filter(x => secretOf(x) === 'password') /* a password with other boxes is an account form; signing in with one password is fine */
      if (pw.length && fs.some(x => !pw.includes(x) && shown(x)) && !(pw.length === 1 && SIGNIN.test(w))) return 'account'
      return null
    }
    const clickRisk = el => judge(riskWords(el), submitty(el), formOf(el))
    const enterRisk = el => { /* what pressing Enter in this box would send */
      const f = formOf(el)
      if (!f) return PAYPATH.test(location.pathname) ? { why: 'buy', what: 'Press Enter' } : null
      const sb = submitterOf(f), why = judge(sb ? riskWords(sb) : '', true, f)
      return why ? { why, what: (sb && named(sb)) || 'Submit the form' } : null
    }

    /* ---- the bot-check gate, before anything else */
    const CAPF = [[/recaptcha\/(api2|enterprise)\/(anchor|bframe)/i, 'reCAPTCHA'], [/hcaptcha\.com/i, 'hCaptcha'], [/challenges\.cloudflare\.com/i, 'Cloudflare check'], [/arkoselabs|funcaptcha|captcha-delivery\.com|geetest/i, 'bot check']]
    const CAPE = [['.g-recaptcha', 'reCAPTCHA'], ['.h-captcha', 'hCaptcha'], ['.cf-turnstile, #challenge-form, #challenge-running, #cf-challenge-running', 'Cloudflare check'], ['#px-captcha', 'bot check']]
    const BOTWORDS = /verify (that )?you are (a )?human|i['’]?m not a robot|are you a robot|unusual traffic from your (computer|network)|press (and|&) hold/i
    const bot = () => {
      const there = (n, min) => { if (!drawn(n)) return false; const r = n.getBoundingClientRect(); return r.width >= min && r.height >= min && r.bottom + scrollY > 0 && r.right + scrollX > 0 }
      for (const f of document.querySelectorAll('iframe')) {
        const src = f.src || f.getAttribute('src') || '', hit = CAPF.find(([re]) => re.test(src))
        if (hit && !/[?&#]size=invisible|checkbox-invisible/i.test(src) && !f.closest('.grecaptcha-badge') && there(f, 30)) return hit[1] /* the invisible v3 badge is not a check */
      }
      for (const [sel, what] of CAPE) for (const n of document.querySelectorAll(sel)) if (!n.matches('button, input, [data-size="invisible" i]') && !n.closest('.grecaptcha-badge') && there(n, 1)) return what
      if (/^\s*(just a moment|attention required! \| cloudflare)/i.test(document.title)) return 'Cloudflare check'
      if (/(^|\.)google\.[a-z.]+$/i.test(location.hostname) && /^\/sorry\//.test(location.pathname)) return 'bot check'
      const t = document.body?.innerText ?? ''
      if (t.length < 6000 && BOTWORDS.test(t)) return 'bot check' /* a check page is short; a long article that mentions robots is not one */
      return null
    }
    const shut = bot(); if (shut) return say({ bad: 'captcha', what: shut })

    const pick = ref => { const el = typeof ref === 'string' ? T.refs.get(ref) : null; return el && el.isConnected && el.ownerDocument === document ? el : null }
    const settle = async from => { /* up to 1.5 s for the page to move on or go quiet; the watcher goes with it */
      const t0 = Date.now(); let last = t0
      const mo = new MutationObserver(() => { last = Date.now() })
      mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true })
      try { for (;;) { await wait(50); const t = Date.now(); if (location.href !== from) { await wait(250); return } if (t - t0 >= 1500 || (t - t0 >= 250 && t - last >= 300)) return } } finally { mo.disconnect() }
    }

    if (op === 'gate') return say({ ok: true, url: location.href, title: document.title })

    if (op === 'read') {
      const num = (v, lo, hi, d) => v == null ? d : (typeof v === 'number' || (typeof v === 'string' && /^\s*\d+\s*$/.test(v))) && Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : NaN
      const max = num(arg.max, 2000, 20000, 12000), cap = num(arg.els, 10, 200, 120)
      if (Number.isNaN(max) || Number.isNaN(cap)) return say({ bad: 'arg' })

      /* the words, in reading order: '#' headings, '- ' list items, table rows joined with ' | ', blank lines between paragraphs; nothing hidden, nothing typed in boxes */
      const NOTEXT = /^(script|style|noscript|template|svg|canvas|math|input|textarea|select|option|optgroup|datalist|iframe|frame|object|embed|video|audio|img|picture|map|head|title|meta|link|base)$/
      const PRE = st => /^(pre|break-spaces)/.test(st.whiteSpace)
      let out = [], cur = '', pfx = '', kind = 'p', size = 0, full = false, depth = 0, cell = 0, lid = 0, tid = 0 /* which list and table a line is in */
      const add = (s, pre) => { if (!pre) { s = s.replace(/[ \t\n\r\f]+/g, ' '); if (s[0] === ' ' && (!cur || / $|\n$/.test(cur))) s = s.slice(1) } cur += s }
      const flush = () => { const t = cur.replace(/[ \t]+\n/g, '\n').replace(/^\s+|\s+$/g, ''); cur = ''; if (!t) return; const b = { k: kind, t: pfx + t }; out.push(b); pfx = ''; if (!cell && (size += b.t.length + 2) > 3 * max + 10) full = true }
      const row = tr => {
        const cells = []
        for (const td of tr.children) {
          if (!/^t[dh]$/.test(td.localName) || td.hidden) continue
          const st = getComputedStyle(td); if (st.display === 'none') continue
          const keep = out, k0 = kind; out = []; cur = ''; pfx = ''; cell++
          walk(td, st.visibility === 'visible', PRE(st)); flush()
          cells.push(out.map(b => b.t.replace(/^#+ |^ *- /, '')).join(' ').replace(/\s*\n\s*/g, ' ')); out = keep; kind = k0; cell--
        }
        if (cells.some(Boolean)) { const k0 = kind; kind = 'tr' + tid; cur = cells.join(' | '); flush(); kind = k0 }
      }
      const walk = (n, vis, pre) => {
        for (const c of kids(n)) {
          if (full) return
          if (c.nodeType === 3) { if (vis) add(c.nodeValue, pre); continue }
          if (c.nodeType !== 1) continue
          const t = c.localName
          if (t === 'br') { cur += '\n'; continue }
          if (NOTEXT.test(t) || c.isContentEditable || c.hidden || c.getAttribute('aria-hidden') === 'true') continue
          const st = getComputedStyle(c), d = st.display
          if (d === 'none') continue
          if (d !== 'contents') { if (!c.getClientRects().length) continue; const r = c.getBoundingClientRect(); if (r.width * r.height === 0 && /hidden|clip/.test(st.overflow)) continue }
          const v = st.visibility === 'visible', p = PRE(st), k0 = kind
          const h = /^h[1-6]$/.test(t) ? +t[1] : role(c) === 'heading' ? Math.min(6, Math.max(1, Math.round(+c.getAttribute('aria-level')) || 2)) : 0
          if (h || t === 'li') { flush(); kind = h ? 'h' : 'li' + lid; pfx = h ? '#'.repeat(h) + ' ' : '  '.repeat(Math.max(0, depth - 1)) + '- '; walk(c, v, p); flush(); pfx = ''; kind = k0; continue }
          if (t === 'ul' || t === 'ol') { flush(); if (!depth) lid++; depth++; walk(c, v, p); flush(); depth--; continue }
          if (t === 'tr') { flush(); row(c); continue }
          if (t === 'table') tid++
          const block = !/^(inline|contents|ruby)/.test(d)
          if (block) flush()
          walk(c, v, p)
          if (block) flush()
        }
      }
      const long = n => sq(n.innerText).length >= 200
      const arts = [...document.querySelectorAll('article')].filter(shown)
      const root = [...document.querySelectorAll('main, [role="main" i]')].find(n => shown(n) && long(n)) ?? (arts.length === 1 && long(arts[0]) ? arts[0] : null) ?? document.body ?? document.documentElement
      const rs = getComputedStyle(root); walk(root, rs.visibility === 'visible', PRE(rs)); flush()
      let text = ''; out.forEach((b, i) => { const a = out[i - 1]; text += (a ? (a.k === b.k && /^(li|tr)/.test(b.k) ? '\n' : '\n\n') : '') + b.t })
      text = text.replace(/\u00a0/g, ' ')
      const cut = text.length > max; if (cut) text = text.slice(0, max)

      /* the things you can press or type in, in document order, each with a ref for click and type */
      const ACT = /^(button|link|checkbox|radio|tab|menuitem|menuitemcheckbox|menuitemradio|option|switch|combobox|textbox|searchbox)$/
      const act = el => { const t = el.localName; if (ACT.test(role(el))) return true; if (t === 'a' || t === 'area') return el.hasAttribute('href'); if (t === 'input') return el.type !== 'hidden'; if (/^(button|select|textarea|summary)$/.test(t)) return true; return el.isContentEditable && !up(el)?.isContentEditable }
      const kindOf = el => {
        const t = el.localName, r = role(el), ty = t === 'input' ? el.type : ''
        if (/^(checkbox|switch|menuitemcheckbox)$/.test(r) || ty === 'checkbox') return 'check'
        if (/^(radio|menuitemradio)$/.test(r) || ty === 'radio') return 'radio'
        if (r === 'tab') return 'tab'; if (r === 'option') return 'option'; if (r === 'menuitem') return 'item'
        if (t === 'select' || r === 'listbox') return 'select'
        if (isBox(el)) return 'box'
        if (r === 'link' || ((t === 'a' || t === 'area') && r !== 'button')) return 'link'
        return 'button'
      }
      const all = [], visit = n => { for (const c of kids(n)) { if (c.nodeType !== 1 || c.localName === 'template' || c.localName === 'iframe') continue; if (act(c) && spot(c)) all.push(c); visit(c) } }
      visit(document.documentElement)
      T.refs = new Map()
      const els = all.slice(0, cap).map((el, i) => {
        const ref = 'e' + (i + 1), o = { ref, kind: kindOf(el), label: named(el) }; T.refs.set(ref, el)
        if (el.localName === 'input' || el.localName === 'button') o.type = el.type
        const secret = secretOf(el)
        if (!secret && (o.kind === 'box' || o.kind === 'select')) { const v = clip(sq(el.localName === 'select' ? [...el.selectedOptions].map(x => x.label).join(', ') : el.localName === 'input' || el.localName === 'textarea' ? el.value : el.innerText), 80); if (v) o.value = v }
        if (el.localName === 'a' || el.localName === 'area') { const h = el.href; if (h && !/^\s*javascript:/i.test(h)) o.href = h.slice(0, 200) }
        if (dis(el) || (o.kind === 'box' && ro(el))) o.off = true
        if (el.localName === 'input' && /^(checkbox|radio)$/.test(el.type) ? el.checked : ['aria-checked', 'aria-selected', 'aria-pressed'].some(a => el.getAttribute(a) === 'true')) o.on = true
        if (secret) o.secret = secret
        const risky = clickRisk(el) || (isBox(el) ? enterRisk(el)?.why : null); if (risky) o.risky = risky /* on a box: what pressing Enter there would need */
        return o
      })
      return say({ ok: true, url: location.href, title: document.title, text, cut, els, more: all.length - els.length })
    }

    if (op === 'click') {
      const el = pick(arg.ref); if (!el) return say({ bad: 'stale' })
      const at = spot(el); if (!at) return say({ bad: 'hidden' })
      if (dis(el)) return say({ bad: 'off' })
      const what = named(el) || el.localName, why = clickRisk(el)
      if (why === 'money') return say({ bad: 'handsoff', what })
      if (why && arg.sure !== true) return say({ bad: 'confirm', what, why, site: location.hostname })
      const from = location.href
      at.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
      at.click()
      await settle(from)
      return say({ ok: true, what, url: location.href })
    }

    if (op === 'type') {
      const el = pick(arg.ref); if (!el) return say({ bad: 'stale' })
      const kind = secretOf(el); if (kind) return say({ bad: 'secret', kind })
      const text = arg.text == null ? '' : typeof arg.text === 'string' ? arg.text : typeof arg.text === 'number' && Number.isFinite(arg.text) ? String(arg.text) : null
      if (text === null) return say({ bad: 'text' })
      if (text.length > 4000) return say({ bad: 'long' })
      if (!isBox(el)) return say({ bad: 'notbox' })
      if (!shown(el)) return say({ bad: 'hidden' })
      if (dis(el) || ro(el)) return say({ bad: 'off' })
      const enter = arg.enter === true, sure = arg.sure === true, what = named(el) || 'the box'
      const er0 = enter ? enterRisk(el) : null; if (er0?.why === 'money') return say({ bad: 'handsoff', what: er0.what })
      const native = el.localName === 'input' || el.localName === 'textarea', root = el.getRootNode(), now = () => native ? el.value : el.innerText ?? ''
      const before = now()
      /* one synchronous step from here until the words are in: the page's own code can run only inside focus(), so everything is checked again after it */
      el.focus({ preventScroll: true })
      if (native) el.select(); else { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r) }
      if (root.activeElement !== el) return say({ bad: native ? 'focus' : 'notbox' })
      const again = secretOf(el); if (again) return say({ bad: 'secret', kind: again })
      if (!isBox(el)) return say({ bad: 'notbox' })
      if (dis(el) || ro(el)) return say({ bad: 'off' })
      document.execCommand('insertText', false, text) /* the browser's own typing: the page sees it as typed words */
      let got = now()
      if (native && got !== text && (got === before || got === before + text) && !secretOf(el)) { /* the page ignored it: set the value the way the browser does, and say so */
        Object.getOwnPropertyDescriptor(el.localName === 'input' ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype, 'value').set.call(el, text)
        el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
        got = now()
      }
      if (sq(got) === sq(before) && sq(text) !== sq(before)) return say({ bad: 'stuck' })
      let sent = false
      if (enter) {
        await wait(50) /* the page catches up with the words; then every check again, because it may have changed meanwhile */
        if (!el.isConnected) return say({ bad: 'stale' })
        const er = enterRisk(el)
        if (er?.why === 'money') return say({ bad: 'handsoff', what: er.what })
        if (er && !sure) return say({ bad: 'confirm', what: er.what, why: er.why, site: location.hostname }) /* the words stay typed; nothing is sent */
        const f = formOf(el), from = location.href
        if (f) { const sb = submitterOf(f); if (!sb || !dis(sb)) { f.requestSubmit(sb); sent = true } } /* with its own submit button if it has one; a form whose button is off would not send on Enter either */
        else {
          const key = type => el.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, charCode: type === 'keypress' ? 13 : 0, bubbles: true, cancelable: true, composed: true }))
          if (key('keydown')) key('keypress'); key('keyup'); sent = true
        }
        await settle(from)
      }
      return say({ ok: true, what, typed: text.length, url: location.href, ...(enter ? { sent } : {}) })
    }

    return say({ bad: 'op' })
  } catch (e) { return say({ bad: 'error', why: String(e?.message ?? e).slice(0, 200) }) }
}
