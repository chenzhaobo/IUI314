<script setup lang="ts">
import type { TableRowSelection } from '@arco-design/web-vue'
import type { TreeModeOption } from './composables/useReleaseScopeTree'
import type { ColumnFilterState } from '@/hooks'
import type { AgentRunListItem } from '@/types/api-agent'
import type { ReleaseScopeTreeResponse, ReleaseTreeScope } from '@/types/sechub-release'
/**
 * API安全测试 → Agent任务。
 *
 * 首屏即派发历史列表（候选数、已回写用例、approved、试跑通过/失败/进度/失败原因）。
 * 「新建派发」弹窗选范围/环境/配额并预览派发；「每日任务」抽屉配置 scheduler。
 * 列表支持勾选批量停止/重试；详情弹窗（七页签）展示候选、用例评审、试跑与复核、审计报告。
 *
 * 过滤与排序全部走后端：列表是服务端分页，前端筛/排只影响当前 20 条。
 * 表头漏斗（文本/数字/时间用 ColumnFilterPanel，枚举用 Arco 多选）与筛选行里的
 * 条件合成同一个 `filters` JSON 数组下发，排序走 `sort_by` / `sort_order`。
 */
import { Message, Modal } from '@arco-design/web-vue'
import { IconDown } from '@arco-design/web-vue/es/icon'
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
import ColumnFilterPanel from '@/components/common/ColumnFilterPanel.vue'
import ListPage from '@/components/common/ListPage.vue'
import { emptyFilter, formatTime, getAction, isFilterActive, postAction, toServerFilters } from '@/hooks'
import ApiAgentDailyDrawer from './components/ApiAgentDailyDrawer.vue'
import ApiAgentDispatchModal from './components/ApiAgentDispatchModal.vue'
import ApiAgentRunDetailModal from './components/ApiAgentRunDetailModal.vue'
import { GATE_META, gateMeta, modeMeta, nextActionLabel, PIPELINE_MODE_META, STAGE_LABELS, stageLabel, STATUS_META, statusMeta } from './components/apiAgentShared'
import ReleaseScopeTree from './components/release/ReleaseScopeTree.vue'
import { toTaskRuns } from './composables/secNavigation'

// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'api-agent-tasks' })

const router = useRouter()
const route = useRoute()

// ── 派发历史 ─────────────────────────────────────────────
const runs = ref<AgentRunListItem[]>([])
const runsLoading = ref(false)
const total = ref(0)
const pageNum = ref(1)
const pageSize = ref(20)
const keyword = ref('')
/** 复核结论筛选：''=全部，'true'=有真漏洞，'false'=无真漏洞 */
const truePositiveFilter = ref<'' | 'true' | 'false'>('')

// ── 左树范围（应用/菜单、项目组、业务领域、产品领域）─────────
const TASK_TREE_MODES: TreeModeOption[] = [
  { value: 'app', label: '菜单（应用）' },
  { value: 'project_group', label: '项目组' },
  { value: 'business_area', label: '业务领域' },
  { value: 'product_domain', label: '产品领域' },
]
const scopeTreeRef = ref<InstanceType<typeof ReleaseScopeTree>>()
const treeScope = ref<ReleaseTreeScope>({})
/** 树的筛选口径（目前仅跟随 mode；列表其他筛选不回写树，避免点节点塌缩） */
const taskTreeQuery = {}

function fetchTaskTree(query: Record<string, string | number | boolean>): Promise<ReleaseScopeTreeResponse | null> {
  return getAction<ReleaseScopeTreeResponse>(ApiSecScan.apiAgentScopeTree, { mode: String(query.mode || 'app') })
}

function onTreeSelect(scope: ReleaseTreeScope) {
  treeScope.value = scope
  reloadFromFirstPage()
}

// ── 列级过滤 / 排序（服务端）─────────────────────────────
interface EnumOption { text: string, value: string }
interface ServerFilterEntry { field: string, op: string, value?: string }

function optionsOf(meta: Record<string, { label: string }>): EnumOption[] {
  return Object.entries(meta).map(([value, item]) => ({ text: item.label, value }))
}
const STATUS_OPTIONS = optionsOf(STATUS_META)
const MODE_OPTIONS = optionsOf(PIPELINE_MODE_META)
const GATE_OPTIONS = optionsOf(GATE_META)
const STAGE_OPTIONS: EnumOption[] = Object.entries(STAGE_LABELS).map(([value, label]) => ({ text: label, value }))

