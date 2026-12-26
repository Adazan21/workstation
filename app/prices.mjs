// What a message would cost on Anthropic's pay-as-you-go price list, in dollars. From platform.claude.com/docs/en/about-claude/pricing, read 25 December 2026.
// On a Claude plan you do not pay this; it only shows what the work is worth. A model that is not listed gets no figure instead of a guess.
// dollars per million: input, kept 5 minutes, kept 1 hour, read again, written
const P = { 'fable-5-2': [8, 10, 16, .2, 40], 'fable-5-1': [10, 12.5, 20, .25, 50], 'fable-5': [10, 12.5, 20, 1, 50], 'opus-5-6': [4, 5, 8, .2, 20], 'opus-5-5': [4, 5, 8, .2, 20], 'opus-5': [5, 6.25, 10, .5, 25], 'opus-4-8': [5, 6.25, 10, .5, 25], 'opus-4-7': [5, 6.25, 10, .5, 25], 'opus-4-6': [5, 6.25, 10, .5, 25], 'opus-4-5': [5, 6.25, 10, .5, 25], 'sonnet-5-6': [2, 2.5, 4, .1, 10], 'sonnet-5-5': [2, 2.5, 4, .1, 10], 'sonnet-5': [2, 2.5, 4, .2, 10], 'sonnet-4-6': [3, 3.75, 6, .3, 15], 'sonnet-4-5': [3, 3.75, 6, .3, 15], 'haiku-5-5': [.1, .125, .2, .01, .5], 'haiku-4-5': [1, 1.25, 2, .1, 5] }
const LONG = { 'haiku-5-5': [.5, .625, 1, .05, 2.5] }, FAST = new Set(['fable-5-2', 'opus-5-6', 'opus-5-5', 'opus-5']) // fast mode doubles the price
export const plain = m => String(m ?? '').replace(/^.*claude-/, '').replace(/-\d{8}$|\[.*$|-fast$/g, '')
export function price(model, u, fast) {
  const k = plain(model), all = u.in + u.w5 + u.w1 + u.r, p = all > 1e5 && LONG[k] || P[k]; if (!p) return null
  return (u.in * p[0] + u.w5 * p[1] + u.w1 * p[2] + u.r * p[3] + u.out * p[4]) / 1e6 * (fast && FAST.has(k) ? 2 : 1)
}
