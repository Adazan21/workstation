// Questions in the desktop's own glass, never Windows' grey boxes: a name to type (askText), or yes or no (sure).
// Each returns a promise: the text or null, true or false. Enter answers, Escape or a click outside cancels, and Tab stays inside.
import { el } from './link.js'
let shut = null
function box({ title, text, value, ok = 'OK', no = 'Cancel', danger }, typed) {
  shut?.()
  return new Promise(done => {
    const back = document.activeElement, field = typed ? el('input', { class: 'dlg-in', value: value ?? '', spellcheck: false, 'aria-label': title }) : null
    const nope = typed ? null : false, yes = el('button', { class: 'btn main' + (danger ? ' danger' : ''), type: 'submit' }, ok), cancel = el('button', { class: 'btn', type: 'button', onclick: () => end(nope) }, no)
    const form = el('form', { class: 'dlg', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title, onsubmit: e => { e.preventDefault(); end(typed ? field.value : true) } }, el('h3', {}, title), text ? el('p', {}, text) : null, field, el('div', { class: 'btns' }, cancel, yes))
    const wrap = el('div', { class: 'dlg-wrap', onpointerdown: e => { if (e.target === wrap) end(nope) } }, form)
    const keys = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); end(nope) } else if (e.key === 'Tab') { const f = [...form.querySelectorAll('input,button')], i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus() } } }
    function end(v) { if (shut !== quit) return; shut = null; removeEventListener('keydown', keys, true); wrap.classList.remove('on'); setTimeout(() => wrap.remove(), 240); back?.focus?.({ preventScroll: true }); done(v) }
    const quit = () => end(nope); shut = quit
    addEventListener('keydown', keys, true); document.body.append(wrap)
    requestAnimationFrame(() => { wrap.classList.add('on'); (field ?? (danger ? cancel : yes)).focus(); field?.select() })
  })
}
export const askText = o => box(o, true)
export const sure = o => box(o, false)
