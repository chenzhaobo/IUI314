<script setup lang="ts">
import type { RunListQuery } from './composables/useApiTestResults'
import type {
  ApiCaseResultRow,
  CaseHistoryResult,
  ResultsTreeCase,
} from '@/types/sechub-test-results'
/**
 * API测试结果（安全测试 → API测试 → 测试结果）
 *
 * V2 口径：用例主数据 + 不可变版本 + 动态执行结果。
 *   · 左树：维度 → 应用 → API（名称 + URI）→ 用例（GET /sechub/test-results/tree）；
 *   · 右表（API/应用/分组/全部）：所选范围各用例当前版本的最新执行
 *     （GET /sechub/test-results/apis/cases）；
 *   · 右表（用例）：该用例的历史执行（GET /sechub/test-results/cases/history）；
 *   · 详情：统一打开执行证据抽屉（请求/响应/断言/AI 复核）。
 *
 * 页签「用例结果」即上面的左树用例视图；「执行记录」是扫描运行列表
 * （GET /sechub/scan/runs）+ 运行结果抽屉；「静态扫描」按任务/接口看 API 静态扫描
 * （原自定义扫描）的逐接口结论，不要求读整份长报告。
 *
 * Agent 试跑、手动执行、定时回归都写入同一结果表，`latest_source` 只做来源提示；
 * 发版结论不读这里，另有迭代任务轮次口径。
 */
import { computed, onMounted, reactive, ref } from 'vue'

import { useRoute } from 'vue-router'
import ListPage from '@/components/common/ListPage.vue'
import { formatTime } from '@/hooks'
import ApiInventoryTree from '@/views/metadata/components/ApiInventoryTree.vue'
import ApiRunListPanel from './components/ApiRunListPanel.vue'
import { TEST_TYPE_LABELS } from './components/apiTestShared'
import CustomApiScanResults from './components/CustomApiScanResults.vue'
import ResultEvidenceDrawer from './components/ResultEvidenceDrawer.vue'
import { fetchApiCases, fetchCaseHistory } from './services/testResultsService'

// 组件名必须与路由 name（= sys_menu.path）一致，keep-alive :include 按它对上缓存
// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'api-test-results' })

const DIMENSION_OPTIONS = [
  { value: 'app', label: '按应用' },
  { value: 'project_group', label: '按项目组' },
  { value: 'business_area', label: '按业务领域' },
  { value: 'product_domain', label: '按产品领域' },
]
const RUN_STATUS_OPTIONS = [
  { value: 'pending', label: '待执行' },
  { value: 'running', label: '运行中' },
  { value: 'success', label: 'PASS' },
  { value: 'failed', label: 'FAIL' },
  { value: 'partial', label: '部分通过' },
  { value: 'cancelled', label: '已取消' },
]
/** 「未分类」哨兵：与后端 UNCLASSIFIED_FILTER 一致 */
const UNCLASSIFIED_FILTER = '__unclassified__'

const VERDICT_META: Record<string, { label: string, color: string }> = {
  PASS: { label: 'PASS', color: 'green' },
  FAIL: { label: 'FAIL', color: 'red' },
  REVIEW: { label: '待复核', color: 'orange' },
  BLOCKED: { label: '阻塞', color: 'gray' },
  ERROR: { label: '异常', color: 'red' },
}
const SOURCE_LABELS: Record<string, string> = {
  iteration: '回归',
  manual: '手动',
  agent: 'Agent',
}

function verdictMeta(verdict?: string | null) {
  return VERDICT_META[verdict || ''] ?? { label: verdict || '未执行', color: 'gray' }
}
function sourceLabel(source?: string | null) {
  if (!source)
    return '--'
  return SOURCE_LABELS[source] || source
}
function caseLabel(row: { case_code?: string | null, title?: string | null, id?: string, case_id?: string }) {
  return row.case_code || row.title || row.id || row.case_id || '--'
}

const route = useRoute()
/** cases=左树用例结果；runs=扫描执行记录；static=API 静态扫描（原自定义扫描）逐接口结论 */
const activeTab = ref<'cases' | 'runs' | 'static'>('cases')
const dimension = ref('app')
const scope = ref<{ kind: string, code: string, label: string, appNumber: string, apiPath?: string, caseId?: string }>({
  kind: 'all',
  code: '',
  label: '全部接口',
  appNumber: '',
})
const selectedCaseId = computed(() => (scope.value.kind === 'case' ? (scope.value.caseId || scope.value.code) : ''))

const filters = reactive({
  keyword: '',
  test_type: '',
  verdict: '',
  only_executed: false,
})

