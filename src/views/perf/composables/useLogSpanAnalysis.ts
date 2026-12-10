import { ref, reactive, computed } from 'vue'
import { fetchSpanTree, fetchSpanList, fetchSpanStats, triggerBackfill } from '../compliance/logSpanService'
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
  const dimension = ref<'cloud' | 'project_group'>('cloud')
  const treeData = ref<SpanTreeNode[]>([])
  const treeLoading = ref(false)
  const selectedKeys = ref<string[]>([])
  const scope = reactive<{ cloud_name?: string; app_number?: string; form_id?: string; project_group_name?: string }>({})

  const filters = reactive({
    date_start: '',
    date_end: '',
    customer_name: '',
    product_version: '',
    truncated: false,
  })

  const list = ref<SpanRow[]>([])
  const total = ref(0)
  const pageNum = ref(1)
  const pageSize = ref(20)
  const listLoading = ref(false)
  const sortBy = ref('diff_ms')
  const sortOrder = ref<'asc' | 'desc'>('asc')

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

  function buildParams() {
    const p: Record<string, unknown> = { product_line: '星瀚' }
    if (scope.cloud_name) p.cloud_name = scope.cloud_name
    if (scope.app_number) p.app_number = scope.app_number
    if (scope.form_id) p.form_id = scope.form_id
    if (scope.project_group_name) p.project_group_name = scope.project_group_name
    if (filters.date_start) p.date_start = filters.date_start
    if (filters.date_end) p.date_end = filters.date_end
    if (filters.customer_name) p.customer_name = filters.customer_name
    if (filters.product_version) p.product_version = filters.product_version
    if (filters.truncated) p.truncated = true
    return p
  }

  async function loadTree() {
    treeLoading.value = true
    try {
      const res = await fetchSpanTree({ product_line: '星瀚', dimension: dimension.value, date_start: filters.date_start || undefined, date_end: filters.date_end || undefined })
      treeData.value = res?.groups || []
    } finally {
      treeLoading.value = false
    }
  }

  async function loadList() {
    listLoading.value = true
    try {
      const res = await fetchSpanList({ ...buildParams(), page_num: pageNum.value, page_size: pageSize.value, sort_by: sortBy.value, sort_order: sortOrder.value })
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

  /** Arco a-table 的 sorter-change 回调签名是 (dataIndex, direction) */
  function handleSorterChange(dataIndex: string, direction: string) {
    sortBy.value = dataIndex || 'diff_ms'
    sortOrder.value = direction === 'ascend' ? 'asc' : 'desc'
    loadList()
  }

  async function handleBackfill() {
    backfillLoading.value = true
    try {
      const res = await triggerBackfill('星瀚')
      Message.success(`回扫完成：扫描 ${res?.scanned ?? 0}，计算 ${res?.computed ?? 0}，跳过 ${res?.skipped ?? 0}，失败 ${res?.failed ?? 0}`)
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
    loadTree, loadList, loadStats, handleTreeSelect, handleSearch,
    handlePageChange, handleSorterChange, handleBackfill, handleDimensionChange,
  }
}