/** 文本/数字/时间条件：表头漏斗面板与筛选行面板共用同一份状态 */
const columnFilters = ref<Record<string, ColumnFilterState>>({
  created_at: emptyFilter('date'),
  task_code: emptyFilter('text'),
  task_name: emptyFilter('text'),
  batch_id: emptyFilter('text'),
  api_path: emptyFilter('text'),
  code: emptyFilter('text'),
  case_cnt: emptyFilter('number'),
  finding_cnt: emptyFilter('number'),
  failed_reason: emptyFilter('text'),
  candidate_total: emptyFilter('number'),
  approved_cnt: emptyFilter('number'),
  trial_round: emptyFilter('number'),
  cases_gate_round: emptyFilter('number'),
  final_audit_round: emptyFilter('number'),
  coverage_gap_cnt: emptyFilter('number'),
  stage_status: emptyFilter('text'),
  result_review_status: emptyFilter('text'),
})
/** 枚举多选：表头漏斗与筛选行下拉共用 */
const enumFilters = reactive<Record<string, string[]>>({
  status: [],
  stage: [],
  cases_gate_status: [],
  final_audit_status: [],
  pipeline_mode: [],
  requirements_gate_status: [],
  pre_trial_gate_status: [],
  results_gate_status: [],
})
/** 列表里没有独立列可挂的字段：筛选行用按钮 + 面板 */
const EXTRA_PANEL_FILTERS = [
  { field: 'candidate_total', label: '候选数' },
  { field: 'approved_cnt', label: 'approved' },
  { field: 'trial_round', label: '试跑轮次' },
  { field: 'cases_gate_round', label: '用例门禁轮次' },
  { field: 'final_audit_round', label: '审计轮次' },
  { field: 'coverage_gap_cnt', label: '覆盖缺口' },
  { field: 'stage_status', label: '阶段状态' },
  { field: 'result_review_status', label: '结果复核' },
] as const

const sortValue = ref('created_at:desc')
/** 排序走下拉而不是表头：多数列是「一列多字段」，而 Arco 的排序与过滤共用 column.dataIndex */
const SORT_OPTIONS = [
  { value: 'created_at:desc', label: '创建时间 ↓（默认）' },
  { value: 'created_at:asc', label: '创建时间 ↑' },
  { value: 'finished_at:desc', label: '完成时间 ↓' },
  { value: 'finished_at:asc', label: '完成时间 ↑' },
  { value: 'updated_at:desc', label: '更新时间 ↓' },
  { value: 'candidate_total:desc', label: '候选数 ↓' },
  { value: 'candidate_total:asc', label: '候选数 ↑' },
  { value: 'case_cnt:desc', label: '用例数 ↓' },
  { value: 'case_cnt:asc', label: '用例数 ↑' },
  { value: 'approved_cnt:desc', label: 'approved ↓' },
  { value: 'approved_cnt:asc', label: 'approved ↑' },
  { value: 'trial_round:desc', label: '试跑轮次 ↓' },
  { value: 'cases_gate_round:desc', label: '用例门禁轮次 ↓' },
  { value: 'final_audit_round:desc', label: '审计轮次 ↓' },
  { value: 'finding_cnt:desc', label: 'Findings ↓' },
  { value: 'finding_cnt:asc', label: 'Findings ↑' },
  { value: 'coverage_gap_cnt:desc', label: '覆盖缺口 ↓' },
  { value: 'status:asc', label: '状态 A→Z' },
  { value: 'stage:asc', label: '阶段 A→Z' },
]

/** 两类条件合成后端 `filters`（JSON 数组）；一个都没有时不下发 */
function serverFilters(): string | undefined {
  const entries: ServerFilterEntry[] = []
  const base = toServerFilters(columnFilters.value)
  if (base)
    entries.push(...(JSON.parse(base) as ServerFilterEntry[]))
  for (const [field, values] of Object.entries(enumFilters)) {
    if (values.length)
      entries.push({ field, op: 'in', value: values.join(',') })
  }
  return entries.length ? JSON.stringify(entries) : undefined
}

/** 表头漏斗：文本/数字/时间列走 ColumnFilterPanel 插槽 */
function filterableOf(field: string) {
  return {
    slotName: `filter-${field}`,
    filteredValue: isFilterActive(columnFilters.value[field]) ? ['1'] : [],
    filter: (): boolean => true,
  }
}

/** 表头漏斗：枚举列用 Arco 原生多选（filter 固定 true，不做本地筛选） */
function enumFilterable(field: string, options: EnumOption[]) {
  return {
    filters: options,
    multiple: true,
    filteredValue: enumFilters[field],
    filter: (): boolean => true,
  }
}

/** 复核结论列：只展示非零项 */
const VERDICT_TAGS: Array<{ key: string, label: string, color: string }> = [
  { key: 'true_positive', label: '真漏洞', color: 'red' },
  { key: 'needs_deeper_audit', label: '需深挖', color: 'blue' },
  { key: 'confirmed_safe', label: '确认安全', color: 'green' },
  { key: 'false_positive', label: '误报', color: 'orange' },
  { key: 'test_defect', label: '用例缺陷', color: 'orange' },
  { key: 'env_blocked', label: '环境阻塞', color: 'gray' },
  { key: 'unreviewed', label: '未复核', color: 'gray' },
]

function verdictTags(record: AgentRunListItem) {
  const counts = record.review_verdicts || {}
  return VERDICT_TAGS.filter(tag => (counts[tag.key] || 0) > 0).map(tag => ({ ...tag, count: counts[tag.key] }))
}

// ── 勾选 / 批量操作 ──────────────────────────────────────
const selectedKeys = ref<(string | number)[]>([])
const rowSelection: TableRowSelection = { type: 'checkbox', showCheckedAll: true }
const selectedRuns = computed(() => runs.value.filter(run => selectedKeys.value.includes(run.dispatch_id)))
const stoppableSelected = computed(() => selectedRuns.value.filter(run => canStop(run)))
const retryableSelected = computed(() => selectedRuns.value.filter(run => canRetry(run)))

