// ORCHESTRA FIELD v0.2: deterministic, unitless heuristic model; not a room-acoustics solver.
export const MODEL_VERSION = '0.2.0'
export const DEFAULT_SECTIONS = [
  { id: 'vn1', name: '第一小提琴', short: 'Vn I', x: 31, y: 38, w: 13, h: 10, energy: 1.0, color: '#f1a76b', family: 'strings' },
  { id: 'vn2', name: '第二小提琴', short: 'Vn II', x: 19, y: 45, w: 12, h: 10, energy: 0.9, color: '#e7bd78', family: 'strings' },
  { id: 'va', name: '中提琴', short: 'Va', x: 43, y: 48, w: 11, h: 10, energy: 0.82, color: '#c8a0e8', family: 'strings' },
  { id: 'vc', name: '大提琴', short: 'Vc', x: 56, y: 47, w: 12, h: 11, energy: 0.88, color: '#9cb6f5', family: 'strings' },
  { id: 'cb', name: '低音提琴', short: 'Cb', x: 69, y: 42, w: 10, h: 12, energy: 0.95, color: '#77c9c1', family: 'strings' },
  { id: 'ww', name: '木管组', short: '木管', x: 38, y: 26, w: 19, h: 9, energy: 0.9, color: '#8fcf9b', family: 'winds' },
  { id: 'br', name: '铜管组', short: '铜管', x: 59, y: 24, w: 17, h: 10, energy: 1.05, color: '#f28e8e', family: 'brass' },
  { id: 'pe', name: '打击乐', short: '打击', x: 77, y: 21, w: 10, h: 10, energy: 1.1, color: '#e9d779', family: 'percussion' }
]
export const DEFAULT_LAYOUT = [{ id: 'A', name: '布局 A · 传统扇形', sections: structuredClone(DEFAULT_SECTIONS), createdAt: Date.now(), attenuation: 1.45, modelVersion: MODEL_VERSION }]

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
const mean = values => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0
const median = values => { if (!values.length) return 0; const a = [...values].sort((x, y) => x - y); const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2 }

