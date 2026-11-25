/**
 * 测试结果页的下钻范围种子状态（API / 表单结果页共用）。
 *
 * 种子来自路由 query（矩阵单元格 / 跨页穿透），以可清除 tag 展示；
 * 左树点选接管归属筛选时清掉结构类种子，保留产品线 / 迭代窗口上下文。
 */
import type { ResultsScopeSeeds, ScopeSeedKey, ScopeSeedTag } from './testResultsRules'
import { computed, reactive } from 'vue'

import { emptyScopeSeeds, scopeSeedsFromQuery, scopeSeedTags } from './testResultsRules'

const STRUCTURAL_KEYS: ScopeSeedKey[] = [
  'project_group',
  'business_area',
  'product_domain',
  'app_number',
  'form_number',
  'unclassified',
]

export function useResultsScopeSeeds(query: Record<string, unknown>) {
  const seeds = reactive<ResultsScopeSeeds>(scopeSeedsFromQuery(query))
  const tags = computed<ScopeSeedTag[]>(() => scopeSeedTags(seeds))

  function clearSeed(key: ScopeSeedKey) {
    if (key === 'unclassified')
      seeds.unclassified = false
    else
      seeds[key] = ''
  }

  function clearAllSeeds() {
    Object.assign(seeds, emptyScopeSeeds())
  }

  function clearStructuralSeeds() {
    for (const key of STRUCTURAL_KEYS)
      clearSeed(key)
  }

  return { seeds, tags, clearSeed, clearAllSeeds, clearStructuralSeeds }
}
