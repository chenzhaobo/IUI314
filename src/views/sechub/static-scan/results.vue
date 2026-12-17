<script setup lang="ts">
import type { AiAgentOption, AiCliAccountOption } from '@/api/aiApis'
import type { ColumnFilterState } from '@/hooks'

import type {
  CandidateDetailPage,
  CandidateDetailRow,
  CandidateVerdictRow,
  CrossRunAggRow,
  ModuleWithRepository,
  RuleStatRow,
  ScanIssueRow,
} from '@/types/static-scan'
import { Message } from '@arco-design/web-vue'
import { MdPreview } from 'md-editor-v3'
import { computed, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiAiAccount, ApiAiAgent } from '@/api/aiApis'
import { ErrorFlag } from '@/api/apis'
import { ApiSecModuleRepository, ApiSecPrescan, ApiSecProjectGroup } from '@/api/sechubApis'
import ColumnFilterPanel from '@/components/common/ColumnFilterPanel.vue'
import { downloadText, emptyFilter, formatTime, getAction, isFilterActive, toServerFilters, useAutoHeight, useFilterPersistence, useGet, usePost } from '@/hooks'
import CodePreviewDrawer from './components/CodePreviewDrawer.vue'
import { buildRuleStatTree, defaultRuleTreeExpandedKeys } from './components/ruleCategoryTree'
import { useScanPointCategories } from './components/useScanPointCategories'
import CoverageReportTab from './coverage-report/CoverageReportTab.vue'
import { aiStatusLabels } from './labels'
import CandidateConsistencyPanel from './results/CandidateConsistencyPanel.vue'
import CandidateVerdictHistory from './results/CandidateVerdictHistory.vue'
import { judgedRounds, latestJudgedRound } from './results/useCandidateVerdictHistory'
import VerdictConflictTag from './results/VerdictConflictTag.vue'
import { aiModeLabels } from './results/verdictLabels'
import 'md-editor-v3/lib/style.css'

// 组件名必须与路由 name（= sys_menu.path）一致，keep-alive :include 按它对上缓存
// （见 components/layout/app-main.vue 的注释）。lint 的 PascalCase 提示只是警告，
// 改名却会让页签缓存失效，所以此处保持 kebab-case。
// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'results' })

const route = useRoute()
const router = useRouter()

// ===== 应用列表 =====
const { data: repoList } = useGet<ModuleWithRepository[]>(ApiSecModuleRepository.listWithModule, {}, { immediate: true })
const repositories = computed(() => repoList.value ?? [])
const selectedRepoId = ref('')

// ===== 项目组（级联收窄应用下拉）=====
const { data: pgData } = useGet<any>(ApiSecProjectGroup.getAll, {}, { immediate: true })
const pgOptions = computed(() => (Array.isArray(pgData.value) ? pgData.value : []).map((g: any) => ({ label: g.name, value: g.id })))
const selectedPgId = ref('')

/** 按项目组收窄后的应用列表 */
const filteredRepositories = computed(() => {
  if (!selectedPgId.value)
    return repositories.value
  return repositories.value.filter(r => (r.project_group_id ?? '').trim() === selectedPgId.value)
})

function onPgChange() {
  // 项目组变更后，若当前应用不在组内则清空
  if (selectedRepoId.value && !filteredRepositories.value.some(r => r.repository_id === selectedRepoId.value)) {
    selectedRepoId.value = ''
    onAppChange()
  }
}

async function fetchJson<T>(url: string): Promise<T | null> {
  const { data, execute } = useGet<T>(url, {}, { immediate: false })
  await execute()
  return data.value ?? null
}

// ===== POST 通用封装（业务错误时 hook 已弹 Message，返回 null 表示失败）=====
async function postAction<T = unknown>(url: string, payload: Record<string, any>): Promise<T | null> {
  const request = usePost<T>(url, payload, { immediate: false })
  await request.execute()
  if (request.error.value || request.data.value === ErrorFlag)
    return null
  return request.data.value
}

// ===== 轮次列表（模型 × 模式 横评）=====
const crossRows = ref<CrossRunAggRow[]>([])
const crossLoading = ref(false)
/** 防竞态：记录最新 loadCrossRows 调用序号，旧请求回来时丢弃 */
const crossLoadSeq = ref(0)
// 当前选中轮次（run_id + ai_model + ai_mode 唯一确定一个「模型×模式」轮次）
const currentRun = ref<{ run_id: string, ai_model: string, ai_mode: string } | null>(null)
const selectedRoundKey = ref('')

/**
 * 加载轮次列表。
 * - autoSelectLatest: 若没有已选轮次时自动选中最新轮次（首次进入时用）。
 * - 不清空既有的筛选条件（domainFilter/statusFilter 等），查询按钮只是重新拉数据。
 */
async function loadCrossRows(autoSelectLatest = true) {
  // 用版本号防止竞态：应用快速切换时旧请求回来的数据不覆盖最新选择
  const seq = ++crossLoadSeq.value
  crossLoading.value = true
  try {
    const params = new URLSearchParams()
    if (selectedRepoId.value)
      params.set('repository_id', selectedRepoId.value)
    const rows = await fetchJson<CrossRunAggRow[]>(`${ApiSecPrescan.crossRunCompare}?${params.toString()}`) ?? []
    // 过期响应丢弃
    if (seq !== crossLoadSeq.value)
      return
    crossRows.value = rows
    // 仅在没有已选轮次、且调用方要求时才自动选最新轮次
    if (autoSelectLatest && !selectedRoundKey.value && crossRows.value.length)
      onRoundChange(roundKey(crossRows.value[0]))
  }
  finally {
    if (seq === crossLoadSeq.value)
      crossLoading.value = false
  }
}

function roundKey(r: { run_id: string, ai_model?: string | null, ai_mode?: string | null }): string {
  return `${r.run_id}||${r.ai_model ?? ''}||${r.ai_mode ?? ''}`
}

/**
 * 切换应用时的处理：重置轮次与候选相关状态，重新加载该应用的轮次列表。
 * 不影响 statusFilter/domainFilter 等独立的候选筛选条件。
 */
function onAppChange() {
  currentRun.value = null
  selectedRoundKey.value = ''
  selectedRuleId.value = 'all'
  scanPointFilter.value = ''
  ruleStats.value = []
  candidatePage.value = null
  pageNum.value = 1
  // 重新加载当前应用对应的轮次列表，并自动选中最新轮次
  void loadCrossRows(true)
}

/**
 * 点击"查询"按钮：只重新加载数据，不清空用户已选的筛选条件。
 * 分页归位到第 1 页是合理的（查询语义决定结果集可能完全不同）。
 */
function onSearch() {
  pageNum.value = 1
  // 若已有轮次选择，直接按当前条件刷新候选；否则重新加载轮次列表
  if (currentRun.value) {
    void loadRuleStats()
    void loadCandidates()
  }
  else {
    // 没有选轮次时重新加载轮次列表（按当前应用过滤），并自动选最新轮次
    void loadCrossRows(true)
  }
}

// ===== 一键补偿引入时间 =====
const compensating = ref(false)
async function compensateBlame() {
  if (!currentRun.value) {
    Message.warning('请先选择扫描轮次')
    return
  }
  compensating.value = true
  try {
    const resp = await postAction<{ scanned: number, filled: number, message?: string }>(
      ApiSecPrescan.blameCompensate,
      { run_id: currentRun.value.run_id },
    )
    if (resp) {
      Message.success(resp.message || `引入时间补偿完成：缺失 ${resp.scanned} 条，成功填充 ${resp.filled} 条`)
      void loadCandidates()
    }
  }
  finally {
    compensating.value = false
  }
}

function onRoundChange(value: string | number | boolean | Record<string, unknown> | (string | number | boolean | Record<string, unknown>)[]) {
  if (typeof value !== 'string' && typeof value !== 'number')
    return
  const key = String(value)
  selectedRoundKey.value = key
  if (!key) {
    currentRun.value = null
    ruleStats.value = []
    candidatePage.value = null
    return
  }
  const [run_id, ai_model, ai_mode] = key.split('||')
  currentRun.value = { run_id, ai_model: ai_model ?? '', ai_mode: ai_mode ?? '' }
  selectedRuleId.value = 'all'
  scanPointFilter.value = ''
  pageNum.value = 1
  void loadRuleStats()
  void loadCandidates()
}

// ===== 左树：规则维度统计 =====
const ruleStats = ref<RuleStatRow[]>([])
const ruleStatsLoading = ref(false)
const selectedRuleId = ref('all')
const expandedKeys = ref<string[]>([])
/** 扫描点 → 分类映射（规则分布左树的「分类」层） */
const { scanPointCategories, ensureScanPointCategories } = useScanPointCategories()

// ===== 左树宽度拖拽 =====
const leftPanelWidth = ref(230)
const isDragging = ref(false)
const PANEL_MIN = 160
const PANEL_MAX = 480

function onDragStart(e: MouseEvent) {
  isDragging.value = true
  const startX = e.clientX
  const startW = leftPanelWidth.value
  const onMove = (ev: MouseEvent) => {
    leftPanelWidth.value = Math.min(PANEL_MAX, Math.max(PANEL_MIN, startW + ev.clientX - startX))
  }
  const onUp = () => {
    isDragging.value = false
    document.removeEventListener('mousemove', onMove)
    document.removeEventListener('mouseup', onUp)
  }
  document.addEventListener('mousemove', onMove)
  document.addEventListener('mouseup', onUp)
}
/** 从扫描看板跳转时携带的 scan_point_id，用于自动选中对应树节点 */
const pendingScanPointId = ref('')

async function loadRuleStats() {
  if (!currentRun.value) {
    ruleStats.value = []
    return
  }
  ruleStatsLoading.value = true
  try {
    const params = new URLSearchParams({ run_id: currentRun.value.run_id })
    // 轮次 = 一个 run（聚合表每个 run 恰好一行，模型/模式是 run 内非空值的并集，仅作展示）。
    // 一旦把并集值当作过滤条件下发，agent 模式确认（不上报模型，ai_model 为空）的候选
    // 会被整体排除 —— 看板总数 263、明细只剩 4 条就是这么来的。候选列表按 run 取全量。
    // 分类层取自扫描点树（与规则版本页同源），与规则统计并行加载
    const [stats] = await Promise.all([
      fetchJson<RuleStatRow[]>(`${ApiSecPrescan.ruleStats}?${params.toString()}`),
      ensureScanPointCategories(),
    ])
    ruleStats.value = stats ?? []
    // 默认展开：全部 + 领域 + 分类层
    expandedKeys.value = defaultRuleTreeExpandedKeys(ruleTree.value)
    // 自动选中跳转携带的 scan_point_id 对应的扫描点节点
    if (pendingScanPointId.value) {
      const match = ruleStats.value.find(r => r.scan_point_id === pendingScanPointId.value)
      if (match) {
        selectedRuleId.value = `sp:${match.scan_point_id}`
        scanPointFilter.value = match.scan_point_id
        pageNum.value = 1
        void loadCandidates()
      }
      pendingScanPointId.value = ''
    }
  }
  finally {
    ruleStatsLoading.value = false
  }
}

