<script lang="ts" setup>
import { ref, computed, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { Message } from '@arco-design/web-vue'
import * as XLSX from 'xlsx'
import { formatTime, remoteTableQueryPatch, type RemoteTableChange, useAutoHeight, useGet, usePost, usePut, useTableAutoHeight, useToken, withTableDefaults } from '@/hooks'
import { ApiPerfBenchmark, ApiPerfCompliance, ApiPerfIteration, ApiSysDictData } from '@/api/apis'
import TxnTrendChart from './components/TxnTrendChart.vue'
import BenchmarkScopeTree from './components/BenchmarkScopeTree.vue'
import BenchmarkRerunModal from './components/BenchmarkRerunModal.vue'
import ConcResultTab from './conc/ConcResultTab.vue'
import { PERF_REPORT_PATH } from './routes'

defineOptions({ name: 'benchmark-report' })
const router = useRouter()
const activeTab = ref('report')
const selectedTxnCodes = ref<string[]>([])
const rerunVisible = ref(false)

// ── 产品线选择（数据字典）──────────────────────────
const productLine = ref('星瀚')
const { data: dictRaw } = useGet<any>(ApiSysDictData.getByType, { dict_type: 'perf_product_line' }, { immediate: true })
// 性能测试暂按星瀚专用：只暴露星瀚
const productLineOptions = computed(() => (Array.isArray(dictRaw.value) ? dictRaw.value : [])
  .map((d: any) => ({ label: d.dict_label, value: d.dict_value }))
  .filter((o: { value: string }) => o.value === '星瀚'))

watch(dictRaw, (val) => {
  if (!productLine.value && Array.isArray(val) && val.length > 0) {
    const defaultItem = val.find((d: any) => d.is_default === 'Y')
    productLine.value = defaultItem?.dict_value || val[0]?.dict_value || ''
  }
}, { immediate: true })

// ── 迭代列表（下拉用） ──────────────────────────────────
const { data: iterData } = useGet<any>(ApiPerfIteration.getList, { page_num: 1, page_size: 100 }, { immediate: true })
const iterOptions = computed(() => iterData.value?.list?.map((i: any) => ({ label: i.name, value: i.id })) || [])

// ── 产品领域 / 业务领域 / 项目组过滤下拉 ──────────────────────────────
interface DimensionOption {
  code: string
  name: string
}

function toDimensionOptions(data: unknown): DimensionOption[] {
  if (!Array.isArray(data))
    return []
  return data
    .map((item: any) => ({ code: String(item?.code ?? '').trim(), name: String(item?.name ?? item?.code ?? '').trim() }))
    .filter(item => item.code && item.name)
}

const productDomainOptions = ref<DimensionOption[]>([])
const businessAreaOptions = ref<DimensionOption[]>([])
const projectGroupOptions = ref<DimensionOption[]>([])

const productDomainPayload = ref<Record<string, unknown>>({ level: 'product_domain', product_line: productLine.value || '星瀚' })
const businessAreaPayload = ref<Record<string, unknown>>({ level: 'business_area', product_line: productLine.value || '星瀚' })
const projectGroupPayload = ref<Record<string, unknown>>({ level: 'project_group', product_line: productLine.value || '星瀚' })

const { execute: fetchProductDomainOptions } = useGet<DimensionOption[]>(ApiPerfCompliance.dimensionOptions, productDomainPayload, {
  immediate: true,
  onSuccess(data) { productDomainOptions.value = toDimensionOptions(data) },
})
const { execute: fetchBusinessAreaOptions } = useGet<DimensionOption[]>(ApiPerfCompliance.dimensionOptions, businessAreaPayload, {
  immediate: true,
  onSuccess(data) { businessAreaOptions.value = toDimensionOptions(data) },
})
const { execute: fetchProjectGroupOptions } = useGet<DimensionOption[]>(ApiPerfCompliance.dimensionOptions, projectGroupPayload, {
  immediate: true,
  onSuccess(data) { projectGroupOptions.value = toDimensionOptions(data) },
})

function reloadDimensionOptions() {
  const pl = productLine.value || '星瀚'
  productDomainPayload.value = { level: 'product_domain', product_line: pl }
  businessAreaPayload.value = { level: 'business_area', product_line: pl }
  projectGroupPayload.value = { level: 'project_group', product_line: pl }
  fetchProductDomainOptions()
  fetchBusinessAreaOptions()
  fetchProjectGroupOptions()
}

// ── 事务类型字典 ──────────────────────────────────
const { data: txnTypeDictRaw } = useGet<any>(ApiSysDictData.getByType, { dict_type: 'sys_txn_type' }, { immediate: true })
const txnTypeOptions = computed(() => {
  const list = Array.isArray(txnTypeDictRaw.value) ? txnTypeDictRaw.value : []
  return list.map((d: any) => ({ label: d.dict_label, value: d.dict_value }))
})
const txnTypeMap = computed(() => {
  const map: Record<string, string> = {}
  txnTypeOptions.value.forEach((d: any) => { map[d.value] = d.label })
  return map
})

// ── 基准报告列表 ──────────────────────────────────
const queryParams = ref({
  page_num: 1,
  page_size: 10,
  product_line: '星瀚',
  domain_code: '',
  business_area: '',
  project_group_name: '',
  cloud: '',
  app: '',
  menu_key: '',
  txn_type: '',
  iteration_id: '',
  pass_status: '',
  compare_status: '',
  result_pass: '',
  keyword: '',
  filters: undefined as string | undefined,
  sort_by: undefined as string | undefined,
  sort_order: undefined as string | undefined,
})

// 产品线变化时同步到 queryParams（实际重新查询在下方 watch 中触发）
// 注意：getList 和 fetchStats 定义在后，watch 回调在它们定义后才会触发
const { isFetching: isLoading, data: rawListData, execute: getList } = useGet<any>(
  ApiPerfBenchmark.report,
  queryParams,
  { immediate: true },
)
const dataList = computed(() => rawListData.value?.list || [])
const total = computed(() => rawListData.value?.total || 0)

// ── 基准报告统计 ──────────────────────────────────
const { data: statsData, isFetching: statsLoading, execute: fetchStats } = useGet<any>(ApiPerfBenchmark.reportStats, queryParams, { immediate: true })

// ── 左树范围（菜单/项目组/业务领域/产品领域）──────────────────
interface ScopeFilter {
  product_line: string
  title?: string
  cloud?: string
  app?: string
  menu_key?: string
  project_group_name?: string
  business_area?: string
  domain_code?: string
}

const selectedScopeTitle = ref('全部')
const treeFilters = computed(() => ({
  domain_code: queryParams.value.domain_code,
  business_area: queryParams.value.business_area,
  project_group_name: queryParams.value.project_group_name,
  txn_type: queryParams.value.txn_type,
  iteration_id: queryParams.value.iteration_id,
  pass_status: queryParams.value.pass_status,
  compare_status: queryParams.value.compare_status,
  result_pass: queryParams.value.result_pass,
  keyword: queryParams.value.keyword,
}))

function clearScopeParams() {
  queryParams.value.cloud = ''
  queryParams.value.app = ''
  queryParams.value.menu_key = ''
  queryParams.value.project_group_name = ''
  queryParams.value.business_area = ''
  queryParams.value.domain_code = ''
}

function handleScopeChange(scope: ScopeFilter) {
  queryParams.value.cloud = scope.cloud || ''
  queryParams.value.app = scope.app || ''
  queryParams.value.menu_key = scope.menu_key || ''
  // 顶部查询条件中的产品领域/业务领域/项目组独立于左树路径，左树重载或切换维度时保留；
  // 只有树节点自身携带这些维度（对应维度树模式）时才同步覆盖。
  if (scope.domain_code !== undefined)
    queryParams.value.domain_code = scope.domain_code || ''
  if (scope.business_area !== undefined)
    queryParams.value.business_area = scope.business_area || ''
  if (scope.project_group_name !== undefined)
    queryParams.value.project_group_name = scope.project_group_name || ''
  queryParams.value.page_num = 1
  selectedScopeTitle.value = scope.title || '全部'
  getList()
  fetchStats()
}

// 产品线变化时同步到 queryParams 并重新查询
watch(productLine, (val) => {
  queryParams.value.product_line = val
  queryParams.value.page_num = 1
  clearScopeParams()
  reloadDimensionOptions()
  selectedScopeTitle.value = '全部'
  getList()
  fetchStats()
})

function handleSearch() {
  queryParams.value.page_num = 1
  getList()
  fetchStats()
}
function handlePageChange(page: number) {
  queryParams.value.page_num = page
  getList()
}
function handlePageSizeChange(size: number) {
  queryParams.value.page_size = size
  queryParams.value.page_num = 1
  getList()
}
function handleRemoteChange(change: RemoteTableChange) {
  Object.assign(queryParams.value, remoteTableQueryPatch(change))
  getList()
  fetchStats()
}

// ── 状态映射 ──────────────────────────────────
const passStatusMap: Record<string, { color: string; text: string }> = {
  pass: { color: 'green', text: '是' },
  fail: { color: 'red', text: '否' },
  no_target: { color: 'gray', text: '无目标值' },
}

const compareStatusMap: Record<string, { color: string; text: string }> = {
  improved: { color: 'green', text: '改善' },
  normal: { color: 'blue', text: '正常' },
  degraded: { color: 'red', text: '腐化' },
  initial: { color: 'orange', text: '首次' },
  failed: { color: 'red', text: '失败' },
}

const passFilterOptions = [
  { label: '是', value: 'pass' },
  { label: '否', value: 'fail' },
  { label: '无目标值', value: 'no_target' },
]

const compareFilterOptions = [
  { label: '改善', value: 'improved' },
  { label: '正常', value: 'normal' },
  { label: '腐化', value: 'degraded' },
  { label: '首次', value: 'initial' },
  { label: '失败', value: 'failed' },
]

const resultPassMap: Record<string, { color: string; text: string }> = {
  pass: { color: 'green', text: '是' },
  fail: { color: 'red', text: '否' },
  no_baseline: { color: 'gray', text: '无基线' },
}

const resultPassFilterOptions = [
  { label: '是', value: 'pass' },
  { label: '否', value: 'fail' },
  { label: '无基线', value: 'no_baseline' },
]

function enumFilterable(options: Array<{ label: string, value: string }>, value: string | undefined) {
  return {
    filters: options.map(option => ({ text: option.label, value: option.value })),
    filteredValue: value ? [value] : [],
    filter: () => true,
    multiple: false,
    alignLeft: true,
  }
}

function handleTableFilterChange(dataIndex: string, filteredValues: string[]) {
  const value = filteredValues?.[0] ?? ''
  if (dataIndex === 'txn_type')
    queryParams.value.txn_type = value
  else if (dataIndex === 'pass_status')
    queryParams.value.pass_status = value
  else if (dataIndex === 'compare_status')
    queryParams.value.compare_status = value
  else if (dataIndex === 'result_pass')
    queryParams.value.result_pass = value
  else
    return
  queryParams.value.page_num = 1
  getList()
  fetchStats()
}

function handleRerunSubmitted(taskId: string) {
  Message.success(`已提交重跑任务 ${taskId}，可在任务页查看进度`)
}

// ── 趋势图弹窗 ──────────────────────────────────
const trendVisible = ref(false)
const trendTxnCode = ref('')
const trendTxnName = ref('')

function handleViewTrend(record: any) {
  trendTxnCode.value = record.txn_code
  trendTxnName.value = record.txn_name
  trendVisible.value = true
}

function handleTrendSelectRun(payload: { run_id?: string, txn_code?: string }) {
  if (!payload?.run_id)
    return
  trendVisible.value = false
  router.push({
    path: PERF_REPORT_PATH,
    query: { run_id: payload.run_id, txn_code: payload.txn_code || trendTxnCode.value },
  })
}

// ── 手工标记通过 ──────────────────────────────────
interface ManualPassTarget {
  txn_code: string
  txn_name?: string | null
}

const passVisible = ref(false)
const passTarget = ref<ManualPassTarget | null>(null)
const passForm = ref({ txn_code: '', reason: '' })
const { execute: doManualPass, isFetching: passing } = usePut(ApiPerfBenchmark.manualPass, passForm)

function handleManualPass(record: ManualPassTarget) {
  passTarget.value = record
  passForm.value = { txn_code: record.txn_code, reason: '' }
  passVisible.value = true
}

async function submitManualPass() {
  const reason = passForm.value.reason.trim()
  if (!reason) {
    Message.warning('请填写标记通过原因')
    return
  }
  passForm.value.reason = reason
  const res = await doManualPass()
  if (!res)
    return
  Message.success('已标记为通过')
  passVisible.value = false
  getList()
  fetchStats()
}

// ── 工具函数 ──────────────────────────────────
function fmtSec(ms?: number | null): string {
  if (ms === null || ms === undefined) return '-'
  return (ms / 1000).toFixed(2)
}

function fmtPct(v?: number | null): string {
  if (v === null || v === undefined) return '-'
  return v.toFixed(2) + '%'
}

function fmtSuccessRate(errorPct?: number | null): string {
  if (errorPct === null || errorPct === undefined) return '-'
  return (100 - errorPct).toFixed(2) + '%'
}

function fmtImprovement(v?: number | null): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '-'
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}%`
}

function improvementColor(v?: number | null): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return ''
  if (v > 0) return '#00b42a'
  if (v < 0) return '#f53f3f'
  return ''
}

// ── 补偿重建 ──────────────────────────────────
const rebuilding = ref(false)
const { execute: doRebuild } = usePost<any>(ApiPerfBenchmark.rebuildHistory, {})

// ── 导入历史数据 ──────────────────────────────────
const importHistoryRef = ref<HTMLInputElement | null>(null)
const importingHistory = ref(false)

function handleImportHistoryClick() {
  importHistoryRef.value?.click()
}

function downloadHistoryTemplate() {
  const header = [
    '脚本编码', '迭代名称', '执行时间',
    '事务编码', '事务名称',
    '样本数', '平均响应时间(ms)', 'P90(ms)', 'P95(ms)', 'P99(ms)',
    '错误率(%)', '吞吐量(req/s)', '是否关键事务',
  ]
  const sample = [
    [
      'tda02084', 'V2024Q4', '2024-12-15 14:30:00',
      'am01437-search001', '[A]-(am01437-search001)-销户申请',
      1000, 120.5, 180.0, 220.0, 350.0,
      0.5, 15.3, 'Y',
    ],
    [
      'tda02084', 'V2024Q4', '2024-12-15 14:30:00',
      'am01438-save001', '[A]-(am01438-save001)-保存数据',
      500, 85.2, 120.0, 150.0, 200.0,
      0.0, 10.1, 'Y',
    ],
  ]
  const ws = XLSX.utils.aoa_to_sheet([header, ...sample])
  ws['!cols'] = [
    { wch: 14 }, { wch: 12 }, { wch: 20 },
    { wch: 22 }, { wch: 36 },
    { wch: 8 }, { wch: 16 }, { wch: 10 }, { wch: 10 }, { wch: 10 },
    { wch: 10 }, { wch: 14 }, { wch: 12 },
  ]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, '历史数据导入模板')
  XLSX.writeFile(wb, '历史数据导入模板.xlsx')
}

async function handleImportHistoryFile(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return

  // 校验文件类型
  if (!file.name.match(/\.xlsx$/i)) {
    Message.warning('请上传 .xlsx 文件')
    target.value = ''
    return
  }

  importingHistory.value = true
  try {
    const formData = new FormData()
    formData.append('file', file)

    const { token } = useToken()
    const resp = await fetch(import.meta.env.VITE_API_BASE_URL + ApiPerfBenchmark.importHistory, {
      method: 'POST',
      body: formData,
      headers: { Authorization: token },
    })
    const result = await resp.json()
    if (result.code === 200) {
      const d = result.data || {}
      const rebuildInfo = d.rebuild || {}
      let msg = `导入完成：共 ${d.total_rows || 0} 行，创建 ${d.run_created || 0} 个执行记录，${d.detail_created || 0} 条事务明细`
      if (rebuildInfo.total !== undefined) {
        msg += `\n补偿重建：处理 ${rebuildInfo.total} 个，成功 ${rebuildInfo.success}，失败 ${rebuildInfo.failed}`
      }
      if (d.errors && d.errors.length > 0) {
        msg += `\n警告：${d.errors.join('；')}`
      }
      Message.success({ content: msg, duration: 8000 })
      getList()
      fetchStats()
    } else {
      Message.error(result.msg || '导入失败')
    }
  } catch (err: any) {
    Message.error('导入失败: ' + (err?.message || err))
  } finally {
    importingHistory.value = false
    target.value = ''
  }
}

async function handleRebuild() {
  rebuilding.value = true
  try {
    const res = await doRebuild()
    const data = res?.value || res
    if (data) {
      Message.success(`补偿重建完成：处理 ${data.total} 条，成功 ${data.success} 条，失败 ${data.failed} 条`)
    } else {
      Message.success('补偿重建完成')
    }
    getList()
    fetchStats()
  } catch (e: any) {
    Message.error('补偿重建失败: ' + (e?.message || e))
  } finally {
    rebuilding.value = false
  }
}

const allColumns = withTableDefaults([
  { key: 'txn_code', title: '事务编码', dataIndex: 'txn_code', width: 140 },
  { key: 'txn_type', title: '事务类型', dataIndex: 'txn_type', width: 100, align: 'center' as const, slotName: 'txn_type' },
  { key: 'txn_name', title: '事务名称', dataIndex: 'txn_name', width: 200 },
  { key: 'target_value_ms', title: '目标值', dataIndex: 'target_value_ms', width: 90, align: 'center' as const, slotName: 'target_value' },
  { key: 'baseline_value_ms', title: '比对值', dataIndex: 'baseline_value_ms', width: 90, align: 'center' as const, slotName: 'baseline_value' },
  { key: 'average_ms', title: '最新结果', dataIndex: 'average_ms', width: 100, align: 'center' as const, slotName: 'avg_value' },
  { key: 'improvement_pct', title: '提升', dataIndex: 'improvement_pct', width: 90, align: 'center' as const, slotName: 'improvement_pct' },
  { key: 'pass_status', title: '达标', dataIndex: 'pass_status', width: 80, align: 'center' as const, slotName: 'pass_status' },
  { key: 'compare_status', title: '比对状态', dataIndex: 'compare_status', width: 90, align: 'center' as const, slotName: 'compare_status' },
  { key: 'result_pass', title: '通过', dataIndex: 'result_pass', width: 110, align: 'center' as const, slotName: 'result_pass' },
  { key: 'iteration_name', title: '最新结果迭代', dataIndex: 'iteration_name', width: 140 },
  { key: 'created_at', title: '最新结果时间', dataIndex: 'created_at', width: 160, slotName: 'created_at' },
  { key: 'error_pct', title: '成功率', dataIndex: 'error_pct', width: 100, align: 'center' as const, slotName: 'error_pct' },
  { key: 'baseline_updated_at', title: '比对值更新时间', dataIndex: 'baseline_updated_at', width: 160, slotName: 'baseline_updated_at' },
  { key: 'baseline_iteration_name', title: '比对值更新迭代', dataIndex: 'baseline_iteration_name', width: 140 },
  { title: '操作', key: 'action', width: 150, align: 'center' as const, slotName: 'action', fixed: 'right' as const },
])

// ── 列配置（拖拽排序 + 显示/隐藏） ──────────────────────────────────
const STORAGE_KEY = 'benchmark_report_columns'
const columnSettingVisible = ref(false)

// 从 localStorage 恢复用户上次配置，否则全部显示
function loadColumnConfig(): { keys: string[]; hidden: string[] } {
  const allKeys = allColumns.map(c => c.key)
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) {
      const parsed: { keys?: unknown; hidden?: unknown } = JSON.parse(saved)
      const savedKeys = Array.isArray(parsed.keys)
        ? parsed.keys.filter((k): k is string => typeof k === 'string' && allKeys.includes(k))
        : []
      const missingKeys = allKeys.filter(k => !savedKeys.includes(k))
      const orderedKeys = [...savedKeys]
      for (const key of missingKeys) {
        const defaultIndex = allKeys.indexOf(key)
        const prevKey = allKeys.slice(0, defaultIndex).reverse().find(k => orderedKeys.includes(k))
        orderedKeys.splice(prevKey ? orderedKeys.indexOf(prevKey) + 1 : 0, 0, key)
      }
      const savedHidden = Array.isArray(parsed.hidden)
        ? parsed.hidden.filter((k): k is string => typeof k === 'string' && allKeys.includes(k))
        : []
      return { keys: orderedKeys, hidden: savedHidden }
    }
  } catch {}
  return { keys: allKeys, hidden: [] }
}

const columnConfig = ref(loadColumnConfig())

const visibleColumns = computed(() => {
  const hiddenSet = new Set(columnConfig.value.hidden)
  // 按用户排序的 keys 顺序，过滤掉隐藏列；枚举列筛选（事务类型/达标/比对状态）与顶部筛选共用 queryParams
  return columnConfig.value.keys
    .filter(k => !hiddenSet.has(k))
    .map(k => allColumns.find(c => c.key === k))
    .filter(Boolean)
    .map((col) => {
      if (col!.dataIndex === 'txn_type')
        return { ...col!, filterable: enumFilterable(txnTypeOptions.value, queryParams.value.txn_type) }
      if (col!.dataIndex === 'pass_status')
        return { ...col!, filterable: enumFilterable(passFilterOptions, queryParams.value.pass_status) }
      if (col!.dataIndex === 'compare_status')
        return { ...col!, filterable: enumFilterable(compareFilterOptions, queryParams.value.compare_status) }
      if (col!.dataIndex === 'result_pass')
        return { ...col!, filterable: enumFilterable(resultPassFilterOptions, queryParams.value.result_pass) }
      return col!
    }) as typeof allColumns
})

function toggleColumnVisible(key: string) {
  const hidden = new Set(columnConfig.value.hidden)
  if (hidden.has(key)) {
    hidden.delete(key)
  } else {
    hidden.add(key)
  }
  columnConfig.value.hidden = Array.from(hidden)
  saveColumnConfig()
}

function moveColumn(key: string, direction: 'up' | 'down') {
  const keys = [...columnConfig.value.keys]
  const idx = keys.indexOf(key)
  if (idx < 0) return
  if (direction === 'up' && idx > 0) {
    [keys[idx], keys[idx - 1]] = [keys[idx - 1], keys[idx]]
  } else if (direction === 'down' && idx < keys.length - 1) {
    [keys[idx], keys[idx + 1]] = [keys[idx + 1], keys[idx]]
  }
  columnConfig.value.keys = keys
  saveColumnConfig()
}

function resetColumns() {
  columnConfig.value = { keys: allColumns.map(c => c.key), hidden: [] }
  saveColumnConfig()
}

function saveColumnConfig() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(columnConfig.value))
}

// 表格高度自适应（滚动条在表格内、表头固定）
const layoutRow = ref<HTMLElement>()
const { height: layoutRowHeight } = useAutoHeight(layoutRow, { min: 360 })
const tableWrap = ref<HTMLElement>()
const { tableHeight, measure: measureTableHeight } = useTableAutoHeight(tableWrap, { fillParent: true })
watch([dataList, layoutRowHeight], async () => {
  await nextTick()
  measureTableHeight()
})
</script>

<template>
  <div class="page-container">
    <a-tabs v-model:active-key="activeTab">
      <a-tab-pane key="report" title="回归基准报告">
    <!-- 搜索栏 + 统计 -->
    <a-card :bordered="false" class="mb-12px">
      <div class="filter-row">
        <a-select v-model="productLine" :options="productLineOptions" placeholder="产品线" allow-search style="width: 110px" />
        <a-select v-model="queryParams.domain_code" placeholder="产品领域" allow-clear allow-search style="width: 130px" @change="handleSearch">
          <a-option v-for="o in productDomainOptions" :key="o.code" :value="o.code">{{ o.name }}</a-option>
        </a-select>
        <a-select v-model="queryParams.business_area" placeholder="业务领域" allow-clear allow-search style="width: 120px" @change="handleSearch">
          <a-option v-for="o in businessAreaOptions" :key="o.code" :value="o.code">{{ o.name }}</a-option>
        </a-select>
        <a-select v-model="queryParams.project_group_name" placeholder="项目组" allow-clear allow-search style="width: 150px" @change="handleSearch">
          <a-option v-for="o in projectGroupOptions" :key="o.code" :value="o.name">{{ o.name }}</a-option>
        </a-select>
        <a-select v-model="queryParams.txn_type" :options="txnTypeOptions" placeholder="事务类型" allow-clear style="width: 120px" @change="handleSearch" />
        <a-select v-model="queryParams.iteration_id" :options="iterOptions" placeholder="迭代" allow-clear allow-search style="width: 130px" @change="handleSearch" />
        <a-select v-model="queryParams.pass_status" placeholder="达标" allow-clear style="width: 100px" @change="handleSearch">
          <a-option value="pass">是</a-option>
          <a-option value="fail">否</a-option>
          <a-option value="no_target">无目标值</a-option>
        </a-select>
        <a-select v-model="queryParams.compare_status" placeholder="比对状态" allow-clear style="width: 110px" @change="handleSearch">
          <a-option value="improved">改善</a-option>
          <a-option value="normal">正常</a-option>
          <a-option value="degraded">腐化</a-option>
          <a-option value="initial">首次</a-option>
          <a-option value="failed">失败</a-option>
        </a-select>
        <a-input v-model="queryParams.keyword" placeholder="事务编码/名称" allow-clear style="width: 140px" @press-enter="handleSearch" @clear="handleSearch" />
        <a-button type="primary" @click="handleSearch">
          <template #icon><icon-search /></template>
          搜索
        </a-button>
      </div>

      <!-- 统计数字 -->
      <div class="stats-row" :class="{ 'stats-loading': statsLoading }">
        <a-spin v-if="statsLoading" class="stats-spin" />
        <template v-if="statsData && !statsLoading">
        <a-statistic title="事务总数" :value="statsData.total || 0" />
        <a-divider direction="vertical" />
        <a-statistic title="达标" :value="statsData.pass_count || 0" :value-style="{ color: '#00b42a' }" />
        <a-divider direction="vertical" />
        <a-statistic title="达标率" :value="statsData.pass_rate || 0" suffix="%" :value-style="{ color: (statsData.pass_rate || 0) >= 80 ? '#00b42a' : '#ff7d00' }" />
        <a-divider direction="vertical" />
        <a-statistic title="无目标值" :value="statsData.no_target_count || 0" :value-style="{ color: '#86909c' }" />
        <a-divider direction="vertical" />
        <a-statistic title="有目标值" :value="statsData.with_target || 0" />
        <a-divider direction="vertical" />
        <a-statistic title="有比对值" :value="statsData.with_baseline || 0" />
        <a-divider direction="vertical" />
        <a-statistic title="改善" :value="statsData.improved_count || 0" :value-style="{ color: '#00b42a' }" />
        <a-divider direction="vertical" />
        <a-statistic title="正常" :value="statsData.normal_count || 0" :value-style="{ color: '#165dff' }" />
        <a-divider direction="vertical" />
        <a-statistic title="腐化" :value="statsData.degraded_count || 0" :value-style="{ color: '#f53f3f' }" />
        <a-divider direction="vertical" />
        <a-statistic title="首次" :value="statsData.initial_count || 0" :value-style="{ color: '#ff7d00' }" />
        <a-divider direction="vertical" />
        <a-statistic title="失败" :value="statsData.failed_count || 0" :value-style="{ color: '#f53f3f' }" />
        </template>
      </div>
    </a-card>

    <!-- 业务范围左树 + 列表 -->
    <div ref="layoutRow" class="benchmark-layout" :style="{ height: layoutRowHeight ? `${layoutRowHeight}px` : undefined }">
      <div class="tree-panel">
        <a-card :bordered="false" class="fill-card">
          <template #title>业务范围</template>
          <BenchmarkScopeTree
            class="tree-fill"
            source="report"
            :product-line="productLine"
            :filters="treeFilters"
            @change="handleScopeChange"
          />
        </a-card>
      </div>
      <div class="table-panel">
        <a-card :bordered="false" class="fill-card">
      <div class="toolbar-row">
        <a-space>
          <a-button type="primary" status="warning" :loading="rebuilding" @click="handleRebuild">
            补偿重建
          </a-button>
          <a-button type="primary" :loading="importingHistory" @click="handleImportHistoryClick">
            导入历史数据
          </a-button>
          <a-button @click="downloadHistoryTemplate">下载导入模板</a-button>
          <input ref="importHistoryRef" type="file" accept=".xlsx" style="display: none" @change="handleImportHistoryFile" />
          <a-button type="primary" status="warning" :disabled="selectedTxnCodes.length === 0" @click="rerunVisible = true">
            重跑选中 ({{ selectedTxnCodes.length }})
          </a-button>
          <a-popover v-model:popup-visible="columnSettingVisible" trigger="click" position="bottom">
            <a-button>列设置</a-button>
            <template #content>
              <div style="width: 260px; max-height: 420px; overflow-y: auto; overflow-x: hidden">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px">
                  <span style="font-weight: 600">列顺序与显示</span>
                  <a-button type="text" size="mini" @click="resetColumns">重置</a-button>
                </div>
                <div v-for="key in columnConfig.keys" :key="key" style="display: flex; align-items: center; padding: 4px 0; gap: 8px">
                  <a-checkbox :model-value="!columnConfig.hidden.includes(key)" @change="toggleColumnVisible(key)">
                    {{ allColumns.find(c => c.key === key)?.title || key }}
                  </a-checkbox>
                  <span style="margin-left: auto; display: flex; gap: 2px">
                    <a-button type="text" size="mini" :disabled="columnConfig.keys.indexOf(key) === 0" @click="moveColumn(key, 'up')">↑</a-button>
                    <a-button type="text" size="mini" :disabled="columnConfig.keys.indexOf(key) === columnConfig.keys.length - 1" @click="moveColumn(key, 'down')">↓</a-button>
                  </span>
                </div>
              </div>
            </template>
          </a-popover>
        </a-space>
        <span class="scope-summary">当前范围：{{ selectedScopeTitle }}</span>
      </div>
      <div ref="tableWrap" class="table-fill">
<data-table
        :columns="visibleColumns"
        :data="dataList"
        :loading="isLoading"
        column-resizable
        :pagination="{
          total,
          current: queryParams.page_num,
          pageSize: queryParams.page_size,
          showTotal: true,
          showPageSize: true,
          pageSizeOptions: [10, 20, 50, 100],
        }"
        v-model:selected-keys="selectedTxnCodes"
        :row-selection="{ type: 'checkbox', showCheckedAll: true }"
        row-key="txn_code"
        :scroll="{ minWidth: 1600, y: tableHeight }"
        @page-change="handlePageChange"
        @page-size-change="handlePageSizeChange"
        @remote-change="handleRemoteChange"
        @filter-change="handleTableFilterChange"
        remote
      >
        <template #target_value="{ record }">{{ fmtSec(record.target_value_ms) }}</template>
        <template #baseline_value="{ record }">
          <a-tooltip v-if="record.baseline_value_ms !== null && record.baseline_value_ms !== undefined">
            <template #content>
              <div>比对值时间：{{ record.baseline_run_at ? formatTime(record.baseline_run_at) : '历史基线未关联执行记录' }}</div>
              <div>运行批次：{{ record.baseline_iteration_name || '-' }}</div>
              <div v-if="record.baseline_run_id">运行记录：{{ record.baseline_run_id }}</div>
            </template>
            <span class="baseline-value">{{ fmtSec(record.baseline_value_ms) }}</span>
          </a-tooltip>
          <span v-else>-</span>
        </template>
        <template #avg_value="{ record }">{{ fmtSec(record.average_ms) }}</template>
        <template #improvement_pct="{ record }">
          <span :style="{ color: improvementColor(record.improvement_pct) }">{{ fmtImprovement(record.improvement_pct) }}</span>
        </template>
        <template #error_pct="{ record }"><span style="white-space: nowrap">{{ fmtSuccessRate(record.error_pct) }}</span></template>
        <template #txn_type="{ record }">
          {{ txnTypeMap[record.txn_type] || '-' }}
        </template>
        <template #pass_status="{ record }">
          <a-tag :color="(passStatusMap[record.pass_status]?.color) || 'gray'">
            {{ passStatusMap[record.pass_status]?.text || record.pass_status || '-' }}
          </a-tag>
        </template>
        <template #compare_status="{ record }">
          <a-tag :color="(compareStatusMap[record.compare_status]?.color) || 'gray'">
            {{ compareStatusMap[record.compare_status]?.text || record.compare_status || '-' }}
          </a-tag>
        </template>
        <template #result_pass="{ record }">
          <a-tooltip v-if="record.manual_pass_reason" :content="`通过原因：${record.manual_pass_reason}`">
            <a-tag :color="(resultPassMap[record.result_pass]?.color) || 'gray'">
              {{ resultPassMap[record.result_pass]?.text || record.result_pass || '-' }}
            </a-tag>
          </a-tooltip>
          <a-tooltip v-else-if="record.is_manual_rerun === '1'" content="人工确认通过">
            <a-tag :color="(resultPassMap[record.result_pass]?.color) || 'gray'">
              {{ resultPassMap[record.result_pass]?.text || record.result_pass || '-' }}
            </a-tag>
          </a-tooltip>
          <a-tag v-else :color="(resultPassMap[record.result_pass]?.color) || 'gray'">
            {{ resultPassMap[record.result_pass]?.text || record.result_pass || '-' }}
          </a-tag>
        </template>
        <template #baseline_updated_at="{ record }">{{ formatTime(record.baseline_updated_at) }}</template>
        <template #created_at="{ record }">{{ formatTime(record.created_at) }}</template>
        <template #action="{ record }">
          <a-space>
            <a-button type="text" size="small" @click="handleViewTrend(record)">趋势</a-button>
            <a-button
              type="text"
              size="small"
              status="success"
              @click="handleManualPass(record)"
              v-if="record.is_manual_rerun !== '1'"
            >
              标记通过
            </a-button>
          </a-space>
        </template>
      </data-table>
      </div>
        </a-card>
      </div>
    </div>
      </a-tab-pane>
      <a-tab-pane key="conc" title="并发基准">
        <ConcResultTab v-if="activeTab === 'conc'" />
      </a-tab-pane>
    </a-tabs>

    <!-- 趋势图弹窗 -->
    <TxnTrendChart
      v-model:visible="trendVisible"
      :txn-code="trendTxnCode"
      :txn-name="trendTxnName"
      @select-run="handleTrendSelectRun"
    />

    <BenchmarkRerunModal
      v-model:visible="rerunVisible"
      :txn-codes="selectedTxnCodes"
      :iteration-id="queryParams.iteration_id"
      @submitted="handleRerunSubmitted"
    />

    <a-modal
      v-model:visible="passVisible"
      :title="`标记通过${passTarget ? ' - ' + passTarget.txn_code : ''}`"
      :width="520"
      :ok-loading="passing"
      ok-text="确认标记"
      @ok="submitManualPass"
    >
      <a-form :model="passForm" layout="vertical">
        <a-form-item label="通过原因" required>
          <a-textarea
            v-model="passForm.reason"
            placeholder="请填写标记通过的原因"
            :max-length="500"
            show-word-limit
            :auto-size="{ minRows: 3, maxRows: 6 }"
          />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<style scoped>
.filter-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  align-items: center;
  margin-bottom: 8px;
}
.stats-row {
  display: flex;
  align-items: center;
  gap: 4px;
  padding-top: 8px;
  border-top: 1px solid var(--color-border-2);
  position: relative;
  min-height: 44px;
}
.stats-loading {
  justify-content: center;
}
.stats-spin {
  /* Arco spin centered in stats row */
}
.toolbar-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}
.scope-summary {
  color: var(--color-text-2);
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.benchmark-layout {
  display: flex;
  gap: 8px;
  min-height: 360px;
}
.tree-panel {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: 300px;
  height: 100%;
  min-height: 0;
}
.fill-card {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}
.fill-card :deep(.arco-card-body) {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}
.tree-fill {
  flex: 1;
  min-height: 0;
}
.table-fill {
  flex: 1;
  min-height: 0;
}
.table-panel {
  display: flex;
  flex-direction: column;
  flex: 1;
  height: 100%;
  min-width: 0;
  min-height: 0;
}
.baseline-value {
  cursor: default;
  border-bottom: 1px dashed var(--color-border-3, #c9cdd4);
}
</style>
