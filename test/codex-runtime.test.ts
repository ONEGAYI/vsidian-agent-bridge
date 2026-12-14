// @vitest-environment jsdom
// 针对实际图形而非 Mermaid 11 的全局 initialize 队列或旧标签修补过程。
import { describe, expect, it } from 'vitest'
import { createCodexMermaidApi } from '../src/codex/runtime'

function xml(svg: string) {
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml')
  expect(root.querySelector('parsererror, script, foreignObject')).toBeNull()
  return root
}

const flow = 'flowchart LR\n A[开始] --> B{判断}\n B -->|是| C\n B -->|否| D'

describe('Pele 图内设置和隔离', () => {
  it('单独指定 darkMode 不会清空组件主题色板', async () => {
    const api = createCodexMermaidApi()
    for (const dark of [false, true]) {
      const normal = await api.render('base', flow, dark)
      const custom = await api.render('mode', `---\nconfig:\n  themeVariables:\n    darkMode: ${dark}\n---\n${flow}`, dark)
      expect(xml(custom.svg).documentElement.getAttribute('style')).toBe(xml(normal.svg).documentElement.getAttribute('style'))
    }
  })

  it('frontmatter 优先，classDef 和 style 在节点保留', async () => {
    const source = [
      '---', 'config:', '  theme: forest', '  themeVariables:', '    primaryColor: "#12a456"',
      '---', 'flowchart LR', '  A[自定义]:::hot --> B', '  classDef hot fill:#f96,stroke:#333',
      '  style B fill:#12459e',
    ].join('\n')
    const { svg } = await createCodexMermaidApi().render('overrides', source, true)
    const doc = xml(svg)
    expect(doc.documentElement.style.getPropertyValue('--pele-surface').trim()).toBe('#12a456')
    expect(doc.querySelector('.hot rect')?.getAttribute('style')).toContain('rgb(255, 153, 102)')
    expect(doc.querySelector('[data-id="B"] rect')?.getAttribute('style')).toContain('rgb(18, 69, 158)')
  })

  it('部分覆盖 flowchart 不丢 Codex 折线和间距，显式改成 linear 也生效', async () => {
    const api = createCodexMermaidApi()
    const paths = (svg: string) => [...xml(svg).querySelectorAll('.flowchart-link')].map(p => p.getAttribute('d')).join('')
    const normal = await api.render('a', flow, false)
    const narrow = await api.render('b', '%%{init: {"flowchart":{"rankSpacing":85}}}%%\n' + flow, false)
    const linear = await api.render('c', '%%{init: {"flowchart":{"curve":"linear"}}}%%\n' + flow, false)
    expect(paths(normal.svg)).toContain('Q')
    expect(paths(narrow.svg)).toContain('Q')
    expect(paths(normal.svg)).not.toEqual(paths(narrow.svg))
    expect(paths(linear.svg)).not.toMatch(/[QC]/)
  })

  it('显式主题 不能向其他图泄漏；同图可并发使用明暗站点配置', async () => {
    const api = createCodexMermaidApi()
    const source = 'mindmap\n  root((中心))\n    子项'
    api.initialize({ theme: 'dark' })
    const dark = api.render('first', source, false)
    api.initialize({ theme: 'default' })
    const light = api.render('second', source, false)
    const custom = api.render('third', '%%{init: {"theme":"forest"}}%%\n' + source, true)
    expect((await dark).svg).toContain('--pele-fg:#cccccc')
    expect((await light).svg).toContain('--pele-fg:#333333')
    expect((await custom).svg).toContain('--pele-surface:#cde498')
    expect((await api.render('fourth', source, false)).svg).not.toContain('#cde498')
  })

  it('同页导出的标题和描述引用按实例隔离', async () => {
    const source = 'flowchart TD\n accTitle: 标题\n accDescr: 描述\n A --> B'
    const api = createCodexMermaidApi()
    const docs = await Promise.all(['live', 'read'].map(async id => xml((await api.render(id, source, false)).svg)))
    const ids = docs.flatMap(d => [...d.querySelectorAll('[id]')].map(el => el.id))
    expect(new Set(ids).size).toBe(ids.length)
    for (const doc of docs) {
      const svg = doc.documentElement
      expect(doc.getElementById(svg.getAttribute('aria-labelledby')!)?.textContent).toBe('标题')
      expect(doc.getElementById(svg.getAttribute('aria-describedby')!)?.textContent).toBe('描述')
    }
  })

  it('宽松安全选项也不开放图内点击和任意颜色表达式', async () => {
    const source = [
      '---','config:', '  securityLevel: loose','  themeVariables:', '    primaryColor: "red;background:url(https://example.org)"',
      '---', flow, ' click A "https://example.org"',
    ].join('\n')
    const { svg } = await createCodexMermaidApi().render('strict', source, true)
    expect(xml(svg).querySelector('a[href]')).toBeNull()
    expect(svg).not.toContain('example.org')
  })

  it('源码超限提示跟随页面语言', async () => {
    const api = createCodexMermaidApi()
    const previous = document.documentElement.lang
    try {
      for (const [lang, message] of [['zh-CN', '图表源码超过'], ['en', 'Diagram source exceeds']]) {
        document.documentElement.lang = lang
        await expect(api.render('large', 'x'.repeat(50_001), false)).rejects.toThrow(message)
      }
    } finally {
      document.documentElement.lang = previous
    }
  })

  it('失败图不会阻止紧随其后的正常图', async () => {
    const api = createCodexMermaidApi()
    const results = await Promise.allSettled([api.render('bad','flowchart LR\nA -->',true), api.render('good',flow,false)])
    expect(results.map(r => r.status)).toEqual(['rejected','fulfilled'])
  })
})
