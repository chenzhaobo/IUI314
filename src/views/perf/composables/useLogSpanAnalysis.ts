import { ref, reactive, computed, onUnmounted } from 'vue'
import type { RemoteTableChange } from '@/hooks'
import { fetchSpanTree, fetchSpanList, fetchSpanStats, fetchSpanForms, triggerBackfill, type FormOption } from '../compliance/logSpanService'
import { useComplianceFilters } from './useComplianceFilters'
import { Message } from '@arco-design/web-vue'

export interface SpanTreeNode {
  code: string
  name: string
  count: number
  avg_diff_ms: number | null
  children: SpanTreeNode[]
}

export interface SpanRow {
  id: string
  trace_id: string
  form_id: string
  event_name: string
  control_name: string | null
  customer_name: string
  tenant_key: string
  cloud_name: string | null
  app_name: string | null
  app_number: string | null
  project_group_name: string | null
  product_version: string | null
  cosmic_version: string | null
  log_date: string
  cost_ms: number | null
  log_span_ms: number | null
  diff_ms: number | null
  ratio: number | null
  first_time: string | null
  last_time: string | null
  row_count: number | null
  suspected_truncated: boolean
  file_path: string
  task_id: string
}

export interface SpanStats {
  total: number
  avg_cost_ms: number | null
  avg_span_ms: number | null
  avg_diff_ms: number | null
  span_gt_cost_count: number
  span_lt_cost_count: number
  span_eq_cost_count: number
  suspected_truncated_count: number
  truncated_pct: number
}

/** 映射成 a-tree 需要的形状；显式接口避免 ReturnType<typeof 自身> 的自引用 */
interface MappedTreeNode {
  key: string
  title: string
  children?: MappedTreeNode[]
}

