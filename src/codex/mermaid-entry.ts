// 独立 esm 入口。宿主与 Bridge 的引擎和主题生命周期互相隔离。
import { createCodexMermaidApi } from './runtime'

const api = createCodexMermaidApi()
;(globalThis as typeof globalThis & { __vsidianCodexMermaid?: unknown }).__vsidianCodexMermaid = api
