<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { DEFAULT_SECTIONS, sampleField, pointSectionShare } from './acoustics.js'

const STORAGE_KEY = 'orchestra-field-layouts-v1'

// Vue reactive proxies cannot be passed directly to structuredClone().
// All layout state is JSON-shaped data, so serialize/parse gives a safe plain-data snapshot.
function cloneData(value) {
  return JSON.parse(JSON.stringify(value))
}
const currentName = ref('布局 A · 传统扇形')
const sections = ref(cloneData(DEFAULT_SECTIONS))
const savedLayouts = ref([])
const selectedCompare = ref('')
const activeTool = ref('layout')
const stageFocus = ref(false)
const undoStack = ref([])
const redoStack = ref([])
const HISTORY_LIMIT = 50
const showHeatmap = ref(true)
const heatmapMode = ref('total')
const hoveredPoint = ref(null)
const selectedId = ref('vn1')
const drag = ref(null)
const stageRef = ref(null)
const attenuation = ref(1.45)
const toast = ref('')
const showNumberGuide = ref(false)
let toastTimer

const field = computed(() => sampleField(sections.value, { attenuation: attenuation.value }))
const selected = computed(() => sections.value.find(s => s.id === selectedId.value) || null)
const savedCurrent = computed(() => ({ id: 'current', name: currentName.value, sections: cloneData(sections.value), createdAt: Date.now() }))
const compareTarget = computed(() => savedLayouts.value.find(l => l.id === selectedCompare.value))
const compareField = computed(() => compareTarget.value ? sampleField(compareTarget.value.sections, { attenuation: attenuation.value }) : null)
const selectedSectionStat = computed(() => field.value.sectionStats.find(s => s.id === selectedId.value) || null)
const meanOfPeakPercent = computed(() => field.value.max > 0 ? field.value.mean / field.value.max * 100 : 0)
const heatmapModeHelp = computed(() => ({ total: '颜色表示该位置的总相对贡献；100% 是当前布局采样点中的最高值，不是现实中的最大音量。', section: '颜色表示该声部在各采样点的相对贡献，并以该声部自身的最高采样值作为 100%；不同声部之间不能直接用颜色比较强弱。', share: '颜色表示该声部占该位置所有声部模型贡献总和的比例；例如 30% 表示该点总模型贡献中约三成来自该声部。' }[heatmapMode.value]))
const maxSectionValue = computed(() => Math.max(0, ...field.value.points.map(p => p.perSection[selectedId.value] || 0)))
const hoveredShares = computed(() => hoveredPoint.value ? sections.value.map(s => ({ ...s, contribution: hoveredPoint.value.perSection[s.id] || 0, share: pointSectionShare(hoveredPoint.value, s.id) })).sort((a, b) => b.contribution - a.contribution) : [])

function captureState() {
  return { name: currentName.value, sections: cloneData(sections.value), attenuation: attenuation.value, selectedId: selectedId.value }
}
function rememberHistory() {
  undoStack.value.push(captureState())
  if (undoStack.value.length > HISTORY_LIMIT) undoStack.value.shift()
  redoStack.value = []
}
function restoreState(state) {
  currentName.value = state.name
  sections.value = cloneData(state.sections)
  attenuation.value = Number(state.attenuation)
  selectedId.value = sections.value.some(s => s.id === state.selectedId) ? state.selectedId : (sections.value[0]?.id || '')
}
function undoLayout() {
  if (!undoStack.value.length) return
  redoStack.value.push(captureState())
  restoreState(undoStack.value.pop())
  notify('已撤销上一步')
}
function redoLayout() {
  if (!redoStack.value.length) return
  undoStack.value.push(captureState())
  restoreState(redoStack.value.pop())
  notify('已重做')
}
function handleGlobalKeydown(event) {
  const key = event.key.toLowerCase()
  const command = event.metaKey || event.ctrlKey
  const target = event.target
  const textInput = target instanceof HTMLElement && !!target.closest('input, textarea, select, [contenteditable="true"]')
  if (event.key === 'Escape' && stageFocus.value) { stageFocus.value = false; return }
  if (command && key === 's') { event.preventDefault(); saveLayout(); return }
  if (command && key === 'z' && !textInput) { event.preventDefault(); event.shiftKey ? redoLayout() : undoLayout(); return }
  if (command && key === 'y' && !textInput) { event.preventDefault(); redoLayout() }
}

