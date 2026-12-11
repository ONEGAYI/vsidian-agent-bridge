// Codex Mermaid 运行时包装（票 #3）：形态迁移自内核 src/webview/
// mermaidEntry.ts（vsidian@301d2c16）对 mermaid 的 render 包装——每张图先
// 恢复站点配置、再按 mermaid 自身识别结果叠加 Codex 预设。
//
// 图内显式配置优先（票面口径）：包装层把源码逐字节透传给 mermaid.render，
// 不做任何改写或剥离——frontmatter（init 配置）、classDef 与 style 由
// mermaid 自身解析并覆盖站点配置（「预设不改写源码」，上游原口径）。
//
// 与上游的差异：明暗由调用方显式传入（dark 参数——页面侧持有
// themeEnvironment 的事实），不像上游从 baseConfig.theme 推断。
//
// 共享串行队列（PR #5 审查 P1，形态对齐内核 mermaidRender.ts 的外层
// renderQueue）：mermaid 的站点配置是**全局单例**（initialize 落地到
// mermaid 内部 siteConfig，render 在内部异步阶段消费它）——若 initialize
// 与 render 各自排队外立即执行，一屏多图并发 mount 时后图的叠加配置会
// 覆盖前图尚未消费完的配置（审查实证：并发 sequence→flowchart→pie 中间
// 流程图丢失 Codex 圆角 themeCSS；并发三张 pie（dark/dark/light）第二张
// 输出明色背景）。因此 initialize、detectType、render 在同一队列中按
// 「恢复基线 → 叠加预设 → 渲染完成」整段串行——mount、主题重绘与
// exportSvg 全部路径共用本包装 API，均被覆盖；队列吞掉已结算任务的重
// 复拒绝，单个任务失败不阻断后续排队。
import { buildCodexMermaidConfig, isCodexFlowchartType } from './theme'

/** 包装所需的 mermaid 能力面（真实实现来自 npm mermaid；测试注入 mock） */
export interface CodexMermaidLike {
  initialize(config: Record<string, unknown>): void
  detectType(code: string): string
  render(id: string, code: string): Promise<{ svg: string }>
}

/** 暴露给页面装载层的包装 API 面 */
export interface CodexMermaidApi {
  initialize(config: Record<string, unknown>): void
  render(id: string, code: string, dark: boolean): Promise<{ svg: string }>
}

const CSS_STRING = String.raw`"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'`
const CSS_IDENTIFIER = String.raw`(?:[\w\u0080-\uffff-]|\\(?:[\da-fA-F]{1,6}(?:\r\n|[ \t\r\n\f])?|[^\r\n\f]))+`
const CSS_RULE_HEAD = new RegExp(String.raw`(?:^|[{}])(?:${CSS_STRING}|[^'"{}])*(?=\{)`, 'g')
const CSS_SELECTOR_REF = new RegExp(
  String.raw`#(${CSS_IDENTIFIER})|(\[(?:${CSS_STRING}|\\[\s\S]|[^'"\\\]])*\])|${CSS_STRING}`, 'g',
)
const CSS_ATTRIBUTE_NAME = new RegExp(String.raw`^(\[\s*)(${CSS_IDENTIFIER})`)
const CSS_URL = new RegExp(String.raw`url\(\s*(${CSS_STRING}|(?:\\[\s\S]|[^'")\\])*)\s*\)|${CSS_STRING}`, 'gi')
const SVG_REFERENCE_ATTRS = new Set([
  'id', 'href', 'xlink:href', 'aria-labelledby', 'aria-describedby',
  'marker', 'marker-start', 'marker-mid', 'marker-end', 'clip-path', 'fill', 'filter', 'mask', 'stroke', 'style',
])
const originalAttr = (name: string) => `data-vscx-original-${name.replace(':', '-')}`

function unescapeCss(value: string): string {
  return value.replace(/\\(?:([\da-f]{1,6})(?:\r\n|[ \t\r\n\f])?|([^\r\n\f]))/gi,
    (_match, hex: string | undefined, char: string) => {
      if (hex === undefined) return char
      const point = Number.parseInt(hex, 16)
      return point === 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)
        ? '\ufffd' : String.fromCodePoint(point)
    })
}