const treeExtraParams = computed(() => ({
  keyword: filters.keyword || undefined,
  test_type: filters.test_type || undefined,
  verdict: filters.verdict || undefined,
  only_executed: filters.only_executed ? 'true' : undefined,
}))

/** 左树范围 → 接口用例查询参数（不可表达的维度不加条件） */
const scopeParams = computed(() => {
  const s = scope.value
  if (s.kind === 'api')
    return { api_path: s.code }
  if (s.kind === 'app')
    return { app_number: s.code }
  if (s.kind === 'group') {
    if (s.code === UNCLASSIFIED_FILTER)
      return {}
    if (dimension.value === 'project_group')
      return { project_group_code: s.code }
    if (dimension.value === 'business_area')
      return { business_area: s.code }
    if (dimension.value === 'product_domain')
      return { product_domain: s.code }
  }
  return {}
})

const scopeHint = computed(() => {
  const s = scope.value
  if (s.kind === 'all')
    return ''
  if (s.kind === 'case')
    return `用例：${s.label}`
  if (s.kind === 'api')
    return `接口：${s.apiPath || s.code}`
  return `已选：${s.label || s.code}`
})

// ── 执行记录（列表由 ApiRunListPanel 取数，这里只放筛选条件）──
const runSearchForm = reactive<RunListQuery>({ keyword: '', status: '' })
const runQuery = ref<RunListQuery>({ keyword: '', status: '' })
const runPresetKeyword = computed(() => (scope.value.kind === 'api' ? (scope.value.apiPath || scope.value.code) : ''))

function applyRunSearch() {
  runQuery.value = { ...runSearchForm }
}

function resetRunSearch() {
  runSearchForm.keyword = ''
  runSearchForm.status = ''
  applyRunSearch()
}

// ── 右表：API 下用例最新结果 ──────────────────────────
const loading = ref(false)
const rows = ref<ApiCaseResultRow[]>([])
const pageNum = ref(1)
const pageSize = ref(20)

const paginatedRows = computed(() => {
  const start = (pageNum.value - 1) * pageSize.value
  return rows.value.slice(start, start + pageSize.value)
})
const pagination = computed(() => ({
  current: pageNum.value,
  pageSize: pageSize.value,
  total: rows.value.length,
  showTotal: true,
  showPageSize: true,
}))

const scopeCases = computed(() => {
  const total = rows.value.length
  const executed = rows.value.filter(row => !!row.latest_result_id).length
  const failed = rows.value.filter(row => row.latest_verdict === 'FAIL' || row.latest_verdict === 'ERROR').length
  const revalidate = rows.value.filter(row => row.needs_revalidation).length
  return { total, executed, failed, revalidate }
})

async function loadCases() {
  loading.value = true
  try {
    const res = await fetchApiCases({
      env_id: undefined,
      ...scopeParams.value,
      keyword: filters.keyword || undefined,
      test_type: filters.test_type || undefined,
      verdict: filters.verdict || undefined,
      only_executed: filters.only_executed || undefined,
    })
    rows.value = res?.cases || []
    pageNum.value = 1
  }
  finally {
    loading.value = false
  }
}

// ── 右表：单用例历史 ────────────────────────────────
const historyLoading = ref(false)
const historyRows = ref<CaseHistoryResult[]>([])
const historyCase = ref<{ case_code: string | null, title: string | null, api_path: string, http_method: string, needs_revalidation: boolean } | null>(null)
const historyPage = ref(1)
const historyPageSize = ref(20)
const paginatedHistory = computed(() => {
  const start = (historyPage.value - 1) * historyPageSize.value
  return historyRows.value.slice(start, start + historyPageSize.value)
})
const historyPagination = computed(() => ({
  current: historyPage.value,
  pageSize: historyPageSize.value,
  total: historyRows.value.length,
  showTotal: true,
  showPageSize: true,
}))

async function loadHistory() {
  const caseId = selectedCaseId.value
  if (!caseId)
    return
  historyLoading.value = true
  try {
    const res = await fetchCaseHistory({ case_id: caseId })
    historyCase.value = res?.case || null
    historyRows.value = res?.results || []
    historyPage.value = 1
  }
  finally {
    historyLoading.value = false
  }
}

function reloadCurrent() {
  if (selectedCaseId.value)
    void loadHistory()
  else
    void loadCases()
}

/** 路由下钻（矩阵/用例「看结果」）先预置范围，左树首次 emit「全部」时不覆盖 */
const seededFromRoute = ref(false)
function queryText(value: unknown): string {
  if (Array.isArray(value))
    return queryText(value[0])
  return typeof value === 'string' ? value.trim() : ''
}

