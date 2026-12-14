// 图内 CSS、classDef 和 style 已经落在元素上。仅补齐 Codex 的默认绘制属性。
export function applyCodexTheme(root: SVGSVGElement, preset: Record<string, unknown>, background: string): void {
  if (!root.style.backgroundColor) root.style.backgroundColor = background
  if (preset.nodeRadius === undefined) return
  for (const rect of root.querySelectorAll<SVGRectElement>('.pele-shape-rect > rect')) {
    for (const attr of ['rx', 'ry']) {
      const value = rect.style.getPropertyValue(attr)
      if (!value || value === 'var(--_r)') rect.style.setProperty(attr, preset.nodeRadius + 'px')
    }
  }
  for (const polygon of root.querySelectorAll('.pele-shape-diam polygon')) polygon.setAttribute('fill', 'var(--_a)')
  for (const label of root.querySelectorAll('.node .label,.edgeLabel')) label.setAttribute('font-weight', String(preset.labelWeight))
  for (const line of root.querySelectorAll('.flowchart-link')) line.setAttribute('stroke-linejoin', 'round')
}

// 亮暗变量保留 Codex 原有色板。图内显式配置优先，由 Pele 解析后逐图合并。
export function buildCodexMermaidConfig(type = 'flowchart', dark = false): Record<string, unknown> | undefined {
  const background = dark ? '#181818' : '#ffffff'
  const fill = dark ? '#1a283d' : '#e0edfe'
  const border = dark ? '#1f4e94' : '#539af8'
  const ink = dark ? '#ffffff' : '#1a1c1f'
  const line = dark ? '#8b8b8b' : '#8e8f90'
  const green = dark ? '#3a843f' : '#6bc67f'
  const muted = dark ? '#1f1f1f' : '#ffffff'
  const mutedBorder = dark ? '#2b2b2b' : '#ededed'
  if (!type.startsWith('flowchart')) {
    if (!['sequence', 'class', 'classDiagram', 'state', 'stateDiagram', 'er', 'gantt', 'pie'].includes(type)) {
      return undefined
    }
    return {
      theme: 'base',
      fontFamily: 'system-ui, "Segoe UI", "Microsoft YaHei", sans-serif',
      themeVariables: {
        darkMode: dark, background,
        primaryColor: fill, primaryTextColor: ink, primaryBorderColor: border,
        secondaryColor: fill, secondaryTextColor: ink,
        tertiaryColor: fill, tertiaryTextColor: ink,
        lineColor: line, arrowheadColor: line, textColor: ink, titleColor: ink,
        fontFamily: 'system-ui, "Segoe UI", "Microsoft YaHei", sans-serif',
        edgeLabelBackground: dark ? '#19202b' : '#eff6fe',
        actorLineColor: line, signalColor: line, signalTextColor: ink,
        labelBoxBkgColor: background, labelBoxBorderColor: mutedBorder,
        activationBkgColor: muted, activationBorderColor: mutedBorder,
        noteBkgColor: muted, noteBorderColor: green, noteTextColor: ink,
        sequenceNumberColor: dark ? '#515151' : '#c6c7c7',
        compositeBackground: fill, compositeTitleBackground: fill,
        attributeBackgroundColorOdd: dark ? fill : '#ffffff', attributeBackgroundColorEven: dark ? '#22344f' : '#f9fbff',
        ...(dark ? { rowOdd: fill, rowEven: '#22344f' } : {}),
        // 原生甘特分区为 0.2 透明度；暗色叠加后分别为 #1a1a1a、#181b1f、#464646。
        sectionBkgColor: dark ? '#222222' : '#ffffff', sectionBkgColor2: dark ? '#18273b' : '#f9fbff', altSectionBkgColor: '#ffffff',
        gridColor: dark ? '#0a0a0a' : line,
        taskBkgColor: fill, taskBorderColor: border,
        activeTaskBkgColor: fill, activeTaskBorderColor: border,
        doneTaskBkgColor: muted, doneTaskBorderColor: mutedBorder,
        critBkgColor: dark ? '#4c4c4c' : '#ffffff', critBorderColor: green,
        taskTextColor: ink, taskTextDarkColor: ink,
        taskTextLightColor: ink, taskTextOutsideColor: ink,
        pie1: border, pie2: green, pie3: dark ? '#ac4f23' : '#ef8b57',
        pie4: dark ? '#d9a337' : '#f8d45d', pie5: dark ? '#7849d1' : '#b897f4', pie6: dark ? '#ab4f7a' : '#f68ebc',
        pieOpacity: '0.7', pieStrokeColor: background, pieStrokeWidth: '2px',
        pieOuterStrokeWidth: '0px', pieSectionTextColor: ink,
        pieLegendTextColor: ink, pieTitleTextColor: ink,
      },
    }
  }
  return {
    theme: 'base', nodeRadius: 16, labelWeight: 600,
    themeVariables: {
      darkMode: dark, background,
      primaryColor: dark ? fill : '#e5f3ff', primaryTextColor: dark ? ink : '#004f99', primaryBorderColor: '#b8b9ba',
      secondaryColor: dark ? '#22344f' : '#f5faff', tertiaryColor: dark ? '#22344f' : '#f5faff',
      lineColor: '#b8b9ba', textColor: dark ? ink : '#004f99', fontSize: '14px',
      fontFamily: 'system-ui, "Segoe UI", "Microsoft YaHei", sans-serif',
      edgeLabelBackground: background, clusterBkg: dark ? '#22344f' : '#f5faff', clusterBorder: '#b8b9ba',
    },
    flowchart: { useMaxWidth: false, wrappingWidth: 320, curve: 'step', nodeSpacing: 40, rankSpacing: 40 },
  }
}
