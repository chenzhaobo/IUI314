<script setup lang="ts">
import type { FormOverviewFilterValues } from './composables/useFormOverviewFilters'

import type { TreeScope } from '@/views/metadata/components/EntityMetaTree.vue'
/**
 * 表单概览（安全测试 → 表单测试）
 *
 * 数据：GET /sechub/form-test/overview
 *   · 表单宇宙 = perf_entity_meta（与「基础配置 → 实体元数据」同一套左树/归属）；
 *   · 每个表单一行：各测试类型的用例数/通过数/状态 + 元数据扫描三态；
 *   · 新增领域/云/应用/表单级联筛选与表单级结论（用例或元数据扫描任一不通过 = 不通过）。
 */
import { computed, ref } from 'vue'
import { ApiSecFormTest } from '@/api/sechubApis'
import ListPage from '@/components/common/ListPage.vue'
import { useGet } from '@/hooks'
import EntityMetaTree from '@/views/metadata/components/EntityMetaTree.vue'
import FormOverviewFilters from './components/FormOverviewFilters.vue'
import FormOverviewScanDrawer from './components/FormOverviewScanDrawer.vue'
import FormOverviewTable from './components/FormOverviewTable.vue'
import { useFormOverviewFilters } from './composables/useFormOverviewFilters'

// 组件名必须与路由 name（= sys_menu.path）一致，keep-alive :include 按它对上缓存
// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'form-overview' })

const DIMENSION_OPTIONS = [
  { value: 'app', label: '按应用' },
  { value: 'project_group', label: '按项目组' },
  { value: 'business_area', label: '按业务领域' },
  { value: 'product_domain', label: '按产品领域' },
]

const treeRef = ref<InstanceType<typeof EntityMetaTree>>()
const dimension = ref('app')
const scope = ref<TreeScope>({ dimension: 'app', kind: 'all', code: '', label: '全部实体', appNumber: '' })

const {
  filters,
  productLineOptions,
  productDomainOptions,
  businessAreaOptions,
  projectGroupOptions,
  cloudOptions,
  appOptions,
  formOptions,
  loading: optionLoading,
  verdictOptions,
  treeExtraParams,
  handleChange,
  searchForms,
  resetFilters,
} = useFormOverviewFilters()

const pageNum = ref(1)
const pageSize = ref(20)

/** 左树选中 → 查询参数（与实体元数据同一套语义） */
const scopeParams = computed<Record<string, string | boolean>>(() => {
  const selected = scope.value
  const params: Record<string, string | boolean> = {}
  if (selected.kind === 'group') {
    if (dimension.value === 'app')
      params.cloud = selected.code
    else
      params[dimension.value] = selected.code
  }
  else if (selected.kind === 'app') {
    params.app_number = selected.code
  }
  else if (selected.kind === 'menu') {
    params.form_number = selected.code
  }
  else if (selected.kind === 'unclassified') {
    params.app_number = selected.code
    params.unclassified = true
  }
  return params
})

const queryParams = computed(() => ({
  product_line: filters.value.product_line || undefined,
  product_domain: filters.value.product_domain || undefined,
  business_area: filters.value.business_area || undefined,
  project_group: filters.value.project_group || undefined,
  cloud: filters.value.cloud || undefined,
  app_number: filters.value.app_number || undefined,
  form_number: filters.value.form_number || undefined,
  verdict: filters.value.verdict || undefined,
  keyword: filters.value.keyword || undefined,
  page_num: pageNum.value,
  page_size: pageSize.value,
  ...scopeParams.value,
}))

const { isFetching: loading, data: rawData, execute: fetchData } = useGet<Record<string, unknown>>(
  ApiSecFormTest.overview,
  queryParams,
  { immediate: false },
)

const rows = computed<Array<Record<string, unknown>>>(() => (rawData.value?.list as Array<Record<string, unknown>>) || [])
const types = computed<Array<{ code: string, name: string, source: string }>>(() => (rawData.value?.types as Array<{ code: string, name: string, source: string }>) || [])
const summary = computed<Record<string, number>>(() => (rawData.value?.summary as Record<string, number>) || {})
const envName = computed(() => (rawData.value?.env as { name?: string } | undefined)?.name || treeRef.value?.envName || '--')
const total = computed(() => Number(rawData.value?.total || 0))

const pagination = computed(() => ({
  current: pageNum.value,
  pageSize: pageSize.value,
  total: total.value ?? 0,
  showTotal: true,
  showPageSize: true,
}))

function handleSearch() {
  pageNum.value = 1
  fetchData()
}

function handleTreeSelect(selected: TreeScope) {
  scope.value = selected
  pageNum.value = 1
  fetchData()
}

