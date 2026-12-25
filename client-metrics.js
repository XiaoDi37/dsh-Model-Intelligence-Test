// Pure view-model helpers. No network, DOM, credentials or mutation.
const finite = value => typeof value === 'number' && Number.isFinite(value)
export function stableIdentity(value) {
  if (value == null) return 'legacy-unrecorded'
  if (typeof value !== 'object') return String(value)
  if (Array.isArray(value)) return '[' + value.map(stableIdentity).join(',') + ']'
  return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stableIdentity(value[key])).join(',') + '}'
}
export function validVisual(stat) {
  return !!stat && finite(stat.score) && stat.score >= 0 && stat.score <= 100 && stat.scored > 0 && !!stat.referenceSignature && !!stat.scorerSignature
}
export function metricValue(stat, metric) {
  if (!stat) return null
  if (metric === 'visual') return validVisual(stat) ? stat.score : null
  if (metric === 'rate') return finite(stat.ok) && finite(stat.count) && stat.count > 0 ? 100 * stat.ok / stat.count : null
  if (metric === 'seconds') return stat.ok > 0 && finite(stat.ms) ? stat.ms / 1000 : null
  return finite(stat[metric]) ? stat[metric] : null
}
export function buildTrend(runs, {metric = 'auto', model = '', limit = 30, failureMode = 'all'} = {}) {
  const data = runs.slice().sort((a, b) => b.at - a.at).slice(0, Math.max(1, Math.min(200, Number(limit) || 30))).reverse()
  const visible = stat => (!model || stat.id === model) && (failureMode === 'hide' ? stat.ok > 0 : failureMode === 'only' ? stat.ok < stat.count : true)
  const allowed = run => (run.stats || []).filter(visible)
  const effectiveMetric = metric === 'auto' ? (data.some(run => (run.visualStats || []).some(s => allowed(run).some(a => a.id === s.id) && validVisual(s))) ? 'visual' : 'rate') : metric
  const series = new Map()
  data.forEach((run, index) => {
    const available = allowed(run)
    const stats = effectiveMetric === 'visual' ? (run.visualStats || []).filter(s => available.some(a => a.id === s.id)) : available
    for (const stat of stats) {
      const original = available.find(s => s.id === stat.id) || stat
      const identity = stableIdentity(stat.identity ?? original.identity)
      const reference = effectiveMetric === 'visual' ? stat.referenceSignature || 'missing-reference' : ''
      const scorer = effectiveMetric === 'visual' ? stat.scorerSignature || 'missing-scorer' : ''
      // A task signature also covers prompt, generation parameters and sampling.
      // Legacy runs lack this evidence; isolate them per run rather than imply comparability.
      const signature = run.signature || 'legacy-run:' + run.id
      const key = JSON.stringify([run.task || '', signature, stat.id, identity, reference, scorer])
      if (!series.has(key)) series.set(key, {key, model: stat.id, label: stat.label || original.label || stat.id, task: run.task, signature, identity, reference, scorer, points: data.map(() => null)})
      series.get(key).points[index] = {value: metricValue(stat, effectiveMetric), at: run.at, run: run.id, scored: stat.scored || 0, count: stat.count || 0, stale: stat.stale || 0}
    }
  })
  const result = [...series.values()].map(entry => {
    const points = entry.points.filter(point => point && point.value != null)
    const latest = points.at(-1), previous = points.at(-2)
    return {...entry, valid: points.length, latest: latest || null, previous: previous || null, delta: latest && previous ? latest.value - previous.value : null, mean: points.length ? points.reduce((sum, point) => sum + point.value, 0) / points.length : null, scored: points.reduce((sum, point) => sum + point.scored, 0)}
  })
  return {data, metric: effectiveMetric, series: result, hasValues: result.some(s => s.valid > 0), visibleModelCount: new Set(result.map(s => s.model)).size}
}
export function galleryRevision(history, busy = [], job = null) {
  // Include scoring changes, not polling time: stable polls do not reload drafts.
  return JSON.stringify([history.map(run => [run.id, run.at, run.visualRevision ?? null, run.visualStats || []]), [...busy].sort(), job ? [!!job.busy, job.total, job.done, job.failed] : null])
}
export function visualCandidates(items, busy = []) {
  const pending = new Set(busy)
  return items.filter(item => !item.error && !!item.raw && /<svg\b[\s\S]*?<\/svg\s*>/i.test(item.raw) && !pending.has(item.id) && !item.visualBusy && !(item.visualReview && !item.visualReview.stale && finite(item.visualReview.score))).slice(0, 48)
}