function handleTreeSelect(next: typeof scope.value) {
  if (seededFromRoute.value && next.kind === 'all' && !next.code) {
    seededFromRoute.value = false
    return
  }
  scope.value = next
  rows.value = []
  historyRows.value = []
  historyCase.value = null
  pageNum.value = 1
  reloadCurrent()
}

function handleCaseTreeSelect(next: { caseId: string, apiPath: string, label: string, appNumber: string }) {
  scope.value = {
    kind: 'case',
    code: next.caseId,
    label: next.label,
    appNumber: next.appNumber,
    apiPath: next.apiPath,
    caseId: next.caseId,
  }
  rows.value = []
  historyRows.value = []
  historyCase.value = null
  pageNum.value = 1
  void loadHistory()
}

function handleSearch() {
  pageNum.value = 1
  reloadCurrent()
}

function handleReset() {
  filters.keyword = ''
  filters.test_type = ''
  filters.verdict = ''
  filters.only_executed = false
  handleSearch()
}

function handlePageChange(page: number) {
  pageNum.value = page
}
function handlePageSizeChange(size: number) {
  pageSize.value = size
  pageNum.value = 1
}
function handleHistoryPageChange(page: number) {
  historyPage.value = page
}
function handleHistoryPageSizeChange(size: number) {
  historyPageSize.value = size
  historyPage.value = 1
}

// ── 执行证据 ──────────────────────────────────────
const evidenceVisible = ref(false)
const evidenceRunId = ref('')
const evidenceResultId = ref('')
function openEvidence(runId?: string | null, resultId?: string | null) {
  if (!runId || !resultId)
    return
  evidenceRunId.value = runId
  evidenceResultId.value = resultId
  evidenceVisible.value = true
}

function openCaseHistory(item: ResultsTreeCase | ApiCaseResultRow) {
  const caseId = 'case_id' in item ? item.case_id : item.id
  scope.value = {
    kind: 'case',
    code: caseId,
    label: item.title || item.case_code || caseId,
    appNumber: '',
    caseId,
  }
  rows.value = []
  historyRows.value = []
  historyCase.value = null
  void loadHistory()
}

onMounted(() => {
  const apiPathFromRoute = queryText(route.query.api_path)
  const verdict = queryText(route.query.verdict)
  if (verdict && VERDICT_META[verdict])
    filters.verdict = verdict
  if (!apiPathFromRoute)
    return
  seededFromRoute.value = true
  scope.value = {
    kind: 'api',
    code: apiPathFromRoute,
    label: apiPathFromRoute,
    appNumber: queryText(route.query.app_number),
    apiPath: apiPathFromRoute,
  }
  void loadCases()
})
</script>

