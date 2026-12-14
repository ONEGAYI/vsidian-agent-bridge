import { checkPeleCompatibility } from './peleCompatibility.mjs'
// 浏览器层冒烟（票 #3 尽力项）：在真实 Chromium 中装载 dist/mermaid.js
// esm 分块产物，验证——
// 1. 产物在浏览器可装载（动态分块 import 解析、图型懒加载）；
// 2. detectType 实际返回值命中 Codex 白名单（真实 Pele，非 mock）；
// 3. 流程图 + 六类图型（时序/类/状态/ER/甘特/饼）亮暗两态渲染不抛、
//    SVG 在场且 Codex 色值生效（暗色节点填充 #1a283d）；
// 4. 图内显式配置优先：frontmatter theme 覆盖后仍正常出图；
// 5. 流程图的比较符号、圆角路径与不透明遮罩，实际光栅化导出仍可用；
// 6. 图标/图片标签保持透明，跨层走线无短台阶且不穿过其他节点矩形。
//
// 运行：设置 VSIDIAN_SOURCE_REPO 后执行 node test/browser/smoke-mermaid.mjs（Playwright 借用 vsidian 主仓
// node_modules 与其浏览器缓存——本仓不引浏览器测试重依赖；退出码 0 = 全过）。
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

// ---- 定位 vsidian 主仓的 playwright（借用，不进本仓依赖） ----
const VSIAN_REPO = process.env.VSIDIAN_SOURCE_REPO ?? 'D:/CODE/Project/_Extensions/vscode-obsidian-like-editor'
const { createRequire } = await import('node:module')
const requireFromVsidian = createRequire(join(VSIAN_REPO, 'package.json'))
const { chromium } = requireFromVsidian('playwright')

const repoRoot = fileURLToPath(new URL('../..', import.meta.url))
const distDir = join(repoRoot, 'dist')

const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html' }

