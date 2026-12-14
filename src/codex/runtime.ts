// 页面加载、正文、弹窗与导出使用同一个离线入口。Pele 按图传参，
// 并发渲染不会覆盖另一张图的色板，不需要全局 initialize/render 队列。
import { renderDiagram } from './pele/runtime'
import { applyCodexTheme, buildCodexMermaidConfig } from './theme'

export interface CodexMermaidApi {
  initialize(config: Record<string, unknown>): void
  render(id: string, code: string, dark: boolean): Promise<{ svg: string }>
}

// 独立组件不依赖宿主的内部词典。其他解析错误保留引擎提供的位置与原因。
const diagramErrors = new Map([
  ['diagram-source-limit', ['图表源码超过 50,000 个字符。', 'Diagram source exceeds 50,000 characters.']],
  ['diagram-output-limit', ['图表输出超过 4,000,000 个字符。', 'Diagram output exceeds 4,000,000 characters.']],
  ['diagram-invalid-svg', ['图表未生成有效的 SVG。', 'The diagram did not produce valid SVG.']],
])

export function createCodexMermaidApi(): CodexMermaidApi {
  let site: Record<string, unknown> = {}
  return {
    initialize(config) { site = config },
    async render(id, code, dark) {
      const base = site
      let preset: ReturnType<typeof buildCodexMermaidConfig>
      try {
        return await renderDiagram(id, code, type => {
          preset = buildCodexMermaidConfig(type, dark)
          return { ...base, ...preset }
        }, (root, theme) => {
          if (preset) applyCodexTheme(root, preset, theme.colors.bg)
        })
      } catch (error) {
        const messages = error instanceof Error && diagramErrors.get(error.message)
        if (!messages) throw error
        const language = document.documentElement.lang || navigator.language
        throw new Error(messages[language.startsWith('zh') ? 0 : 1])
      }
    },
  }
}
