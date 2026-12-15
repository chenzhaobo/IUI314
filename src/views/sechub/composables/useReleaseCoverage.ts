/**
 * 发版质量「接口覆盖」页状态：范围（产品线 / 迭代 / 领域 / 项目组）、
 * 明细筛选（覆盖状态 / 标签 / 关键字）、分页与勾选。
 *
 * 范围 query 与明细筛选分开：范围变化影响汇总与项目组统计，明细筛选只影响接口列表。
 * 两者任一变化都回到第 1 页并清空勾选。
 */
import type { ReleaseScopeSelection } from './releaseScopeRules'
import type {
  CoverageCounts,
  CoverageGroupRow,
  CoverageQuery,
  CoverageResponse,
  CoverageStatusFilter,
  CoverageTagFilter,
  ReleaseApi,
  ReleaseEnv,
  ReleaseIterationScope,
  ReleaseTreeScope,
} from '@/types/sechub-release'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import { fetchCoverage } from '../services/releaseService'
import { COVERAGE_STATUS_OPTIONS } from './releaseCoverageRules'
import { useCoverageSelection } from './useCoverageSelection'
import { useReleaseScope } from './useReleaseScope'

export interface ReleaseFilters {
  status: '' | CoverageStatusFilter
  tag: '' | CoverageTagFilter
  keyword: string
  /** 源库创建时间区间（YYYY-MM-DD），用于核对「新增」判定 */
  createdFrom: string
  createdTo: string
  /** 源库修改时间区间（YYYY-MM-DD），用于核对「变更」判定 */
  updatedFrom: string
  updatedTo: string
}

function emptyFilters(): ReleaseFilters {
  return { status: '', tag: '', keyword: '', createdFrom: '', createdTo: '', updatedFrom: '', updatedTo: '' }
}

/** 未选产品领域时下发的哨兵：后端据此不过滤领域、也不回退配置默认域 */
const ALL_PRODUCT_DOMAINS = '__all__'

/** query 里的 status 只接受状态下拉里的取值 */
function isCoverageStatusFilter(value: string): value is CoverageStatusFilter {
  return COVERAGE_STATUS_OPTIONS.some(option => option.value === value)
}