function canStop(record: AgentRunListItem) {
  return record.status === 'queued' || record.status === 'running'
}
function canRetry(record: AgentRunListItem) {
  return ['failed', 'timeout', 'completed', 'stopped'].includes(record.status)
}

function changePage(page: number) {
  pageNum.value = page
  selectedKeys.value = []
  void loadRuns()
}
function changePageSize(size: number) {
  pageSize.value = size
  pageNum.value = 1
  selectedKeys.value = []
  void loadRuns()
}

/** 条件变化一律回第 1 页并清空勾选 */
function reloadFromFirstPage() {
  pageNum.value = 1
  selectedKeys.value = []
  void loadRuns()
}

function onColumnFilterChange() {
  reloadFromFirstPage()
}

function onTableFilterChange(dataIndex: string, filteredValues: string[]) {
  if (!(dataIndex in enumFilters))
    return
  enumFilters[dataIndex] = [...filteredValues]
  reloadFromFirstPage()
}

function onSortChange() {
  reloadFromFirstPage()
}

const SORTABLE = { sortDirections: ['descend', 'ascend'] as ('ascend' | 'descend')[] }

function onSorterChange(field: string, direction: string) {
  if (field !== 'created_at')
    return
  if (direction === 'ascend')
    sortValue.value = 'created_at:asc'
  else if (direction === 'descend')
    sortValue.value = 'created_at:desc'
  else
    return
  reloadFromFirstPage()
}

function onTruePositiveFilterChange() {
  reloadFromFirstPage()
}

async function loadRuns() {
  runsLoading.value = true
  try {
    const [sortField, sortDir] = sortValue.value.split(':')
    const scope = treeScope.value
    const data = await getAction<{ list?: AgentRunListItem[], total?: number }>(ApiSecScan.apiAgentRuns, {
      page_num: pageNum.value,
      page_size: pageSize.value,
      keyword: keyword.value || undefined,
      has_true_positive: truePositiveFilter.value === '' ? undefined : truePositiveFilter.value === 'true',
      filters: serverFilters(),
      sort_by: sortField,
      sort_order: sortDir,
      ...(scope.product_domain ? { product_domain: scope.product_domain } : {}),
      ...(scope.business_area ? { business_area: scope.business_area } : {}),
      ...(scope.project_group ? { project_group: scope.project_group } : {}),
      ...(scope.app_number ? { app_number: scope.app_number } : {}),
      ...(scope.api_path ? { api_path: scope.api_path } : {}),
    })
    if (!data)
      return
    runs.value = Array.isArray(data.list) ? data.list : []
    total.value = data.total || 0
  }
  finally {
    runsLoading.value = false
  }
}

// ── 详情 ───────────────────────────────────────────────
const detailVisible = ref(false)
const detailRunId = ref('')
const initialDetailTab = ref<string | undefined>(undefined)
const focusDefectId = ref<string | undefined>(undefined)

function openDetail(runId: string, options?: { tab?: string, defectId?: string }) {
  detailRunId.value = runId
  initialDetailTab.value = options?.tab || undefined
  focusDefectId.value = options?.defectId || undefined
  detailVisible.value = true
}

function openDeepLinkedRun() {
  const runId = typeof route.query.run_id === 'string' ? route.query.run_id.trim() : ''
  if (!runId)
    return
  openDetail(runId, {
    tab: typeof route.query.tab === 'string' ? route.query.tab : undefined,
    defectId: typeof route.query.defect_id === 'string' ? route.query.defect_id : undefined,
  })
}

// ── 新建派发 / 每日任务 ──────────────────────────────────
const dispatchModal = ref<InstanceType<typeof ApiAgentDispatchModal>>()
const dailyDrawer = ref<InstanceType<typeof ApiAgentDailyDrawer>>()

function openDispatch() {
  dispatchModal.value?.open()
}
function openDaily() {
  dailyDrawer.value?.open()
}
async function onStarted(runId: string) {
  await loadRuns()
  if (runId)
    openDetail(runId)
}

interface AgentRetryResult {
  old_run_id?: string
  new?: {
    run_id?: string | null
    run_ids?: string[]
    batch_id?: string | null
    task_code?: string | null
    task_name?: string | null
    message?: string
  }
}

function retryCreatedNewRun(res: AgentRetryResult | null): boolean {
  if (!res)
    return false
  return Boolean(res.new?.run_id || (res.new?.run_ids && res.new.run_ids.length > 0))
}

async function retry(record: AgentRunListItem) {
  const res = await postAction<AgentRetryResult>(resolveStaticScanApi(ApiSecScan.apiAgentRetry, { run_id: record.run_id }))
  if (res === null)
    return
  if (!retryCreatedNewRun(res)) {
    Message.warning(res.new?.message || '重试未创建新任务')
    return
  }
  const tag = res.new?.task_code || res.new?.run_id || res.new?.batch_id || ''
  Message.success(tag ? `已重新派发（${tag}）` : '已重新派发')
  await loadRuns()
}

