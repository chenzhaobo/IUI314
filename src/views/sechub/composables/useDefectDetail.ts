/**
 * 缺陷详情抽屉的取数：打开时按 id 拉详情（列表行先展示，详情回来后补齐）。
 *
 * 请求失败返回 null（拦截器已提示），抽屉继续展示列表行原有字段。
 */
import type { DefectReport } from '@/types/api-agent'
import type { ReleaseDefectDetail } from '@/types/sechub-release'
import { ref } from 'vue'

import { fetchDefectDetail, fetchDefectReports } from '../services/defectDraftService'

export function useDefectDetail() {
  const loading = ref(false)
  const detail = ref<ReleaseDefectDetail | null>(null)
  const reportsLoading = ref(false)
  const reports = ref<DefectReport[]>([])

  async function load(id: string) {
    detail.value = null
    reports.value = []
    loading.value = true
    reportsLoading.value = true
    try {
      const [detailResult, reportResult] = await Promise.all([
        fetchDefectDetail(id),
        fetchDefectReports(id),
      ])
      detail.value = detailResult
      reports.value = reportResult
    }
    finally {
      loading.value = false
      reportsLoading.value = false
    }
  }

  function reset() {
    detail.value = null
    reports.value = []
    reportsLoading.value = false
  }

  return { loading, detail, reportsLoading, reports, load, reset }
}
