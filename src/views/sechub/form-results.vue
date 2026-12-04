<script setup lang="ts">
import type { FormOverviewItemRow, FormOverviewResponse, FormTestItemKey } from '@/types/sechub-test-results'
/**
 * 表单测试结果（安全测试 → 表单测试）
 *
 * 左树：产品领域→项目组→云→应用→表单（实体元数据同源）；
 * 按表单：GET /sechub/form-test/overview?only_executed=1，一行一表单 F1/F2/F3/F4；
 * 结果流水：GET /sechub/form-test/results（表单+测试项+角色+运行）。
 */
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { ApiSecFormTest } from '@/api/sechubApis'
import ListPage from '@/components/common/ListPage.vue'
import { useGet } from '@/hooks'
import ApiInventoryTree from '@/views/metadata/components/ApiInventoryTree.vue'
import FormAutomationRunModal from './components/FormAutomationRunModal.vue'
import FormItemMatrixTable from './components/FormItemMatrixTable.vue'
import FormOverviewScanDrawer from './components/FormOverviewScanDrawer.vue'
import FormResultFlowPanel from './components/FormResultFlowPanel.vue'
import FormRunEvidenceDrawer from './components/FormRunEvidenceDrawer.vue'
import FormTestRunModal from './components/FormTestRunModal.vue'

// 组件名必须与路由 name（= sys_menu.path）一致，keep-alive :include 按它对上缓存
// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'form-results' })

const route = useRoute()
const router = useRouter()
const DIMENSION_OPTIONS = [
  { value: 'app', label: '按应用' },
  { value: 'project_group', label: '按项目组' },
  { value: 'business_area', label: '按业务领域' },
  { value: 'product_domain', label: '按产品领域' },
]
const activeTab = ref<'forms' | 'flow'>('forms')
const dimension = ref('app')
const treeRef = ref<InstanceType<typeof ApiInventoryTree>>()
const matrixRef = ref<InstanceType<typeof FormItemMatrixTable>>()
const flowRef = ref<InstanceType<typeof FormResultFlowPanel>>()
interface FormResultTreeScope {
  dimension?: string
  kind: 'all' | 'group' | 'app' | 'api'
  code: string
  label?: string
  appNumber?: string
}
const scope = ref<FormResultTreeScope>({ dimension: 'app', kind: 'all', code: '', label: '全部表单', appNumber: '' })

const filters = reactive({
  form_number: String(route.query.form_number || ''),
  verdict: '',
  keyword: '',
})
const pageNum = ref(1)
const pageSize = ref(20)

const scopeParams = computed<Record<string, string | boolean>>(() => {
  const selected = scope.value
  const params: Record<string, string | boolean> = {}
  if (selected.kind === 'group') {
    if (dimension.value === 'app' && selected.code !== 'all')
      params.cloud = selected.code
    else if (dimension.value !== 'app')
      params[dimension.value] = selected.code
  }
  else if (selected.kind === 'app') {
    params.app_number = selected.code
  }
  else if (selected.kind === 'api') {
    params.form_number = selected.code
  }
  return params
})

const treeExtraParams = computed(() => ({
  keyword: filters.keyword || undefined,
  verdict: filters.verdict === 'pass' ? 'PASS' : filters.verdict === 'fail' ? 'FAIL' : undefined,
  run_id: String(route.query.run_id || '') || undefined,
}))

const queryParams = computed(() => ({
  form_number: filters.form_number || undefined,
  verdict: filters.verdict || undefined,
  keyword: filters.keyword || undefined,
  only_executed: true,
  run_id: String(route.query.run_id || '') || undefined,
  page_num: pageNum.value,
  page_size: pageSize.value,
  ...scopeParams.value,
}))

const { isFetching: loading, data: rawData, execute: fetchData } = useGet<FormOverviewResponse>(
  ApiSecFormTest.overview,
  queryParams,
  { immediate: true },
)

