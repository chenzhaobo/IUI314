export interface DefectReportFileParts {
  defect_code?: string | null
  app_name?: string | null
  defect_title?: string | null
  round_label?: string | null
  round_key?: string | null
}

export function sanitizeFilePart(input: string): string {
  return input
    .replace(/[\\/:*?"<>|\r\n]+/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^_+|_+$/g, '')
    .trim()
    .slice(0, 80)
}

/** 缺陷报告下载文件名：编码-应用-标题.md，保证下载后直接能看出是哪份报告 */
export function defectReportFileName(parts: DefectReportFileParts): string {
  const code = sanitizeFilePart(parts.defect_code || 'defect')
  const app = sanitizeFilePart(parts.app_name || '未归属应用')
  const rawTitle = (parts.defect_title || '').replace(/^\[[^\]]+\]\s*/, '')
  const titleSource = rawTitle || parts.round_label || parts.round_key || '缺陷报告'
  const title = sanitizeFilePart(titleSource) || '缺陷报告'
  return `${code}-${app}-${title}.md`
}