function handleFilterChange(field: string) {
  handleChange(field as keyof FormOverviewFilterValues)
  if (field === 'verdict') {
    pageNum.value = 1
    fetchData()
  }
  // 其余下拉会改变 treeExtraParams，由左树 watch 重拉后 emit select('all') 触发列表刷新
}

function handleReset() {
  const previousTreeParams = JSON.stringify(treeExtraParams.value)
  resetFilters()
  pageNum.value = 1
  // 树参数未变化时（例如只重置了结论/关键字），手动重拉以触发列表刷新
  if (JSON.stringify(treeExtraParams.value) === previousTreeParams) {
    if (treeRef.value) {
      void treeRef.value.reload()
    }
    else {
      fetchData()
    }
  }
}

function handlePageChange(page: number) {
  pageNum.value = page
  fetchData()
}

function handlePageSizeChange(size: number) {
  pageSize.value = size
  pageNum.value = 1
  fetchData()
}

// ── 元数据扫描明细抽屉 ─────────────────────────────
const detailVisible = ref(false)
const detailFormNumber = ref('')

function openScanDetail(record: Record<string, unknown>) {
  detailFormNumber.value = String(record.form_number || '')
  detailVisible.value = true
}
</script>

<template>
  <div class="form-overview">
    <ListPage :aside-width="320" aside-resizable :aside-max-width="520">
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
        <EntityMetaTree
          ref="treeRef"
          :dimension="dimension"
          :product-line="filters.product_line"
          :extra-params="treeExtraParams"
          @select="handleTreeSelect"
        />
      </template>

      <template #filter>
        <FormOverviewFilters
          v-model="filters"
          :product-line-options="productLineOptions"
          :product-domain-options="productDomainOptions"
          :business-area-options="businessAreaOptions"
          :project-group-options="projectGroupOptions"
          :cloud-options="cloudOptions"
          :app-options="appOptions"
          :form-options="formOptions"
          :verdict-options="verdictOptions"
          :loading="optionLoading"
          @change="handleFilterChange"
          @search="handleSearch"
          @reset="handleReset"
          @form-search="searchForms"
        />
      </template>

      <template #toolbar>
        <div class="summary-bar">
          <span class="summary-item">
            数据源：{{ envName }} ｜ 表单 {{ (summary.forms || 0).toLocaleString('en-US') }}
          </span>
          <a-divider direction="vertical" />
          <span class="summary-item">
            结论：通过 <b class="ok">{{ (summary.verdict_pass_forms || 0).toLocaleString('en-US') }}</b>
            ／ 不通过 <b class="bad">{{ (summary.verdict_fail_forms || 0).toLocaleString('en-US') }}</b>
            ／ 未测 {{ (summary.verdict_untested_forms || 0).toLocaleString('en-US') }}
          </span>
          <a-divider direction="vertical" />
          <span class="summary-item">
            用例 <b>{{ (summary.case_total || 0).toLocaleString('en-US') }}</b> ／ 通过 <b class="ok">{{ (summary.pass_total || 0).toLocaleString('en-US') }}</b>
          </span>
          <a-divider direction="vertical" />
          <span class="summary-item">
            元数据扫描：不通过 <b class="bad">{{ (summary.meta_fail || 0).toLocaleString('en-US') }}</b>
            ／ 不涉及 <b>{{ (summary.meta_na || 0).toLocaleString('en-US') }}</b>
            ／ 总数 <b>{{ (summary.meta_total || 0).toLocaleString('en-US') }}</b>
            （涉及表单 {{ summary.meta_forms || 0 }}，有不通过 {{ summary.meta_fail_forms || 0 }}）
          </span>
        </div>
        <div class="toolbar-spacer" />
        <a-tag v-if="scope.kind !== 'all'" size="small" color="arcoblue">
          已选：{{ scope.label }}
        </a-tag>
      </template>

      <template #default="{ tableHeight }">
        <FormOverviewTable
          :rows="rows"
          :types="types"
          :loading="loading"
          :pagination="pagination"
          :table-height="tableHeight ?? 0"
          @page-change="handlePageChange"
          @page-size-change="handlePageSizeChange"
          @scan-detail="openScanDetail"
        />
      </template>
    </ListPage>

    <FormOverviewScanDrawer
      v-model:visible="detailVisible"
      :form-number="detailFormNumber"
      :product-line="filters.product_line"
    />
  </div>
</template>

<style scoped>
.form-overview {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.form-overview > :deep(.list-page) {
  flex: 1 1 auto;
  min-height: 0;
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

.summary-bar {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--color-text-3);
  font-size: 12px;
}

.summary-item b {
  color: var(--color-text-1);
}

.summary-item .ok {
  color: rgb(var(--green-6));
}

.summary-item .bad {
  color: rgb(var(--red-6));
}

.toolbar-spacer {
  flex: 1;
}
</style>
