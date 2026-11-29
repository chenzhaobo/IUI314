/**
 * 「表单测试结果」页状态：归属左树 + 按表单分组列表 + 详情抽屉 + 原始结果流水筛选。
 *
 * 左树与 API 测试用例页同构：数据来自「右表筛选后的表单行」（/forms/tree），
 * 叶子是表单编码；点树按 form_number / app_number / 维度键刷新右表
 * （映射见 testResultsRules.formResultTreeScopeParams）。
 * 矩阵下钻的范围种子仍以 tag 展示，左树点选时清掉结构类种子避免冲突。
 */
import type { ScopeSeedKey } from './testResultsRules'
import type {
  FormResultListResponse,
  FormResultRow,
} from '@/types/sechub-test-results'
import { computed, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'

import { fetchFormResults } from '../services/testResultsService'
import { firstQueryText } from './secNavigation'
import { formNumberFromQuery, formResultTreeScopeParams, seedQueryParams } from './testResultsRules'
import { useResultsScopeSeeds } from './useResultsScopeSeeds'

/** 左树选中节点（与 ApiInventoryTree select 事件同形；叶子 kind=api 的 code 是表单编码） */
export interface FormResultTreeScope {
  dimension?: string
  kind: 'all' | 'group' | 'app' | 'api'
  code: string
}

export type FormResultTab = 'forms' | 'flow'

export interface FormFlowQuery {
  form_number: string
  case_type: string
  verdict: string
  keyword: string
}

function emptyFlowQuery(): FormFlowQuery {
  return { form_number: '', case_type: '', verdict: '', keyword: '' }
}

export function useFormTestResults() {
  const route = useRoute()
  const activeTab = ref<FormResultTab>('forms')
  const seedState = useResultsScopeSeeds(route.query as Record<string, unknown>)

  // ── 归属左树（ApiInventoryTree，数据来自右表筛选后的表单行）──
  const dimension = ref('app')
  const treeScope = ref<FormResultTreeScope | null>(null)

  // ── 按表单 ────────────────────────────────────
  const filters = reactive({ case_type: '', verdict: firstQueryText(route.query.verdict), keyword: '' })
  /** 非范围筛选项传给树，保证树与右表同口径；范围键来自树自身选择，防止互相覆盖 */
  const treeExtraParams = computed<Record<string, string | undefined>>(() => ({
    keyword: filters.keyword.trim() || undefined,
    case_type: filters.case_type || undefined,
    verdict: filters.verdict || undefined,
  }))
  const pageNum = ref(1)
  const pageSize = ref(20)
  const loading = ref(false)
  const data = ref<FormResultListResponse | null>(null)

  const rows = computed<FormResultRow[]>(() => data.value?.list ?? [])
  const total = computed(() => Number(data.value?.total ?? 0))
  const pagination = computed(() => ({
    current: pageNum.value,
    pageSize: pageSize.value,
    total: total.value,
    showTotal: true,
    showPageSize: true,
  }))

  async function load() {
    loading.value = true
    try {
      const res = await fetchFormResults({
        ...seedQueryParams(seedState.seeds),
        ...formResultTreeScopeParams(dimension.value, treeScope.value),
        case_type: filters.case_type || undefined,
        verdict: filters.verdict || undefined,
        keyword: filters.keyword.trim() || undefined,
        page_num: pageNum.value,
        page_size: pageSize.value,
      })
      if (res)
        data.value = res
    }
    finally {
      loading.value = false
    }
  }

  /** 左树每次刷新都会 emit 一次 all，这也是首屏列表的加载入口 */
  function handleTreeSelect(selected: FormResultTreeScope) {
    treeScope.value = selected
    if (selected.kind !== 'all')
      seedState.clearStructuralSeeds()
    pageNum.value = 1
    void load()
  }

  function handleSearch() {
    pageNum.value = 1
    void load()
  }

  function handleReset() {
    filters.case_type = ''
    filters.verdict = ''
    filters.keyword = ''
    seedState.clearAllSeeds()
    handleSearch()
  }

  /** 清除单个范围 tag；产品线交给左树 watch 重拉（emit all 会触发 load），避免双请求 */
  function clearScopeSeed(key: ScopeSeedKey) {
    seedState.clearSeed(key)
    if (key !== 'product_line')
      handleSearch()
  }

  function clearAllScopeSeeds() {
    const hadProductLine = Boolean(seedState.seeds.product_line)
    seedState.clearAllSeeds()
    if (!hadProductLine)
      handleSearch()
  }

  function handlePageChange(page: number) {
    pageNum.value = page
    void load()
  }

  function handlePageSizeChange(size: number) {
    pageSize.value = size
    pageNum.value = 1
    void load()
  }

  // ── 结果流水（列表由 FormResultFlowPanel 取数）──
  const flowSearchForm = reactive<FormFlowQuery>(emptyFlowQuery())
  const flowQuery = ref<FormFlowQuery>(emptyFlowQuery())

  function applyFlowSearch() {
    flowQuery.value = { ...flowSearchForm }
  }

  function resetFlowSearch() {
    Object.assign(flowSearchForm, emptyFlowQuery())
    applyFlowSearch()
  }

  // ── 详情抽屉（取数在 FormResultDetailDrawer 内）──
  const detailVisible = ref(false)
  const detailFormNumber = ref('')

  function openDetail(row: FormResultRow) {
    detailFormNumber.value = row.form_number
    detailVisible.value = true
  }

  /** 路由 query 带 form_number 时直接打开详情 */
  function openSeedDetail() {
    const formNumber = formNumberFromQuery(route.query as Record<string, unknown>)
    if (!formNumber)
      return
    detailFormNumber.value = formNumber
    detailVisible.value = true
  }

  return {
    activeTab,
    dimension,
    treeScope,
    treeExtraParams,
    filters,
    loading,
    rows,
    total,
    pagination,
    scopeSeeds: seedState.seeds,
    scopeTags: seedState.tags,
    clearScopeSeed,
    clearAllScopeSeeds,
    handleTreeSelect,
    load,
    handleSearch,
    handleReset,
    handlePageChange,
    handlePageSizeChange,
    flowSearchForm,
    flowQuery,
    applyFlowSearch,
    resetFlowSearch,
    detailVisible,
    detailFormNumber,
    openDetail,
    openSeedDetail,
  }
}
