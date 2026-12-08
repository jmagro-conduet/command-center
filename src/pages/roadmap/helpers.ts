import type { Ctx } from './ui'
import { candidates } from '../../lib/roadmap/logic'
import { splitCut } from '../../lib/roadmap/cutline'

export const saveErr = (e: any, fallback = "Couldn't save. Try again.") =>
  e && e.code === 'invalid_argument' ? "You don't have edit access to this roadmap." : fallback

// Today as YYYY-MM-DD in the viewer's timezone (what an <input type="date"> expects)
export const todayLocalISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }

/** Deletes an idea and its RICE score. Throws if the idea itself can't be deleted; a missing score document is fine. */
export async function deleteIdea(ctx: Ctx, itemId: string, riceKey: string) {
  await ctx.writer.remove('items', itemId)
  try { await ctx.writer.remove('rice', riceKey) } catch { /* an unscored idea has no score document */ }
}

/**
 * Marks an idea done: it leaves the ranking (kept, with its score, under Done) and comes off the cut line.
 * The line is closed up behind it, so the next idea is not pulled in to fill its place. Throws if the idea can't be saved.
 */
export async function markIdeaDone(ctx: Ctx, itemId: string) {
  const v = ctx.v, now = new Date().toISOString()
  const ranked = candidates(v).map(c => ({ key: c.key, must: c.must, score: c.score, effort: typeof c.r.effort === 'number' ? (c.r.effort as number) : null }))
  const committed: string[] | null = Array.isArray(v.planning?.committed) ? (v.planning!.committed as string[]) : null
  const slots = Math.max(0, (v.planning && +v.planning.cutline) || 0)
  const wasAbove = splitCut(ranked, committed, slots).above.some(r => r.key === itemId)
  await ctx.writer.update('items', itemId, { horizon: 'shipped', doneAt: now, doneFrom: v.items.get(itemId)?.horizon || 'idea', updatedAt: now })
  const closeLine = (patch: Record<string, unknown>) => (v.planning ? ctx.writer.update('meta', 'planning', patch) : ctx.writer.set('meta', 'planning', patch))
  if (committed) { if (committed.includes(itemId)) await closeLine({ committed: committed.filter(k => k !== itemId) }) }
  else if (wasAbove && slots > 0) await closeLine({ cutline: slots - 1 })
}

export async function newsWrite(ctx: Ctx, id: string, patch: Record<string, any>, msg?: string) {
  try { await ctx.writer.update('news', id, { ...patch, updatedAt: new Date().toISOString() }); if (msg) ctx.toast(msg) }
  catch { ctx.toast("Couldn't save. Try again.") }
}