// 左树数据：全部（根）→ 域 → 分类（中文）→ 扫描点 → 规则版本（与规则版本页同一层级，见 ruleCategoryTree）
const ruleTree = computed(() => buildRuleStatTree(ruleStats.value, scanPointCategories.value))

function onTreeSelect(keys: (string | number)[]) {
  const key = keys.length ? String(keys[0]) : 'all'
  selectedRuleId.value = key
  pageNum.value = 1
  if (key === 'all') {
    // 全部：清除规则与领域过滤
    domainFilter.value = ''
    scanPointFilter.value = ''
  }
  else if (key.startsWith('domain:')) {
    // 领域节点：按领域过滤
    domainFilter.value = key.slice(7)
    scanPointFilter.value = ''
  }
  else if (key.startsWith('sp:')) {
    // 扫描点节点：按扫描点过滤
    domainFilter.value = ''
    scanPointFilter.value = key.slice(3)
  }
  else {
    // 规则节点：清除领域过滤，按规则过滤
    domainFilter.value = ''
    scanPointFilter.value = ''
  }
  void loadCandidates()
}

// ===== 候选明细 =====
const candidatePage = ref<CandidateDetailPage | null>(null)
const candidateLoading = ref(false)
const pageNum = ref(1)
const pageSize = ref(20)
// 结果集动辄上万条（全量运行 4 万+），默认档位最大 50 看完要翻几百页，给到大档位
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100, 500, 1000, 5000]
// 行首展开列（历次结论对比）的展开状态。展开列本身由表格的 expandable 渲染，
// 这里只持有状态：清空/受控刷新时用得上，且行首那个 +/－ 就是它驱动的。
const expandedRowKeys = ref<string[]>([])
// AI 状态多选（与风险等级同形态）。除五种状态外，「结论变更」也在这里选 ——
// 它是跨状态的标记（换模型重扫改判过），单独放进下拉比另设一个勾选框好找。
const statusFilters = ref<string[]>([])
const STATUS_FILTER_CHANGED = 'verdict_changed'
// 风险等级筛选（多选）。诉求是"优先处理高等级"，通常要 high 与 medium 一起看，
// 单选每次只能看一档、反复切换很别扭。
const riskLevelFilter = ref<string[]>([])
// 只看「结论发生过变化」的候选：换模型重扫后找被推翻的那几条
const domainFilter = ref('')
const scanPointFilter = ref('')
// 引入时间过滤：[from, to]，格式 'YYYY-MM-DD'，由 range-picker 绑定
const introducedRange = ref<string[]>([])
// 「查看批次」跳转带入的候选过滤：结果页直接落到命中的那一条，免去人工再筛。
// 由 URL 的 candidate_id 参数驱动；可关闭，不进入筛选持久化。
const candidateIdFilter = ref('')
// 表头列过滤状态（文件/行号/方法/匹配文本/AI理由/置信度/引入时间/引入人）。
// 条件经 toServerFilters 序列化后随列表请求提交给后端。
const columnFilters = ref<Record<string, ColumnFilterState>>({
  file_path: emptyFilter('text'),
  start_line: emptyFilter('number'),
  matched_text: emptyFilter('text'),
  method_name: emptyFilter('text'),
  ai_rationale: emptyFilter('text'),
  ai_confidence: emptyFilter('number'),
  introduced_at: emptyFilter('date'),
  introduced_author: emptyFilter('text'),
})

// 候选明细排序（「更新时间」「引入时间」可排）。必须走后端全量排序：
// 表格自带的 sortable 只排当前页，翻页后"最近更新"就不是真的最近。
const candidateSort = ref<{ by: string, order: string }>({ by: '', order: '' })
function onCandidateSorterChange(dataIndex: string, direction: string) {
  if (!direction)
    candidateSort.value = { by: '', order: '' }
  else
    candidateSort.value = { by: dataIndex, order: direction === 'ascend' ? 'asc' : 'desc' }
  pageNum.value = 1
  void loadCandidates()
}

// 清除「查看批次」跳转带入的候选过滤（只解开页内过滤并重查；地址栏参数不动，
// 刷新仍回到带参进入的路径，行为一致）
function clearCandidateFilter() {
  candidateIdFilter.value = ''
  pageNum.value = 1
  void loadCandidates()
}

/** 009a：跳到同 run 的另一条候选（同类冲突对端 / 同位置其他规则），复用「仅看候选」过滤 */
function locateCandidate(candidateId: string) {
  candidateIdFilter.value = candidateId
  pageNum.value = 1
  void loadCandidates()
}

async function loadCandidates(silent = false) {
  if (!currentRun.value) {
    candidatePage.value = null
    return
  }
  if (!silent)
    candidateLoading.value = true
  try {
    const params = new URLSearchParams({
      run_id: currentRun.value.run_id,
      page_num: String(pageNum.value),
      page_size: String(pageSize.value),
    })
    // 不再按轮次的 ai_model / ai_mode 过滤：聚合行是"一个 run 一行"，模型/模式为 run 内
    // 非空值并集；agent 模式确认不回写模型（agent 的 mark 接口没有 model 字段），
    // 按并集过滤会把 ai_model 为空的候选整批藏掉（263 → 4 的根因）。
    if (selectedRuleId.value && selectedRuleId.value !== 'all' && !selectedRuleId.value.startsWith('domain:') && !selectedRuleId.value.startsWith('sp:'))
      params.set('rule_version_id', selectedRuleId.value)
    if (scanPointFilter.value)
      params.set('scan_point_id', scanPointFilter.value)
    const statuses = statusFilters.value.filter(value => value !== STATUS_FILTER_CHANGED)
    if (statuses.length > 0)
      params.set('ai_status', statuses.join(','))
    if (statusFilters.value.includes(STATUS_FILTER_CHANGED))
      params.set('verdict_changed', 'true')
    if (domainFilter.value)
      params.set('domain', domainFilter.value)
    if (introducedRange.value?.[0])
      params.set('introduced_from', introducedRange.value[0])
    if (introducedRange.value?.[1])
      params.set('introduced_to', introducedRange.value[1])
    // 风险等级多选拼成逗号分隔（如 high,medium）。候选表用的是 ai_risk_level，
    // 取值除 high/medium/low 外还有大量 info，滤掉 info 是这个筛选最主要的用途。
    if (riskLevelFilter.value.length > 0)
      params.set('ai_risk_level', riskLevelFilter.value.join(','))
    // 表头列过滤交后端（字段白名单=候选表列，未识别字段后端报错）
    const filters = toServerFilters(columnFilters.value)
    if (filters)
      params.set('filters', filters)
    // 排序同样交后端全量排（updated_at / introduced_at）
    if (candidateSort.value.by)
      params.set('sort_by', candidateSort.value.by)
    if (candidateSort.value.order)
      params.set('sort_order', candidateSort.value.order)
    // 「查看批次」跳转的候选过滤：精确到一条
    if (candidateIdFilter.value)
      params.set('candidate_id', candidateIdFilter.value)
    candidatePage.value = await fetchJson<CandidateDetailPage>(`${ApiSecPrescan.candidates}?${params.toString()}`)
  }
  finally {
    if (!silent)
      candidateLoading.value = false
  }
  schedulePollIfNeeded()
}

// ===== AI 确认轮询：当前页存在待确认候选时，每 5 秒静默刷新，直到确认完成（避免表格加载闪烁）=====
const pollTimer = ref<ReturnType<typeof setTimeout> | null>(null)
function pageHasPending(): boolean {
  return candidatePage.value?.list?.some(r => r.ai_status === 'pending') ?? false
}
function schedulePollIfNeeded() {
  if (pollTimer.value) {
    clearTimeout(pollTimer.value)
    pollTimer.value = null
  }
  if (pageHasPending())
    pollTimer.value = setTimeout(() => void loadCandidates(true), 5000)
}

// 缓存安全（keep-alive）：切页签只触发 onDeactivated，轮询必须先停，否则缓存的页在
// 后台继续刷接口；回页签时若本页仍有待确认候选，静默补刷一次（内部会重排轮询），
// 不重置筛选/分页；onUnmounted 保留兜底（关页签时清干净）。
function pausePoll() {
  if (pollTimer.value) {
    clearTimeout(pollTimer.value)
    pollTimer.value = null
  }
}
onDeactivated(pausePoll)
onActivated(() => {
  if (pageHasPending())
    void loadCandidates(true)
})
onUnmounted(pausePoll)

function onFilterChange() {
  pageNum.value = 1
  void loadCandidates()
}

function onPageSizeChange(size: number) {
  pageSize.value = size
  // 必须回到第 1 页：改大条数后原页码往往已超出新的总页数，后端会返回空列表
  pageNum.value = 1
  void loadCandidates()
}

// ===== 查看报告（MdPreview 抽屉）=====
// ===== 代码预览（最新 commit / 检出时 commit）=====
const codeVisible = ref(false)
const codeRow = ref<CandidateDetailRow | null>(null)
function viewCode(row: CandidateDetailRow) {
  codeRow.value = row
  codeVisible.value = true
}

const reportVisible = ref(false)
const reportRow = ref<CandidateDetailRow | null>(null)
function viewReport(row: CandidateDetailRow) {
  reportRow.value = row
  reportVisible.value = true
}

// ===== 候选多选与批量操作 =====
const selectedCandidateIds = ref<string[]>([])
const bulkBusy = ref(false)

/** 选中项里能重扫的（全状态放开，见 canRetry） */
const bulkRetryableIds = computed(() =>
  candidates.value
    .filter(r => selectedCandidateIds.value.includes(r.id) && canRetry(r.ai_status))
    .map(r => r.id),
)

/**
 * 批量重扫选中的候选。
 *
 * 走与单条相同的弹窗（可指定模型），因为「换个模型看结论是否一致」这个诉求
 * 在批量场景下更常见 —— 一次挑十几条有疑问的候选，换模型跑一遍再比。
 *
 * 范围安全由服务端的 dispatch_id 保证：每次派发只标记本次这些候选，
 * AI 自取候选的接口按 dispatch_id 过滤，拿不到同规则下其它 pending 候选。
 * 这里逐条提交是因为 retry-candidate 一次只收一个 candidate_id，
 * 且队列有「同业务同分片只允许一条在飞」的约束，重复提交是安全的。
 */
