// 色板基线见 ADR-0003，实际绘制在浏览器验证。
import { describe, expect, it } from 'vitest'
import { buildCodexMermaidConfig } from '../src/codex/theme'

const FONT = 'system-ui, "Segoe UI", "Microsoft YaHei", sans-serif'
/** 六类图型白名单（与上游一致；detectType 实际返回这些 id） */
const SIX_DIAGRAM_TYPES = [
  'sequence',
  'class',
  'classDiagram',
  'state',
  'stateDiagram',
  'er',
  'gantt',
  'pie',
] as const

describe('buildCodexMermaidConfig：流程图分支（Pele 布局）', () => {
  it('暗色：画布色遮罩、SVG 标签和圆角折线', () => {
    const config = buildCodexMermaidConfig('flowchart', true)
    expect(config).toBeDefined()
    expect(config!.theme).toBe('base')
    expect(config!.nodeRadius).toBe(16)
    expect(config!.labelWeight).toBe(600)
    expect(config!.themeVariables).toEqual({
      darkMode: true, background: '#181818',
      primaryColor: '#1a283d',
      primaryTextColor: '#ffffff',
      primaryBorderColor: '#b8b9ba',
      secondaryColor: '#22344f',
      tertiaryColor: '#22344f',
      lineColor: '#b8b9ba',
      textColor: '#ffffff',
      fontSize: '14px',
      fontFamily: FONT,
      edgeLabelBackground: '#181818',
      clusterBkg: '#22344f',
      clusterBorder: '#b8b9ba',
    })
    expect(config!.flowchart).toEqual({
      useMaxWidth: false,
      wrappingWidth: 320,
      curve: 'step',
      nodeSpacing: 40,
      rankSpacing: 40,
    })
  })

  it('亮色：色板与画布 逐值一致', () => {
    const config = buildCodexMermaidConfig('flowchart', false)
    expect(config).toBeDefined()
    expect(config!.theme).toBe('base')
    expect(config!.nodeRadius).toBe(16)
    expect(config!.labelWeight).toBe(600)
    expect(config!.themeVariables).toEqual({
      darkMode: false, background: '#ffffff',
      primaryColor: '#e5f3ff',
      primaryTextColor: '#004f99',
      primaryBorderColor: '#b8b9ba',
      secondaryColor: '#f5faff',
      tertiaryColor: '#f5faff',
      lineColor: '#b8b9ba',
      textColor: '#004f99',
      fontSize: '14px',
      fontFamily: FONT,
      edgeLabelBackground: '#ffffff',
      clusterBkg: '#f5faff',
      clusterBorder: '#b8b9ba',
    })
  })

  it('flowchart 前缀形态（flowchart-v2 等 detectType 返回值）也走流程图分支', () => {
    expect(buildCodexMermaidConfig('flowchart-v2', true)).toBeDefined()
    expect(buildCodexMermaidConfig('flowchart-v2', true)!.flowchart).toMatchObject({ curve: 'step' })
  })

  it('缺省参数：默认 type=flowchart、dark=false', () => {
    expect(buildCodexMermaidConfig()).toBeDefined()
    expect((buildCodexMermaidConfig()!.themeVariables as Record<string, unknown>).darkMode).toBe(false)
  })
})