export function useLogSpanAnalysis() {
  const productLine = ref('星瀚')
  const dimension = ref<'cloud' | 'project_group'>('cloud')
  const treeData = ref<SpanTreeNode[]>([])
  const treeLoading = ref(false)
  const selectedKeys = ref<string[]>([])
  const scope = reactive<{ cloud_name?: string; app_number?: string; form_id?: string; project_group_name?: string }>({})

  const filters = reactive<{
    date_start: string
    date_end: string
    form_id: string
    control_name: string
    min_diff_s: number | undefined
    max_diff_s: number | undefined
    truncated: string | undefined
  }>({
    date_start: '',
    date_end: '',
    form_id: '',
    control_name: '',
    min_diff_s: undefined,
    max_diff_s: undefined,
    truncated: undefined,
  })

  const formOptions = ref<FormOption[]>([])
  const formLoading = ref(false)
  let formSearchTimer: ReturnType<typeof setTimeout> | null = null

  async function loadFormOptions(keyword = '') {
    formLoading.value = true
    try {
      const res = await fetchSpanForms({ product_line: productLine.value, keyword: keyword.trim(), limit: 200 })
      formOptions.value = res || []
    } finally {
      formLoading.value = false
    }
  }

  function searchFormOptions(keyword: string) {
    if (formSearchTimer)
      clearTimeout(formSearchTimer)
    formSearchTimer = setTimeout(() => loadFormOptions(keyword), 300)
  }

  onUnmounted(() => {
    if (formSearchTimer)
      clearTimeout(formSearchTimer)
  })

  /** 看板同款维度下拉：产品领域→业务领域→项目组级联 + 客户/产品版本/苍穹版本远程搜索 */
  const complianceFilters = useComplianceFilters(productLine, {
    onChange: () => handleSearch(),
  })
  const {
    productDomain,
    businessArea,
    projectGroupCode,
    customer,
    productVersion,
    cosmicVersion,
    productDomainOptions,
    businessAreaOptions,
    projectGroupOptions,
    customerOptions,
    productVersionOptions,
    cosmicVersionOptions,
    customerLoading,
    versionLoading,
    onProductDomainFilterChange,
    onBusinessAreaFilterChange,
    onCustomerFilterChange,
    onVersionFilterChange,
    searchCustomerOptions,
    searchProductVersionOptions,
    searchCosmicVersionOptions,
    dimFilterParams,
  } = complianceFilters

  const list = ref<SpanRow[]>([])
  const total = ref(0)
  const pageNum = ref(1)
  const pageSize = ref(20)
  const listLoading = ref(false)
  const sortBy = ref('diff_ms')
  const sortOrder = ref<'asc' | 'desc'>('asc')
  const serverFilters = ref<string | undefined>(undefined)

  const stats = ref<SpanStats | null>(null)
  const backfillLoading = ref(false)

  /** 区间选择器绑定数组；写回 date_start / date_end 供查询用 */
  const dateRange = computed<string[]>({
    get: () => [filters.date_start, filters.date_end].filter(Boolean) as string[],
    set: (value) => {
      filters.date_start = value?.[0] ?? ''
      filters.date_end = value?.[1] ?? ''
    },
  })

  const treeFieldKeys = computed(() => {
    return treeData.value.map(mapTreeKeys)
  })

  function mapTreeKeys(node: SpanTreeNode): MappedTreeNode {
    const prefix = dimension.value === 'cloud' ? 'c:' : 'g:'
    return {
      key: `${prefix}${node.code}`,
      title: `${node.name} (${node.count})`,
      children: node.children?.map((child) => ({
        key: `a:${node.code}/${child.code}`,
        title: `${child.name} (${child.count})`,
        children: child.children?.map((f) => ({
          key: `f:${node.code}/${child.code}/${f.code}`,
          title: `${f.name} (${f.count})`,
        })),
      })),
    }
  }

  /** 仅筛选条件（不含左树选中范围）：左树与右表/统计同口径 */
  function buildFilterParams() {
    const p: Record<string, unknown> = { product_line: productLine.value, ...dimFilterParams() }
    if (filters.date_start) p.date_start = filters.date_start
    if (filters.date_end) p.date_end = filters.date_end
    if (filters.form_id) p.form_id = filters.form_id
    if (filters.control_name) p.control_name = filters.control_name
    if (filters.min_diff_s != null) p.min_diff_ms = Math.round(filters.min_diff_s * 1000)
    if (filters.max_diff_s != null) p.max_diff_ms = Math.round(filters.max_diff_s * 1000)
    if (filters.truncated) p.truncated = filters.truncated
    return p
  }

  function buildParams() {
    const p = buildFilterParams()
    if (scope.cloud_name) p.cloud_name = scope.cloud_name
    if (scope.app_number) p.app_number = scope.app_number
    if (scope.form_id) p.form_id = scope.form_id
    if (scope.project_group_name) p.project_group_name = scope.project_group_name
    return p
  }

  async function loadTree() {
    treeLoading.value = true
    try {
      const res = await fetchSpanTree({ ...buildFilterParams(), dimension: dimension.value })
      treeData.value = res?.groups || []
    } finally {
      treeLoading.value = false
    }
  }

  async function loadList() {
    listLoading.value = true
    try {
      const res = await fetchSpanList({ ...buildParams(), filters: serverFilters.value, page_num: pageNum.value, page_size: pageSize.value, sort_by: sortBy.value, sort_order: sortOrder.value })
      list.value = res?.list || []
      total.value = res?.total || 0
    } finally {
      listLoading.value = false
    }
  }

  async function loadStats() {
    const res = await fetchSpanStats(buildParams())
    stats.value = res || null
  }

  /** Arco a-tree 的 select 回调签名是 (selectedKeys, data, e) */
  function handleTreeSelect(selected: (string | number)[]) {
    const keys = selected.map(String)
    selectedKeys.value = keys
    scope.cloud_name = undefined
    scope.app_number = undefined
    scope.form_id = undefined
    scope.project_group_name = undefined
    const key = keys[0]
    if (key) {
      const parts = key.split(':')
      const path = parts.slice(1).join(':').split('/')
      if (parts[0] === 'c') scope.cloud_name = path[0]
      if (parts[0] === 'g') scope.project_group_name = path[0]
      if (parts[0] === 'a') {
        if (dimension.value === 'cloud') scope.cloud_name = path[0]
        else scope.project_group_name = path[0]
        scope.app_number = path[1]
      }
      if (parts[0] === 'f') {
        if (dimension.value === 'cloud') scope.cloud_name = path[0]
        else scope.project_group_name = path[0]
        scope.app_number = path[1]
        scope.form_id = path[2]
      }
    }
    pageNum.value = 1
    // 汇总 + 表格随左树选择一起刷新
    loadList()
    loadStats()
  }

  function handleSearch() {
    pageNum.value = 1
    loadTree()
    loadList()
    loadStats()
  }

  function handlePageChange(page: number) {
    pageNum.value = page
    loadList()
  }

  function handleRemoteChange(change: RemoteTableChange) {
    serverFilters.value = change.filtersJson
    if (change.sortBy) {
      sortBy.value = change.sortBy
      sortOrder.value = change.sortOrder === 'asc' ? 'asc' : 'desc'
    } else {
      sortBy.value = 'diff_ms'
      sortOrder.value = 'asc'
    }
    pageNum.value = 1
    loadList()
  }

  async function handleBackfill() {
    backfillLoading.value = true
    try {
      const res = await triggerBackfill(productLine.value)
      Message.success(`回扫完成：扫描 ${res?.scanned ?? 0}，计算 ${res?.computed ?? 0}，跳过 ${res?.skipped ?? 0}，失败 ${res?.failed ?? 0}，补齐分类 ${res?.enriched ?? 0}`)
      handleSearch()
    } catch {
      Message.error('回扫失败')
    } finally {
      backfillLoading.value = false
    }
  }

  function handleDimensionChange() {
    selectedKeys.value = []
    scope.cloud_name = undefined
    scope.app_number = undefined
    scope.form_id = undefined
    scope.project_group_name = undefined
    loadTree()
    loadList()
    loadStats()
  }

  return {
    dimension, treeData, treeLoading, treeFieldKeys, selectedKeys,
    filters, dateRange, list, total, pageNum, pageSize, listLoading, sortBy, sortOrder,
    stats, backfillLoading,
    formOptions, formLoading, loadFormOptions, searchFormOptions,
    productDomain, businessArea, projectGroupCode, customer, productVersion, cosmicVersion,
    productDomainOptions, businessAreaOptions, projectGroupOptions,
    customerOptions, productVersionOptions, cosmicVersionOptions,
    customerLoading, versionLoading,
    onProductDomainFilterChange, onBusinessAreaFilterChange, onCustomerFilterChange, onVersionFilterChange,
    searchCustomerOptions, searchProductVersionOptions, searchCosmicVersionOptions,
    loadTree, loadList, loadStats, handleTreeSelect, handleSearch,
    handlePageChange, handleRemoteChange, handleBackfill, handleDimensionChange,
  }
}