/** 阶段级重试：保留已生成的用例/脚本/试跑结果与轮次，只重试当前阶段（区别于整批重开的「重试」） */
async function retryStage(record: AgentRunListItem) {
  const res = await postAction<{ stage?: string, woke?: boolean }>(resolveStaticScanApi(ApiSecScan.apiAgentRetryStage, { run_id: record.run_id }))
  if (res === null)
    return
  Message.success(res.woke === false ? `已复位到 ${res.stage || '当前阶段'}，等待唤醒` : `已按阶段重试（${res.stage || '当前阶段'}）`)
  await loadRuns()
}

async function resumeRun(record: AgentRunListItem) {
  const res = await postAction<{ message?: string, stage?: string }>(resolveStaticScanApi(ApiSecScan.apiAgentResume, { run_id: record.run_id }))
  if (res === null)
    return
  Message.success(res.message || `已恢复主会话（${res.stage || '当前阶段'}）`)
  await loadRuns()
}

async function reviewRun(record: AgentRunListItem) {
  const res = await postAction<{ message?: string }>(resolveStaticScanApi(ApiSecScan.apiAgentReview, { run_id: record.run_id }))
  if (res === null)
    return
  Message.success(res.message || '独立评审已启动')
  await loadRuns()
}

async function repairRun(record: AgentRunListItem) {
  const res = await postAction<{ message?: string, round?: number }>(resolveStaticScanApi(ApiSecScan.apiAgentRepair, { run_id: record.run_id }))
  if (res === null)
    return
  Message.success(res.message || `修复轮已启动（第 ${res.round || '?'} 轮）`)
  await loadRuns()
}

async function resultReviewRun(record: AgentRunListItem) {
  const res = await postAction<{ message?: string, results?: number }>(resolveStaticScanApi(ApiSecScan.apiAgentResultReview, { run_id: record.run_id }))
  if (res === null)
    return
  Message.success(res.message || `结果复核已启动（${res.results || 0} 条结果）`)
  await loadRuns()
}

async function auditRun(record: AgentRunListItem) {
  const res = await postAction<{ message?: string, round?: number }>(resolveStaticScanApi(ApiSecScan.apiAgentAudit, { run_id: record.run_id }))
  if (res === null)
    return
  Message.success(res.message || `最终审计已启动（第 ${res.round || '?'} 轮）`)
  await loadRuns()
}

async function regression(record: AgentRunListItem) {
  const res = await postAction<{ message?: string }>(ApiSecScan.apiAgentRegression, {
    sec_env_id: record.sec_env_id,
    dimension: record.dimension,
    code: record.code,
  })
  if (res === null)
    return
  Message.success(res.message || '回归已启动')
}

// ── 停止 ────────────────────────────────────────────────
async function stopRun(record: AgentRunListItem) {
  const name = record.task_name || record.task_code || record.run_id
  Modal.confirm({
    title: '停止 Agent 任务',
    content: `确认停止「${name}」？排队中的任务会直接取消，执行中的 CLI 及其子进程会被终止。`,
    okText: '停止',
    cancelText: '取消',
    onOk: async () => {
      selectedKeys.value = []
      const res = await postAction<{ message?: string }>(resolveStaticScanApi(ApiSecScan.apiAgentStop, { run_id: record.run_id }), { reason: '列表手动停止' })
      if (res === null)
        return
      Message.success(res.message || '已停止')
      await loadRuns()
    },
  })
}

async function batchStop() {
  const targets = stoppableSelected.value
  if (!targets.length) {
    Message.warning('所选任务里没有可停止的（仅排队中/执行中可停止）')
    return
  }
  Modal.confirm({
    title: '批量停止 Agent 任务',
    content: `将对勾选的 ${targets.length} 个排队/执行中任务发送停止：排队任务直接取消，执行中 CLI 将被终止。确认继续？`,
    okText: '批量停止',
    cancelText: '取消',
    onOk: async () => {
      const res = await postAction<{ message?: string }>(ApiSecScan.apiAgentStopBatch, {
        run_ids: targets.map(item => item.run_id),
        reason: '列表批量停止',
      })
      if (res === null)
        return
      selectedKeys.value = []
      Message.success(res.message || '已批量停止')
      await loadRuns()
    },
  })
}

async function batchRetry() {
  const targets = retryableSelected.value
  if (!targets.length) {
    Message.warning('所选任务里没有可重试的（失败/超时/已完成/已停止可重试）')
    return
  }
  Modal.confirm({
    title: '批量重试 Agent 任务',
    content: `将对勾选的 ${targets.length} 个任务按各自原候选 API 重新派发（会新建任务）。确认继续？`,
    okText: '批量重试',
    cancelText: '取消',
    onOk: async () => {
      let ok = 0
      let failed = 0
      let firstFailure = ''
      for (const record of targets) {
        const res = await postAction<AgentRetryResult>(resolveStaticScanApi(ApiSecScan.apiAgentRetry, { run_id: record.run_id }))
        if (!retryCreatedNewRun(res)) {
          failed += 1
          if (!firstFailure && res?.new?.message)
            firstFailure = res.new.message
          continue
        }
        ok += 1
      }
      selectedKeys.value = []
      if (failed)
        Message.warning(`批量重试：成功 ${ok} 个，失败 ${failed} 个${firstFailure ? `；${firstFailure}` : ''}`)
      else
        Message.success(`已重新派发 ${ok} 个任务`)
      await loadRuns()
    },
  })
}

