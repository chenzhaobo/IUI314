import type { SpanRow, SpanStats, SpanTreeNode } from '../composables/useLogSpanAnalysis'
import { getAction, postAction } from '@/hooks/util/useRequest'
import { ApiPerfCompliance } from '@/api/perfApis'

interface BackfillResult {
  scanned: number
  computed: number
  skipped: number
  failed: number
  enriched: number
}

export function fetchSpanTree(params: Record<string, unknown>) {
  return getAction<{ groups: SpanTreeNode[] }>(ApiPerfCompliance.logSpanTree, params)
}

export function fetchSpanList(params: Record<string, unknown>) {
  return getAction<{ list: SpanRow[], total: number }>(ApiPerfCompliance.logSpanList, params)
}

export function fetchSpanStats(params: Record<string, unknown>) {
  return getAction<SpanStats>(ApiPerfCompliance.logSpanStats, params)
}

export interface FormOption {
  code: string
  name: string
}

export function fetchSpanForms(params: Record<string, unknown>) {
  return getAction<FormOption[]>(ApiPerfCompliance.logSpanForms, params)
}

export function triggerBackfill(productLine?: string) {
  return postAction<BackfillResult>(ApiPerfCompliance.logSpanBackfill, { product_line: productLine || '星瀚' })
}