async function bulkRetryCandidates() {
  openRetryModal(bulkRetryableIds.value)
}

/**
 * 补偿生成缺陷。
 *
 * AI 确认流程收尾失败时，confirmed 候选不会写出 sec_scan_issue ——
 * 这里"确认问题"有计数，缺陷列表里却查不到。这个按钮把缺的补上，
 * 不用整个 run 重扫。选中了就只补这些候选，没选就补整个轮次。
 */
async function compensateIssues() {
  const ids = selectedCandidateIds.value
  const body = ids.length > 0
    ? { candidate_ids: ids }
    : { run_id: currentRun.value?.run_id ?? '' }
  if (!ids.length && !currentRun.value?.run_id) {
    Message.warning('请先选择轮次')
    return
  }
  bulkBusy.value = true
  try {
    const resp = await postAction<{ message?: string; checked?: number; created?: number; remaining?: number; skipped?: number; skipped_details?: string[] }>(ApiSecPrescan.compensateIssues, body)
    if (resp) {
      const fallback = typeof resp.checked === 'number'
        ? `补偿完成：检查 ${resp.checked} 个已确认候选，新增 ${resp.created ?? 0} 条缺陷${resp.remaining ? `，仍有 ${resp.remaining} 个未生成` : ''}${resp.skipped ? `，跳过 ${resp.skipped} 条（已保留）` : ''}`
        : '补偿完成'
      Message.success(resp.message || fallback)
    }
  }
  finally {
    bulkBusy.value = false
  }
}

// 下载 AI 生成的原始 md 报告。
// 内容已随候选列表返回（ai_detail_report），直接本地存盘，不再向后端多要一次。
// 文件名带上文件路径与行号，便于在一堆下载里对上是哪处代码。
function downloadReport() {
  const row = reportRow.value
  if (!row?.ai_detail_report) {
    Message.warning('该候选暂无详细报告')
    return
  }
  const base = (row.file_path ?? 'report').split('/').pop() ?? 'report'
  const line = row.start_line ? `_L${row.start_line}` : ''
  downloadText(row.ai_detail_report, `${base}${line}_AI报告.md`)
}

// ===== 单条重扫（重置为 pending 并重新 AI 确认）=====
/**
 * 允许单条重扫的状态：**全部放开**。
 *
 * 之前排除了 pending（"本来就在排队，重扫没有意义"）。实际不成立：内网经常出现
 * AI 确认任务中途挂掉、候选永久停在 pending 的情况，此时"重新入队"正是要做的事。
 * 后端单条路径本来就不看状态白名单（`reset_candidates_for_retry` 在
 * `candidate_ids` 非空时忽略状态），这里放开只是让前端不再多此一举地挡住。
 *
 * 范围安全由服务端的 `dispatch_id` 保证：本次派发只标记被勾选的候选，
 * AI 自取候选的接口按 dispatch_id 过滤，看不到范围外的候选。
 */
function canRetry(_status: string): boolean {
  return true
}

// ===== 重扫弹窗：选执行 Agent（模型随 Agent 带出）=====
const retryModalVisible = ref(false)
const retryTargetIds = ref<string[]>([])
/**
 * 自主审计专用 Agent（与后端 MODE_AGENT 的默认 Agent 一致）。
 * 平台约定：选它 = 走自主审计协议（agent 自己拉候选、整轮分析）；
 * 选其它 Agent = 走平台编排（平台按候选精确派发）。
 */
const AUTONOMOUS_AGENT_CODES = ['qoder-cli-scan']
const retryAgentCode = ref('')
/** 空串 = 用该 Agent 的默认模型（agent.default_model / auto） */
const retryModel = ref('')
const retryAccountCode = ref('')
const agents = ref<AiAgentOption[]>([])
const agentsLoading = ref(false)
let agentsRequested = false
const retryAccounts = ref<AiCliAccountOption[]>([])
let retryAccountsRequested = false
const retryBusy = ref(false)

const selectedRetryAgent = computed<AiAgentOption | null>(() => agents.value.find(a => a.agent_code === retryAgentCode.value) ?? null)
/** 所选 Agent 是否走自主审计协议（决定重扫范围是整轮还是仅勾选） */
const retryAutonomous = computed(() => AUTONOMOUS_AGENT_CODES.includes(retryAgentCode.value))
const retryAccountOptions = computed(() => {
  const kind = selectedRetryAgent.value?.agent_type?.trim().toLowerCase()
  return retryAccounts.value
    .filter(account => account.status === 'active')
    .filter(account => !kind || account.cli_kind.trim().toLowerCase() === kind)
    .map(account => ({
      value: account.account_code,
      label: `${account.account_name || account.account_code}（${account.account_code} · ${account.cli_kind}）`,
    }))
})
/** 模型候选来自所选 Agent 的模型清单（auto 是"Agent 默认模型"的占位，不单列） */
const retryModelOptions = computed(() => {
  const raw = selectedRetryAgent.value?.supported_models_json
  if (!raw)
    return []
  try {
    return (JSON.parse(raw) as string[])
      .map(item => String(item ?? '').trim())
      .filter(model => model && model !== 'auto')
  }
  catch {
    return []
  }
})
const retryModelPlaceholder = computed(() => {
  const preset = selectedRetryAgent.value?.default_model?.trim()
  return preset && preset !== 'auto' ? `默认（${preset}）` : '默认（Agent 自选 / auto）'
})

/** Agent 列表懒加载一次，并给出默认选择：自主审计专用 Agent 优先 */
async function ensureAgents() {
  if (agentsRequested)
    return
  agentsRequested = true
  agentsLoading.value = true
  try {
    // business 页面用 options：list 受 AI 管理菜单权限约束，扫描用户会 403
    const res = await getAction<AiAgentOption[]>(ApiAiAgent.options)
    agents.value = Array.isArray(res) ? res : []
  }
  finally {
    agentsLoading.value = false
  }
  if (!retryAccountsRequested && retryAccounts.value.length === 0) {
    retryAccountsRequested = true
    try {
      const res = await getAction<AiCliAccountOption[]>(ApiAiAccount.options)
      retryAccounts.value = Array.isArray(res) ? res : []
    }
    catch {
      retryAccounts.value = []
    }
  }
}

watch(retryAgentCode, () => {
  if (retryAccountCode.value && !retryAccountOptions.value.some(option => option.value === retryAccountCode.value))
    retryAccountCode.value = ''
  if (retryModel.value && !retryModelOptions.value.includes(retryModel.value))
    retryModel.value = ''
})

function defaultRetryAgentCode(): string {
  const autonomous = agents.value.find(a => AUTONOMOUS_AGENT_CODES.includes(a.agent_code))
  return autonomous?.agent_code ?? agents.value[0]?.agent_code ?? ''
}

function openRetryModal(ids: string[]) {
  if (ids.length === 0) {
    Message.warning('请先勾选要重扫的候选')
    return
  }
  retryTargetIds.value = [...ids]
  retryAgentCode.value = ''
  retryModel.value = ''
  retryAccountCode.value = ''
  void ensureAgents().then(() => {
    if (!retryAgentCode.value)
      retryAgentCode.value = defaultRetryAgentCode()
  })
  retryModalVisible.value = true
}

/**
 * 提交重扫。
 *
 * - 平台编排（非自主审计 Agent）：逐条按候选定向（派发批次号限定范围），
 *   执行 Agent 与模型由平台指定并落库；
 * - 自主审计（qoder-cli-scan）：Agent 无法按候选定向 —— 先把勾选的候选重置为 pending
 *   （trigger=false），再用 run 级 ai-confirm 触发整轮自主审计（该运行所有待确认候选一起重审）。
 *
 * 指定了模型时不会覆盖旧结论：每次结论都写成 `sec_prescan_candidate_verdict` 明细行，
 * 候选主表只更新"当前采信"的那条，换模型重扫后两个模型可并排对比。
 */
async function submitRetry() {
  const ids = retryTargetIds.value
  const runId = currentRun.value?.run_id ?? ''
  const agentCode = retryAgentCode.value.trim()
  if (!runId || !agentCode) {
    Message.warning('请选择执行 Agent')
    return
  }
  retryBusy.value = true
  try {
    const model = retryModel.value.trim()
    // 两种模式都先"只重置、不触发"：把勾选的候选统一翻成待确认，
    // 再发**一次**确认请求 —— 零碎候选由平台装箱合并（pack_rule_groups：
    // 小组按累计候选数装箱、大组独占），而不是每条候选各派一个任务。
    let reset = 0
    for (const id of ids) {
      if (await postAction<{ message?: string }>(ApiSecPrescan.retryCandidate, { candidate_id: id, trigger: false }))
        reset += 1
    }
    if (retryAutonomous.value) {
      const body: Record<string, unknown> = { run_id: runId, scope: 'all', mode: 'agent', agent_code: agentCode }
      if (model)
        body.model = model
      if (retryAccountCode.value.trim())
        body.account_code = retryAccountCode.value.trim()
      const res = await postAction<{ message?: string }>(ApiSecPrescan.aiConfirm, body)
      if (res)
        Message.success(`已重置 ${reset} 条并触发自主审计（整轮）：${res.message ?? ''}`)
    }
    else {
      const body: Record<string, unknown> = {
        run_id: runId,
        scope: 'all',
        mode: 'batch',
        agent_code: agentCode,
        // 一次请求带上全部勾选候选：平台按规则族装箱合并，小批量只出 1 个 AI 调用
        candidate_ids: ids,
      }
      if (model)
        body.model = model
      if (retryAccountCode.value.trim())
        body.account_code = retryAccountCode.value.trim()
      const res = await postAction<{ message?: string }>(ApiSecPrescan.aiConfirm, body)
      if (res) {
        const modelNote = model ? `（${agentCode} · ${model}）` : `（${agentCode}）`
        Message.success(`已提交 ${reset} 条重扫${modelNote}${res.message ? `：${res.message}` : ''}`)
      }
    }
    retryModalVisible.value = false
    selectedCandidateIds.value = []
    setTimeout(() => void loadCandidates(), 1500)
  }
  finally {
    retryBusy.value = false
  }
}

async function retryCandidate(row: CandidateDetailRow) {
  openRetryModal([row.id])
}

// ===== 操作列「更多」下拉的分发 =====
function onOpsSelect(value: unknown, row: CandidateDetailRow) {
  if (value === 'retry')
    void retryCandidate(row)
  else if (value === 'manual')
    openManualModal(row)
  else if (value === 'issue')
    void viewIssue(row)
  else if (value === 'code')
    viewCode(row)
}