describe('buildCodexMermaidConfig：六类图型分支（时序/类/状态/ER/甘特/饼）', () => {
  /** 暗色全量期望（六类共享；仅 state 的 themeCSS 有追加行） */
  const darkVariables = {
    darkMode: true,
    background: '#181818',
    primaryColor: '#1a283d',
    primaryTextColor: '#ffffff',
    primaryBorderColor: '#1f4e94',
    secondaryColor: '#1a283d',
    secondaryTextColor: '#ffffff',
    tertiaryColor: '#1a283d',
    tertiaryTextColor: '#ffffff',
    lineColor: '#8b8b8b',
    arrowheadColor: '#8b8b8b',
    textColor: '#ffffff',
    titleColor: '#ffffff',
    fontFamily: FONT,
    edgeLabelBackground: '#19202b',
    actorLineColor: '#8b8b8b',
    signalColor: '#8b8b8b',
    signalTextColor: '#ffffff',
    labelBoxBkgColor: '#181818',
    labelBoxBorderColor: '#2b2b2b',
    activationBkgColor: '#1f1f1f',
    activationBorderColor: '#2b2b2b',
    noteBkgColor: '#1f1f1f',
    noteBorderColor: '#3a843f',
    noteTextColor: '#ffffff',
    sequenceNumberColor: '#515151',
    compositeBackground: '#1a283d',
    compositeTitleBackground: '#1a283d',
    attributeBackgroundColorOdd: '#1a283d',
    attributeBackgroundColorEven: '#22344f',
    rowOdd: '#1a283d',
    rowEven: '#22344f',
    sectionBkgColor: '#222222',
    sectionBkgColor2: '#18273b',
    altSectionBkgColor: '#ffffff',
    gridColor: '#0a0a0a',
    taskBkgColor: '#1a283d',
    taskBorderColor: '#1f4e94',
    activeTaskBkgColor: '#1a283d',
    activeTaskBorderColor: '#1f4e94',
    doneTaskBkgColor: '#1f1f1f',
    doneTaskBorderColor: '#2b2b2b',
    critBkgColor: '#4c4c4c',
    critBorderColor: '#3a843f',
    taskTextColor: '#ffffff',
    taskTextDarkColor: '#ffffff',
    taskTextLightColor: '#ffffff',
    taskTextOutsideColor: '#ffffff',
    pie1: '#1f4e94',
    pie2: '#3a843f',
    pie3: '#ac4f23',
    pie4: '#d9a337',
    pie5: '#7849d1',
    pie6: '#ab4f7a',
    pieOpacity: '0.7',
    pieStrokeColor: '#181818',
    pieStrokeWidth: '2px',
    pieOuterStrokeWidth: '0px',
    pieSectionTextColor: '#ffffff',
    pieLegendTextColor: '#ffffff',
    pieTitleTextColor: '#ffffff',
  }

  /** 亮色全量期望（无 rowOdd/rowEven——上游仅暗色注入） */
  const lightVariables = {
    darkMode: false,
    background: '#ffffff',
    primaryColor: '#e0edfe',
    primaryTextColor: '#1a1c1f',
    primaryBorderColor: '#539af8',
    secondaryColor: '#e0edfe',
    secondaryTextColor: '#1a1c1f',
    tertiaryColor: '#e0edfe',
    tertiaryTextColor: '#1a1c1f',
    lineColor: '#8e8f90',
    arrowheadColor: '#8e8f90',
    textColor: '#1a1c1f',
    titleColor: '#1a1c1f',
    fontFamily: FONT,
    edgeLabelBackground: '#eff6fe',
    actorLineColor: '#8e8f90',
    signalColor: '#8e8f90',
    signalTextColor: '#1a1c1f',
    labelBoxBkgColor: '#ffffff',
    labelBoxBorderColor: '#ededed',
    activationBkgColor: '#ffffff',
    activationBorderColor: '#ededed',
    noteBkgColor: '#ffffff',
    noteBorderColor: '#6bc67f',
    noteTextColor: '#1a1c1f',
    sequenceNumberColor: '#c6c7c7',
    compositeBackground: '#e0edfe',
    compositeTitleBackground: '#e0edfe',
    attributeBackgroundColorOdd: '#ffffff',
    attributeBackgroundColorEven: '#f9fbff',
    sectionBkgColor: '#ffffff',
    sectionBkgColor2: '#f9fbff',
    altSectionBkgColor: '#ffffff',
    gridColor: '#8e8f90',
    taskBkgColor: '#e0edfe',
    taskBorderColor: '#539af8',
    activeTaskBkgColor: '#e0edfe',
    activeTaskBorderColor: '#539af8',
    doneTaskBkgColor: '#ffffff',
    doneTaskBorderColor: '#ededed',
    critBkgColor: '#ffffff',
    critBorderColor: '#6bc67f',
    taskTextColor: '#1a1c1f',
    taskTextDarkColor: '#1a1c1f',
    taskTextLightColor: '#1a1c1f',
    taskTextOutsideColor: '#1a1c1f',
    pie1: '#539af8',
    pie2: '#6bc67f',
    pie3: '#ef8b57',
    pie4: '#f8d45d',
    pie5: '#b897f4',
    pie6: '#f68ebc',
    pieOpacity: '0.7',
    pieStrokeColor: '#ffffff',
    pieStrokeWidth: '2px',
    pieOuterStrokeWidth: '0px',
    pieSectionTextColor: '#1a1c1f',
    pieLegendTextColor: '#1a1c1f',
    pieTitleTextColor: '#1a1c1f',
  }

  it.each(SIX_DIAGRAM_TYPES)('暗色 %s：全量 themeVariables 逐值一致', (type) => {
    const config = buildCodexMermaidConfig(type, true)
    expect(config).toBeDefined()
    expect(config!.theme).toBe('base')
    expect(config!.fontFamily).toBe(FONT)
    expect(config!.themeVariables).toEqual(darkVariables)
  })

  it.each(SIX_DIAGRAM_TYPES)('亮色 %s：全量 themeVariables 逐值一致', (type) => {
    const config = buildCodexMermaidConfig(type, false)
    expect(config).toBeDefined()
    expect(config!.themeVariables).toEqual(lightVariables)
  })

  it('六类分支不声明流程图布局（layout 键不在）', () => {
    expect(buildCodexMermaidConfig('sequence', true)!.layout).toBeUndefined()
    expect(buildCodexMermaidConfig('pie', false)!.layout).toBeUndefined()
  })
})

describe('buildCodexMermaidConfig：白名单外类型返回 undefined（保持站点配置）', () => {
  it.each(['mindmap', 'timeline', 'journey', 'gitGraph', 'unknown-type'])('%s → undefined', (type) => {
    expect(buildCodexMermaidConfig(type, true)).toBeUndefined()
    expect(buildCodexMermaidConfig(type, false)).toBeUndefined()
  })
})
