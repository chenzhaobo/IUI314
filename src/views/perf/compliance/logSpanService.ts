import { getAction, postAction } from '@/hooks/util/useRequest'
import { ApiPerfCompliance } from '@/api/perfApis'

export function fetchSpanTree(params: Record<string, unknown>) {
  return getAction(ApiPerfCompliance.logSpanTree, params)
}

export function fetchSpanList(params: Record<string, unknown>) {
  return getAction(ApiPerfCompliance.logSpanList, params)
}

export function fetchSpanStats(params: Record<string, unknown>) {
  return getAction(ApiPerfCompliance.logSpanStats, params)
}

export function triggerBackfill(productLine?: string) {
  return postAction(ApiPerfCompliance.logSpanBackfill, { product_line: productLine || '星瀚' })
}