/**
 * 联查该候选写回后的缺陷：有就跳到缺陷页并只筛出这一条，没有就明确提示。
 *
 * 关联口径是「指纹」而不是行号/时间：后端按候选的 finding_key / 文件+方法+匹配文本
 * 复算指纹（与写回同一套），所以结论被推翻、尚未写回、或候选早于写回链路的都查不到。
 */
async function viewIssue(row: CandidateDetailRow) {
  const issue = await fetchJson<ScanIssueRow | null>(`${ApiSecPrescan.candidateIssue}?candidate_id=${encodeURIComponent(row.id)}`)
  // useGet 把空 data 归一成 {}（成功一定拿到真值的不变量），所以按 id 判定有没有
  if (!issue?.id) {
    Message.info('该候选还没有关联缺陷（可能尚未写回，或结论被推翻未提缺陷）')
    return
  }
  Message.success(`已找到关联缺陷：${issue.defect_code || issue.title}`)
  router.push({
    name: 'defects',
    query: {
      // 缺陷页按编号过滤（模糊匹配，编号平台内唯一，实际只会命中这一条）
      ...(issue.defect_code ? { defect_code: issue.defect_code } : {}),
      issue_id: issue.id,
    },
  })
}

// ===== 人工裁定：新增一条 manual 结论并置为采信（不改 AI 那条）=====
const manualVisible = ref(false)
const manualRow = ref<CandidateDetailRow | null>(null)
const manualVerdict = ref<'confirmed' | 'rejected'>('confirmed')
const manualReason = ref('')
const manualBusy = ref(false)

/** 弹窗里展示该候选现有的各轮 AI 结论（不完整轮次没有候选级结论，不列），帮助判断谁对 */
const manualExistingVerdicts = computed(() => judgedRounds(manualRow.value?.verdicts))

function openManualModal(row: CandidateDetailRow) {
  manualRow.value = row
  // 默认给「与当前相反」的裁定：能点进来通常就是想改判
  manualVerdict.value = row.ai_status === 'confirmed' ? 'rejected' : 'confirmed'
  manualReason.value = ''
  manualVisible.value = true
}

async function submitManualVerdict() {
  const row = manualRow.value
  if (!row)
    return
  const reason = manualReason.value.trim()
  if (!reason) {
    Message.warning('请填写裁定理由（会作为这条结论的报告留痕）')
    return
  }
  manualBusy.value = true
  try {
    const res = await postAction<{ message?: string }>(ApiSecPrescan.manualVerdict, {
      candidate_id: row.id,
      verdict: manualVerdict.value,
      reason,
    })
    if (!res)
      return
    Message.success(res.message ?? '人工裁定已生效')
    manualVisible.value = false
    await loadCandidates()
  }
  finally {
    manualBusy.value = false
  }
}

// ===== 批量确认缺陷：大批量人工裁定的快捷入口 =====
// 单条裁定每次都要算规则效果/联动缺陷，几万条会拖死请求；批量走服务端分块落库，
// 缺陷由后台任务生成，这里只负责确认范围与理由。
const bulkManualVisible = ref(false)
const bulkManualScope = ref<'selected' | 'pending'>('selected')
const bulkManualReason = ref('')
const bulkManualBusy = ref(false)
const bulkPendingTotal = ref<number | null>(null)

async function openBulkManualModal() {
  bulkManualScope.value = selectedCandidateIds.value.length > 0 ? 'selected' : 'pending'
  bulkManualReason.value = ''
  bulkPendingTotal.value = null
  bulkManualVisible.value = true
  if (!currentRun.value?.run_id)
    return
  try {
    const params = new URLSearchParams({ run_id: currentRun.value.run_id, ai_status: 'pending', page_num: '1', page_size: '1' })
    const page = await fetchJson<{ total?: number }>(`${ApiSecPrescan.candidates}?${params.toString()}`)
    bulkPendingTotal.value = page?.total ?? null
  }
  catch {
    bulkPendingTotal.value = null
  }
}

async function submitBulkManualConfirm() {
  const run = currentRun.value
  if (!run?.run_id) {
    Message.warning('请先选择轮次')
    return
  }
  const reason = bulkManualReason.value.trim()
  if (!reason) {
    Message.warning('请填写批量裁定理由（会写入每条结论报告）')
    return
  }
  const scope = bulkManualScope.value
  const ids = selectedCandidateIds.value
  if (scope === 'selected' && ids.length === 0) {
    Message.warning('请先勾选候选')
    return
  }
  if (scope === 'pending') {
    const total = bulkPendingTotal.value ?? 0
    if (total <= 0) {
      Message.warning('当前轮次没有待确认候选')
      return
    }
    if (!window.confirm(`将把该轮次全部 ${total} 条待确认候选确认成缺陷，确定继续？`))
      return
  }
  bulkManualBusy.value = true
  try {
    const res = await postAction<{ message?: string, confirmed?: number, skipped?: number }>(ApiSecPrescan.manualConfirmBatch, {
      run_id: run.run_id,
      candidate_ids: scope === 'selected' ? ids : [],
      include_all_pending: scope === 'pending',
      reason,
    })
    if (!res)
      return
    Message.success(res.message ?? `已确认 ${res.confirmed ?? 0} 条候选`)
    bulkManualVisible.value = false
    selectedCandidateIds.value = []
    await loadCandidates()
    void loadRuleStats()
  }
  finally {
    bulkManualBusy.value = false
  }
}

// ===== 多模型结论对比（展开行，见 ./results/CandidateVerdictHistory.vue）=====
/** 查看某轮结论对应的报告正文（复用报告弹窗，只替换正文） */
function viewVerdictReport(row: CandidateDetailRow, v: CandidateVerdictRow) {
  reportRow.value = { ...row, ai_detail_report: v.detail_report ?? null, ai_model: v.ai_model, ai_mode: v.ai_mode, ai_risk_level: v.risk_level }
  reportVisible.value = true
}

// 轮次/模型标签：模型与模式均为空时，是预扫描候选尚未经过 AI 确认的"待AI确认"分组
function roundModelLabel(row: { ai_model?: string | null, ai_mode?: string | null } | null): string {
  if (row?.ai_model?.trim())
    return row.ai_model.trim()
  if (!row?.ai_mode?.trim())
    return '待AI确认'
  return '默认模型'
}

// ===== 标签映射 =====
// AI 状态标签用共享的 aiStatusLabels（./labels，含 009b 的 evidence=证据（已并入））
/** 状态/结论值 → 中文（结论变更提示用） */
function verdictLabel(value: string | null | undefined): string {
  const key = (value ?? '').trim()
  return aiStatusLabels[key]?.label ?? (key || '无')
}

/**
 * 重扫待确认时的「上次结论」：复位只把状态翻成 pending、不清结论字段，
 * 历史结论行也还在，所以这里把上次判的是什么带回列表 —— 重扫卡住时
 * 不至于只剩一个"待确认"看不出上下文。
 */
function pendingLastVerdict(row: CandidateDetailRow): CandidateVerdictRow | null {
  if (row.ai_status !== 'pending')
    return null
  return latestJudgedRound(row.verdicts)
}

function pendingLastVerdictText(row: CandidateDetailRow): string {
  const last = pendingLastVerdict(row)
  return last ? `上次：${verdictLabel(last.verdict)}` : ''
}

function pendingLastVerdictTip(row: CandidateDetailRow): string {
  const last = pendingLastVerdict(row)
  if (!last)
    return ''
  const model = (last.ai_model ?? '').trim() || '未记录模型'
  return `重扫待确认 · 上次结论：${verdictLabel(last.verdict)}（${model}）· ${formatTime(last.created_at)}；裁定/报告仍可查看`
}
const riskLabels: Record<string, { label: string, color: string }> = {
  high: { label: '高', color: 'red' },
  medium: { label: '中', color: 'orange' },
  low: { label: '低', color: 'blue' },
  info: { label: '提示', color: 'gray' },
}

// ===== 轮次展示辅助函数 =====

/**
 * 安全格式化时间字符串，解析失败时回退原值，避免因字段缺失或格式异常抛异常。
 * 支持 ISO8601 及常见 "YYYY-MM-DD HH:mm:ss" 格式。
 */
/**
 * 取 commit sha 的短 8 位，字段缺失时返回占位符。
 */
function shortSha(sha: string | null | undefined): string {
  if (!sha || !sha.trim())
    return '-'
  return sha.trim().slice(0, 8)
}

/**
 * 轮次下拉选项的主要显示文本：模型/模式 · 分支 · 短sha · 时间
 * 字段可能为 null，均需容错处理，不渲染 null/undefined。
 */
function roundOptionLabel(row: CrossRunAggRow): string {
  const model = roundModelLabel(row)
  const mode = aiModeLabels[row.ai_mode ?? '']?.label ?? (row.ai_mode?.trim() ? row.ai_mode : '待确认')
  const branch = row.branch?.trim() ? row.branch.trim() : '-'
  const sha = shortSha(row.commit_sha)
  const time = formatTime(row.commit_time || row.created_at)
  return `${model} · ${mode} · ${branch} · ${sha} · ${time}`
}

/**
 * 轮次 tooltip 展示的完整信息，供悬浮时查看更多细节。
 */
function roundTooltipContent(row: CrossRunAggRow): string {
  const lines: string[] = []
  lines.push(`Commit：${row.commit_sha?.trim() || '-'}`)
  lines.push(`分支：${row.branch?.trim() || '-'}`)
  lines.push(`扫描时间：${formatTime(row.commit_time || row.created_at)}`)
  lines.push(`模型：${roundModelLabel(row)}`)
  lines.push(`模式：${aiModeLabels[row.ai_mode ?? '']?.label ?? (row.ai_mode?.trim() ? row.ai_mode : '待确认')}`)
  lines.push(`候选总数：${row.total}（确认 ${row.confirmed} / 已排除 ${row.rejected} / 待确认 ${row.pending}）`)
  return lines.join('\n')
}

// ===== 表格列 =====
// ===== 列过滤（服务端过滤，条件经 toServerFilters 提交，见 @/hooks/util/useColumnFilter）=====

// 列过滤条件变化 → 回到第 1 页并带上 filters 重新拉取（服务端过滤）
function onColumnFilterChange() {
  pageNum.value = 1
  void loadCandidates()
}

function filterableOf(key: string) {
  return {
    slotName: `filter-${key}`,
    filteredValue: isFilterActive(columnFilters.value[key]) ? ['1'] : [],
    filter: () => true,
    hideButton: true,
  }
}

/**
 * 默认展示哪些列。
 *
 * 原有的列**全部默认显示**，不要动用户已经习惯的视图 —— 之前误把匹配文本、
 * 引入时间、AI理由也隐藏了，等于把信息藏起来，反而更难用。
 *
 * 只有本次新增的两列（方法、引入人）默认隐藏，需要时从「显示列」下拉勾出。
 */
