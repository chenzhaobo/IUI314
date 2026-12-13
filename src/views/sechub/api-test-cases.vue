<script setup lang="ts">
import type { CaseDetailRow } from '@/types/api-agent'
/**
 * API测试用例（安全测试 → API测试 → API测试用例）
 *
 * 布局：左树（展开到 API）+ 右表 —— 左树数据源
 *   GET /metadata/api-inventory/tree?depth=api&source=cases（计数=该 API 的用例数）
 * 右表：GET /sechub/scan/cases?filters=... 固定筛 API 域用例类型
 *   （openapi_perm / openapi_inject / script，`in` 的值是逗号分隔字符串），
 *   点左树 API 叶子再叠加 `api_path eq <call_path>`（字段名必须是实体 Column）。
 *
 * 两类用例：
 *   · 平台编排（不写代码）：请求体 + 请求头 + 断言，执行器按角色 token 调用后按断言判定；
 *   · Python 脚本：上传 .py（POST /sechub/scan/scripts）后选用例脚本。
 * 新建用例必须归属扫描任务（后端强校验），编辑走 PUT /sechub/scan/cases/{id}。
 */
import { Message, Modal } from '@arco-design/web-vue'
import { computed, reactive, ref, watch } from 'vue'

import { onActivated, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
import ListPage from '@/components/common/ListPage.vue'
import { getAction, postAction, useGet } from '@/hooks'
import ApiInventoryTree from '@/views/metadata/components/ApiInventoryTree.vue'
import ApiCaseDetailDrawer from './components/ApiCaseDetailDrawer.vue'
import ApiCaseEditorDrawer from './components/ApiCaseEditorDrawer.vue'
import ApiCaseTable from './components/ApiCaseTable.vue'
import ApiRunResultsDrawer from './components/ApiRunResultsDrawer.vue'
import ApiScriptCaseDrawer from './components/ApiScriptCaseDrawer.vue'
import { ASSERTION_OPTIONS, TEST_TYPE_LABELS } from './components/apiTestShared'
import CaseBatchReviewBar from './components/CaseBatchReviewBar.vue'
import { firstQueryText, toApiResult } from './composables/secNavigation'

// 组件名必须与路由 name（= sys_menu.path）一致，keep-alive :include 按它对上缓存
// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'api-test-cases' })

const router = useRouter()
const route = useRoute()

/** 从「接口覆盖」等页面带 api_path 跳进来时，预填左树范围为该接口。
 *  左树初始加载会 emit 一次默认范围（全部接口），会覆盖这里设的值，
 *  所以记一个 pending 标志，在树的第一次 emit 时把路由范围赢回来。 */
const pendingRouteApi = ref<{ path: string, label: string } | null>(null)

function applyRouteScope() {
  const apiPath = firstQueryText(route.query.api_path)
  if (!apiPath)
    return
  const method = firstQueryText(route.query.http_method).toUpperCase()
  const label = method ? `${apiPath}（${method}）` : apiPath
  pendingRouteApi.value = { path: apiPath, label }
  scope.value = { kind: 'api', code: apiPath, appNumber: '', label }
  pageNum.value = 1
}

onMounted(applyRouteScope)
onActivated(applyRouteScope)

/** API 域用例类型（与后端 sec_case::OPENAPI_CASE_TYPES + 手工脚本用例） */
const API_CASE_TYPES = 'openapi_perm,openapi_inject,script'

const DIMENSION_OPTIONS = [
  { value: 'app', label: '按应用' },
  { value: 'project_group', label: '按项目组' },
  { value: 'business_area', label: '按业务领域' },
  { value: 'product_domain', label: '按产品领域' },
]
/** 「未分类」哨兵：与后端 UNCLASSIFIED_FILTER 一致 */
const UNCLASSIFIED_FILTER = '__unclassified__'

const dimension = ref('app')
const scope = ref<any>({ kind: 'all', code: '', appNumber: '', label: '全部接口' })
const selectedApiPath = computed(() => (scope.value.kind === 'api' ? scope.value.code : ''))
/** 工具行的范围提示：云维度在用例表无法过滤，明确告诉用户当前是「全部」 */
const scopeHint = computed(() => {
  const s = scope.value
  if (s.kind === 'all')
    return ''
  if (s.kind === 'group' && dimension.value === 'app')
    return `已选云：${s.label || s.code}（用例表没有云字段，仍按全部范围展示）`
  return `已选：${s.label || s.code}`
})

// ── 右表筛选 / 分页 ───────────────────────────────
const searchForm = reactive({ keyword: '', test_type: '', assertion: '', review_status: '' })
const pageNum = ref(1)
const pageSize = ref(20)

/** 左树范围 → filters（不可表达的维度如「云」不加条件，见下方 hint） */
const scopeFilters = computed(() => {
  const s = scope.value
  if (s.kind === 'api' && s.code)
    return [{ field: 'api_path', op: 'eq', value: s.code }]
  if (s.kind === 'app' && s.code)
    return [{ field: 'app_number', op: 'eq', value: s.code }]
  if (s.kind === 'group') {
    if (s.code === UNCLASSIFIED_FILTER) {
      // 未分类 = 该维度为空
      if (dimension.value === 'project_group')
        return [{ field: 'project_group_code', op: 'isNull' }]
      if (dimension.value === 'business_area')
        return [{ field: 'business_area', op: 'isNull' }]
      if (dimension.value === 'product_domain')
        return [{ field: 'product_domain', op: 'isNull' }]
      return []
    }
    if (dimension.value === 'project_group')
      return [{ field: 'project_group_code', op: 'eq', value: s.code }]
    if (dimension.value === 'business_area')
      return [{ field: 'business_area', op: 'eq', value: s.code }]
    if (dimension.value === 'product_domain')
      return [{ field: 'product_domain', op: 'eq', value: s.code }]
    return [] // 应用维度下组=云，用例表没有云字段，无法过滤
  }
  return []
})

const queryParams = computed(() => ({
  page_num: pageNum.value,
  page_size: pageSize.value,
  keyword: searchForm.keyword,
  filters: JSON.stringify([
    { field: 'case_type', op: 'in', value: API_CASE_TYPES },
    ...scopeFilters.value,
    ...(searchForm.test_type ? [{ field: 'test_type', op: 'eq', value: searchForm.test_type }] : []),
    ...(searchForm.assertion ? [{ field: 'assertion', op: 'eq', value: searchForm.assertion }] : []),
    ...(searchForm.review_status ? [{ field: 'review_status', op: 'eq', value: searchForm.review_status }] : []),
  ]),
}))

const { isFetching: loading, data: rawData, execute: fetchList } = useGet<any>(
  ApiSecScan.caseList,
  queryParams,
  { immediate: false },
)

// 左树仅由右表用例数据构造：把右表的非范围过滤传给 cases/tree，树随过滤刷新。
const treeExtraParams = computed(() => ({
  keyword: searchForm.keyword || undefined,
  test_type: searchForm.test_type || undefined,
  review_status: searchForm.review_status || undefined,
}))

const rows = computed(() => rawData.value?.list || [])
const pagination = computed(() => ({
  current: pageNum.value,
  pageSize: pageSize.value,
  total: rawData.value?.total || 0,
  showTotal: true,
  showPageSize: true,
}))

function handleSearch() {
  pageNum.value = 1
  fetchList()
}

function handleReset() {
  searchForm.keyword = ''
  searchForm.test_type = ''
  searchForm.assertion = ''
  searchForm.review_status = ''
  handleSearch()
}

function handlePageChange(page: number) {
  pageNum.value = page
  fetchList()
}

// 改每页条数必须同时回到第 1 页（否则新页可能已超出总页数）
function handlePageSizeChange(size: number) {
  pageSize.value = size
  pageNum.value = 1
  fetchList()
}

// 左树选中：树在各维度变化时会重新拉取并 emit（含初始加载），列表由此刷新
function handleTreeSelect(s: any) {
  const pending = pendingRouteApi.value
  if (pending) {
    // 路由带来的接口范围优先于树的初始默认范围，只赢一次
    pendingRouteApi.value = null
    scope.value = { kind: 'api', code: pending.path, appNumber: '', label: pending.label }
    handleSearch()
    return
  }
  scope.value = s
  handleSearch()
}

// ── 新建 / 编辑 / 删除 ────────────────────────────
const editorVisible = ref(false)
const scriptVisible = ref(false)
const editingRecord = ref<any>(null)

// ── 用例详情（点击用例ID/标题打开，只读） ──────────────
const caseDetailVisible = ref(false)
const caseDetailRow = ref<CaseDetailRow | null>(null)
function openCaseDetail(record: CaseDetailRow) {
  caseDetailRow.value = record
  caseDetailVisible.value = true
}

function openCreate(kind: unknown) {
  const target = String(kind)
  editingRecord.value = null
  if (target === 'script')
    scriptVisible.value = true
  else
    editorVisible.value = true
}

function openEdit(record: any) {
  editingRecord.value = record
  if (record.exec_mode === 'script')
    scriptVisible.value = true
  else
    editorVisible.value = true
}

/** 人工评审：通过/驳回。只有 approved 用例参与正式聚合与回归。 */
function handleReview(record: any, status: 'approved' | 'rejected') {
  Modal.confirm({
    title: status === 'approved' ? '评审通过' : '驳回用例',
    content: status === 'approved'
      ? `确认通过「${record.title || record.case_code || record.api_path}」？通过后会参与试跑/回归与 API 状态聚合。`
      : `确认驳回「${record.title || record.case_code || record.api_path}」？驳回后需修改并重新评审。`,
    okText: status === 'approved' ? '通过' : '驳回',
    cancelText: '取消',
    onOk: async () => {
      const res = await postAction<string>(
        resolveStaticScanApi(ApiSecScan.caseReview, { id: record.id }),
        { review_status: status, review_comment: status === 'approved' ? '人工评审通过' : '人工驳回' },
      )
      if (res === null)
        return
      Message.success(status === 'approved' ? '已通过' : '已驳回')
      await fetchList()
    },
  })
}

function handleDelete(record: any) {
  const name = record.case_code || record.title || record.api_path || '该用例'
  Modal.confirm({
    title: '删除用例',
    content: `确认删除「${name}」？删除后该用例不再参与后续扫描。`,
    okText: '删除',
    cancelText: '取消',
    onOk: async () => {
      const res = await postAction<string>(resolveStaticScanApi(ApiSecScan.caseDelete, { id: record.id }))
      if (res === null)
        return
      Message.success('删除成功')
      await fetchList()
    },
  })
}

function onSaved() {
  fetchList()
}

// ── 试跑（单条 / 勾选批量）────────────────────────────────
// 后端只跑选中用例（平台编排 / Python 脚本），结果落一条「试跑」运行记录；
// 这里轮询到终态后弹摘要，并复用结果页抽屉展示逐条证据。

const selectedKeys = ref<(string | number)[]>([])
const trialRunning = ref(false)
const trialDrawerVisible = ref(false)
const trialRun = ref<any>(null)

// 换筛选/换左树范围/翻页后勾选已不可见，直接清空避免误执行
watch(queryParams, () => {
  selectedKeys.value = []
})

function handleSelectionChange(keys: (string | number)[]) {
  selectedKeys.value = keys
}

/** 批量通过 / 驳回完成：清空勾选并刷新（评审状态与 API 聚合都变了） */
function onBatchReviewed() {
  selectedKeys.value = []
  fetchList()
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/** 轮询试跑运行直到终态（最长 5 分钟）；超时返回 null */
async function pollTrial(runId: string): Promise<any | null> {
  for (let i = 0; i < 150; i++) {
    await sleep(2000)
    const detail = await getAction<any>(resolveStaticScanApi(ApiSecScan.runGetById, { id: runId }))
    if (!detail)
      return null
    if (detail.status !== 'pending' && detail.status !== 'running')
      return detail
  }
  return null
}

async function startTrial(ids: string[]) {
  if (!ids.length)
    return
  trialRunning.value = true
  try {
    const started = await postAction<any>(ApiSecScan.caseTrial, { case_ids: ids })
    if (!started)
      return
    Message.info(`已开始试跑「${started.run_name}」，等待结果…`)
    const detail = await pollTrial(started.run_id)
    if (!detail) {
      Message.warning('试跑仍在执行，可稍后在「API测试结果」查看')
      return
    }
    const summary = `PASS ${detail.pass_cnt ?? 0} / FAIL ${detail.fail_cnt ?? 0} / REVIEW ${detail.review_cnt ?? 0} / BLOCKED ${detail.block_cnt ?? 0} / ERROR ${detail.error_cnt ?? 0}`
    if (detail.fail_cnt > 0 || detail.error_cnt > 0)
      Message.warning(`试跑完成：${summary}`)
    else
      Message.success(`试跑完成：${summary}`)
    trialRun.value = detail
    trialDrawerVisible.value = true
    await fetchList()
  }
  finally {
    trialRunning.value = false
  }
}

function runOne(record: any) {
  startTrial([String(record.id)])
}

/** 「看结果」：打开 API 测试结果页对应接口的详情抽屉 */
function openApiResult(record: { api_path?: string | null, http_method?: string | null }) {
  const target = toApiResult(record.api_path ?? '', record.http_method)
  if (target)
    router.push(target)
}

function runBatch() {
  const ids = selectedKeys.value.map(String)
  if (!ids.length) {
    Message.warning('请先勾选要执行的用例')
    return
  }
  Modal.confirm({
    title: '批量试跑',
    content: `将对勾选的 ${ids.length} 条用例按任务配置的环境立即执行一次（只读探测），确认开始？`,
    okText: '开始执行',
    cancelText: '取消',
    onOk: () => startTrial(ids),
  })
}
</script>

<template>
  <div class="api-test-cases">
    <ListPage :aside-width="300" aside-resizable :aside-max-width="520">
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
        <ApiInventoryTree :dimension="dimension" depth="api" endpoint="/sechub/scan/cases/tree" :extra-params="treeExtraParams" @select="handleTreeSelect" />
      </template>

      <template #filter>
        <div class="filter-bar">
          <div class="f-wide">
            <a-input
              v-model="searchForm.keyword"
              placeholder="用例ID / 标题 / 接口路径"
              allow-clear
              @press-enter="handleSearch"
              @clear="handleSearch"
            />
          </div>
          <div class="f-mid">
            <a-select v-model="searchForm.test_type" placeholder="测试类型" allow-clear @change="handleSearch">
              <a-option v-for="(label, code) in TEST_TYPE_LABELS" :key="code" :value="code">
                {{ label }}
              </a-option>
            </a-select>
          </div>
          <div class="f-mid">
            <a-select v-model="searchForm.assertion" placeholder="断言" allow-clear @change="handleSearch">
              <a-option v-for="a in ASSERTION_OPTIONS" :key="a.value" :value="a.value">
                {{ a.label }}
              </a-option>
            </a-select>
          </div>
          <div class="f-mid">
            <a-select v-model="searchForm.review_status" placeholder="评审状态" allow-clear @change="handleSearch">
              <a-option value="draft">
                待评审
              </a-option>
              <a-option value="self_reviewing">
                评审中
              </a-option>
              <a-option value="approved">
                已通过
              </a-option>
              <a-option value="rejected">
                已驳回
              </a-option>
            </a-select>
          </div>
          <a-button type="primary" @click="handleSearch">
            查询
          </a-button>
          <a-button @click="handleReset">
            重置
          </a-button>
        </div>
      </template>

      <template #toolbar>
        <a-tag v-if="selectedApiPath" color="arcoblue">
          已选 API：{{ selectedApiPath }}
        </a-tag>
        <span v-else-if="scopeHint" class="scope-hint">{{ scopeHint }}</span>
        <div class="toolbar-spacer" />
        <CaseBatchReviewBar :selected-ids="selectedKeys.map(String)" @done="onBatchReviewed" />
        <a-button :loading="trialRunning" :disabled="!selectedKeys.length" @click="runBatch">
          批量执行{{ selectedKeys.length ? `（${selectedKeys.length}）` : '' }}
        </a-button>
        <a-button @click="openCreate('script')">
          上传脚本
        </a-button>
        <a-dropdown trigger="click" @select="openCreate">
          <a-button type="primary">
            新建用例
            <template #icon>
              <icon-down />
            </template>
          </a-button>
          <template #content>
            <a-doption value="orchestration">
              平台编排（请求 + 断言）
            </a-doption>
            <a-doption value="script">
              Python 脚本
            </a-doption>
          </template>
        </a-dropdown>
      </template>

      <template #default="{ tableHeight }">
        <ApiCaseTable
          :rows="rows"
          :loading="loading"
          :pagination="pagination"
          :table-height="tableHeight"
          :selected-keys="selectedKeys"
          @page-change="handlePageChange"
          @page-size-change="handlePageSizeChange"
          @selection-change="handleSelectionChange"
          @run="runOne"
          @view-result="openApiResult"
          @edit="openEdit"
          @delete="handleDelete"
          @review="handleReview"
          @open-detail="openCaseDetail"
        />
      </template>
    </ListPage>

    <!-- 试跑结果（逐条判定/证据，复用结果页抽屉） -->
    <ApiRunResultsDrawer
      v-model:visible="trialDrawerVisible"
      :run="trialRun"
      :preset-keyword="selectedApiPath"
    />

    <!-- 编排编辑器 / 脚本用例 -->
    <ApiCaseEditorDrawer
      v-model:visible="editorVisible"
      :record="editingRecord"
      :preset-api-path="selectedApiPath"
      @saved="onSaved"
    />
    <ApiScriptCaseDrawer
      v-model:visible="scriptVisible"
      :record="editingRecord"
      :preset-api-path="selectedApiPath"
      @saved="onSaved"
    />
    <ApiCaseDetailDrawer v-model:visible="caseDetailVisible" :row="caseDetailRow" />
  </div>
</template>

<style scoped>
.api-test-cases {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.api-test-cases > :deep(.list-page) {
  flex: 1 1 auto;
  min-height: 0;
}

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

/* 宽度落在包裹 div 上：Arco 的 Select / Input 是 inheritAttrs: false */
.f-wide {
  width: 240px;
}
.f-mid {
  width: 150px;
}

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

.aside-title-row > span {
  white-space: nowrap;
}

.dimension-select {
  width: 128px;
  font-weight: 400;
}

.toolbar-spacer {
  flex: 1;
}

.scope-hint {
  color: var(--color-text-3);
  font-size: 12px;
}
</style>