<template>
  <div class="api-test-results">
    <ListPage :aside-width="320" :aside-visible="activeTab !== 'static'" aside-resizable :aside-max-width="560">
      <template #aside-title>
        <div class="aside-title-row">
          <span>归属维度</span>
          <a-select v-model="dimension" size="small" class="dimension-select">
            <a-option v-for="d in DIMENSION_OPTIONS" :key="d.value" :value="d.value">
              {{ d.label }}
            </a-option>
          </a-select>
        </div>
      </template>
      <template #aside>
        <ApiInventoryTree
          :dimension="dimension"
          depth="api"
          endpoint="/sechub/test-results/tree"
          :extra-params="treeExtraParams"
          root-label="全部用例"
          show-api-uri
          @select="handleTreeSelect"
          @select-case="handleCaseTreeSelect"
        />
      </template>

      <template #filter>
        <div class="filter-bar">
          <a-radio-group v-model="activeTab" type="button" size="small">
            <a-radio value="cases">
              用例结果
            </a-radio>
            <a-radio value="runs">
              执行记录
            </a-radio>
            <a-radio value="static">
              静态扫描
            </a-radio>
          </a-radio-group>

          <template v-if="activeTab === 'cases'">
            <div class="f-wide">
              <a-input
                v-model="filters.keyword"
                placeholder="接口路径 / 用例标题 / 用例编码"
                allow-clear
                @press-enter="handleSearch"
                @clear="handleSearch"
              />
            </div>
            <div class="f-mid">
              <a-select v-model="filters.test_type" placeholder="测试类型" allow-clear @change="handleSearch">
                <a-option v-for="(label, code) in TEST_TYPE_LABELS" :key="code" :value="code">
                  {{ label }}
                </a-option>
              </a-select>
            </div>
            <div class="f-sm">
              <a-select v-model="filters.verdict" placeholder="最新判定" allow-clear @change="handleSearch">
                <a-option v-for="(meta, value) in VERDICT_META" :key="value" :value="value">
                  {{ meta.label }}
                </a-option>
              </a-select>
            </div>
            <a-checkbox v-model="filters.only_executed" @change="handleSearch">
              只看有执行记录
            </a-checkbox>
            <a-button type="primary" @click="handleSearch">
              查询
            </a-button>
            <a-button @click="handleReset">
              重置
            </a-button>
          </template>

          <template v-else-if="activeTab === 'runs'">
            <div class="f-wide">
              <a-input
                v-model="runSearchForm.keyword"
                placeholder="运行名称 / 迭代阶段"
                allow-clear
                @press-enter="applyRunSearch"
                @clear="applyRunSearch"
              />
            </div>
            <div class="f-mid">
              <a-select v-model="runSearchForm.status" placeholder="状态" allow-clear @change="applyRunSearch">
                <a-option v-for="option in RUN_STATUS_OPTIONS" :key="option.value" :value="option.value">
                  {{ option.label }}
                </a-option>
              </a-select>
            </div>
            <a-button type="primary" @click="applyRunSearch">
              查询
            </a-button>
            <a-button @click="resetRunSearch">
              重置
            </a-button>
          </template>
        </div>
      </template>

      <template #toolbar>
        <template v-if="activeTab === 'cases'">
          <a-tag v-if="scopeHint" color="arcoblue">
            {{ scopeHint }}
          </a-tag>
          <div class="toolbar-spacer" />
          <template v-if="!selectedCaseId">
            <span class="stat">用例 {{ scopeCases.total }}</span>
            <span class="stat">已执行 {{ scopeCases.executed }}</span>
            <span class="stat fail">未通过 {{ scopeCases.failed }}</span>
            <a-tag v-if="scopeCases.revalidate" color="orangered">
              需重验 {{ scopeCases.revalidate }}
            </a-tag>
          </template>
        </template>
        <template v-else-if="activeTab === 'runs'">
          <a-tag v-if="runPresetKeyword" color="arcoblue">
            已选 API：{{ runPresetKeyword }}（打开运行结果时按此过滤）
          </a-tag>
          <span v-else class="hint">从左侧选择 API 可只看该接口的结果</span>
          <div class="toolbar-spacer" />
        </template>
        <template v-else>
          <span class="hint">按任务和接口独立查看 API 静态扫描结论</span>
          <div class="toolbar-spacer" />
        </template>
      </template>

      <template #default="{ tableHeight }">
        <CustomApiScanResults v-if="activeTab === 'static'" :table-height="tableHeight" />
        <ApiRunListPanel
          v-else-if="activeTab === 'runs'"
          :query="runQuery"
          :preset-keyword="runPresetKeyword"
          :table-height="tableHeight"
        />

        <!-- 用例节点：历史执行 -->
        <a-table
          v-if="activeTab === 'cases' && selectedCaseId"
          :data="paginatedHistory"
          :loading="historyLoading"
          :pagination="historyPagination"
          :scroll="{ x: 1100, y: tableHeight }"
          row-key="result_id"
          @page-change="handleHistoryPageChange"
          @page-size-change="handleHistoryPageSizeChange"
        >
          <template #columns>
            <a-table-column title="用例" :width="240" ellipsis tooltip>
              <template #cell>
                <div class="cell-stack">
                  <span>{{ historyCase ? caseLabel(historyCase) : selectedCaseId }}</span>
                  <span class="muted">{{ historyCase?.api_path }} {{ historyCase?.http_method }}</span>
                </div>
              </template>
            </a-table-column>
            <a-table-column title="执行时间" :width="168">
              <template #cell="{ record }">
                {{ formatTime(record.tested_at) }}
              </template>
            </a-table-column>
            <a-table-column title="判定" :width="96">
              <template #cell="{ record }">
                <a-tag :color="verdictMeta(record.verdict).color">
                  {{ verdictMeta(record.verdict).label }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="原始判定" :width="96">
              <template #cell="{ record }">
                {{ record.raw_verdict || '--' }}
              </template>
            </a-table-column>
            <a-table-column title="AI复核" :width="110">
              <template #cell="{ record }">
                <span v-if="record.review_verdict">{{ record.review_verdict }}</span>
                <span v-else>--</span>
              </template>
            </a-table-column>
            <a-table-column title="来源" :width="90">
              <template #cell="{ record }">
                {{ sourceLabel(record.source) }}
              </template>
            </a-table-column>
            <a-table-column title="运行批次" :width="220" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.run_name || record.run_id }}
              </template>
            </a-table-column>
            <a-table-column title="HTTP" :width="80">
              <template #cell="{ record }">
                {{ record.http_status ?? '--' }}
              </template>
            </a-table-column>
            <a-table-column title="操作" :width="110" fixed="right">
              <template #cell="{ record }">
                <a-link @click="openEvidence(record.run_id, record.result_id)">
                  查看证据
                </a-link>
              </template>
            </a-table-column>
          </template>
          <template #empty>
            <a-empty description="该用例暂无执行记录（Agent 试跑/手动执行/定时回归都会写入）" />
          </template>
        </a-table>

        <!-- API / 应用 / 分组 / 全部：各用例最新结果 -->
        <a-table
          v-else-if="activeTab === 'cases'"
          :data="paginatedRows"
          :loading="loading"
          :pagination="pagination"
          :scroll="{ x: 1360, y: tableHeight }"
          row-key="case_id"
          @page-change="handlePageChange"
          @page-size-change="handlePageSizeChange"
        >
          <template #columns>
            <a-table-column title="用例" :width="260" ellipsis tooltip>
              <template #cell="{ record }">
                <div class="cell-stack">
                  <a-link @click="openCaseHistory(record)">
                    {{ caseLabel(record) }}
                  </a-link>
                  <span class="muted">{{ record.title || '--' }}</span>
                </div>
              </template>
            </a-table-column>
            <a-table-column title="接口" :width="280" ellipsis tooltip>
              <template #cell="{ record }">
                <div class="cell-stack">
                  <span>{{ record.http_method }} {{ record.api_path }}</span>
                </div>
              </template>
            </a-table-column>
            <a-table-column title="产品线" :width="90" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.product_line || '--' }}
              </template>
            </a-table-column>
            <a-table-column title="测试类型" :width="96">
              <template #cell="{ record }">
                {{ TEST_TYPE_LABELS[record.test_type] || record.test_type }}
              </template>
            </a-table-column>
            <a-table-column title="角色" :width="110" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.test_role || '--' }}
              </template>
            </a-table-column>
            <a-table-column title="最新判定" :width="104">
              <template #cell="{ record }">
                <a-tag :color="verdictMeta(record.latest_verdict).color">
                  {{ verdictMeta(record.latest_verdict).label }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="来源" :width="90">
              <template #cell="{ record }">
                {{ sourceLabel(record.latest_source) }}
              </template>
            </a-table-column>
            <a-table-column title="最近运行" :width="220" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.latest_run_name || '--' }}
              </template>
            </a-table-column>
            <a-table-column title="最近执行时间" :width="168">
              <template #cell="{ record }">
                {{ formatTime(record.latest_tested_at) }}
              </template>
            </a-table-column>
            <a-table-column title="标记" :width="100">
              <template #cell="{ record }">
                <a-tag v-if="record.needs_revalidation" color="orangered">
                  需重验
                </a-tag>
                <span v-else class="muted">--</span>
              </template>
            </a-table-column>
            <a-table-column title="操作" :width="160" fixed="right">
              <template #cell="{ record }">
                <a-space>
                  <a-link @click="openCaseHistory(record)">
                    历史
                  </a-link>
                  <a-link
                    :disabled="!record.latest_result_id"
                    @click="openEvidence(record.latest_run_id, record.latest_result_id)"
                  >
                    查看证据
                  </a-link>
                </a-space>
              </template>
            </a-table-column>
          </template>
          <template #empty>
            <a-empty description="该范围暂无用例：先在 Agent 任务生成或手工建用例（只读用例不会出现在这里）" />
          </template>
        </a-table>
      </template>
    </ListPage>

    <ResultEvidenceDrawer
      v-model:visible="evidenceVisible"
      :run-id="evidenceRunId"
      :result-id="evidenceResultId"
    />
  </div>
</template>

<style scoped>
.api-test-results {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.api-test-results > :deep(.list-page) {
  flex: 1 1 auto;
  min-height: 0;
}

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.f-wide { width: 260px; }
.f-mid { width: 150px; }
.f-sm { width: 130px; }

.filter-bar > div :deep(.arco-select),
.filter-bar > div :deep(.arco-input-wrapper) {
  width: 100%;
}

.aside-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.dimension-select { width: 128px; font-weight: 400; }

.toolbar-spacer { flex: 1; }

.stat { color: var(--color-text-2); font-size: 12px; }
.stat.fail { color: rgb(var(--danger-6)); }

.hint { color: var(--color-text-3); font-size: 12px; }

.cell-stack {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.muted { color: var(--color-text-3); font-size: 12px; }
</style>
