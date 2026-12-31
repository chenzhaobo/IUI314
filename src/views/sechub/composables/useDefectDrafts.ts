/**
 * 「缺陷草稿」页状态：范围筛选（产品线 / 迭代 / 领域 / 项目组）、状态 / 来源 / 关键字、
 * 分页、状态流转与 Markdown 导出。
 *
 * 仿 `useReleaseCoverage`：范围或筛选变化都回到第 1 页重新取数；
 * 导出直接走鉴权下载 hook，按当前范围与筛选（不含翻页）请求 export.md。
 */
import type { DefectAction } from './defectDraftRules'
import type {
  DefectFilters,
  DefectListResponse,
  DefectPriority,
  DefectQuery,
  DefectStatusPayload,
  DefectUpdatePayload,
  ReleaseDefect,
} from '@/types/sechub-release'
import { Message } from '@arco-design/web-vue'
import { computed, reactive, ref, watch } from 'vue'

import { ApiSecRelease } from '@/api/sechubApis'
import { useDownload } from '@/hooks'
import { fetchDefects, updateDefect, updateDefectStatus } from '../services/defectDraftService'
import { defectExportPath, defectQueryOf } from './defectDraftRules'
import { useDefectVerifyScript } from './useDefectVerifyScript'
import { useReleaseScope } from './useReleaseScope'

/** 表格上方的明细筛选（范围由 ReleaseScopeBar 提供） */
type DefectTableFilters = Pick<DefectFilters, 'status' | 'source' | 'domain' | 'keyword' | 'triage'> & {
  priority: '' | DefectPriority
}

export function useDefectDrafts() {
  const scope = useReleaseScope()
  const loading = ref(false)
  const exporting = ref(false)
  const filters = reactive<DefectTableFilters>({
    status: '',
    source: '',
    domain: '',
    priority: '',
    triage: '',
    keyword: '',
  })
  const pageNum = ref(1)
  const pageSize = ref(20)
  const data = ref<DefectListResponse | null>(null)
  const selectedKeys = ref<string[]>([])
  const { downloadWithTip } = useDownload()
  const { scriptDownloading, downloadVerifyScript } = useDefectVerifyScript()

  const {
    loading: scopeLoading,
    options: scopeOptions,
    productLine,
    iterationId,
    roundId,
    rounds,
    roundLoading,
    setRound,
    productDomain,
    businessArea,
    projectGroup,
    effectiveDomains,
    envError,
    summaryText,
    version: scopeVersion,
    appNumber,
    handler,
    mine,
    structuralScope,
    projectGroupLabel,
    appLabel,
    toggleMine,
    applyTreeScope,
    toQuery,
    init: initScope,
    handleChange: handleScopeChange,
  } = scope

  const envUnavailable = computed(() => Boolean(envError.value))
  const list = computed<ReleaseDefect[]>(() => data.value?.list ?? [])
  const total = computed(() => data.value?.total ?? 0)
  const pagination = computed(() => ({
    current: pageNum.value,
    pageSize: pageSize.value,
    total: total.value,
    showTotal: true,
    showPageSize: true,
  }))

  function buildQuery(): DefectQuery {
    return defectQueryOf({
      productLine: productLine.value,
      iterationId: iterationId.value,
      projectGroup: projectGroup.value,
      ...filters,
    }, pageNum.value, pageSize.value, toQuery())
  }

  /** 当前列表 query：左树剔除结构键与分页键后即树请求参数 */
  const listQuery = computed<DefectQuery>(buildQuery)

  async function loadDefects() {
    // 筛选 / 翻页 / 刷新 / 动作后重新取数，清空勾选
    selectedKeys.value = []
    if (envUnavailable.value) {
      data.value = null
      return
    }
    loading.value = true
    try {
      const result = await fetchDefects(buildQuery())
      if (result)
        data.value = result
    }
    finally {
      loading.value = false
    }
  }

  async function init() {
    await initScope()
    await loadDefects()
  }

  /** 范围变化：回到第 1 页重新取数 */
  watch(scopeVersion, () => {
    pageNum.value = 1
    void loadDefects()
  })

  function handleSearch() {
    pageNum.value = 1
    void loadDefects()
  }

  async function handleReset() {
    filters.status = ''
    filters.source = ''
    filters.domain = ''
    filters.priority = ''
    filters.triage = ''
    filters.keyword = ''
    // 处理人属于范围筛选：清空后由 scopeVersion watcher 回到第 1 页并重查
    if (handler.value) {
      await handleScopeChange('handler', '')
      return
    }
    handleSearch()
  }

  function handlePageChange(page: number) {
    pageNum.value = page
    void loadDefects()
  }

  function handlePageSizeChange(size: number) {
    pageSize.value = size
    pageNum.value = 1
    void loadDefects()
  }

  /** 执行状态流转；成功后重载列表 */
  async function applyAction(defect: ReleaseDefect, action: DefectAction, externalNo = ''): Promise<boolean> {
    const payload: DefectStatusPayload = { status: action.target }
    const trimmed = externalNo.trim()
    if (action.needsExternalNo && trimmed)
      payload.external_no = trimmed
    const result = await updateDefectStatus(defect.id, payload)
    if (!result)
      return false
    Message.success('状态已更新')
    await loadDefects()
    return true
  }

  /** 编辑单条缺陷；成功后重载列表（左树由页面顺手 reload） */
  async function saveDefect(id: string, payload: DefectUpdatePayload): Promise<boolean> {
    const ok = await updateDefect(id, payload)
    if (!ok)
      return false
    Message.success('缺陷已更新')
    await loadDefects()
    return true
  }

  /** 按当前范围与筛选导出 Markdown（翻页参数不参与） */
  async function exportMarkdown() {
    exporting.value = true
    try {
      const path = defectExportPath(ApiSecRelease.defectsExport, buildQuery())
      await downloadWithTip(path, 'release-defects.md', '导出失败，请稍后重试')
    }
    finally {
      exporting.value = false
    }
  }

  return {
    loading,
    exporting,
    scopeLoading,
    scopeOptions,
    productLine,
    iterationId,
    productDomain,
    businessArea,
    projectGroup,
    effectiveDomains,
    summaryText,
    envUnavailable,
    appNumber,
    handler,
    mine,
    structuralScope,
    projectGroupLabel,
    appLabel,
    toggleMine,
    applyTreeScope,
    listQuery,
    filters,
    selectedKeys,
    pageNum,
    pageSize,
    data,
    list,
    total,
    pagination,
    init,
    loadDefects,
    handleScopeChange,
    setRound,
    roundId,
    rounds,
    roundLoading,
    handleSearch,
    handleReset,
    handlePageChange,
    handlePageSizeChange,
    applyAction,
    saveDefect,
    exportMarkdown,
    scriptDownloading,
    downloadVerifyScript,
  }
}