const rows = computed<FormOverviewItemRow[]>(() => rawData.value?.list || [])
const total = computed(() => Number(rawData.value?.total || 0))
const summary = computed(() => rawData.value?.summary || { total: 0, pass: 0, fail: 0, untested: 0 })
const pagination = computed(() => ({
  current: pageNum.value,
  pageSize: pageSize.value,
  total: total.value,
  showTotal: true,
  showPageSize: true,
}))

// ── 结果流水 ─────────────────────────────────────
const flowSearch = reactive({ form_number: '', test_item: '', verdict: '', keyword: '', run_id: String(route.query.run_id || '') })
const flowQuery = ref({ ...flowSearch })
if (route.query.run_id)
  activeTab.value = 'flow'
watch(() => route.query.run_id, (value) => {
  const runId = String(value || '')
  flowSearch.run_id = runId
  flowQuery.value = { ...flowSearch }
  if (runId)
    activeTab.value = 'flow'
  void treeRef.value?.reloadSilent()
})
function applyFlowSearch() {
  flowQuery.value = { ...flowSearch }
}
function resetFlowSearch() {
  Object.assign(flowSearch, { form_number: '', test_item: '', verdict: '', keyword: '', run_id: '' })
  applyFlowSearch()
}

// ── 列设置（按表单 / 结果流水各自持久化） ─────────
const activeTableRef = computed(() => activeTab.value === 'forms' ? matrixRef.value : flowRef.value)
const activeColumnOptions = computed(() => activeTableRef.value?.columnOptions || [])

function isActiveColumnVisible(key: string) {
  return activeTableRef.value?.isColumnVisible(key) ?? true
}
function toggleActiveColumn(key: string) {
  activeTableRef.value?.toggleColumn(key)
}
function moveActiveColumn(key: string, direction: 'up' | 'down') {
  activeTableRef.value?.moveColumn(key, direction)
}
function resetActiveColumns() {
  activeTableRef.value?.resetColumns()
}

function handleTreeSelect(selected: FormResultTreeScope) {
  scope.value = selected
  filters.form_number = ''
  // 任务运行视图：左树只在本次运行内切换表单过滤，不能清掉 run_id
  if (route.query.run_id) {
    flowSearch.form_number = selected.kind === 'api' ? selected.code : ''
    flowQuery.value = { ...flowSearch }
    if (activeTab.value === 'forms') {
      pageNum.value = 1
      void fetchData()
    }
    return
  }
  // 普通结果视图：左树点选是新的范围，清掉路由带入的表单固定过滤
  if (route.query.form_number) {
    const query = { ...route.query }
    delete query.form_number
    void router.replace({ query })
  }
  pageNum.value = 1
  void fetchData()
}

function handleSearch() {
  pageNum.value = 1
  void fetchData()
  void treeRef.value?.reloadSilent()
}

function handleReset() {
  filters.form_number = ''
  filters.verdict = ''
  filters.keyword = ''
  handleSearch()
}

function handlePageChange(page: number) {
  pageNum.value = page
  void fetchData()
}

function handlePageSizeChange(size: number) {
  pageSize.value = size
  pageNum.value = 1
  void fetchData()
}

// ── 单表单测试 / 证据 ─────────────────────────────
const testVisible = ref(false)
const testRow = ref<FormOverviewItemRow | null>(null)
const batchVisible = ref(false)
const selectedKeys = ref<(string | number)[]>([])
const batchForms = ref<string[]>([])
const batchEnvId = ref('')
const evidenceVisible = ref(false)
const evidenceResultId = ref('')
const scanVisible = ref(false)
const scanFormNumber = ref('')
const scanEnvId = ref('')