// ── 批量静态补审 ─────────────────────────────────────────
interface CustomAuditTriggerResult {
  triggered?: Array<{ task_id?: string, api_count?: number }>
  reused?: unknown[]
  waiting?: unknown[]
  skipped?: unknown[]
}

/** 对选中任务触发静态补审：没有可用结论的候选接口会新建补审任务，已有结论复用、进行中的跳过 */
async function batchCustomAudit() {
  const targets = selectedRuns.value
  if (!targets.length) {
    Message.warning('请先勾选要补审的任务')
    return
  }
  Modal.confirm({
    title: '批量静态补审',
    content: `将对勾选的 ${targets.length} 个任务触发静态补审：没有可用审计结论的候选接口会重新补扫，已有可用结论复用，正在补审的等待其完成。确认继续？`,
    okText: '开始补审',
    cancelText: '取消',
    onOk: async () => {
      let triggeredTasks = 0
      let triggeredApis = 0
      let reused = 0
      let waiting = 0
      let skipped = 0
      let failed = 0
      for (const record of targets) {
        const res = await postAction<CustomAuditTriggerResult>(
          resolveStaticScanApi(ApiSecScan.apiAgentCustomAuditTrigger, { run_id: record.run_id }),
          {},
        )
        if (res === null) {
          failed += 1
          continue
        }
        const triggered = Array.isArray(res.triggered) ? res.triggered : []
        triggeredTasks += triggered.length
        triggeredApis += triggered.reduce((sum, item) => sum + (Number(item.api_count) || 0), 0)
        reused += Array.isArray(res.reused) ? res.reused.length : 0
        waiting += Array.isArray(res.waiting) ? res.waiting.length : 0
        skipped += Array.isArray(res.skipped) ? res.skipped.length : 0
      }
      selectedKeys.value = []
      const detail = `新建 ${triggeredTasks} 个补审任务（覆盖 ${triggeredApis} 个接口），复用 ${reused}，进行中 ${waiting}，跳过 ${skipped}${failed ? `，失败 ${failed} 个任务` : ''}`
      if (failed)
        Message.warning(`批量静态补审完成：${detail}`)
      else
        Message.success(`批量静态补审已提交：${detail}`)
      await loadRuns()
      scopeTreeRef.value?.reload()
    },
  })
}

// ── 删除 ────────────────────────────────────────────────
async function deleteRun(record: AgentRunListItem) {
  const name = record.task_name || record.task_code || record.run_id
  const active = canStop(record)
  Modal.confirm({
    title: '删除 Agent 任务',
    content: active
      ? `「${name}」正在排队/执行中，删除会先停止任务再将其从列表移除，确认继续？`
      : `确认删除「${name}」？删除后任务列表不再展示，历史执行/用例数据保留。`,
    okText: '删除',
    okButtonProps: { status: 'danger' },
    onOk: async () => {
      selectedKeys.value = selectedKeys.value.filter(key => key !== record.dispatch_id)
      const res = await postAction<{ message?: string }>(resolveStaticScanApi(ApiSecScan.apiAgentDelete, { run_id: record.run_id }))
      if (res === null)
        return
      Message.success(res.message || '已删除')
      await loadRuns()
    },
  })
}

interface RowAction {
  key: string
  label: string
  danger?: boolean
  onClick: () => void
}

/** 行操作按优先级排序：外露最多 3 个，其余收进「更多」下拉 */
function rowActions(record: AgentRunListItem): RowAction[] {
  const strict = record.pipeline?.mode === 'strict'
  const actions: RowAction[] = [
    { key: 'detail', label: '详情', onClick: () => openDetail(record.run_id) },
  ]
  if (canStop(record))
    actions.push({ key: 'stop', label: '停止', danger: true, onClick: () => stopRun(record) })
  if ((record.status === 'failed' || record.status === 'timeout' || record.pipeline?.stage_status === 'paused') && !strict)
    actions.push({ key: 'resume', label: '继续', onClick: () => resumeRun(record) })
  if ((record.status === 'failed' || record.status === 'timeout') && !strict)
    actions.push({ key: 'retry-stage', label: '阶段重试', onClick: () => retryStage(record) })
  if ((record.status === 'failed' || record.status === 'timeout' || record.status === 'stopped') && strict)
    actions.push({ key: 'retry', label: '重试', onClick: () => retry(record) })
  if (record.status === 'stopped' && !strict)
    actions.push({ key: 'retry', label: '重试', onClick: () => retry(record) })
  if (record.status === 'completed')
    actions.push({ key: 'retry', label: '重试', onClick: () => retry(record) })
  if (strict && record.case_cnt > 0 && record.reviewer_status !== 'running')
    actions.push({ key: 'review', label: '独立评审', onClick: () => reviewRun(record) })
  if (strict && record.reviewer_status === 'completed' && record.repair_status !== 'running' && (record.repair_round || 0) < 2)
    actions.push({ key: 'repair', label: '修复', onClick: () => repairRun(record) })
  if (!strict && record.status !== 'completed' && record.pipeline?.final_audit_status !== 'running' && record.pipeline?.final_audit_status !== 'passed')
    actions.push({ key: 'audit', label: '最终审计', onClick: () => auditRun(record) })
  if (record.trial_total > 0 && record.result_review_status !== 'running')
    actions.push({ key: 'result-review', label: '结果复核', onClick: () => resultReviewRun(record) })
  if (record.task_id)
    actions.push({ key: 'task-runs', label: '执行批次', onClick: () => void router.push(toTaskRuns(record.task_id)) })
  actions.push({ key: 'regression', label: '回归', onClick: () => regression(record) })
  actions.push({ key: 'delete', label: '删除', danger: true, onClick: () => deleteRun(record) })
  return actions
}