function notify(message) {
  toast.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toast.value = '', 2300)
}
function saveLayoutsToStorage() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(savedLayouts.value)) } catch {}
}
function loadSaved() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    if (Array.isArray(parsed)) savedLayouts.value = parsed
  } catch { savedLayouts.value = [] }
}
function saveLayout() {
  const name = currentName.value.trim() || `布局 ${savedLayouts.value.length + 1}`
  const item = { id: `layout-${Date.now()}`, name, sections: cloneData(sections.value), createdAt: Date.now(), attenuation: attenuation.value, modelVersion: '0.4.2' }
  savedLayouts.value.unshift(item)
  saveLayoutsToStorage()
  selectedCompare.value = item.id
  notify('布局已保存到本机浏览器')
}
function loadLayout(layout) {
  rememberHistory()
  sections.value = cloneData(layout.sections)
  if (Number.isFinite(Number(layout.attenuation))) attenuation.value = Number(layout.attenuation)
  currentName.value = layout.name
  selectedId.value = sections.value[0]?.id || ''
  notify(`已载入：${layout.name}`)
}
function deleteLayout(id) {
  savedLayouts.value = savedLayouts.value.filter(l => l.id !== id)
  if (selectedCompare.value === id) selectedCompare.value = ''
  saveLayoutsToStorage()
}
function resetLayout() {
  rememberHistory()
  sections.value = cloneData(DEFAULT_SECTIONS)
  currentName.value = '布局 A · 传统扇形'
  selectedId.value = 'vn1'
  notify('已恢复初始布局')
}
function duplicateLayout() {
  rememberHistory()
  currentName.value = `${currentName.value} 副本`
  sections.value = cloneData(sections.value).map(s => ({ ...s, x: Math.min(88 - s.w, s.x + 2), y: Math.min(88 - s.h, s.y + 2) }))
  notify('已复制并轻微错开声部，可继续拖动调整')
}
function startDrag(event, section) {
  // Primary-button only for a mouse; touch and pen should also be draggable.
  if (event.isPrimary === false) return
  if (event.pointerType === 'mouse' && event.button !== 0) return
  event.preventDefault()
  event.stopPropagation()

  // Clear any stale listeners left by an interrupted drag, then capture this pointer.
  stopDrag()
  const stage = stageRef.value
  if (!stage) return
  const rect = stage.getBoundingClientRect()
  if (!rect.width || !rect.height) return

  rememberHistory()
  selectedId.value = section.id
  const element = event.currentTarget
  try { element?.setPointerCapture?.(event.pointerId) } catch {}
  drag.value = {
    id: section.id,
    pointerId: event.pointerId,
    element,
    startX: event.clientX,
    startY: event.clientY,
    originalX: Number(section.x),
    originalY: Number(section.y),
    rect,
  }
  window.addEventListener('pointermove', moveDrag, { passive: false })
  window.addEventListener('pointerup', stopDrag)
  window.addEventListener('pointercancel', stopDrag)
}
function moveDrag(event) {
  const state = drag.value
  if (!state) return
  if (state.pointerId != null && event.pointerId != null && event.pointerId !== state.pointerId) return
  event.preventDefault()
  const s = sections.value.find(item => item.id === state.id)
  if (!s) return
  const dx = (event.clientX - state.startX) / state.rect.width * 100
  const dy = (event.clientY - state.startY) / state.rect.height * 100
  s.x = Math.max(0, Math.min(100 - Number(s.w), state.originalX + dx))
  s.y = Math.max(0, Math.min(62 - Number(s.h), state.originalY + dy))
}
function stopDrag(event) {
  const state = drag.value
  if (state && event?.pointerId != null && state.pointerId != null && event.pointerId !== state.pointerId) return
  drag.value = null
  window.removeEventListener('pointermove', moveDrag)
  window.removeEventListener('pointerup', stopDrag)
  window.removeEventListener('pointercancel', stopDrag)
  try {
    if (state?.element?.hasPointerCapture?.(state.pointerId)) state.element.releasePointerCapture(state.pointerId)
  } catch {}
}
function nudgeSelected(dx, dy) {
  const section = sections.value.find(item => item.id === selectedId.value)
  if (!section) {
    notify('请先选择一个声部模块')
    return
  }
  const nextX = Math.max(0, Math.min(100 - Number(section.w), Number(section.x) + dx))
  const nextY = Math.max(0, Math.min(62 - Number(section.h), Number(section.y) + dy))
  if (nextX === Number(section.x) && nextY === Number(section.y)) {
    notify('该声部已到达此方向的边界')
    return
  }
  rememberHistory()
  section.x = nextX
  section.y = nextY
  notify(`位置已微调：X ${Math.round(section.x)}% · Y ${Math.round(section.y)}%`)
}
function changeEnergy(value) {
  if (selected.value) selected.value.energy = Number(value)
}
function heatColor(value) {
  // Sequential low-to-high palette for normalized relative energy.
  const stops = [
    [0.00, [29, 46, 73]], [0.25, [39, 105, 139]], [0.50, [62, 177, 157]],
    [0.72, [224, 202, 105]], [1.00, [238, 124, 91]]
  ]
  const v = Math.max(0, Math.min(1, value))
  let i = 0
  while (i < stops.length - 2 && v > stops[i + 1][0]) i++
  const [p1, c1] = stops[i], [p2, c2] = stops[i + 1]
  const t = (v - p1) / (p2 - p1)
  const c = c1.map((n, j) => Math.round(n + (c2[j] - n) * t))
  return `rgb(${c.join(',')})`
}
function getPointValue(point) {
  if (heatmapMode.value === 'section') return maxSectionValue.value > 0 ? (point.perSection[selectedId.value] || 0) / maxSectionValue.value : 0
  if (heatmapMode.value === 'share') return pointSectionShare(point, selectedId.value)
  return point.normalized
}
function getPointColor(point) {
  if (!showHeatmap.value) return 'rgba(255,255,255,.035)'
  return heatColor(heatmapMode.value === 'share' ? getPointValue(point) : getPointValue(point))
}
function pointTitle(point) {
  if (heatmapMode.value === 'section') return `${selected.value?.name || '声部'}相对贡献：${(point.perSection[selectedId.value] || 0).toFixed(4)}`
  if (heatmapMode.value === 'share') return `${selected.value?.name || '声部'}贡献占比：${(pointSectionShare(point, selectedId.value) * 100).toFixed(1)}%`
  return `总相对贡献：${point.energy.toFixed(4)}（无量纲模型值）· 当前采样区最高值的 ${(point.normalized * 100).toFixed(1)}%`
}
function exportJSON() {
  const blob = new Blob([JSON.stringify({ name: currentName.value, sections: sections.value, attenuation: attenuation.value, modelVersion: '0.4.2' }, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'orchestra-field-layout.json'
  a.click()
  URL.revokeObjectURL(url)
  notify('布局 JSON 已导出')
}
function importJSON(event) {
  const file = event.target.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result))
      if (!Array.isArray(data.sections) || !data.sections.length) throw new Error('格式不正确')
      rememberHistory()
      sections.value = data.sections.map((s, i) => ({ ...s, id: String(s.id || `section-${i + 1}`), energy: Math.max(0, Number(s.energy) || 0) }))
      if (Number.isFinite(Number(data.attenuation))) attenuation.value = Number(data.attenuation)
      currentName.value = data.name || file.name.replace(/\.json$/i, '')
      selectedId.value = sections.value[0].id
      notify('布局已导入')
    } catch { notify('导入失败：JSON 格式或布局数据不正确') }
    event.target.value = ''
  }
  reader.readAsText(file)
}
function formatDate(ts) {
  return new Date(ts).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}
