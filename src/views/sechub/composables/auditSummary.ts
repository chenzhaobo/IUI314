/** 审计摘要按段落切分：空行优先；无空行时按编号标记保守二次切；兜底整段。 */
export function splitSummaryParagraphs(summary?: string | null): string[] {
  const text = (summary || '').trim()
  if (!text)
    return []
  const blocks = text.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean)
  if (blocks.length > 1)
    return blocks
  const single = blocks[0] || text
  const numbered = single.split(/(?=(?:^|\n)\s*(?:\d+[.、)]|[①②③④⑤⑥⑦⑧⑨⑩]|[-*]\s))/).map(s => s.trim()).filter(Boolean)
  return numbered.length > 1 ? numbered : [single]
}
