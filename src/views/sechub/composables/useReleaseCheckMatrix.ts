/**
 * 发版检查页顶部矩阵的取数：复用质量看板接口（product_line 口径，与本页现状一致）。
 *
 * 刷新时机由 useReleaseCheck 统一驱动：首次挂载、产品线切换、一键检查 / 生成快照成功后。
 */
import type { Ref } from 'vue'
import type { ReleaseDashboardData } from '@/types/sechub-release'
import { computed, ref } from 'vue'

import { fetchReleaseDashboard } from '../services/releaseDashboardService'

export function useReleaseCheckMatrix(productLine: Ref<string>) {
  const loading = ref(false)
  const data = ref<ReleaseDashboardData | null>(null)

  const groups = computed(() => data.value?.groups ?? [])
  const formSummary = computed(() => data.value?.form_summary ?? null)
  /** 下钻带的迭代 = 看板实际生效的当前迭代 */
  const iterationId = computed(() => data.value?.iteration?.id ?? '')

  async function refresh() {
    loading.value = true
    try {
      const result = await fetchReleaseDashboard(productLine.value ? { product_line: productLine.value } : {})
      if (result)
        data.value = result
    }
    finally {
      loading.value = false
    }
  }

  return { loading, groups, formSummary, iterationId, refresh }
}