const DEFAULT_VISIBLE_COLUMNS = [
  'file_path',
  'start_line',
  'matched_text',
  'ai_status',
  'ai_risk_level',
  'ai_confidence',
  'updated_at',
  'introduced_at',
  'ai_rationale',
  'ops',
]
const visibleColumnKeys = ref<string[]>([...DEFAULT_VISIBLE_COLUMNS])

/** 全部候选列（含默认隐藏的），供「显示列」下拉与实际渲染共用 */
const allCandidateColumns = computed(() => [
  // 文件 / 行号列同时是代码预览入口（命中行就是定位点），整块可点比再加一列按钮省地方
  { key: 'file_path', title: '文件', dataIndex: 'file_path', slotName: 'filePath', width: 260, ellipsis: true, tooltip: true, resizable: true, filterable: filterableOf('file_path') },
  { key: 'start_line', title: '行号', dataIndex: 'start_line', slotName: 'lineNo', width: 80, resizable: true, filterable: filterableOf('start_line') },
  { key: 'method_name', title: '方法', dataIndex: 'method_name', width: 160, ellipsis: true, tooltip: true, resizable: true, filterable: filterableOf('method_name') },
  { key: 'matched_text', title: '匹配文本', dataIndex: 'matched_text', width: 180, ellipsis: true, tooltip: true, resizable: true, filterable: filterableOf('matched_text') },
  { key: 'ai_status', title: 'AI状态', dataIndex: 'ai_status', slotName: 'aiStatus', width: 90, resizable: true },
  { key: 'ai_risk_level', title: '风险', dataIndex: 'ai_risk_level', slotName: 'riskLevel', width: 75, resizable: true },
  { key: 'ai_confidence', title: '置信度', dataIndex: 'ai_confidence', slotName: 'confidence', width: 85, resizable: true, filterable: filterableOf('ai_confidence') },
  // 更新时间 = 当前展示（采信）结论的写入时间；排序必须走后端全量排 ——
  // 表格自带的 sortable 只排当前页，翻页后"最近更新"就不是真的最近（与 perf 台账页同一做法）。
  { key: 'updated_at', title: '更新时间', dataIndex: 'updated_at', slotName: 'updatedAt', width: 170, ellipsis: true, tooltip: true, resizable: true, sortable: { sortDirections: ['descend', 'ascend'] as ('ascend' | 'descend')[] } },
  // 时间列给足宽度：'YYYY-MM-DD HH:MM:SS' 是 19 字符，宽度不够会折行把整行撑高
  { key: 'introduced_at', title: '引入时间', dataIndex: 'introduced_at', slotName: 'introducedAt', width: 170, ellipsis: true, tooltip: true, resizable: true, filterable: filterableOf('introduced_at'), sortable: { sortDirections: ['descend', 'ascend'] as ('ascend' | 'descend')[] } },
  { key: 'introduced_author', title: '引入人', dataIndex: 'introduced_author', width: 110, ellipsis: true, tooltip: true, resizable: true, filterable: filterableOf('introduced_author') },
  { key: 'ai_rationale', title: 'AI理由', dataIndex: 'ai_rationale', width: 220, ellipsis: true, tooltip: true, resizable: true, filterable: filterableOf('ai_rationale') },
  { key: 'ops', title: '操作', slotName: 'ops', width: 120, fixed: 'right' as const },
])

/** 「显示列」下拉的选项 */
const columnOptions = computed(() =>
  allCandidateColumns.value.map(c => ({ value: c.key, label: c.title })),
)

const candidateColumns = computed(() =>
  allCandidateColumns.value.filter(c => visibleColumnKeys.value.includes(c.key)),
)

// 表头列过滤（文件/行号/方法/匹配文本/AI理由/置信度/引入时间/引入人）走
// 后端 filters 参数：服务端分页下前端筛只筛当前页，用户搜一个在第 3 页的
// 记录会搜不到 —— 比没有筛选更糟。序列化见 toServerFilters。
const candidates = computed(() => candidatePage.value?.list ?? [])
/** 009a run 级同类结论冲突数（旧后端不返回时为 null，不展示） */
const runVerdictConflicts = computed(() => candidatePage.value?.run_verdict_conflicts ?? null)

/**
 * 表格滚动配置。数据少时不设 y —— 固定高度会让空白区留在滚动容器内，
 * 横向滚动条被推到底部压住最后几行数据。行数少就让表格自然收缩。
 */
// 表格高度实测顶边反推，替代写死的表体高度偏移。ref 挂在表格外层原生 div 上
// （不能挂 a-table 组件），useAutoHeight 的 height 是数字，正好给 :scroll.y。
// 布局行实测定高：左右两栏由它派生高度
const layoutRow = ref<HTMLElement>()
const { height: layoutRowH, measure: measureLayoutRow } = useAutoHeight(layoutRow)

const candidateTableWrap = ref<HTMLElement>()
// fillParent：容器在定高 flex 列里、高度已确定；从视口反推会差一截，
// 表格溢出后分页条被顶出视口。
const { height: candidateTableH, measure: measureCandidateTable } = useAutoHeight(candidateTableWrap, { fillParent: true })
const candidateScroll = computed(() => {
  const base = { x: 1500 }
  return candidates.value.length > 12
    ? { ...base, y: candidateTableH.value }
    : base
})

// ===== 结果区 tab：候选明细 / 覆盖自证 =====
/** 覆盖自证是只读报告（W-C），不轮询：组件在 run 切换时拉一次，手动「刷新」重拉 */
const activeTab = ref<'candidates' | 'coverage'>('candidates')

/**
 * 切回候选明细时补一次高度实测。
 *
 * tab 隐藏期间元素 rect 顶边为 0，useAutoHeight 会跳过测量（否则会把整屏高度
 * 当成可用空间）；若窗口尺寸在隐藏期间变化过，不补测就会一直用旧高度。
 */
function onResultTabChange(key: string | number) {
  if (key !== 'candidates')
    return
  nextTick(() => {
    measureLayoutRow()
    measureCandidateTable()
  })
}

/**
 * 结果区 DOM 是 `v-if="currentRun"` 才挂载的：首屏直接带 run_id 进页面时，
 * 组件 onMounted 那次测量布局行还不存在（ref 为空，measure 直接返回），
 * 行高因此退化成内容驱动 —— 左树一长就把整行撑到几千像素，右侧表格的分页条
 * 被顶出视口，用户只能看到一页 20 条、以为没有分页。
 * 轮次确定后补测一次，把行高锚回视口。
 */
watch(
  () => currentRun.value?.run_id ?? '',
  async (runId) => {
    if (!runId)
      return
    await nextTick()
    requestAnimationFrame(() => {
      measureLayoutRow()
      measureCandidateTable()
    })
  },
)

/**
 * 分页条要等候选数据回来才渲染，而 `scroll.y` 需要扣掉分页条与表头的高度。
 * 数据到达后再测一次，避免表体多占一个分页条的高度、把翻页按钮压到卡片外。
 * 分页条高度固定、不随表体变化，不会形成测量自激。
 */
watch(
  () => candidatePage.value?.total ?? 0,
  async (total) => {
    if (!total)
      return
    await nextTick()
    requestAnimationFrame(() => measureCandidateTable())
  },
)

// ===== 初始化：从路由读取 repository_id / run_id / ai_model / ai_mode / scan_point_id =====
/**
 * 根据路由参数初始化页面。
 * 注意：从扫描看板跳转时仅携带 run_id（不带 ai_model/ai_mode），
 * 因此需先加载轮次列表，再按 run_id 解析出真实的 ai_model/ai_mode，
 * 否则轮次选择器匹配不上、且后端按空模型过滤会查不到数据。
 */
async function initFromRoute(q: Record<string, unknown>) {
  const repoId = (q.repository_id as string) || ''
  const runId = (q.run_id as string) || ''
  const aiModel = (q.ai_model as string) ?? ''
  const aiMode = (q.ai_mode as string) ?? ''
  const scanPointId = (q.scan_point_id as string) ?? ''
  // 「查看批次」可带候选 id 进来：本次初始化只显示那一条；不带则清掉旧过滤
  candidateIdFilter.value = (q.candidate_id as string) ?? ''
  if (scanPointId)
    pendingScanPointId.value = scanPointId
  if (repoId)
    selectedRepoId.value = repoId
  if (runId) {
    // 先加载轮次列表（不自动选最新），再按 run_id（+可选模型/模式）精确匹配轮次
    await loadCrossRows(false)
    const match = crossRows.value.find(r => r.run_id === runId
      && (!aiModel || (r.ai_model ?? '') === aiModel)
      && (!aiMode || (r.ai_mode ?? '') === aiMode))
    if (match) {
      // 命中轮次：onRoundChange 会设置正确的 currentRun 并加载左树+候选
      onRoundChange(roundKey(match))
    }
    else {
      // 未命中（数据可能尚未聚合）：回退用路由原始参数
      currentRun.value = { run_id: runId, ai_model: aiModel, ai_mode: aiMode }
      selectedRoundKey.value = `${runId}||${aiModel}||${aiMode}`
      void loadRuleStats()
      void loadCandidates()
    }
  }
  else {
    // 无查询条件：加载全部数据，自动选中最新轮次
    void loadCrossRows(true)
  }
}

/**
 * 路由 query 内容是否真正发生了变化（排除对象引用变化导致的误触发）。
 * 只比对对本页有意义的字段：run_id / repository_id / ai_model / ai_mode / scan_point_id
 * / candidate_id（带候选跳转时要重放过滤）。
 */
function routeQueryChanged(
  oldQ: Record<string, unknown>,
  newQ: Record<string, unknown>,
): boolean {
  const keys = ['run_id', 'repository_id', 'ai_model', 'ai_mode', 'scan_point_id', 'candidate_id'] as const
  return keys.some(k => (oldQ[k] ?? '') !== (newQ[k] ?? ''))
}

// 筛选条件持久化：页内往返时恢复，带参数跳转进入时不恢复。
// 判定依据是 URL 上有没有 run_id/repository_id —— 有就说明是从别处点进来看
// 特定对象的，套用上次筛选会看不到预期数据。
// storageKey 带 -v2：列显隐也要记住（用户手动勾过就该保持），但一旦存进
// sessionStorage，之后改 DEFAULT_VISIBLE_COLUMNS 就被旧快照盖住、看不到新默认值。
// 加版本号后，调整默认列时把版本号 +1 即可让旧快照自然失效，不用让用户清缓存。
useFilterPersistence('static-scan-results-v2', {
  statusFilters,
  domainFilter,
  riskLevelFilter,
  scanPointFilter,
  introducedRange,
  visibleColumnKeys,
  columnFilters,
}, {
  skipRestore: () => Boolean(route.query.run_id || route.query.repository_id),
})