function openTest(row: FormOverviewItemRow) {
  testRow.value = row
  testVisible.value = true
}
function onTestCompleted() {
  void fetchData()
  void treeRef.value?.reloadSilent()
}
function onSelectionChange(keys: (string | number)[]) {
  selectedKeys.value = keys
}
function openBatchRetest() {
  const selectedRows = rows.value.filter(row => selectedKeys.value.includes(row.form_number))
  if (!selectedRows.length)
    return
  batchForms.value = selectedRows.map(row => row.form_number)
  batchEnvId.value = selectedRows[0]?.env_id || ''
  batchVisible.value = true
}
function onBatchCompleted() {
  selectedKeys.value = []
  void fetchData()
  void treeRef.value?.reloadSilent()
}
function openEvidence(row: FormOverviewItemRow, item: FormTestItemKey) {
  const resultId = row.items?.[item]?.result_id
  if (!resultId)
    return
  evidenceResultId.value = resultId
  evidenceVisible.value = true
}
function openEvidenceById(resultId: string) {
  if (!resultId)
    return
  evidenceResultId.value = resultId
  evidenceVisible.value = true
}
function openF3(row: FormOverviewItemRow) {
  scanFormNumber.value = row.form_number
  scanEnvId.value = row.env_id || ''
  scanVisible.value = true
}
</script>