export function sampleField(sections, options = {}) {
  const cols = 27, rows = 13
  const attenuation = clamp(Number(options.attenuation ?? 1.45), 0.1, 5)
  const d0 = Math.max(0.01, Number(options.d0 ?? 0.15))
  const points = []
  const sourcePoints = sections.map(s => ({ ...s, energy: Math.max(0, Number(s.energy) || 0), cx: Number(s.x) + Number(s.w) / 2, cy: Number(s.y) + Number(s.h) / 2 }))
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = 8 + 84 * c / (cols - 1), y = 68 + 26 * r / (rows - 1)
    const perSection = {}
    let energy = 0
    for (const s of sourcePoints) {
      const dx = (x - s.cx) / 5.5, dy = (y - s.cy) / 5.5
      const distance = Math.hypot(dx, dy)
      const contribution = s.energy > 0 ? s.energy / Math.pow(distance + d0, attenuation) : 0
      perSection[s.id] = Number.isFinite(contribution) ? contribution : 0
      energy += perSection[s.id]
    }
    points.push({ x, y, energy: Number.isFinite(energy) ? energy : 0, perSection })
  }
  const max = Math.max(0, ...points.map(p => p.energy))
  const min = points.length ? Math.min(...points.map(p => p.energy)) : 0
  for (const p of points) {
    p.normalized = max > 0 ? p.energy / max : 0
    p.share = max > 0 ? p.energy / (p.energy || 1) : 0
  }
  const totalValues = points.map(p => p.energy)
  const overallMean = mean(totalValues), overallMedian = median(totalValues)
  const variance = mean(totalValues.map(v => (v - overallMean) ** 2))
  const cv = overallMean > 0 ? Math.sqrt(variance) / overallMean : 0
  const sorted = [...totalValues].sort((a, b) => a - b)
  const quantile = q => sorted.length ? sorted[Math.floor((sorted.length - 1) * q)] : 0
  const p10 = quantile(.1), p90 = quantile(.9)
  const regionDefs = [
    { id: 'front-left', name: '前排 · 左', x: 'left', y: 'front' }, { id: 'front-center', name: '前排 · 中', x: 'center', y: 'front' }, { id: 'front-right', name: '前排 · 右', x: 'right', y: 'front' },
    { id: 'middle-left', name: '中排 · 左', x: 'left', y: 'middle' }, { id: 'middle-center', name: '中排 · 中', x: 'center', y: 'middle' }, { id: 'middle-right', name: '中排 · 右', x: 'right', y: 'middle' },
    { id: 'back-left', name: '后排 · 左', x: 'left', y: 'back' }, { id: 'back-center', name: '后排 · 中', x: 'center', y: 'back' }, { id: 'back-right', name: '后排 · 右', x: 'right', y: 'back' }
  ]
  const regions = regionDefs.map(def => {
    const subset = points.filter(p => (def.x === 'left' ? p.x < 36 : def.x === 'center' ? p.x >= 36 && p.x < 64 : p.x >= 64) && (def.y === 'front' ? p.y < 76 : def.y === 'middle' ? p.y >= 76 && p.y < 85 : p.y >= 85))
    const vals = subset.map(p => p.energy)
    const contributions = Object.fromEntries(sourcePoints.map(s => [s.id, mean(subset.map(p => p.perSection[s.id] || 0))]))
    return { ...def, count: subset.length, mean: mean(vals), median: median(vals), max: Math.max(0, ...vals), contributions }
  })
  const regionMean = key => mean(regions.filter(r => r.y === key).map(r => r.mean))
  const horizontalMean = key => mean(regions.filter(r => r.x === key).map(r => r.mean))
  const asymmetry = (a, b) => (a + b) > 0 ? (a - b) / ((a + b) / 2) : 0
  const lr = asymmetry(horizontalMean('left'), horizontalMean('right'))
  const fb = asymmetry(regionMean('front'), regionMean('back'))
  const spatialSpread = overallMean > 0 ? (p90 - p10) / overallMean : 0
  const sectionStats = sourcePoints.map(s => {
    const vals = points.map(p => p.perSection[s.id] || 0)
    const contributionMean = mean(vals)
    const shares = points.map(p => p.energy > 0 ? (p.perSection[s.id] || 0) / p.energy : 0)
    const shareMean = mean(shares)
    const regionValues = Object.fromEntries(regions.map(r => [r.id, r.contributions[s.id] || 0]))
    return { id: s.id, name: s.name, energy: s.energy, mean: contributionMean, meanShare: shareMean, min: vals.length ? Math.min(...vals) : 0, max: vals.length ? Math.max(...vals) : 0, regions: regionValues }
  })
  const highest = [...regions].sort((a, b) => b.mean - a.mean)[0]
  const lowest = [...regions].sort((a, b) => a.mean - b.mean)[0]
  const diagnoses = max === 0 ? ['所有声部权重均为零，当前模型没有有效贡献。'] : [
    `${highest.name}区域的平均相对贡献最高，${lowest.name}区域最低。`,
    `左右区域相对差异为 ${(lr * 100).toFixed(1)}%；正值表示左侧较高，负值表示右侧较高。`,
    `前后区域相对差异为 ${(fb * 100).toFixed(1)}%；正值表示前排较高，负值表示后排较高。`
  ]
  return { points, min, max, mean: overallMean, median: overallMedian, cv, p10, p90, spread: p90 - p10, regions, sectionStats, lrAsymmetry: lr, fbAsymmetry: fb, spatialSpread, diagnoses, empty: max === 0, attenuation, d0, modelVersion: MODEL_VERSION }
}

export function pointSectionShare(point, sectionId) {
  if (!point || point.energy <= 0) return 0
  return (point.perSection?.[sectionId] || 0) / point.energy
}

export function compareMetrics(layoutA, layoutB, options = {}) {
  const a = sampleField(layoutA.sections, options), b = sampleField(layoutB.sections, options)
  return { a, b, meanDelta: b.mean - a.mean, lrDelta: b.lrAsymmetry - a.lrAsymmetry, fbDelta: b.fbAsymmetry - a.fbAsymmetry, spreadDelta: b.spatialSpread - a.spatialSpread }
}