onMounted(() => {
  void initFromRoute(route.query as Record<string, unknown>)
})

// 路由变化时重新初始化（同页面跳转），但只在参数内容真正变化时触发，
// 避免其他 query 参数变动（如 tab 切换）或组件内部更新 URL 触发多余的重置。
watch(() => route.query, (newQ, oldQ) => {
  const n = newQ as Record<string, unknown>
  const o = oldQ as Record<string, unknown>
  if (!n.run_id && !n.repository_id)
    return
  if (!routeQueryChanged(o, n))
    return
  void initFromRoute(n)
})
</script>

<template>
  <div class="static-scan-results">
    <!-- 顶部：应用 + 轮次选择 -->
    <a-card :bordered="false" class="m-b-12px">
      <a-space wrap>
        <!-- 每个「标签 + 控件」包在 .filter-field 里：换行时整组一起换，
             否则标签会孤零零留在上一行尾部、控件掉到下一行 -->
        <span class="filter-field">
          <span class="selector-label">项目组</span>
          <a-select
            v-model="selectedPgId"
            allow-search
            allow-clear
            placeholder="全部项目组"
            style="width: 200px"
            @change="onPgChange"
          >
            <a-option v-for="pg in pgOptions" :key="pg.value" :value="pg.value">
              {{ pg.label }}
            </a-option>
          </a-select>
        </span>
        <span class="filter-field">
          <span class="selector-label">应用</span>
          <a-select
            v-model="selectedRepoId"
            allow-search
            allow-clear
            placeholder="选择已扫描的应用"
            style="width: 320px"
            @change="onAppChange"
          >
            <a-option v-for="repo in filteredRepositories" :key="repo.repository_id" :value="repo.repository_id">
              {{ repo.module_name }}（{{ repo.repository_name }}）
            </a-option>
          </a-select>
        </span>
        <span class="filter-field">
          <span class="selector-label">轮次</span>
          <!-- 轮次下拉：选项携带 commit sha / 分支 / 时间，悬浮展示完整 tooltip -->
          <a-select
            v-model="selectedRoundKey"
            placeholder="选择「模型 × 模式」轮次"
            style="width: 420px"
            :loading="crossLoading"
            @change="onRoundChange"
          >
            <a-option
              v-for="row in crossRows"
              :key="roundKey(row)"
              :value="roundKey(row)"
            >
              <a-tooltip
                :content="roundTooltipContent(row)"
                position="right"
                mini
              >
                <span class="round-option-text">{{ roundOptionLabel(row) }}</span>
              </a-tooltip>
            </a-option>
          </a-select>
        </span>
        <span class="filter-field">
          <span class="selector-label">领域</span>
          <a-select v-model="domainFilter" allow-clear placeholder="全部领域" style="width: 130px" @change="onFilterChange">
            <a-option value="security">
              安全
            </a-option>
            <a-option value="performance">
              性能
            </a-option>
          </a-select>
        </span>
        <span class="filter-field">
          <span class="selector-label">AI状态</span>
          <a-select
            v-model="statusFilters"
            multiple
            allow-clear
            :max-tag-count="2"
            placeholder="全部状态"
            style="width: 200px"
            @change="onFilterChange"
          >
            <a-option value="confirmed">
              确认问题
            </a-option>
            <a-option value="rejected">
              已排除
            </a-option>
            <a-option value="review_needed">
              需人工
            </a-option>
            <a-option value="error">
              错误
            </a-option>
            <a-option value="pending">
              待确认
            </a-option>
            <a-option value="evidence">
              证据（已并入）
            </a-option>
            <!-- 伪状态：已确认但尚未生成缺陷（本 run 没有检出链接），后端按 missing_writeback 特判 -->
            <a-option value="missing_writeback">
              未生成缺陷
            </a-option>
            <a-option :value="STATUS_FILTER_CHANGED">
              结论变更
            </a-option>
          </a-select>
        </span>
        <span class="filter-field">
          <span class="selector-label">风险等级</span>
          <!-- 风险等级多选：诉求是"优先处理高等级"，通常要 high 与 medium 一起看。
               info 档在候选里占绝大多数，滤掉它是本筛选最主要的用途 -->
          <a-select
            v-model="riskLevelFilter"
            multiple
            allow-clear
            :max-tag-count="2"
            placeholder="全部等级"
            style="width: 190px"
            @change="onFilterChange"
          >
            <a-option value="high">
              高
            </a-option>
            <a-option value="medium">
              中
            </a-option>
            <a-option value="low">
              低
            </a-option>
            <a-option value="info">
              提示
            </a-option>
          </a-select>
        </span>
        <span class="filter-field">
          <span class="selector-label">引入时间</span>
          <a-range-picker
            v-model="introducedRange"
            style="width: 260px"
            value-format="YYYY-MM-DD"
            @change="onFilterChange"
          />
        </span>
        <a-button type="primary" @click="onSearch">
          查询
        </a-button>
      </a-space>
    </a-card>

    <a-alert v-if="!currentRun && !crossLoading" type="info" show-icon class="m-b-12px">
      暂无数据，请选择应用与轮次（可从「扫描运行」页点击「查看明细」直达），或点击「查询」加载全部数据。
    </a-alert>

    <!-- 结果区 tab：候选明细（左树右表）/ 覆盖自证（W-C run 级只读自证报告） -->
    <a-tabs
      v-if="currentRun"
      v-model:active-key="activeTab"
      lazy-load
      class="result-tabs"
      @change="onResultTabChange"
    >
      <a-tab-pane key="candidates" title="候选明细">
        <!-- 左树右表（可拖拽分栏） -->
        <!--
            布局行必须有**确定高度**：原来只写 `flex: 1`，但父级不是 flex 容器，
            `flex: 1` 无效，整行高度由内容决定 —— 左树越展开页面越长，
            右表又各自从视口反推，两边加起来超出视口。
          -->
        <div ref="layoutRow" class="split-layout" :class="{ dragging: isDragging }" :style="{ height: `${layoutRowH}px` }">
          <!-- 左树：规则统计 -->
          <div class="split-left" :style="{ width: `${leftPanelWidth}px` }">
            <a-card :bordered="false" size="small" class="split-card scroll-body">
              <template #title>
                规则分布
                <small class="card-sub">确认/待确认/已排除/总数</small>
              </template>
              <a-spin :loading="ruleStatsLoading" style="width: 100%">
                <a-tree
                  v-if="ruleTree.length"
                  v-model:expanded-keys="expandedKeys"
                  :data="ruleTree"
                  :selected-keys="[selectedRuleId]"
                  @select="onTreeSelect"
                >
                  <template #title="node">
                    <div class="rule-node">
                      <span class="rule-name" :title="node.title">{{ node.title }}</span>
                      <span v-if="node.rule" class="rule-stats">
                        <span class="s-confirmed">{{ node.rule.confirmed }}</span>/<span class="s-pending">{{ node.rule.pending + node.rule.error + node.rule.review_needed }}</span>/<span class="s-rejected">{{ node.rule.rejected }}</span>/<span class="s-total">{{ node.rule.total }}</span>
                      </span>
                      <span v-else-if="node.stats" class="rule-stats">
                        <span class="s-confirmed">{{ node.stats.confirmed }}</span>/<span class="s-pending">{{ node.stats.pending }}</span>/<span class="s-rejected">{{ node.stats.rejected }}</span>/<span class="s-total">{{ node.stats.total }}</span>
                      </span>
                    </div>
                  </template>
                </a-tree>
                <a-empty v-else description="该轮次暂无候选" />
              </a-spin>
            </a-card>
          </div>

          <!-- 拖拽手柄 -->
          <div class="split-handle" @mousedown="onDragStart" />

          <!-- 右表：候选明细 -->
          <div class="split-right">
            <a-card :bordered="false" class="split-card fill-body">
              <template #title>
                候选明细
                <small class="card-sub">
                  {{ roundModelLabel(currentRun) }} · {{ aiModeLabels[currentRun.ai_mode]?.label ?? (currentRun.ai_mode?.trim() ? currentRun.ai_mode : '待确认') }}
                </small>
                <!-- 009a：run 级同类结论冲突数（与本页筛选无关；结论行全部保留，由人工对照裁定） -->
                <a-tooltip v-if="runVerdictConflicts !== null" content="本 run 带「同类结论冲突」标记的候选数：同文件同位置、同问题类别的候选结论对立" mini>
                  <a-tag :color="runVerdictConflicts > 0 ? 'magenta' : 'gray'" size="small" class="verdict-changed-tag">
                    同类结论冲突 {{ runVerdictConflicts }}
                  </a-tag>
                </a-tooltip>
              </template>
              <template #extra>
                <a-space :size="8">
                  <!-- 批量确认缺陷：几万条待确认候选一次裁定，结论同步落库、缺陷后台生成 -->
                  <a-tooltip content="把选中候选（或整轮全部待确认）确认为缺陷；已有结论的不会被覆盖" mini>
                    <a-button type="primary" status="danger" size="small" :loading="bulkManualBusy" @click="openBulkManualModal">
                      批量确认缺陷
                    </a-button>
                  </a-tooltip>
                  <a-button
                    type="primary"
                    size="small"
                    :disabled="selectedCandidateIds.length === 0"
                    :loading="bulkBusy"
                    @click="bulkRetryCandidates"
                  >
                    重扫选中({{ bulkRetryableIds.length }})
                  </a-button>
                  <!-- 补偿生成缺陷：AI 确认收尾失败时 confirmed 候选不会写出缺陷，
                   这里"确认问题"有数、缺陷列表却查不到。选中就只补这些，没选补整轮次 -->
                  <a-tooltip content="已确认的候选若没生成缺陷记录，用这个补齐（不选则补整个轮次）" mini>
                    <a-button type="outline" size="small" :loading="bulkBusy" @click="compensateIssues">
                      补偿生成缺陷
                    </a-button>
                  </a-tooltip>
                  <!-- 一键补偿引入时间：候选缺 introduced_at 时按 git blame 批量回填 -->
                  <a-tooltip content="按 git blame 批量回填候选的引入时间/引入人（缺数据的候选）" mini>
                    <a-button type="outline" size="small" :loading="compensating" :disabled="!currentRun" @click="compensateBlame">
                      一键补偿引入时间
                    </a-button>
                  </a-tooltip>
                  <!-- 「查看批次」跳转带入的候选过滤：只显示命中的那一条，可一键清除 -->
                  <a-tag v-if="candidateIdFilter" closable color="arcoblue" @close="clearCandidateFilter">
                    仅看候选 {{ candidateIdFilter.slice(0, 8) }}
                  </a-tag>
                  <!-- 显示列：原有列默认全显示，新增的「方法」「引入人」默认隐藏，按需勾出 -->
                  <a-select
                    v-model="visibleColumnKeys"
                    multiple
                    :max-tag-count="1"
                    placeholder="显示列"
                    style="width: 180px"
                    :options="columnOptions"
                  />
                </a-space>
              </template>
              <div ref="candidateTableWrap" class="table-fill">
                <a-table
                  v-model:selected-keys="selectedCandidateIds"
                  v-model:expanded-keys="expandedRowKeys"
                  :loading="candidateLoading"
                  :data="candidates"
                  :columns="candidateColumns"
                  column-resizable
                  :pagination="{
                    current: pageNum,
                    pageSize,
                    total: candidatePage?.total ?? 0,
                    showTotal: true,
                    showPageSize: true,
                    pageSizeOptions: PAGE_SIZE_OPTIONS,
                  }"
                  :row-selection="{ type: 'checkbox', showCheckedAll: true }"
                  :expandable="{ title: '' }"
                  row-key="id"
                  size="small"
                  :scroll="candidateScroll"
                  @page-change="(p: number) => { pageNum = p; loadCandidates() }"
                  @page-size-change="onPageSizeChange"
                  @sorter-change="onCandidateSorterChange"
                >
                  <template #filter-file_path>
                    <ColumnFilterPanel v-model="columnFilters.file_path" @change="onColumnFilterChange" />
                  </template>
                  <template #filter-start_line>
                    <ColumnFilterPanel v-model="columnFilters.start_line" @change="onColumnFilterChange" />
                  </template>
                  <template #filter-matched_text>
                    <ColumnFilterPanel v-model="columnFilters.matched_text" @change="onColumnFilterChange" />
                  </template>
                  <template #filter-method_name>
                    <ColumnFilterPanel v-model="columnFilters.method_name" @change="onColumnFilterChange" />
                  </template>
                  <template #filter-ai_rationale>
                    <ColumnFilterPanel v-model="columnFilters.ai_rationale" @change="onColumnFilterChange" />
                  </template>
                  <template #filter-ai_confidence>
                    <ColumnFilterPanel v-model="columnFilters.ai_confidence" @change="onColumnFilterChange" />
                  </template>
                  <template #filter-introduced_at>
                    <ColumnFilterPanel v-model="columnFilters.introduced_at" @change="onColumnFilterChange" />
                  </template>
                  <template #filter-introduced_author>
                    <ColumnFilterPanel v-model="columnFilters.introduced_author" @change="onColumnFilterChange" />
                  </template>
                  <template #aiStatus="{ record }">
                    <a-tag :color="aiStatusLabels[record.ai_status]?.color ?? 'gray'" size="small">
                      {{ aiStatusLabels[record.ai_status]?.label ?? record.ai_status }}
                    </a-tag>
                    <!-- 重扫待确认：把「上次结论」带回列表（复位不再抹结论字段） -->
                    <a-tooltip v-if="pendingLastVerdictText(record)" :content="pendingLastVerdictTip(record)" mini>
                      <a-tag color="arcoblue" size="small" class="verdict-changed-tag">
                        {{ pendingLastVerdictText(record) }}
                      </a-tag>
                    </a-tooltip>
                    <!-- 结论被推翻（换模型重扫改判）：悬停给出「上次 vs 本次」，
                   点它直接展开该行的历次结论对比 -->
                    <a-tooltip v-if="record.verdict_changed" mini>
                      <template #content>
                        结论变更：{{ verdictLabel(record.previous_verdict) }}（{{ record.previous_ai_model || '未记录模型' }}）
                        → {{ verdictLabel(record.ai_status) }}（{{ record.ai_model || '未记录模型' }}）
                      </template>
                      <a-tag color="orangered" size="small" class="verdict-changed-tag">
                        结论变更
                      </a-tag>
                    </a-tooltip>
                    <VerdictConflictTag v-if="record.verdict_conflict" :conflict="record.verdict_conflict" @locate="locateCandidate" />
                  </template>
                  <template #riskLevel="{ record }">
                    <a-tag v-if="record.ai_risk_level" :color="riskLabels[record.ai_risk_level]?.color ?? 'gray'" size="small">
                      {{ riskLabels[record.ai_risk_level]?.label ?? record.ai_risk_level }}
                    </a-tag>
                    <span v-else class="text-muted">-</span>
                  </template>
                  <template #filePath="{ record }">
                    <a-tooltip content="查看代码（默认最新提交，可切到检出时）" mini>
                      <span class="code-link" @click.stop="viewCode(record)">{{ record.file_path }}</span>
                    </a-tooltip>
                  </template>
                  <template #lineNo="{ record }">
                    <a-tooltip content="查看代码（默认最新提交，可切到检出时）" mini>
                      <span class="code-link code-link-accent" @click.stop="viewCode(record)">{{ record.start_line ?? '-' }}</span>
                    </a-tooltip>
                  </template>
                  <template #confidence="{ record }">
                    {{ record.ai_confidence != null ? Number(record.ai_confidence).toFixed(2) : '-' }}
                  </template>
                  <template #updatedAt="{ record }">
                    <!-- 更新时间 = 当前展示（采信）结论的写入时间；还没结论时显示 - -->
                    <span>{{ formatTime(record.updated_at) }}</span>
                  </template>
                  <template #introducedAt="{ record }">
                    <!-- 引入时间列：为空时显示 -，悬浮展示完整 commit / 作者 / 时间 -->
                    <a-tooltip
                      :content="record.introduced_commit || record.introduced_author || record.introduced_at
                        ? `Commit：${record.introduced_commit || '-'}\n引入者：${record.introduced_author || '-'}\n时间：${formatTime(record.introduced_at)}`
                        : '非 git 仓库或该行未被版本控制，无法定位引入时间'"
                      position="top"
                      mini
                    >
                      <span>{{ formatTime(record.introduced_at) }}</span>
                    </a-tooltip>
                  </template>
                  <template #ops="{ record }">
                    <a-space :size="4">
                      <a-button
                        type="text"
                        size="small"
                        @click="viewReport(record)"
                      >
                        报告
                      </a-button>
                      <!-- 其余动作收进「更多」：与缺陷列表同一形态，操作列不再随按钮增删变宽 -->
                      <a-dropdown trigger="click" @select="(value: unknown) => onOpsSelect(value, record)">
                        <a-button type="text" size="small">
                          更多
                          <template #icon>
                            <icon-down />
                          </template>
                        </a-button>
                        <template #content>
                          <a-doption value="retry">
                            重扫
                          </a-doption>
                          <a-doption value="manual">
                            人工裁定
                          </a-doption>
                          <a-doption value="issue">
                            联查缺陷
                          </a-doption>
                          <a-doption value="code">
                            查看代码
                          </a-doption>
                        </template>
                      </a-dropdown>
                    </a-space>
                  </template>
                  <!-- 展开行：同一候选的多次结论（换模型复核后可直接对比判定差异） -->
                  <template #expand-row="{ record }">
                    <div class="verdict-panel">
                      <!-- 009a/009b：同类结论冲突 / 同位置其他规则结论 / 并入的证据（结论行全部保留展示） -->
                      <CandidateConsistencyPanel :row="record" @locate="locateCandidate" />
                      <CandidateVerdictHistory :verdicts="record.verdicts" @view-report="(v: CandidateVerdictRow) => viewVerdictReport(record, v)" />
                    </div>
                  </template>
                </a-table>
              </div>
            </a-card>
          </div>
        </div>
      </a-tab-pane>

      <!-- 覆盖自证：只读报告，run 切换时由组件内部重拉；无报告（404）渲染空态 -->
      <a-tab-pane key="coverage" title="覆盖自证">
        <CoverageReportTab :run-id="currentRun.run_id" />
      </a-tab-pane>
    </a-tabs>

    <!-- 重扫弹窗：确认执行方式（平台编排 / 自主审计）+ Agent + 模型 -->
    <a-modal
      v-model:visible="retryModalVisible"
      title="重扫候选"
      :ok-loading="retryBusy"
      @ok="submitRetry"
      @cancel="retryModalVisible = false"
    >
      <a-alert v-if="!retryAutonomous" type="info" class="m-b-12px">
        本次将重扫 <b>{{ retryTargetIds.length }}</b> 条候选。范围严格限定在勾选的这些候选上：
        平台给这批候选打一个派发批次号，AI 只能通过该批次号取候选，取不到同规则下的其它候选。
      </a-alert>
      <a-alert v-else type="warning" class="m-b-12px">
        自主审计<strong>无法按候选定向</strong>：勾选的 <b>{{ retryTargetIds.length }}</b> 条会先被重置为待确认，
        随后平台触发该运行的<strong>整轮自主审计</strong> —— 该运行所有待确认候选都会被重新审计。
      </a-alert>
      <a-form :model="{}" layout="vertical">
        <a-form-item label="执行 Agent">
          <a-select v-model="retryAgentCode" placeholder="选择执行 Agent" :loading="agentsLoading">
            <a-option v-for="a in agents" :key="a.agent_code" :value="a.agent_code">
              {{ a.agent_name }}（{{ a.agent_code }}）
            </a-option>
          </a-select>
          <template #extra>
            {{ retryAutonomous
              ? '该 Agent 为自主审计专用：在代码库里自行分析，范围是该运行的整轮待确认候选。'
              : '该 Agent 走平台编排：平台按候选精确派发，只重扫勾选的候选。' }}
          </template>
        </a-form-item>
        <a-form-item label="CLI 账号">
          <a-select v-model="retryAccountCode" placeholder="留空：按 run 账号 / 规则 / 默认解析" allow-clear allow-search>
            <a-option v-for="acc in retryAccountOptions" :key="acc.value" :value="acc.value">
              {{ acc.label }}
            </a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="使用模型">
          <a-select v-model="retryModel" :placeholder="retryModelPlaceholder" allow-clear>
            <a-option v-for="m in retryModelOptions" :key="m" :value="m">
              {{ m }}
            </a-option>
          </a-select>
          <template #extra>
            模型清单来自所选 Agent；留空用该 Agent 的默认模型。模型由平台在派发时指定并留痕
            （横评按「模型 × 模式」分组）。<b>旧结论不会被覆盖</b> —— 每次结论单独存一行，展开候选行即可并排对比。
          </template>
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 人工裁定弹窗：新增一条 manual 结论并置为采信，AI 各模型结论保留可对比 -->
    <a-modal
      v-model:visible="manualVisible"
      title="人工裁定"
      :ok-loading="manualBusy"
      ok-text="提交裁定"
      @ok="submitManualVerdict"
      @cancel="manualVisible = false"
    >
      <a-alert type="info" class="m-b-12px">
        裁定会<strong>新增一条「人工裁定」结论</strong>并置为采信；AI 各模型的结论原样保留，
        展开候选行可并排对比。裁定理由必填，将作为这条结论的报告正文留痕（含被推翻的那条 AI 结论）。
      </a-alert>
      <a-form :model="{}" layout="vertical">
        <a-form-item label="候选">
          <span>{{ (manualRow?.file_path ?? '').split('/').slice(-1)[0] }}:{{ manualRow?.start_line ?? '-' }}</span>
        </a-form-item>
        <a-form-item label="现有 AI 结论（帮助判断）">
          <a-empty v-if="!manualExistingVerdicts.length" description="该候选还没有 AI 结论" />
          <div v-else class="manual-verdict-list">
            <div v-for="v in manualExistingVerdicts" :key="v.id" class="manual-verdict-item">
              <a-tag :color="v.adopted ? 'red' : 'gray'" size="small">
                {{ v.adopted ? '采信' : '历史' }}
              </a-tag>
              {{ v.ai_model || '未记录模型' }} · {{ aiModeLabels[v.ai_mode ?? '']?.label ?? v.ai_mode ?? '-' }} · {{ verdictLabel(v.verdict) }}
              <span v-if="v.rationale" class="text-muted">— {{ v.rationale }}</span>
            </div>
          </div>
        </a-form-item>
        <a-form-item label="裁定结论" required>
          <a-radio-group v-model="manualVerdict" type="button">
            <a-radio value="confirmed">
              确认问题
            </a-radio>
            <a-radio value="rejected">
              已排除
            </a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item label="裁定理由" required>
          <a-textarea
            v-model="manualReason"
            :auto-size="{ minRows: 3, maxRows: 8 }"
            placeholder="为什么这么判？依据或否定的是哪条线索 / 证据（可达性、净化、上下文）——会写入报告留痕"
          />
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 批量确认缺陷：大批量人工裁定（结论同步落库，缺陷后台生成） -->
    <a-modal
      v-model:visible="bulkManualVisible"
      title="批量确认缺陷"
      :ok-loading="bulkManualBusy"
      ok-text="确认"
      @ok="submitBulkManualConfirm"
      @cancel="bulkManualVisible = false"
    >
      <a-alert type="warning" class="m-b-12px">
        会把选中的候选（或整轮全部待确认候选）直接<strong>确认为缺陷</strong>，并为每条新增一条「人工裁定」结论；
        已有 confirmed / rejected 的候选不会被覆盖。缺陷在后台生成，稍后到缺陷列表查看。
      </a-alert>
      <a-form :model="{}" layout="vertical">
        <a-form-item label="处理范围" required>
          <a-radio-group v-model="bulkManualScope" type="button">
            <a-radio value="selected">
              选中的 {{ selectedCandidateIds.length }} 条
            </a-radio>
            <a-radio value="pending">
              全部待确认{{ bulkPendingTotal !== null ? `（${bulkPendingTotal} 条）` : '' }}
            </a-radio>
          </a-radio-group>
        </a-form-item>
        <a-form-item label="裁定理由" required>
          <a-textarea
            v-model="bulkManualReason"
            :auto-size="{ minRows: 3, maxRows: 8 }"
            placeholder="写入每条结论的报告留痕，例如：客户已确认这批为真实缺陷，统一提单给开发处理"
          />
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 查看报告弹窗（富文本渲染 Markdown，宽幅+可滚动，避免抽屉显示不全） -->
    <a-modal
      :visible="reportVisible"
      width="85%"
      :title="`AI 详细报告 · ${reportRow?.file_path ?? ''}${reportRow?.start_line ? `:${reportRow.start_line}` : ''}`"
      :footer="false"
      :body-style="{ maxHeight: '78vh', overflowY: 'auto' }"
      unmount-on-close
      @cancel="reportVisible = false"
    >
      <a-descriptions :column="3" bordered size="small" class="m-b-12px">
        <a-descriptions-item label="模型">
          {{ roundModelLabel(reportRow) }}
        </a-descriptions-item>
        <a-descriptions-item label="模式">
          {{ aiModeLabels[reportRow?.ai_mode ?? '']?.label ?? (reportRow?.ai_mode?.trim() ? reportRow.ai_mode : '待确认') }}
        </a-descriptions-item>
        <a-descriptions-item label="风险">
          {{ reportRow?.ai_risk_level ?? '-' }}
        </a-descriptions-item>
        <a-descriptions-item label="引入时间">
          {{ formatTime(reportRow?.introduced_at) }}
        </a-descriptions-item>
        <a-descriptions-item label="引入者">
          {{ reportRow?.introduced_author || '-' }}
        </a-descriptions-item>
        <a-descriptions-item label="引入 Commit">
          <a-tooltip v-if="reportRow?.introduced_commit" :content="reportRow.introduced_commit" mini>
            <span style="font-family: monospace">{{ shortSha(reportRow.introduced_commit) }}</span>
          </a-tooltip>
          <span v-else>-</span>
        </a-descriptions-item>
      </a-descriptions>
      <!-- 下载原始 md：内容已在前端手里，本地存盘即可，不必再走后端 -->
      <div class="report-toolbar">
        <!-- 看报告时最常追问「这段代码现在长什么样」；绿色实心与其它动作区分开 -->
        <a-button size="small" type="primary" status="success" :disabled="!reportRow" @click="reportRow && viewCode(reportRow)">
          <template #icon>
            <icon-code />
          </template>
          查看代码
        </a-button>
        <a-button v-if="reportRow?.ai_detail_report" size="small" @click="downloadReport">
          <template #icon>
            <icon-download />
          </template>
          下载 md
        </a-button>
      </div>
      <MdPreview v-if="reportRow?.ai_detail_report" :model-value="reportRow.ai_detail_report" />
      <div v-else class="report-fallback">
        <a-empty description="暂无详细报告文件" />
        <a-alert v-if="reportRow?.ai_rationale" type="info" class="m-t-12px">
          <template #title>
            AI 判定理由
          </template>
          {{ reportRow.ai_rationale }}
        </a-alert>
        <p class="report-tip">
          说明：AI 未返回详细报告文件（或报告文件不可读）时，「查看报告」仍可点击，此处展示 AI 判定理由。如需完整报告可对该条执行「重扫」。
        </p>
      </div>
    </a-modal>

    <!-- 代码预览：默认最新 commit，可切到该候选检出时的 commit -->
    <CodePreviewDrawer
      v-model:visible="codeVisible"
      :candidate-id="codeRow?.id ?? ''"
      :title="codeRow?.file_path"
      detection-available
    />
  </div>