/** Mermaid 的 arrowhead 等 ID 会跨图重复；根 SVG 已使用调用方的渲染 ID。 */
function scopeSvgIds(root: SVGSVGElement, renderId: string): boolean {
  const ids = new Map<string, string>()
  for (const { id } of root.querySelectorAll('[id]')) {
    if (id && id !== renderId && !ids.has(id)) ids.set(id, `${renderId}-ref-${ids.size}`)
  }
  if (ids.size === 0) return false

  const scopeId = (id: string) => ids.get(id) ?? id
  const mirrorAttrs = new Set<string>()
  const scopeSelectors = (selector: string) => selector.replace(CSS_SELECTOR_REF,
    (match, hashId: string | undefined, attr: string | undefined) => {
      if (hashId !== undefined) {
        const id = ids.get(unescapeCss(hashId))
        return id === undefined ? match : `#${id}`
      }
      if (attr === undefined) return match
      return attr.replace(CSS_ATTRIBUTE_NAME, (head, prefix: string, rawName: string) => {
        const name = unescapeCss(rawName)
        if (!SVG_REFERENCE_ATTRS.has(name)) return head
        // 保留属性选择器的比较操作和原值（如 [id^=...] 或 [marker-end=...]）。
        mirrorAttrs.add(name)
        return prefix + originalAttr(name)
      })
    })

  const pageUrl = window.location.href.split('#', 1)[0]
  const link = document.createElement('a')
  const scopeUrls = (value: string) => value.replace(CSS_URL, (match, arg: string | undefined) => {
    if (arg === undefined) return match // CSS 字符串不是 url() 引用
    const reference = arg.trim().replace(/^(['"])([\s\S]*)\1$/, '$2')
    const hash = reference.lastIndexOf('#')
    if (hash < 0) return match
    const id = ids.get(unescapeCss(reference.slice(hash + 1)))
    if (id === undefined) return match
    const address = reference.slice(0, hash)
    // arrowMarkerAbsolute 也会指向本页；外部 SVG 同名的片段不属于本图。
    if (address) {
      link.href = unescapeCss(address)
      if (link.href !== pageUrl) return match
    }
    return match.replace(reference, () => `${address}#${id}`)
  })

  for (const style of root.querySelectorAll('style')) {
    style.textContent = scopeUrls(style.textContent!.replace(CSS_RULE_HEAD, scopeSelectors))
  }
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const attr of [...el.attributes]) {
      const { name, value } = attr
      if (!SVG_REFERENCE_ATTRS.has(name)) continue
      if (mirrorAttrs.has(name)) el.setAttribute(originalAttr(name), value)
      if (name === 'id') attr.value = scopeId(value)
      else if (name === 'href' || name === 'xlink:href') {
        if (value.startsWith('#')) attr.value = `#${scopeId(value.slice(1))}`
      } else if (name.startsWith('aria-')) attr.value = value.replace(/\S+/g, scopeId)
      else attr.value = scopeUrls(value)
    }
  }
  return true
}

const SVG_LABEL_ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", '#39': "'" } as const

function readTextBox(text: SVGTextElement): DOMRect | undefined {
  try {
    const box = text.getBBox()
    if ([box.x, box.y, box.width, box.height].every(Number.isFinite)) return box
  } catch {
    // 图已渲染成功，测量失败时保留这条边的原底板。
  }
}

function fitEdgeLabelMasks(root: SVGSVGElement, labels: ReadonlyMap<SVGTextElement, SVGRectElement>): void {
  // 只测量被还原的标签：保留 ELK 原定的标签中心、节点位置与连线路径。
  // SVG 需连接文档才能测量；用不可见的 Shadow DOM 隔离图内样式和 ID。
  const body = document.body
  const measurable = [...labels].filter(([text]) => typeof text.getBBox === 'function')
  if (!body || measurable.length === 0) return

  const parent = root.parentNode!
  const next = root.nextSibling
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;visibility:hidden;width:0;height:0;overflow:hidden'
  let bounds: { rect: SVGRectElement; box: DOMRect }[]
  try {
    probe.attachShadow({ mode: 'closed' }).append(root)
    body.append(probe)
    bounds = measurable.flatMap(([text, rect]) => {
      const box = readTextBox(text)
      return box ? [{ rect, box }] : []
    })
  } catch {
    // 无法挂载测量节点时直接返回已完成的 SVG。
    return
  } finally {
    if (root.parentNode !== parent) parent.insertBefore(root, next)
    probe.remove()
  }

  for (const { rect, box: { x, y, width, height } } of bounds) {
    const oldCenter = Number(rect.getAttribute('x')) + Number(rect.getAttribute('width')) / 2
    const shift = oldCenter - (x + width / 2)
    if (!Number.isFinite(shift)) continue
    if (shift !== 0) {
      const group = rect.parentElement!
      const existing = group.getAttribute('transform')?.trim()
      const translate = `translate(${shift} 0)`
      // 右侧叠加：先在标签局部坐标平移，再应用原有变换。
      group.setAttribute('transform', existing ? `${existing} ${translate}` : translate)
    }
    const padding = 2 // 与 Mermaid createFormattedText 的底板留白一致
    rect.setAttribute('x', String(x - padding))
    rect.setAttribute('y', String(y - padding))
    rect.setAttribute('width', String(width + 2 * padding))
    rect.setAttribute('height', String(height + 2 * padding))
  }
}

/**
 * Mermaid 按字形宽度拆行，实体可被拆进相邻的 tspan。只在原文上查找
 * 一次，把还原字符放回实体起始词元；行、样式和其余字符不移动。
 */
function restoreTextSpans(text: SVGTextElement): boolean {
  const spans = [...text.querySelectorAll(':scope > tspan.text-outer-tspan > tspan.text-inner-tspan')]
  if (spans.some((span) => span.childElementCount > 0)) return false
  const parts = spans.map((span) => span.textContent!)
  const matches = parts.join('').matchAll(/&(lt|gt|amp|quot|apos|#39);/g)
  let match = matches.next().value
  if (!match) return false

  let start = 0
  for (const [i, original] of parts.entries()) {
    const end = start + original.length
    let cursor = start
    let restored = ''
    while (match && match.index! < end) {
      const from = match.index!
      if (from >= start) {
        const entity = match[1] as keyof typeof SVG_LABEL_ENTITIES
        restored += original.slice(cursor - start, from - start) + SVG_LABEL_ENTITIES[entity]
      }
      cursor = from + match[0].length
      if (cursor > end) break // 下一段只跳过同一实体的剩余字符
      match = matches.next().value
    }
    restored += original.slice(cursor - start)
    // 用 DOM 文本赋值，序列化仍按 XML 转义，不生成元素或属性。
    if (restored !== original) spans[i].textContent = restored
    start = end
  }
  return true
}

/** Mermaid 11.12.2 将清洗后的标签词元写入 SVG tspan，显示出了实体本身。 */
function restoreFlowchartLabels(root: SVGSVGElement): boolean {
  let changed = false
  const edgeLabels = new Map<SVGTextElement, SVGRectElement>()
  for (const text of root.querySelectorAll('text')) {
    if (text.namespaceURI !== root.namespaceURI || !restoreTextSpans(text)) continue
    changed = true
    if (!text.closest('.edgeLabel')) continue
    const rect = text.parentElement?.querySelector<SVGRectElement>(':scope > rect.background[width]')
    if (rect) edgeLabels.set(text, rect)
  }
  if (edgeLabels.size > 0) fitEdgeLabelMasks(root, edgeLabels)
  return changed
}

function prepareSvg(svg: string, renderId: string, flowchart: boolean): string {
  const template = document.createElement('template')
  template.innerHTML = svg
  const root = template.content.querySelector('svg')
  if (!root) return svg

  const scoped = scopeSvgIds(root, renderId)
  const restored = flowchart && restoreFlowchartLabels(root)
  return scoped || restored ? template.innerHTML : svg
}

/** 包装真实 mermaid：站点配置基线 + 逐图叠加 Codex 预设 */
export function createCodexMermaidApi(mermaid: CodexMermaidLike): CodexMermaidApi {
  let baseConfig: Record<string, unknown> = {}
  /** 共享串行队列尾：所有配置变更与渲染按入队顺序整段串行 */
  let queueTail: Promise<unknown> = Promise.resolve()

  function enqueue<T>(task: () => Promise<T> | T): Promise<T> {
    const run = queueTail.then(task)
    // 队列尾吞掉已结算任务的拒绝：单任务失败不阻断后续排队（上游同款）
    queueTail = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  return {
    initialize(config) {
      baseConfig = config // 基线立即生效（后续 render 恢复最新基线）
      void enqueue(() => {
        mermaid.initialize(config)
      }).catch((e: unknown) => {
        // initialize 的 mermaid 侧失败不影响后续 render 的恢复路径；包装层
        // 无降级口径可走（该入口本就 void），保守记录不吞声
        console.warn('[codex-mermaid] initialize 排队执行失败', e)
      })
    },
    render(id, code, dark) {
      return enqueue(async () => {
        // 每张图先恢复站点配置（上一张图的预设不泄漏到本张），再按
        // detectType 结果叠加 Codex 预设；白名单外类型（mindmap 等）
        // buildCodexMermaidConfig 返回 undefined——只恢复、不叠加。
        // suppressErrorRendering 强制开启（包装层私有标志，非站点配置
        // 语义）：mermaid 解析/绘制失败默认向 document.body 插入错误图
        // 临时根（d<id>）再 reject——组件的错误口径是自处理降级（错误
        // 信息 + 源码进本容器，见 renderer），错误图 SVG 是残留物（PR #5
        // 审查 P2）；开启后 mermaid 在 throw 前自行移除临时根
        mermaid.initialize({ ...baseConfig, suppressErrorRendering: true })
        const type = mermaid.detectType(code)
        const config = buildCodexMermaidConfig(type, dark)
        if (config) {
          mermaid.initialize({ ...baseConfig, ...config, suppressErrorRendering: true })
        }
        const { svg } = await mermaid.render(id, code)
        return { svg: prepareSvg(svg, id, isCodexFlowchartType(type)) }
      })
    },
  }
}
