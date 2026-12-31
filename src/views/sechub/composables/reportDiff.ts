/**
 * 缺陷报告版本对比：按行 LCS diff，供「报告历史」展示修订痕迹
 * （新增行加下划线/绿色高亮，删除行删除线/红色）。
 */
export interface ReportDiffLine {
  kind: 'same' | 'add' | 'del'
  text: string
}

const MAX_CELLS = 2_500_000

export function diffReportLines(oldText?: string | null, newText?: string | null): ReportDiffLine[] {
  const oldLines = (oldText ?? '').split('\n')
  const newLines = (newText ?? '').split('\n')
  if (oldLines.length * newLines.length > MAX_CELLS) {
    return [
      ...oldLines.map<ReportDiffLine>(text => ({ kind: 'del', text })),
      ...newLines.map<ReportDiffLine>(text => ({ kind: 'add', text })),
    ]
  }
  const n = oldLines.length
  const m = newLines.length
  const width = m + 1
  const dp = new Uint32Array((n + 1) * width)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * width + j] = oldLines[i] === newLines[j]
        ? dp[(i + 1) * width + (j + 1)] + 1
        : Math.max(dp[(i + 1) * width + j], dp[i * width + (j + 1)])
    }
  }
  const result: ReportDiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      result.push({ kind: 'same', text: oldLines[i] })
      i++
      j++
    }
    else if (dp[(i + 1) * width + j] >= dp[i * width + (j + 1)]) {
      result.push({ kind: 'del', text: oldLines[i] })
      i++
    }
    else {
      result.push({ kind: 'add', text: newLines[j] })
      j++
    }
  }
  while (i < n) {
    result.push({ kind: 'del', text: oldLines[i] })
    i++
  }
  while (j < m) {
    result.push({ kind: 'add', text: newLines[j] })
    j++
  }
  return result
}