</template>

<style scoped>
.static-scan-results { padding: 0; display: flex; flex-direction: column; min-height: 0; }
/* 结果区 tab：默认内容区 16px 上边距与筛选卡片间距叠加偏大，收紧到 8px */
.result-tabs { min-height: 0; }
.result-tabs :deep(.arco-tabs-content) { padding-top: 8px; }
.selector-label { color: var(--color-text-2); }
.card-sub { margin-left: 12px; color: var(--color-text-3); font-weight: normal; font-size: 12px; }
.text-muted { color: var(--color-text-4); }
/* 文件 / 行号列：代码预览入口，悬停给下划线提示可点 */
.code-link { cursor: pointer; }
.code-link:hover { color: rgb(var(--primary-6)); text-decoration: underline; }
/* 行号常驻蓝色：它是「点这里看代码」的主要提示，不靠悬停才发现 */
.code-link-accent { color: rgb(var(--primary-6)); font-variant-numeric: tabular-nums; font-weight: 500; }
.verdict-panel { padding: 8px 12px; background: var(--color-fill-1); }
/* flex-basis 必须是 auto：`flex: 1` 是 `1 1 0%`，basis 0% 会让上面实测的 `height`
   被 flex 布局无视 —— 行高退回内容驱动，左树一展开就把整条高度链顶高、内容区出滚动条。
   basis auto 时行的基准尺寸就是那个实测 height，行高稳定、左树在卡片内部滚。 */