<template>
  <div class="form-results">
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
        <ApiInventoryTree
          ref="treeRef"
          :dimension="dimension"
          depth="api"
          endpoint="/sechub/form-test/tree"
          :extra-params="treeExtraParams"
          root-label="有结果表单"
          empty-text="暂无表单测试结果"
          @select="handleTreeSelect"
        />
      </template>

      <template #filter>
        <div class="filter-bar">
          <a-radio-group v-model="activeTab" type="button" size="small">
            <a-radio value="forms">
              按表单
            </a-radio>
            <a-radio value="flow">
              结果流水
            </a-radio>
          </a-radio-group>
          <a-tag v-if="route.query.run_id" size="small" color="arcoblue">
            仅本次运行
          </a-tag>

          <template v-if="activeTab === 'forms'">
            <div class="f-wide">
              <a-input
                v-model="filters.keyword"
                placeholder="表单编码 / 名称"
                allow-clear
                @press-enter="handleSearch"
                @clear="handleSearch"
              />
            </div>
            <div class="f-mid">
              <a-input
                v-model="filters.form_number"
                placeholder="表单编码"
                allow-clear
                @press-enter="handleSearch"
                @clear="handleSearch"
              />
            </div>
            <div class="f-sm">
              <a-select v-model="filters.verdict" placeholder="结论" allow-clear @change="handleSearch">
                <a-option value="pass">
                  通过
                </a-option>
                <a-option value="fail">
                  不通过
                </a-option>
                <a-option value="untested">
                  未测
                </a-option>
              </a-select>
            </div>
            <a-button type="primary" @click="handleSearch">
              查询
            </a-button>
            <a-button @click="handleReset">
              重置
            </a-button>
          </template>

          <template v-else>
            <div class="f-mid">
              <a-input v-model="flowSearch.form_number" placeholder="表单编码" allow-clear @press-enter="applyFlowSearch" @clear="applyFlowSearch" />
            </div>
            <div class="f-mid">
              <a-select v-model="flowSearch.test_item" placeholder="测试项" allow-clear @change="applyFlowSearch">
                <a-option value="f1_perm">
                  F1 表单权限
                </a-option>
                <a-option value="f2_inject">
                  F2 字段注入
                </a-option>
                <a-option value="f3_meta">
                  F3 元数据检查
                </a-option>
                <a-option value="f4_url">
                  F4 URL直达
                </a-option>
              </a-select>
            </div>
            <div class="f-sm">
              <a-select v-model="flowSearch.verdict" placeholder="判定" allow-clear @change="applyFlowSearch">
                <a-option value="PASS">
                  PASS
                </a-option>
                <a-option value="FAIL">
                  FAIL
                </a-option>
                <a-option value="REVIEW">
                  REVIEW
                </a-option>
                <a-option value="BLOCKED">
                  BLOCKED
                </a-option>
                <a-option value="ERROR">
                  ERROR
                </a-option>
              </a-select>
            </div>
            <div class="f-wide">
              <a-input v-model="flowSearch.keyword" placeholder="表单编码 / 名称" allow-clear @press-enter="applyFlowSearch" @clear="applyFlowSearch" />
            </div>
            <a-button type="primary" @click="applyFlowSearch">
              查询
            </a-button>
            <a-button @click="resetFlowSearch">
              重置
            </a-button>
          </template>
        </div>
      </template>

      <template #toolbar>
        <span class="hint">
          <template v-if="activeTab === 'forms'">
            共 {{ total.toLocaleString('en-US') }} 个表单 ｜ 通过 {{ summary.pass }} ／ 不通过 {{ summary.fail }} ／ 未测 {{ summary.untested }}
          </template>
          <template v-else>
            原始结果流水按执行时间倒序
          </template>
        </span>
        <div class="toolbar-spacer" />
        <span class="form-item-legend">F1 表单打开权限 · F2 字段注入 · F3 元数据配置检查 · F4 URL 直达越权</span>
        <a-button size="small" :disabled="!selectedKeys.length" @click="openBatchRetest">
          重测选中{{ selectedKeys.length ? `（${selectedKeys.length}）` : '' }}
        </a-button>
        <a-popover trigger="click" position="br">
          <a-button size="small">
            列设置
          </a-button>
          <template #content>
            <div class="column-settings">
              <div class="column-head">
                <span>列顺序与显示</span>
                <a-link @click="resetActiveColumns">
                  重置
                </a-link>
              </div>
              <div v-for="(col, index) in activeColumnOptions" :key="col.key" class="column-row">
                <a-checkbox :model-value="isActiveColumnVisible(col.key)" @change="toggleActiveColumn(col.key)">
                  {{ col.title }}
                </a-checkbox>
                <a-space size="mini">
                  <a-link :disabled="index === 0" @click="moveActiveColumn(col.key, 'up')">
                    ↑
                  </a-link>
                  <a-link :disabled="index === activeColumnOptions.length - 1" @click="moveActiveColumn(col.key, 'down')">
                    ↓
                  </a-link>
                </a-space>
              </div>
            </div>
          </template>
        </a-popover>
      </template>

      <template #default="{ tableHeight }">
        <FormResultFlowPanel
          v-if="activeTab === 'flow'"
          ref="flowRef"
          :query="flowQuery"
          :table-height="tableHeight"
          @open-result="openEvidenceById"
        />
        <FormItemMatrixTable
          v-else
          ref="matrixRef"
          :rows="rows"
          :loading="loading"
          :pagination="pagination"
          :table-height="tableHeight"
          selectable
          test-label="重测"
          :selected-keys="selectedKeys"
          @selection-change="onSelectionChange"
          @page-change="handlePageChange"
          @page-size-change="handlePageSizeChange"
          @open-f3="openF3"
          @open-result="openEvidence"
          @test-form="openTest"
        />
      </template>
    </ListPage>

    <FormTestRunModal v-model:visible="testVisible" :row="testRow" @completed="onTestCompleted" />
    <FormAutomationRunModal
      v-model:visible="batchVisible"
      :initial-form-numbers="batchForms"
      :initial-env-id="batchEnvId"
      @completed="onBatchCompleted"
    />
    <FormRunEvidenceDrawer v-model:visible="evidenceVisible" :result-id="evidenceResultId" />
    <FormOverviewScanDrawer v-model:visible="scanVisible" :form-number="scanFormNumber" :env-id="scanEnvId" />
  </div>
</template>

<style scoped>
.form-results {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.form-results > :deep(.list-page) { flex: 1 1 auto; min-height: 0; }
.filter-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.f-wide { width: 260px; }
.f-mid { width: 160px; }
.f-sm { width: 120px; }
.filter-bar > div :deep(.arco-select),
.filter-bar > div :deep(.arco-input-wrapper) { width: 100%; }
.aside-title-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.dimension-select { width: 128px; font-weight: 400; }
.toolbar-spacer { flex: 1; }
.form-item-legend { color: var(--color-text-3); font-size: 12px; }
.hint { color: var(--color-text-3); font-size: 12px; }
.column-settings { width: 260px; max-height: 420px; overflow-x: hidden; overflow-y: auto; }
.column-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; font-weight: 600; }
.column-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 3px 0; }
</style>