export function useReleaseCoverage() {
  const route = useRoute()
  const scope = useReleaseScope()
  const selection = useCoverageSelection()
  const loading = ref(false)
  const filters = reactive<ReleaseFilters>(emptyFilters())
  /** 已生效的明细筛选；filters 只是草稿，点「查询」才写进来 */
  const applied = reactive<ReleaseFilters>(emptyFilters())
  const pageNum = ref(1)
  const pageSize = ref(20)
  const sortBy = ref('')
  const sortOrder = ref<'asc' | 'desc' | ''>('')
  const data = ref<CoverageResponse | null>(null)
  /**
   * 左树选中范围：只过滤右栏，不写回顶部范围下拉、也不写 URL。
   * 写回共享范围会触发 router.replace 改 query，页面看起来像整页重载。
   */
  const treeScope = ref<ReleaseTreeScope>({})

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
    projectGroupLabel,
    appLabel,
    toggleMine,
    syncEffectiveDomains,
    init: initScope,
    handleChange: handleScopeChange,
  } = scope

  const list = computed<ReleaseApi[]>(() => data.value?.list ?? [])
  const groups = computed<CoverageGroupRow[]>(() => data.value?.groups ?? [])
  const summary = computed<CoverageCounts | null>(() => data.value?.summary ?? null)
  const iterationScope = computed<ReleaseIterationScope | null>(() => data.value?.iteration ?? null)
  /** 后端实际取数的环境（不传 env_id 时是最近同步过清单的那个），页面上要看得见 */
  const env = computed<ReleaseEnv | null>(() => data.value?.env ?? null)
  const removedTotal = computed(() => data.value?.removed_total ?? 0)
  const envUnavailable = computed(() => Boolean(envError.value))
  const total = computed(() => data.value?.total ?? 0)
  const pagination = computed(() => ({
    current: pageNum.value,
    pageSize: pageSize.value,
    total: total.value,
    showTotal: true,
    showPageSize: true,
  }))
  const pageAllSelected = computed(() => selection.pageAllSelected(list.value))
  const hasPageSelectable = computed(() => selection.hasPageSelectable(list.value))

  function buildQuery(): CoverageQuery {
    const query: CoverageQuery = {
      ...scope.toQuery(),
      page_num: pageNum.value,
      page_size: pageSize.value,
    }
    // 未选产品领域时显式要「全部」，否则后端会回退配置默认域（只看到那一个领域）
    if (!query.product_domains)
      query.product_domains = ALL_PRODUCT_DOMAINS
    // 左树范围与顶部范围是两组独立条件，叠加生效
    const tree = treeScope.value
    if (tree.product_domain)
      query.product_domains = tree.product_domain
    if (tree.business_area)
      query.business_area = tree.business_area
    if (tree.project_group)
      query.project_group = tree.project_group
    if (tree.app_number)
      query.app_number = tree.app_number
    if (tree.handler)
      query.handler = tree.handler
    if (applied.status)
      query.status = applied.status
    if (applied.tag)
      query.tag = applied.tag
    const keyword = applied.keyword.trim()
    if (keyword)
      query.keyword = keyword
    if (applied.createdFrom)
      query.created_from = applied.createdFrom
    if (applied.createdTo)
      query.created_to = applied.createdTo
    if (applied.updatedFrom)
      query.updated_from = applied.updatedFrom
    if (applied.updatedTo)
      query.updated_to = applied.updatedTo
    if (sortBy.value && sortOrder.value) {
      query.sort_by = sortBy.value
      query.sort_order = sortOrder.value
    }
    return query
  }

  /** 当前列表 query：左树剔除结构键与分页键后即树请求参数 */
  const listQuery = computed<CoverageQuery>(buildQuery)

  /**
   * 树请求的基础域口径：结构键会被 treeQueryOf 剔除（避免点节点重拉树），
   * 但产品领域必须传给树，否则树回退后端默认域、与列表口径对不上。
   * 只带域口径，不带左树节点选中。
   */
  const treeBaseQuery = computed<Record<string, string>>(() => {
    const domain = scope.toQuery().product_domains
    return { product_domains: domain || ALL_PRODUCT_DOMAINS }
  })

  async function loadCoverage() {
    if (envError.value) {
      data.value = null
      syncEffectiveDomains([])
      return
    }
    loading.value = true
    try {
      const result = await fetchCoverage(buildQuery())
      if (result) {
        data.value = result
        syncEffectiveDomains(result.scope.product_domains)
      }
    }
    finally {
      loading.value = false
    }
  }

  /** 路由 query 预填明细筛选（质量看板的「新增未覆盖」跳转会带 tag / status） */
  function applyRouteFilters() {
    const { tag, status } = route.query
    if (tag === 'new' || tag === 'changed')
      filters.tag = tag
    if (typeof status === 'string' && isCoverageStatusFilter(status))
      filters.status = status
    Object.assign(applied, filters)
  }

  /**
   * @param initial 传给范围 composable 的初始值；用于「默认展示全部」时清掉其它页面遗留的范围
   */
  async function init(initial?: Partial<ReleaseScopeSelection>) {
    applyRouteFilters()
    await initScope(initial)
    await loadCoverage()
  }

  /** 范围变化：回到第 1 页、清空勾选、重新取数 */
  watch(scopeVersion, () => {
    pageNum.value = 1
    selection.clearSelection()
    void loadCoverage()
  })

  /** 点「查询」：把草稿筛选生效，回到第 1 页、清空勾选 */
  function handleSearch() {
    Object.assign(applied, filters)
    pageNum.value = 1
    selection.clearSelection()
    void loadCoverage()
  }

  function handleReset() {
    Object.assign(filters, emptyFilters())
    handleSearch()
  }

  /** 左树点选：只改本地 treeScope，不动顶部范围与 URL */
  function setTreeScope(next: ReleaseTreeScope) {
    treeScope.value = next
    pageNum.value = 1
    selection.clearSelection()
    void loadCoverage()
  }

  function handlePageChange(page: number) {
    pageNum.value = page
    void loadCoverage()
  }

  /** 表头时间列排序：升/降切换回到第 1 页并重新取数 */
  function handleSortChange(field: string, order: 'asc' | 'desc' | '') {
    sortBy.value = order ? field : ''
    sortOrder.value = order
    pageNum.value = 1
    selection.clearSelection()
    void loadCoverage()
  }

  function handlePageSizeChange(size: number) {
    pageSize.value = size
    pageNum.value = 1
    void loadCoverage()
  }

  function togglePageSelection() {
    selection.togglePageSelection(list.value)
  }

  return {
    loading,
    scopeLoading,
    scopeOptions,
    productLine,
    iterationId,
    roundId,
    rounds,
    roundLoading,
    productDomain,
    businessArea,
    projectGroup,
    effectiveDomains,
    envError,
    envUnavailable,
    appNumber,
    handler,
    mine,
    treeScope,
    setTreeScope,
    projectGroupLabel,
    appLabel,
    toggleMine,
    listQuery,
    treeBaseQuery,
    summaryText,
    filters,
    list,
    groups,
    summary,
    iterationScope,
    env,
    removedTotal,
    pagination,
    pageAllSelected,
    hasPageSelectable,
    selectedCount: selection.selectedCount,
    selectedKeys: selection.selectedKeys,
    selectedByGroup: selection.selectedByGroup,
    selectedGroupCount: selection.selectedGroupCount,
    init,
    handleSearch,
    handleReset,
    handleScopeChange,
    setRound,
    sortBy,
    sortOrder,
    handlePageChange,
    handlePageSizeChange,
    handleSortChange,
    toggleApi: selection.toggleApi,
    togglePageSelection,
  }
}