.split-layout { display: flex; gap: 0; align-items: stretch; flex: 1 1 auto; min-height: 0; }
.split-layout.dragging { user-select: none; cursor: col-resize; }
.split-left { flex-shrink: 0; overflow: hidden; }
/* 卡片撑满栏高但**自己不滚**；滚不滚由下面两个修饰类决定 */
.split-card { display: flex; flex-direction: column; height: 100%; min-height: 0; }

/* 左树卡片：标题固定，内容区滚动（原来整卡滚动，标题会跟着滚走） */
.scroll-body :deep(.arco-card-body) {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  /* 只写 overflow-y 时横向会被计算成 auto，探出的子元素会长出横向滚动条 */
  overflow-x: hidden;
}

/* 右侧卡片：内容区做纵向 flex，让表格容器吃掉剩余高度，滚动落在表格体内部 */
.fill-body :deep(.arco-card-body) {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}
.table-fill { flex: 1; min-height: 0; }

/* 顶部查询条件的「标签 + 控件」成组：a-space 换行时整组一起换 */
.filter-field { display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
/* 结论变更标记：与状态标签并排，一眼看出这条被重扫改判过 */
.verdict-changed-tag { margin-left: 4px; }
.manual-verdict-list { display: flex; flex-direction: column; gap: 4px; }
.manual-verdict-item { font-size: 13px; color: var(--color-text-2); }
.split-handle {
  width: 6px; flex-shrink: 0; cursor: col-resize; border-radius: 3px; margin: 0 3px;
  background: transparent; transition: background 0.2s;
}
.split-handle:hover, .split-layout.dragging .split-handle { background: rgb(var(--primary-6)); }
.split-right { flex: 1; min-width: 0; min-height: 0; }
.rule-node { display: flex; align-items: center; justify-content: space-between; gap: 4px; width: 100%; }
.rule-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rule-stats { flex-shrink: 0; font-size: 12px; color: var(--color-text-3); }
.s-confirmed { color: rgb(var(--red-6)); font-weight: 500; }
.s-pending { color: rgb(var(--orange-6)); }
.s-rejected { color: rgb(var(--green-6)); }
.s-total { color: var(--color-text-2); }
.report-toolbar {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-bottom: 8px;
}

.report-fallback { padding: 12px 0; }
.report-tip { margin-top: 12px; color: var(--color-text-3); font-size: 12px; line-height: 1.6; }
/* 轮次选项文本：撑满宽度以让 tooltip 覆盖整行 */
.round-option-text { display: inline-block; width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