onMounted(() => { loadSaved(); window.addEventListener('keydown', handleGlobalKeydown) })
onUnmounted(() => { window.removeEventListener('pointermove', moveDrag); window.removeEventListener('pointerup', stopDrag); window.removeEventListener('pointercancel', stopDrag); window.removeEventListener('keydown', handleGlobalKeydown); clearTimeout(toastTimer) })
</script>

<template>
  <div class="app-shell" :class="{ 'stage-focus': stageFocus }">
    <header class="topbar">
      <div class="brand">
        <div class="brand-mark"><span></span><span></span><span></span><span></span></div>
        <div><div class="brand-title">ORCHESTRA FIELD</div><div class="brand-sub">听觉地形实验室 <span>·</span> DESKTOP PROTOTYPE 04</div></div>
      </div>
      <div class="top-actions">
        <span class="model-tag"><i></i> 简化相对能量模型</span>
        <button class="btn btn-quiet" @click="exportJSON">导出 JSON ↗</button>
        <label class="btn btn-quiet import-btn">导入布局<input type="file" accept=".json,application/json" @change="importJSON" /></label>
        <button class="btn btn-primary" @click="saveLayout">保存方案</button>
      </div>
    </header>

    <main class="workspace">
      <aside class="sidebar">
        <div class="section-heading"><span class="eyebrow">WORKSPACE</span><span class="tiny-dot"></span></div>
        <button class="nav-item" :class="{ active: activeTool === 'layout' }" @click="activeTool = 'layout'"><span class="nav-icon">⌘</span><span><b>空间布局</b><small>Spatial arrangement</small></span><span class="nav-arrow">›</span></button>
        <button class="nav-item" :class="{ active: activeTool === 'analysis' }" @click="activeTool = 'analysis'"><span class="nav-icon">◉</span><span><b>声场分析</b><small>Field analysis</small></span><span class="nav-arrow">›</span></button>
        <button class="nav-item" :class="{ active: activeTool === 'compare' }" @click="activeTool = 'compare'"><span class="nav-icon">⇄</span><span><b>方案比较</b><small>Layout comparison</small></span><span class="nav-arrow">›</span></button>

        <div class="side-divider"></div>
        <div class="side-title">当前布局 <span class="count">01</span></div>
        <input class="layout-name" v-model="currentName" aria-label="当前布局名称" />
        <div class="section-list">
          <button v-for="section in sections" :key="section.id" class="section-row" :class="{ chosen: selectedId === section.id }" @click="selectedId = section.id">
            <span class="section-swatch" :style="{ background: section.color }"></span>
            <span class="section-names"><b>{{ section.name }}</b><small>{{ section.short }}</small></span>
            <span class="section-level">{{ Math.round(section.energy * 100) }}<small>%</small></span>
          </button>
        </div>
        <div class="side-bottom">
          <div class="hint-icon">i</div>
          <p>拖动舞台中的声部模块，观察观众区相对能量分布如何变化。</p>
          <div class="keyboard-hint"><span>DRAG</span> 移动声部 <span>·</span> 点击选择<br /><span>⌘/Ctrl+Z</span> 撤销 <span>·</span> <span>⌘/Ctrl+S</span> 保存</div>
        </div>
      </aside>

      <section class="center-column">
        <div class="page-title-row">
          <div><div class="eyebrow">SPATIAL DESIGN / 01</div><h1>编排你的听觉地形</h1><p class="subtitle">通过声部的空间关系，探索观众区的相对声能分布。</p></div>
          <div class="view-controls"><button class="view-btn" :class="{ active: stageFocus }" @click="stageFocus = !stageFocus" :title="stageFocus ? '退出专注视图 (Esc)' : '展开平面视图'">{{ stageFocus ? '退出专注视图' : '平面视图专注模式' }} <span>{{ stageFocus ? '↙' : '↗' }}</span></button><button class="icon-btn" title="撤销 (⌘/Ctrl+Z)" :disabled="!undoStack.length" @click="undoLayout">↶</button><button class="icon-btn" title="重做 (⌘/Ctrl+Shift+Z)" :disabled="!redoStack.length" @click="redoLayout">↷</button><button class="icon-btn" title="恢复初始布局" @click="resetLayout">↺</button></div>
        </div>

        <div class="canvas-card">
          <div class="canvas-topline"><div><span class="live-dot"></span><span class="canvas-label">STAGE PLAN</span><span class="muted"> / 舞台与观众席</span></div><div class="canvas-top-right"><span class="legend-dot" style="background:#f1a76b"></span>声部模块 <span class="canvas-sep"></span><span class="grid-icon">▦</span> 网格单位：相对比例</div></div>
          <div class="stage-canvas" ref="stageRef">
            <div class="stage-boundary"></div>
            <div class="stage-label"><span>STAGE</span><small>舞台区域</small></div>
            <div class="stage-front"></div>
            <div class="stage-arc arc-1"></div><div class="stage-arc arc-2"></div><div class="stage-arc arc-3"></div>
            <div class="audience-label"><span>LISTENER FIELD</span><small>观众采样区</small></div>
            <div class="audience-grid" :class="{ 'heat-off': !showHeatmap }">
              <div v-for="(point, i) in field.points" :key="i" class="heat-cell" :style="{ left: point.x + '%', top: point.y + '%', background: getPointColor(point), opacity: showHeatmap ? 0.92 : 0.5 }" :title="pointTitle(point)" @pointerenter="hoveredPoint = point" @pointerleave="hoveredPoint = null"></div>
            </div>
            <div v-for="section in sections" :key="section.id" class="instrument-block"
              :class="{ selected: selectedId === section.id, dragging: drag?.id === section.id }"
              :style="{ left: section.x + '%', top: section.y + '%', width: section.w + '%', height: section.h + '%' , '--section-color': section.color }"
              @pointerdown.stop="startDrag($event, section)" @lostpointercapture="stopDrag" @dragstart.prevent>
              <span class="instrument-grip">⠿</span><span class="instrument-short">{{ section.short }}</span><span class="instrument-energy">{{ Number(section.energy).toFixed(2) }}×</span>
            </div>
            <div class="stage-axis"><span>← 舞台后区</span><span>舞台前沿</span></div>
          </div>
          <div class="canvas-footer"><label class="field-label">热力图模式 <select v-model="heatmapMode" class="select-control"><option value="total">总相对贡献</option><option value="section">单声部相对贡献</option><option value="share">单声部贡献占比</option></select></label><span><b>{{ sections.length }}</b> 个声部模块</span><span><b>{{ field.points.length }}</b> 个观众采样点</span><span><i class="legend-gradient"></i> 低 → 高</span><label class="toggle-line"><input type="checkbox" v-model="showHeatmap" /><span class="toggle"></span>显示热力图</label></div>
        </div>
        <div class="heatmap-explainer">{{ heatmapModeHelp }}</div>
          <div class="number-guide-bar">
            <div><b>先看懂数字</b><span>所有数值都来自简化模型，不是分贝或真实听感测量。</span></div>
            <button class="guide-toggle" @click="showNumberGuide = !showNumberGuide">{{ showNumberGuide ? '收起说明 −' : '查看指标说明 +' }}</button>
          </div>
          <div v-if="showNumberGuide" class="number-guide">
            <div><b>相对权重（例如 1.00×）</b><p>你给某个声部设定的模型输入。1.20× 只是比 1.00× 高 20% 的输入权重，不表示现实中响 20%。</p></div>
            <div><b>相对贡献（例如 0.0342）</b><p>模型按权重和距离衰减计算出的无量纲值。原始值会受布局坐标尺度与衰减参数影响，不应跨不同参数直接解释。</p></div>
            <div><b>相对最高值（例如 65%）</b><p>该点模型值除以当前图层采样点中的最高值。它只说明同一图层内的相对位置，不是音量百分比。</p></div>
            <div><b>贡献占比（例如 25%）</b><p>选中声部的模型贡献除以该观众点所有声部贡献之和。所有声部占比相加约为 100%，仅在模型内成立。</p></div>
            <div><b>变异系数 CV</b><p>全场标准差除以全场均值。它描述相对值的离散程度；CV 越小表示模型分布更接近，不等于乐团听感更平衡。</p></div>
            <div><b>P10–P90 跨度 / 均值</b><p>第 90 百分位减第 10 百分位，再除以全场均值。它减少极端点的影响，描述大多数采样点之间的相对差距。</p></div>
            <div><b>左右 / 前后差异</b><p>比较左右两侧或前后区域的平均模型贡献。正值表示左侧或前排更高，负值表示右侧或后排更高；数值是相对差异，不是声压差。</p></div>
          </div>

        <div class="analysis-grid">
          <div class="metric-card balance-card">
            <div class="metric-head"><span>01 / RELATIVE ENERGY</span><span class="metric-symbol">◌</span></div>
            <div class="metric-main"><strong>{{ meanOfPeakPercent.toFixed(1) }}%</strong><span>采样点最高值的比例</span></div>
            <p>把所有观众点的模型值取平均，再除以当前采样点中的最高值。越接近 100%，代表各点平均值越接近峰值，不代表听感更好。</p>
            <div class="metric-foot">原始均值：{{ field.mean.toFixed(4) }}（无量纲）</div>
          </div>
          <div class="metric-card env-card">
            <div class="metric-head"><span>02 / SPATIAL DIFFERENCE</span><span class="metric-symbol">⌁</span></div>
            <div class="env-main"><strong>{{ field.spatialSpread.toFixed(3) }}</strong></div>
            <p>将第 90 百分位与第 10 百分位的差，除以全场均值。数值越大，代表中间 80% 采样点的模型贡献差距相对越大。</p>
            <div class="metric-foot">不是包围感，也不是优劣评分</div>
          </div>
          <div class="metric-card">
            <div class="metric-head"><span>03 / MODEL</span><span class="metric-symbol">∿</span></div>
            <div class="model-number">{{ field.points.length }} <small>观众采样点</small></div>
            <p>每个点是观众席上的一个计算位置。模型把声部权重按二维距离衰减后相加。</p>
            <div class="metric-foot">采样点越密，图更细；不代表计算更接近真实声学</div>
          </div>
        </div>
      </section>

      <aside class="inspector">
        <div class="inspector-header"><div><span class="eyebrow">INSPECTOR</span><h2>属性与分析</h2></div><span class="inspector-dot"></span></div>
        <template v-if="activeTool === 'layout'">
          <div class="panel-section">
            <div class="panel-title">选中声部 <span class="panel-count">01</span></div>
            <template v-if="selected">
              <div class="selected-banner"><span class="selected-swatch" :style="{ background: selected.color }"></span><div><b>{{ selected.name }}</b><small>{{ selected.short }} / {{ selected.family }}</small></div></div>
              <label class="field-label">模型输入权重 <b>{{ Number(selected.energy).toFixed(2) }}×</b></label>
              <input class="range" type="range" min="0.25" max="1.5" step="0.05" :value="selected.energy" @pointerdown="rememberHistory" @keydown="rememberHistory" @input="changeEnergy($event.target.value)" />
              <div class="range-labels"><span>较弱 0.25</span><span>较强 1.50</span></div>
              <div class="position-grid"><div><span>X / 横向</span><b>{{ Math.round(selected.x) }}%</b></div><div><span>Y / 纵向</span><b>{{ Math.round(selected.y) }}%</b></div></div>
              <div class="position-nudger" aria-label="微调声部位置">
                <span>位置微调（每次 1%）</span>
                <div class="nudge-pad">
                  <span></span><button type="button" title="向上移动" @click="nudgeSelected(0, -1)">↑</button><span></span>
                  <button type="button" title="向左移动" @click="nudgeSelected(-1, 0)">←</button><button type="button" title="向下移动" @click="nudgeSelected(0, 1)">↓</button><button type="button" title="向右移动" @click="nudgeSelected(1, 0)">→</button>
                </div>
              </div>
              <p class="micro-copy">拖动模块可自由调整位置；如果拖拽不方便，也可以使用方向按钮微调。权重是模型输入倍数，不代表真实响度。</p>
            </template>
            <div v-else class="empty-state">请选择一个声部模块。</div>
          </div>
          <div class="panel-section">
            <div class="panel-title">模型参数 <span class="panel-count">02</span></div>
            <label class="field-label">距离衰减强度 <b>{{ attenuation.toFixed(2) }}</b></label>
            <input class="range" type="range" min="0.7" max="2.4" step="0.05" v-model.number="attenuation" @pointerdown="rememberHistory" @keydown="rememberHistory" />
            <div class="range-labels"><span>衰减较缓</span><span>衰减较强</span></div>
            <p class="micro-copy">指数越大，模型贡献随距离增加而下降得越快。它只是探索参数，不是测量得到的房间声学常数。</p>
          </div>
          <div class="panel-section">
            <div class="panel-title">快速操作</div>
            <button class="wide-action" @click="duplicateLayout">＋ 复制并错开布局</button>
            <button class="wide-action" @click="resetLayout">↺ 恢复默认位置</button>
          </div>
        </template>

        <template v-else-if="activeTool === 'analysis'">
          <div class="panel-section">
            <div class="panel-title">相对声能分布</div>
            <div class="analysis-stat"><span>原始均值（无量纲）</span><strong>{{ field.mean.toFixed(4) }}</strong></div>
            <div class="analysis-stat"><span>中位数</span><strong>{{ field.median.toFixed(4) }}</strong></div>
            <div class="analysis-stat"><span>变异系数 CV</span><strong>{{ field.cv.toFixed(3) }}</strong></div>
            <p class="micro-copy">CV = 标准差 ÷ 平均值。0 表示采样点模型值完全相同；数值越大，空间差异相对越明显。它不是好坏评分。</p>
            <div class="analysis-stat"><span>P10–P90 跨度</span><strong>{{ field.spread.toFixed(4) }}</strong></div>
            <p class="micro-copy">原始贡献值没有现实单位。均匀只表示模型中的空间分布接近，不代表乐团平衡良好。</p>
          </div>
          <div class="panel-section">
            <div class="panel-title">观众区域统计（3 × 3）</div>
            <div class="region-table"><div class="region-row region-head"><span>区域</span><span>平均贡献</span><span>中位数</span></div><div v-for="region in field.regions" :key="region.id" class="region-row"><span>{{ region.name }}</span><b>{{ region.mean.toFixed(4) }}</b><span>{{ region.median.toFixed(4) }}</span></div></div>
          </div>
          <div class="panel-section">
            <div class="panel-title">空间分布特征</div>
            <div class="analysis-stat"><span>左右相对差异（正值=左高）</span><strong>{{ (field.lrAsymmetry * 100).toFixed(1) }}%</strong></div>
            <div class="analysis-stat"><span>前后相对差异（正值=前高）</span><strong>{{ (field.fbAsymmetry * 100).toFixed(1) }}%</strong></div>
            <div class="analysis-stat"><span>跨度 / 均值</span><strong>{{ field.spatialSpread.toFixed(3) }}</strong></div>
            <p class="micro-copy">空间分布特征不等于真实听觉包围感。当前模型没有房间反射、混响、双耳信息或频率响应。</p>
          </div>
          <div class="panel-section">
            <div class="panel-title">模型诊断</div>
            <p class="micro-copy">以下是按当前计算结果生成的描述，不是“最佳/最差布局”判断。</p>
            <ul class="boundary-list"><li v-for="(diagnosis, i) in field.diagnoses" :key="i">{{ diagnosis }}</li></ul>
          </div>
          <div class="panel-section">
            <div class="panel-title">选中声部贡献：{{ selected?.name || '未选择' }}</div>
            <div class="analysis-stat"><span>平均相对贡献</span><strong>{{ selectedSectionStat?.mean.toFixed(4) ?? '—' }}</strong></div>
            <div class="analysis-stat"><span>各点平均贡献占比</span><strong>{{ selectedSectionStat ? (selectedSectionStat.meanShare * 100).toFixed(1) + '%' : '—' }}</strong></div>
            <p class="micro-copy">贡献占比 = 该声部在每个点的模型贡献 ÷ 该点所有声部贡献总和，再对所有点取平均。它不等同于响度或可听度。</p>
            <div v-if="hoveredPoint" class="hover-detail"><b>当前指向采样点</b><small>总相对贡献：{{ hoveredPoint.energy.toFixed(4) }}</small><div v-for="item in hoveredShares" :key="item.id" class="analysis-stat"><span>{{ item.name }}</span><strong>{{ (item.share * 100).toFixed(1) }}%</strong></div></div>
          </div>
          <div class="panel-section">
            <div class="panel-title">模型边界</div>
            <ul class="boundary-list"><li>点状声源近似声部模块</li><li>只计算二维距离衰减和相对贡献</li><li>不模拟房间反射、混响、遮挡、指向性或频率掩蔽</li><li>不输出 dB、SPL、RT60 或真实听感预测</li></ul>
          </div>
        </template>

        <template v-else>
          <div class="panel-section">
            <div class="panel-title">当前方案</div>
            <div class="compare-current"><b>{{ currentName }}</b><span>空间扩展 <strong>{{ field.spatialSpread.toFixed(3) }}</strong></span></div>
            <div class="panel-title compare-title">对比已保存方案</div>
            <select v-model="selectedCompare" class="select-control">
              <option value="">选择一个已保存方案…</option>
              <option v-for="layout in savedLayouts" :key="layout.id" :value="layout.id">{{ layout.name }}</option>
            </select>
            <div v-if="compareTarget && compareField" class="compare-result">
              <div class="compare-line"><span>已保存方案</span><b>{{ compareTarget.name }}</b></div>
              <div class="analysis-stat"><span>当前平均相对贡献</span><strong>{{ field.mean.toFixed(4) }}</strong></div>
              <div class="analysis-stat"><span>已保存平均相对贡献</span><strong>{{ compareField.mean.toFixed(4) }}</strong></div>
              <div class="analysis-stat"><span>空间扩展差值（当前−保存）</span><strong>{{ (field.spatialSpread - compareField.spatialSpread).toFixed(4) }}</strong></div>
              <div class="analysis-stat"><span>左右差异变化</span><strong>{{ ((field.lrAsymmetry - compareField.lrAsymmetry) * 100).toFixed(1) }}%</strong></div>
              <div class="analysis-stat"><span>前后差异变化</span><strong>{{ ((field.fbAsymmetry - compareField.fbAsymmetry) * 100).toFixed(1) }}%</strong></div>
              <p class="micro-copy">差值只描述同一启发式模型中的变化，不代表听感质量提升或下降。</p>
              <button class="wide-action" @click="loadLayout(compareTarget)">载入该方案</button>
            </div>
            <div v-else class="empty-state">保存至少一个方案后，即可进行并排比较。</div>
          </div>
          <div class="panel-section">
            <div class="panel-title">已保存方案 <span class="panel-count">{{ savedLayouts.length.toString().padStart(2, '0') }}</span></div>
            <div v-if="savedLayouts.length" class="saved-list">
              <div v-for="layout in savedLayouts" :key="layout.id" class="saved-item">
                <button class="saved-main" @click="loadLayout(layout)"><b>{{ layout.name }}</b><small>{{ formatDate(layout.createdAt) }} · {{ layout.sections.length }} 个声部</small></button>
                <button class="delete-btn" title="删除方案" @click="deleteLayout(layout.id)">×</button>
              </div>
            </div>
            <div v-else class="empty-state">还没有保存的布局。</div>
          </div>
        </template>
        <div class="inspector-foot"><span class="foot-mark">OF</span><span>ORCHESTRA FIELD<br /><small>Prototype 04 · Local desktop workspace</small></span></div>
      </aside>
    </main>

    <footer class="global-footer"><span>ORCHESTRA FIELD <i> / </i> INTERACTIVE SOUND-FIELD STUDY</span><span>模型用于布局探索，不替代真实声学仿真或现场测量。</span><span>BUILD 0.4.1</span></footer>
    <transition name="toast"><div v-if="toast" class="toast-message">{{ toast }}</div></transition>
  </div>
</template>