function primaryRowActions(record: AgentRunListItem): RowAction[] {
  return rowActions(record).slice(0, 3)
}

function moreRowActions(record: AgentRunListItem): RowAction[] {
  return rowActions(record).slice(3)
}

let timer: ReturnType<typeof setInterval> | null = null
onMounted(async () => {
  await loadRuns()
  openDeepLinkedRun()
  timer = setInterval(() => {
    if (runs.value.some(r => r.status === 'queued' || r.status === 'running'))
      void loadRuns()
  }, 5000)
})
onUnmounted(() => {
  if (timer)
    clearInterval(timer)
})
watch(() => route.query.run_id, (value, oldValue) => {
  if (value && value !== oldValue)
    openDeepLinkedRun()
})
</script>

<template>
  <div class="agent-tasks">
    <ListPage :aside-width="300" aside-resizable :aside-max-width="480">
      <template #aside>
        <div class="agent-scope-tree">
          <ReleaseScopeTree
            ref="scopeTreeRef"
            :fetcher="fetchTaskTree"
            :query="taskTreeQuery"
            :selected-scope="treeScope"
            :modes="TASK_TREE_MODES"
            count-field="total"
            persist-key="api-agent-tasks-tree"
            @select="onTreeSelect"
          />
        </div>
      </template>

      <template #filter>
        <div class="extra-filters">
          <a-select
            v-model="enumFilters.pipeline_mode"
            :options="MODE_OPTIONS"
            multiple
            allow-clear
            placeholder="流水线模式"
            style="width: 150px"
            @change="onColumnFilterChange"
          />
          <a-select
            v-model="enumFilters.requirements_gate_status"
            :options="GATE_OPTIONS"
            multiple
            allow-clear
            placeholder="需求门禁"
            style="width: 150px"
            @change="onColumnFilterChange"
          />
          <a-select
            v-model="enumFilters.pre_trial_gate_status"
            :options="GATE_OPTIONS"
            multiple
            allow-clear
            placeholder="执行前门禁"
            style="width: 150px"
            @change="onColumnFilterChange"
          />
          <a-select
            v-model="enumFilters.results_gate_status"
            :options="GATE_OPTIONS"
            multiple
            allow-clear
            placeholder="结果门禁"
            style="width: 150px"
            @change="onColumnFilterChange"
          />
          <a-popover v-for="item in EXTRA_PANEL_FILTERS" :key="item.field" trigger="click" position="br">
            <a-button size="small" :type="isFilterActive(columnFilters[item.field]) ? 'primary' : 'secondary'">
              {{ item.label }}
            </a-button>
            <template #content>
              <ColumnFilterPanel v-model="columnFilters[item.field]" @change="onColumnFilterChange" />
            </template>
          </a-popover>
          <a-select v-model="sortValue" :options="SORT_OPTIONS" style="width: 190px" @change="onSortChange" />
        </div>
      </template>

      <template #toolbar>
        <a-button type="primary" @click="openDispatch">
          新建派发
        </a-button>
        <a-button @click="openDaily">
          每日任务
        </a-button>
        <a-button danger :disabled="!stoppableSelected.length" @click="batchStop">
          批量停止{{ stoppableSelected.length ? `（${stoppableSelected.length}）` : '' }}
        </a-button>
        <a-button :disabled="!retryableSelected.length" @click="batchRetry">
          批量重试{{ retryableSelected.length ? `（${retryableSelected.length}）` : '' }}
        </a-button>
        <a-button :disabled="!selectedRuns.length" @click="batchCustomAudit">
          静态补审{{ selectedRuns.length ? `（${selectedRuns.length}）` : '' }}
        </a-button>
        <a-button @click="router.push('/sechub/api-test/api-agent-feedback')">
          Agent反馈
        </a-button>
        <div class="toolbar-spacer" />
        <a-select v-model="truePositiveFilter" style="width: 160px" @change="onTruePositiveFilterChange">
          <a-option value="">
            复核结论：全部
          </a-option>
          <a-option value="true">
            有真漏洞
          </a-option>
          <a-option value="false">
            无真漏洞
          </a-option>
        </a-select>
        <a-input v-model="keyword" placeholder="范围/状态" allow-clear style="width: 200px" @press-enter="reloadFromFirstPage" @clear="reloadFromFirstPage" />
        <a-button @click="loadRuns">
          刷新
        </a-button>
      </template>

      <template #default="{ tableHeight }">
        <a-table
          v-model:selected-keys="selectedKeys"
          :data="runs"
          :loading="runsLoading"
          row-key="dispatch_id"
          :row-selection="rowSelection"
          :pagination="{ current: pageNum, pageSize, total, showTotal: true, showPageSize: true }"
          :scroll="{ minWidth: 2740, y: tableHeight }"
          @page-change="changePage"
          @page-size-change="changePageSize"
          @filter-change="onTableFilterChange"
          @sorter-change="onSorterChange"
        >
          <template #columns>
            <a-table-column title="创建时间" :width="160" :sortable="SORTABLE" :filterable="filterableOf('created_at')">
              <template #cell="{ record }">
                {{ formatTime(record.created_at) }}
              </template>
            </a-table-column>
            <a-table-column title="任务编码" :width="190" ellipsis tooltip :filterable="filterableOf('task_code')">
              <template #cell="{ record }">
                {{ record.task_code || '--' }}
              </template>
            </a-table-column>
            <a-table-column title="任务名称" :width="300" ellipsis tooltip :filterable="filterableOf('task_name')">
              <template #cell="{ record }">
                {{ record.task_name || '--' }}
              </template>
            </a-table-column>
            <a-table-column title="批次" :width="150" :filterable="filterableOf('batch_id')">
              <template #cell="{ record }">
                <template v-if="record.batch_id">
                  <a-tag color="arcoblue" size="small">
                    {{ String(record.batch_id).slice(0, 8) }}
                  </a-tag>
                  <div class="stage-hint">
                    共 {{ record.batch_total || 0 }} 个任务
                  </div>
                </template>
                <span v-else class="stage-hint">--</span>
              </template>
            </a-table-column>
            <a-table-column title="调用路径" :width="220" ellipsis tooltip :filterable="filterableOf('api_path')">
              <template #cell="{ record }">
                {{ record.api_path || '--' }}
              </template>
            </a-table-column>
            <a-table-column title="产品线" :width="100" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.product_line || '--' }}
              </template>
            </a-table-column>
            <a-table-column title="范围" :width="200" ellipsis tooltip :filterable="filterableOf('code')">
              <template #cell="{ record }">
                {{ record.dimension }} / {{ record.code || 'all' }}
              </template>
            </a-table-column>
            <a-table-column title="状态" data-index="status" :width="100" :filterable="enumFilterable('status', STATUS_OPTIONS)">
              <template #cell="{ record }">
                <a-tag :color="statusMeta(record.status).color">
                  {{ statusMeta(record.status).label }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="流水线" data-index="stage" :width="120" :filterable="enumFilterable('stage', STAGE_OPTIONS)">
              <template #cell="{ record }">
                <a-tag :color="modeMeta(record.pipeline?.mode).color">
                  {{ modeMeta(record.pipeline?.mode).label }}
                </a-tag>
                <div class="stage-hint">
                  {{ record.pipeline?.stage_status === 'paused' ? '已暂停，等待门禁完成唤醒' : stageLabel(record.pipeline?.stage) }}
                </div>
              </template>
            </a-table-column>
            <a-table-column :width="180">
              <template #title>
                <a-tooltip content="阶段加权进度：需求10/用例20/评审10/脚本10/试跑20/复核10/报告10/审计10；当前阶段进行中计一半">
                  <span>进度</span>
                </a-tooltip>
              </template>
              <template #cell="{ record }">
                <a-progress :percent="(record.progress || 0) / 100" size="small" />
              </template>
            </a-table-column>
            <a-table-column title="候选 / 用例 / approved" :width="180" :filterable="filterableOf('case_cnt')">
              <template #cell="{ record }">
                {{ record.candidate_total }} / {{ record.case_cnt }} / {{ record.approved_cnt }}
              </template>
            </a-table-column>
            <a-table-column title="试跑 PASS / FAIL" :width="140">
              <template #cell="{ record }">
                {{ record.trial_pass }} / {{ record.trial_fail }}
              </template>
            </a-table-column>
            <a-table-column title="复核结论（最新轮）" :width="200">
              <template #cell="{ record }">
                <a-space v-if="verdictTags(record).length" :size="4" wrap>
                  <a-tag v-for="tag in verdictTags(record)" :key="tag.key" :color="tag.color" size="small">
                    {{ tag.label }} {{ tag.count }}
                  </a-tag>
                </a-space>
                <span v-else>-</span>
                <div v-if="(record.true_positive_any || 0) > 0 && !(record.review_verdicts?.true_positive)" class="stage-hint">
                  历史轮次有真漏洞 {{ record.true_positive_any }}
                </div>
              </template>
            </a-table-column>
            <a-table-column title="门禁" data-index="cases_gate_status" :width="170" :filterable="enumFilterable('cases_gate_status', GATE_OPTIONS)">
              <template #cell="{ record }">
                <a-space :size="4" wrap>
                  <a-tag :color="gateMeta(record.pipeline?.requirements_gate_status).color" size="small">
                    需
                  </a-tag>
                  <a-tag :color="gateMeta(record.pipeline?.cases_gate_status).color" size="small">
                    例{{ record.pipeline?.cases_gate_round ? `·R${record.pipeline.cases_gate_round}` : '' }}
                  </a-tag>
                  <a-tag :color="gateMeta(record.pipeline?.pre_trial_gate_status).color" size="small">
                    跑
                  </a-tag>
                  <a-tag :color="gateMeta(record.pipeline?.results_gate_status).color" size="small">
                    果{{ record.pipeline?.trial_round ? `·R${record.pipeline.trial_round}` : '' }}
                  </a-tag>
                </a-space>
                <div class="stage-hint">
                  {{ nextActionLabel(record.pipeline?.next_action) }}
                </div>
              </template>
            </a-table-column>
            <a-table-column title="Findings / 覆盖缺口" :width="150" :filterable="filterableOf('finding_cnt')">
              <template #cell="{ record }">
                <a-tag :color="(record.finding_cnt || 0) > 0 ? 'orange' : 'gray'" size="small">
                  F {{ record.finding_cnt || 0 }}
                </a-tag>
                <a-tag :color="(record.coverage_gap_cnt || 0) > 0 ? 'red' : 'gray'" size="small">
                  C {{ record.coverage_gap_cnt || 0 }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="审计 / 结果复核" data-index="final_audit_status" :width="140" :filterable="enumFilterable('final_audit_status', GATE_OPTIONS)">
              <template #cell="{ record }">
                <a-tag :color="gateMeta(record.pipeline?.final_audit_status).color" size="small">
                  审{{ record.pipeline?.final_audit_round ? `·R${record.pipeline.final_audit_round}` : '' }}
                </a-tag>
                <br>
                <a-tag :color="gateMeta(record.result_review_status).color" size="small">
                  {{ gateMeta(record.result_review_status).label }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="失败原因" :width="220" ellipsis tooltip :filterable="filterableOf('failed_reason')">
              <template #cell="{ record }">
                {{ record.failed_reason || '--' }}
              </template>
            </a-table-column>
            <a-table-column title="操作" :width="220" fixed="right">
              <template #cell="{ record }">
                <a-space :size="2">
                  <template v-for="action in primaryRowActions(record)" :key="action.key">
                    <a-button
                      size="small"
                      type="text"
                      :status="action.danger ? 'danger' : undefined"
                      @click="action.onClick()"
                    >
                      {{ action.label }}
                    </a-button>
                  </template>
                  <a-dropdown v-if="moreRowActions(record).length" trigger="click">
                    <a-button size="small" type="text">
                      更多<IconDown />
                    </a-button>
                    <template #content>
                      <a-doption
                        v-for="action in moreRowActions(record)"
                        :key="action.key"
                        :status="action.danger ? 'danger' : undefined"
                        @click="action.onClick()"
                      >
                        {{ action.label }}
                      </a-doption>
                    </template>
                  </a-dropdown>
                </a-space>
              </template>
            </a-table-column>
          </template>
          <template #filter-created_at>
            <ColumnFilterPanel v-model="columnFilters.created_at" @change="onColumnFilterChange" />
          </template>
          <template #filter-task_code>
            <ColumnFilterPanel v-model="columnFilters.task_code" @change="onColumnFilterChange" />
          </template>
          <template #filter-task_name>
            <ColumnFilterPanel v-model="columnFilters.task_name" @change="onColumnFilterChange" />
          </template>
          <template #filter-batch_id>
            <ColumnFilterPanel v-model="columnFilters.batch_id" @change="onColumnFilterChange" />
          </template>
          <template #filter-api_path>
            <ColumnFilterPanel v-model="columnFilters.api_path" @change="onColumnFilterChange" />
          </template>
          <template #filter-code>
            <ColumnFilterPanel v-model="columnFilters.code" @change="onColumnFilterChange" />
          </template>
          <template #filter-case_cnt>
            <ColumnFilterPanel v-model="columnFilters.case_cnt" @change="onColumnFilterChange" />
          </template>
          <template #filter-finding_cnt>
            <ColumnFilterPanel v-model="columnFilters.finding_cnt" @change="onColumnFilterChange" />
          </template>
          <template #filter-failed_reason>
            <ColumnFilterPanel v-model="columnFilters.failed_reason" @change="onColumnFilterChange" />
          </template>
          <template #empty>
            <a-empty description="还没有 Agent 任务：点「新建派发」选范围后开始" />
          </template>
        </a-table>
      </template>
    </ListPage>

    <ApiAgentDispatchModal ref="dispatchModal" @started="onStarted" />
    <ApiAgentDailyDrawer ref="dailyDrawer" />
    <ApiAgentRunDetailModal
      v-model:visible="detailVisible"
      :run-id="detailRunId"
      :initial-tab="initialDetailTab"
      :focus-defect-id="focusDefectId"
    />
  </div>
</template>

<style scoped>
.agent-tasks {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.agent-tasks > :deep(.list-page) {
  flex: 1 1 auto;
  min-height: 0;
}
.agent-scope-tree {
  height: 100%;
  min-height: 0;
}
.toolbar-spacer { flex: 1; }
.extra-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.stage-hint { margin-top: 2px; color: var(--color-text-3); font-size: 12px; }
</style>
