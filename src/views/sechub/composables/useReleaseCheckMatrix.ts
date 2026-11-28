/**
 * 发版检查页顶部矩阵的取数：复用质量看板接口，按完整范围 query（产品线 / 迭代 /
 * 产品领域 / 业务领域 / 项目组）取数，与质量看板口径一致。
 *
 * 刷新时机由 useReleaseCheck 统一驱动：首次挂载、范围切换、一键检查 / 生成快照成功后。
 */
import type { ReleaseDashboardData, ReleaseDashboardQuery } from '@/types/sechub-release'
import { computed, ref } from 'vue'

import { fetchReleaseDashboard } from '../services/releaseDashboardService'

export function useReleaseCheckMatrix(query: () => ReleaseDashboardQuery) {
  const loading = ref(false)
  const data = ref<ReleaseDashboardData | null>(null)

  const groups = computed(() => data.value?.groups ?? [])
  const formSummary = computed(() => data.value?.form_summary ?? null)
  /** 下钻带的迭代 = 看板实际生效的当前迭代 */
  const iterationId = computed(() => data.value?.iteration?.id ?? '')
  /** 后端实际生效的产品领域（未显式选择时回显默认值） */
  const effectiveDomains = computed(() => data.value?.product_domains ?? [])

  async function refresh() {
    loading.value = true
    try {
      const result = await fetchReleaseDashboard(query())
      if (result)
        data.value = result
    }
    finally {
      loading.value = false
    }
  }

  return { loading, groups, formSummary, iterationId, effectiveDomains, refresh }
}