// ---- 最小 http 资产服务（module script 的分块 import 需要 http URL） ----
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const file = normalize(join(distDir, url.pathname))
    if (!file.startsWith(distDir)) {
      res.writeHead(403).end()
      return
    }
    const data = await readFile(file)
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' })
    res.end(data)
  } catch {
    res.writeHead(404).end('not found')
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port

const SAMPLES = [
  ['flowchart', 'flowchart TD\n  A[开始] --> B{判断}\n  B -->|是| C[处理]\n  B -->|否| D[结束]\n  C --> D'],
  ['sequence', 'sequenceDiagram\n  participant U as 用户\n  participant S as 服务\n  U->>S: 请求\n  S-->>U: 响应'],
  ['class', 'classDiagram\n  class Base {\n    +run()\n  }\n  class Impl {\n    +run()\n  }\n  Base <|-- Impl'],
  ['state', 'stateDiagram-v2\n  [*] --> 待机\n  待机 --> 运行: 启动\n  运行 --> [*]: 停止'],
  ['er', 'erDiagram\n  USER ||--o{ ORDER : 下单\n  USER {\n    string id\n  }'],
  ['gantt', 'gantt\n  dateFormat YYYY-MM-DD\n  section 阶段一\n  调研 :a1, 2026-01-01, 3d\n  实施 :after a1, 5d'],
  ['pie', 'pie showData\n  "A 类" : 45\n  "B 类" : 55'],
]

const FLOW_LABEL_PROBE = `flowchart LR
  A["A & B"] -->|当前 <= 5 条| B[处理]
  A --> C[复核]
  B --> D[汇总]
  C --> D`

const PIXEL_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
const FLOW_MEDIA_PROBE = `flowchart LR
  A@{ icon: "circle", label: "图标", pos: "b" }
  B@{ img: "${PIXEL_GIF}", label: "图片", w:32, h:32 }
  A -->|边标签| B`

const FLOW_ROUTE_PROBES = [
  {
    name: '阈值复现图', edgeCount: 5, rectCount: 5,
    code: `flowchart TD
  ERR["验证失败或当前截断，修正后重跑"]:::route-ERR
  S2["2 初始化防检与三态 delta<br/>懒校验 (waveform-agent)"]:::route-S2
  N0["回报未检出（仅 delta<br/>疑似未承载或无法证伪时可选静态风险排查）"]:::route-N0
  N25["2.5 轻量 1 跳结构分桶选<br/>Exemplar (design-agent)"]:::route-N25
  N3["3 下游汇总与归因分析"]:::route-N3
  ERR --> S2
  S2 -->|未检出且无截断| N0
  S2 -->|已检出 <= 5 条| N3
  S2 -->|已检出 > 5 条| N25
  N25 --> N3`,
  },
  {
    // 旧 LINEAR_SEGMENTS 在策略 → 重算边上实际产生过约 3.2px 的小台阶。
    name: '跨层分支图', edgeCount: 8, rectCount: 6,
    code: `flowchart TD
  A[请求]:::route-A --> B{策略}
  B -->|走缓存| C[命中]:::route-C
  B -->|强制校验| D[重算并更新结果]:::route-D
  B -->|跳过| E[直接返回]:::route-E
  D --> F[写入缓存]:::route-F
  E --> G[统一响应]:::route-G
  F --> G
  C --> G`,
  },
]

let failures = 0
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
try {
  const page = await browser.newPage()
  await page.goto(`http://127.0.0.1:${port}/?id=42&platform=electron`, { waitUntil: 'commit' }).catch(() => {})

  const results = await page.evaluate(async ({ port, samples }) => {
    const out = []
    // 装载独立 esm 产物（入口挂全局 __vsidianCodexMermaid）
    await import(`http://127.0.0.1:${port}/mermaid.js`)
    const api = globalThis.__vsidianCodexMermaid
    if (!api) {
      return [{ name: '装载', ok: false, detail: 'globalThis.__vsidianCodexMermaid 未挂上' }]
    }
    out.push({ name: '装载 dist/mermaid.js（含分块与 图型懒加载）', ok: true, detail: '' })
    api.initialize({ securityLevel: 'strict', startOnLoad: false, theme: 'default' })
    for (const [name, code] of samples) {
      for (const dark of [false, true]) {
        try {
          const { svg } = await api.render(`smoke-${name}-${dark ? 'd' : 'l'}`, code, dark)
          const okSvg = typeof svg === 'string' && svg.includes('<svg')
          const hasDarkFill = !dark || svg.includes('#1a283d')
          out.push({
            name: `${name} ${dark ? '暗' : '亮'}`,
            ok: okSvg && hasDarkFill,
            detail: okSvg ? (hasDarkFill ? `${svg.length} B` : 'SVG 在场但暗色节点填充 #1a283d 缺失') : 'SVG 不在场',
          })
        } catch (e) {
          out.push({ name: `${name} ${dark ? '暗' : '亮'}`, ok: false, detail: String(e).slice(0, 160) })
        }
      }
    }
    // 图内显式配置优先：frontmatter 声明 theme 后仍出图（源码透传、由
    // mermaid 自身解析覆盖）
    try {
      const front = '---\nconfig:\n  theme: forest\n---\nflowchart LR\n  X --> Y'
      const { svg } = await api.render('smoke-frontmatter', front, false)
      out.push({ name: 'frontmatter 覆盖（图内显式配置优先）', ok: svg.includes('<svg'), detail: '' })
    } catch (e) {
      out.push({ name: 'frontmatter 覆盖（图内显式配置优先）', ok: false, detail: String(e).slice(0, 160) })
    }
    // 导出背景语义：themeCSS 的画布底色烘焙进 SVG 内嵌 style（弹窗快照
    // 与 SVG/PNG 导出走同一 SVG，背景随图自带）
    try {
      const dark = await api.render('smoke-bg-dark', samples[0][1], true)
      const light = await api.render('smoke-bg-light', samples[0][1], false)
      const ok = dark.svg.includes('background-color:#181818') && light.svg.includes('background-color:#ffffff')
      out.push({ name: '导出背景烘焙（暗 #181818 / 亮 #ffffff）', ok, detail: ok ? '' : 'themeCSS 背景未烘焙进 SVG' })
    } catch (e) {
      out.push({ name: '导出背景烘焙（暗 #181818 / 亮 #ffffff）', ok: false, detail: String(e).slice(0, 160) })
    }
    return out
  }, { port, samples: SAMPLES })

  results.push(...await page.evaluate(async ({ code, mediaCode }) => {
    async function rasterize(svg) {
      const xml = new XMLSerializer().serializeToString(svg)
      const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }))
      try {
        const image = new Image()
        image.src = url
        await image.decode()
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(svg.viewBox.baseVal.width)
        canvas.height = Math.ceil(svg.viewBox.baseVal.height)
        const ctx = canvas.getContext('2d')
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
        return { pixels: ctx.getImageData(0, 0, canvas.width, canvas.height).data, png: canvas.toDataURL('image/png') }
      } finally {
        URL.revokeObjectURL(url)
      }
    }

    const checks = []
    for (const [dark, channel] of [[false, 255], [true, 24]]) {
      const name = `流程图 ${dark ? '暗' : '亮'}：比较符、Pele 圆角及 PNG 实色遮罩`
      const graph = document.createElement('div')
      try {
        graph.innerHTML = (await globalThis.__vsidianCodexMermaid.render(`flow-label-${channel}`, code, dark)).svg
        document.body.append(graph)
        const svg = graph.querySelector('svg')
        const text = svg.querySelector('.edgeLabel:has(rect.background) text')
        const rect = text.parentElement.querySelector('rect.background')
        const { fill, opacity, fillOpacity } = getComputedStyle(rect)
        const canvasColor = getComputedStyle(svg).backgroundColor
        const label = text.textContent
        const svgLabels = !svg.querySelector('foreignObject') && svg.querySelector('.node text')?.textContent === 'A & B'
        const rounded = [...svg.querySelectorAll('path.flowchart-link')].some((path) => path.getAttribute('d').includes('Q'))
        const maskBox = rect.getBBox()
        const textBox = text.getBBox()
        const padLeft = textBox.x - maskBox.x
        const padRight = maskBox.x + maskBox.width - textBox.x - textBox.width
        const padding = [padLeft, padRight].every((pad) => pad >= 1 && pad <= 5)
        const { pixels, png } = await rasterize(svg)
        // 对同一张 SVG 只关闭底板再光栅化，验证底板实际盖住了非底色像素，
        // 而不只是 CSS 看起来正确。其余文字和连线保持不变。
        rect.style.opacity = '0'
        const unmasked = (await rasterize(svg)).pixels
        let covered = 0
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i] === channel && pixels[i + 1] === channel && pixels[i + 2] === channel && pixels[i + 3] === 255 &&
              (unmasked[i] !== channel || unmasked[i + 1] !== channel || unmasked[i + 2] !== channel)) covered++
        }
        checks.push({
          name,
          ok: label === '当前 <= 5 条' && svgLabels && rounded && padding &&
            fill === canvasColor && fill === `rgb(${channel}, ${channel}, ${channel})` &&
            opacity === '1' && fillOpacity === '1' && covered > 0 && png.startsWith('data:image/png;base64,'),
          detail: JSON.stringify({ label, svgLabels, rounded, fill, canvasColor, opacity, fillOpacity, padLeft, padRight, covered }),
        })
      } catch (e) {
        checks.push({ name, ok: false, detail: String(e).slice(0, 160) })
      } finally {
        graph.remove()
      }
    }
    for (const dark of [false, true]) {
      const graph = document.createElement('div')
      const name = `流程图 ${dark ? '暗' : '亮'}：图标和图片标签不继承边标签底色`
      try {
        graph.innerHTML = (await globalThis.__vsidianCodexMermaid.render(`flow-media-${dark}`, mediaCode, dark)).svg
        document.body.append(graph)
        const svg = graph.querySelector('svg')
        const bounds = svg.getBoundingClientRect()
        const background = getComputedStyle(svg).backgroundColor
        const edge = getComputedStyle(graph.querySelector('.edgeLabel rect.background'))
        // 先确认文字有实际墨迹，再隐藏文字。区域内任何形状的遮罩都会留下非透明像素。
        const labels = ['.pele-shape-icon', '.pele-shape-imageSquare'].map(s => svg.querySelector(s + ' text'))
        const regions = labels.map(label => label.getBoundingClientRect())
        svg.style.backgroundColor = 'transparent'
        const before = (await rasterize(svg)).pixels
        for (const label of labels) label.style.opacity = '0'
        const after = (await rasterize(svg)).pixels
        const media = regions.map(region => {
          let ink = 0, mask = 0
          for (let y = Math.ceil(region.top - bounds.top); y < Math.floor(region.bottom - bounds.top); y++) {
            for (let x = Math.ceil(region.left - bounds.left); x < Math.floor(region.right - bounds.left); x++) {
              const alpha = (y * Math.ceil(bounds.width) + x) * 4 + 3
              if (before[alpha]) ink++
              if (after[alpha]) mask++
            }
          }
          return { ink, mask }
        })
        const ok = media.every(m => m.ink > 0 && m.mask === 0) &&
          Boolean(graph.querySelector('.pele-shape-imageSquare image')) &&
          edge.fill === background && edge.opacity === '1'
        checks.push({ name, ok, detail: JSON.stringify({ media, edgeFill: edge.fill, edgeOpacity: edge.opacity }) })
      } catch (e) {
        checks.push({ name, ok: false, detail: String(e) })
      } finally {
        graph.remove()
      }
    }
    return checks
  }, { code: FLOW_LABEL_PROBE, mediaCode: FLOW_MEDIA_PROBE }))

  results.push(...await page.evaluate(async (probes) => {
    const checks = []
    for (const [index, probe] of probes.entries()) {
      const name = `${probe.name}：无 ≤5px 直角短台阶，不穿过第三方节点矩形`
      const graph = document.createElement('div')
      try {
        graph.innerHTML = (await globalThis.__vsidianCodexMermaid.render(`flow-route-${index}`, probe.code, true)).svg
        document.body.append(graph)
        const paths = [...graph.querySelectorAll('path.flowchart-link')]
        const rects = [...graph.querySelectorAll('.node rect.label-container')].map((rect) => ({
          id: [...rect.closest('.node').classList].find((cls) => cls.startsWith('route-')).slice(6),
          box: rect.getBBox(), inverse: rect.getCTM().inverse(),
        }))
        const eps = 1e-4
        const step = 0.5
        const tinySteps = []
        const intrusions = new Set()
        let pairs = 0
        for (const path of paths) {
          const id = path.parentElement.dataset.id
          const [, from, to] = /^L_([A-Z0-9]+)_([A-Z0-9]+)_\d+$/.exec(id)
          // Pele 以绝对坐标绘制直线和二次曲线。将 Q 的控制点还原为折线拐角。
          const points = [...path.getAttribute('d').matchAll(/[MLQ](-?[\d.]+),(-?[\d.]+)/g)]
            .map(([,x,y]) => ({ x: Number(x), y: Number(y) }))
          if (points.length < 2 || !points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))) {
            throw new Error(`缺少有效走线点：${id}`)
          }
          const runs = []
          for (let i = 1; i < points.length; i++) {
            const dx = points[i].x - points[i - 1].x
            const dy = points[i].y - points[i - 1].y
            const length = Math.hypot(dx, dy)
            if (length < eps) continue
            const axis = Math.abs(dy) < eps ? 'x' : Math.abs(dx) < eps ? 'y' : null
            const sign = Math.sign(axis === 'x' ? dx : dy)
            const previous = runs.at(-1)
            if (axis && previous?.axis === axis && previous.sign === sign) previous.length += length
            else runs.push({ axis, sign, length })
          }
          for (let i = 1; i < runs.length - 1; i++) {
            const [prev, turn, next] = runs.slice(i - 1, i + 2)
            if (turn.axis && turn.length <= 5 + eps && prev.axis && prev.axis !== turn.axis &&
                prev.axis === next.axis && prev.sign === next.sign) tinySteps.push([id, turn.length])
          }

          // 用 Chromium 实际生成的 SVG 曲线做碰撞检查。矩形按半个采样步长
          // 外扩到局部坐标，避免路径在两次采样之间穿入而未被发现。
          const pathMatrix = path.getCTM()
          const obstacles = rects.filter((r) => r.id !== from && r.id !== to).map((r) => {
            const matrix = r.inverse.multiply(pathMatrix)
            return { ...r, matrix, dx: step / 2 * Math.hypot(matrix.a, matrix.c), dy: step / 2 * Math.hypot(matrix.b, matrix.d) }
          })
          pairs += obstacles.length
          const length = path.getTotalLength()
          if (!(length > 0 && Number.isFinite(length))) throw new Error(`无有效路径长度：${id}`)
          const segments = Math.ceil(length / step)
          for (let i = 0; i <= segments; i++) {
            const point = path.getPointAtLength(i / segments * length)
            for (const { id: node, box, matrix, dx, dy } of obstacles) {
              const p = point.matrixTransform(matrix)
              if (p.x >= box.x - dx && p.x <= box.x + box.width + dx &&
                  p.y >= box.y - dy && p.y <= box.y + box.height + dy) intrusions.add(`${id} → ${node}`)
            }
          }
        }
        checks.push({
          name,
          ok: paths.length === probe.edgeCount && rects.length === probe.rectCount && pairs > 0 &&
            tinySteps.length === 0 && intrusions.size === 0,
          detail: JSON.stringify({ paths: paths.length, rects: rects.length, pairs, tinySteps, intrusions: [...intrusions] }),
        })
      } catch (e) {
        checks.push({ name, ok: false, detail: String(e) })
      } finally {
        graph.remove()
      }
    }
    return checks
  }, FLOW_ROUTE_PROBES))

  // Vsidian 切到阅读模式时，实时预览的 SVG 仍在文档中，只是隐藏。
  const sequence = SAMPLES.find(([name]) => name === 'sequence')[1] +
    '\n  Note over U,S: 保留文字 #35;arrowhead'
  await page.evaluate(async (code) => {
    const api = globalThis.__vsidianCodexMermaid
    const live = document.createElement('div')
    const reading = document.createElement('div')
    live.innerHTML = (await api.render('sequence-live', code, true)).svg
    reading.innerHTML = (await api.render('sequence-reading', code, false)).svg
    live.hidden = true
    reading.id = 'sequence-reading-probe'
    document.body.append(live, reading)
  }, sequence)
  const reading = page.locator('#sequence-reading-probe svg')
  const { styledArrows, notePreserved } = await reading.evaluate((svg) => {
    const lines = [...svg.querySelectorAll('.pele-message > path:not(.pele-marker)')]
    const styledArrows = lines.filter((line) => {
      const target = line.parentElement.querySelector('.pele-marker')
      return target?.ownerSVGElement === svg && getComputedStyle(target).fill === getComputedStyle(line).stroke
    }).length
    return { styledArrows, notePreserved: svg.textContent.includes('保留文字 #arrowhead') }
  })
  const withArrows = await reading.screenshot()
  await reading.locator('.pele-marker').evaluateAll((lines) => lines.forEach((line) => line.remove()))
  const arrowheadsPainted = !withArrows.equals(await reading.screenshot())
  results.push({
    name: '隐藏实时预览后，阅读时序图的请求与响应箭头仍按主题色绘制',
    ok: styledArrows === 2 && arrowheadsPainted && notePreserved,
    detail: `本图同色箭头 ${styledArrows}/2；箭头像素 ${arrowheadsPainted}；图中文字保留 ${notePreserved}`,
  })

  results.push(await page.evaluate(async (sequence) => {
    document.body.replaceChildren()
    const api = globalThis.__vsidianCodexMermaid
    const customTheme = [
      '---', 'config:', '  arrowMarkerAbsolute: true', '  themeCSS: |',
      '    marker[id="arrowhead"] path { fill: #e60026 !important; }',
      '    #\\61 rrowhead path { stroke: #0057b8 !important; }',
      '    marker[id^="arrow"] path { opacity: 0.75 !important; }',
      '    line[marker-end$="#arrowhead)"] { stroke-width: 3px !important; }',
      '    .unused-edge { marker-end: url("https://example.invalid/f.svg#arrowhead"); }',
      '---', sequence,
    ].join('\n')
    const { svg } = await api.render('sequence-custom-theme', customTheme, false)
    const graph = document.createElement('div')
    graph.innerHTML = svg
    document.body.append(graph)
    const line = graph.querySelector('.messageLine0')
    const marker = line.parentElement.querySelector('.pele-marker')
    const { fill, stroke, opacity } = getComputedStyle(marker)
    const strokeWidth = getComputedStyle(line).strokeWidth
    const selfContained = !graph.querySelector('[marker-end]') && !svg.includes('example.invalid')
    return {
      name: '时序图保留旧 marker 选择器的实际颜色、透明度和线宽，箭头无需跨图引用',
      ok: fill === 'rgb(230, 0, 38)' && stroke === 'rgb(0, 87, 184)' &&
        opacity === '0.75' && strokeWidth === '3px' && selfContained,
      detail: JSON.stringify({ fill, stroke, opacity, strokeWidth, selfContained }),
    }
  }, sequence))

  results.push(await page.evaluate(async () => {
    const code = [
      '---', 'config:', '  themeCSS: |', '    #a\\.1 { fill: #e60026 !important; }', '---',
      'gantt', '  dateFormat YYYY-MM-DD', '  样式测试 :a.1, 2026-11-25, 1d',
    ].join('\n')
    const { svg } = await globalThis.__vsidianCodexMermaid.render('gantt-custom-theme', code, false)
    const graph = document.createElement('div')
    graph.innerHTML = svg
    document.body.append(graph)
    const fill = getComputedStyle(graph.querySelector('rect.task')).fill
    return { name: '甘特图保留带标点 ID 的显式样式', ok: fill === 'rgb(230, 0, 38)', detail: fill }
  }))

  await checkPeleCompatibility(page, '__vsidianCodexMermaid')
  for (const r of results) {
    if (!r.ok) failures += 1
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `（${r.detail}）` : ''}`)
  }
  if (await stat(join(distDir, 'mermaid.js'))) {
    // 占位读取防未使用告警；产物在场由 scaffold 契约钉住
  }
} finally {
  await browser.close()
  server.close()
}
console.log(failures === 0 ? 'SMOKE PASSED' : `SMOKE FAILED（${failures} 项）`)
process.exit(failures === 0 ? 0 : 1)
