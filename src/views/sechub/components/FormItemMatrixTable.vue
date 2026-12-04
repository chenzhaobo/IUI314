<script setup lang="ts">
/**
 * 表单测试矩阵：一行一个表单，固定 F1/F2/F3/F4 四列。
 *
 * F1 表单权限 / F2 字段注入 / F4 URL 直达来自 sec_form_result；
 * F3 元数据扫描来自配置检查 M 规则（点击看逐项明细）。
 */
import type { TableRowSelection } from '@arco-design/web-vue'
import type { KeyedColumn } from '../composables/useColumnSettings'
import type { FormOverviewItemRow, FormTestItemKey } from '@/types/sechub-test-results'
import { computed } from 'vue'
import { formatTime } from '@/hooks'
import { useColumnSettings } from '../composables/useColumnSettings'

withDefaults(defineProps<{
  rows: FormOverviewItemRow[]
  loading?: boolean
  pagination: Record<string, unknown>
  tableHeight?: number
  /** 是否显示「测试此表单」操作 */
  allowTest?: boolean
  selectable?: boolean
  selectedKeys?: (string | number)[]
  testLabel?: string
}>(), { loading: false, tableHeight: undefined, allowTest: true, selectable: false, selectedKeys: () => [], testLabel: '测试' })

const emit = defineEmits<{
  (e: 'pageChange', page: number): void
  (e: 'pageSizeChange', size: number): void
  (e: 'openResult', row: FormOverviewItemRow, item: FormTestItemKey): void
  (e: 'openF3', row: FormOverviewItemRow): void
  (e: 'testForm', row: FormOverviewItemRow): void
  (e: 'selectionChange', keys: (string | number)[]): void
}>()

const rowSelection: TableRowSelection = { type: 'checkbox', showCheckedAll: true }

const VERDICT: Record<string, { label: string, color: string }> = {
  PASS: { label: 'PASS', color: 'green' },
  FAIL: { label: 'FAIL', color: 'red' },
  REVIEW: { label: 'REVIEW', color: 'orange' },
  BLOCKED: { label: 'BLOCKED', color: 'gray' },
  ERROR: { label: 'ERROR', color: 'red' },
  UNTESTED: { label: '未测', color: 'gray' },
}
const CONCLUSION: Record<string, { label: string, color: string }> = {
  pass: { label: '通过', color: 'green' },
  fail: { label: '不通过', color: 'red' },
  untested: { label: '未测', color: 'gray' },
}

const allColumns = computed<KeyedColumn[]>(() => [
  { key: 'form_number', title: '表单编码', dataIndex: 'form_number', width: 170, ellipsis: true, tooltip: true, fixed: 'left' },
  { key: 'entity_name', title: '表单名称', dataIndex: 'entity_name', width: 140, ellipsis: true, tooltip: true },
  { key: 'f1', title: 'F1 表单权限', width: 90, slotName: 'f1' },
  { key: 'f2', title: 'F2 字段注入', width: 90, slotName: 'f2' },
  { key: 'f3', title: 'F3 元数据检查', width: 110, slotName: 'f3' },
  { key: 'f4', title: 'F4 URL直达', width: 100, slotName: 'f4' },
  { key: 'conclusion', title: '结论', width: 80, slotName: 'conclusion' },
  { key: 'app', title: '应用', width: 140, slotName: 'app' },
  { key: 'cloud_name', title: '云', dataIndex: 'cloud_name', width: 80, ellipsis: true, tooltip: true },
  { key: 'product_domain', title: '产品领域', dataIndex: 'product_domain', width: 90, ellipsis: true, tooltip: true },
  { key: 'business_area', title: '业务领域', dataIndex: 'business_area', width: 80, ellipsis: true, tooltip: true },
  { key: 'group', title: '项目组', width: 140, slotName: 'group' },
  { key: 'actions', title: '操作', width: 110, slotName: 'actions', fixed: 'right' },
])
const { visibleColumns, columnOptions, isColumnVisible, toggleColumn, moveColumn, resetColumns }
  = useColumnSettings('sechub.form-matrix.columns', () => allColumns.value)

defineExpose({ columnOptions, isColumnVisible, toggleColumn, moveColumn, resetColumns })

function meta(verdict?: string | null) {
  return VERDICT[String(verdict || 'UNTESTED').toUpperCase()] ?? VERDICT.UNTESTED
}
function conclusionMeta(value?: string | null) {
  return CONCLUSION[String(value || 'untested')] ?? CONCLUSION.untested
}
function itemOf(row: FormOverviewItemRow, item: FormTestItemKey) {
  return row.items?.[item] ?? { verdict: 'UNTESTED', tested_at: null, detail: null }
}
function f3Of(row: FormOverviewItemRow) {
  return row.items?.f3_meta ?? { verdict: 'UNTESTED', tested_at: null, open: 0, total: 0 }
}
function f3Label(row: FormOverviewItemRow) {
  const verdict = f3Of(row).verdict
  return verdict === 'UNTESTED' ? '未检查' : meta(verdict).label
}

function tipOf(row: FormOverviewItemRow, item: FormTestItemKey) {
  const value = itemOf(row, item)
  return `${meta(value.verdict).label}${value.tested_at ? ` · ${formatTime(value.tested_at)}` : ''}${value.detail ? `\n${value.detail}` : ''}`
}
</script>

<template>
  <a-table
    :data="rows"
    :columns="visibleColumns"
    :loading="loading"
    :pagination="pagination"
    :row-selection="selectable ? rowSelection : undefined"
    :selected-keys="selectedKeys"
    :scroll="{ x: 1520, y: tableHeight }"
    row-key="form_number"
    size="small"
    @selection-change="(keys: (string | number)[]) => emit('selectionChange', keys)"
    @page-change="(page: number) => emit('pageChange', page)"
    @page-size-change="(size: number) => emit('pageSizeChange', size)"
  >
    <template #app="{ record }">
      <span v-if="record.app_number">{{ record.app_number }} {{ record.app_name }}</span>
      <span v-else class="muted">未分类</span>
    </template>
    <template #group="{ record }">
      <span v-if="record.project_group_code">
        {{ record.project_group_name || record.project_group_code }}
        <span class="muted">（{{ record.project_group_code }}）</span>
      </span>
      <span v-else class="muted">未归属</span>
    </template>
    <template #f1="{ record }">
      <a-tooltip :content="tipOf(record, 'f1_perm')">
        <a-tag
          :color="meta(itemOf(record, 'f1_perm').verdict).color"
          :class="{ clickable: !!itemOf(record, 'f1_perm').result_id }"
          size="small"
          @click="itemOf(record, 'f1_perm').result_id && emit('openResult', record, 'f1_perm')"
        >
          {{ meta(itemOf(record, 'f1_perm').verdict).label }}
        </a-tag>
      </a-tooltip>
    </template>
    <template #f2="{ record }">
      <a-tooltip :content="tipOf(record, 'f2_inject')">
        <a-tag
          :color="meta(itemOf(record, 'f2_inject').verdict).color"
          :class="{ clickable: !!itemOf(record, 'f2_inject').result_id }"
          size="small"
          @click="itemOf(record, 'f2_inject').result_id && emit('openResult', record, 'f2_inject')"
        >
          {{ meta(itemOf(record, 'f2_inject').verdict).label }}
        </a-tag>
      </a-tooltip>
    </template>
    <template #f3="{ record }">
      <a-tooltip :content="f3Of(record).total === 0 ? 'F3 只检查当前表单；点击「测试」勾选 F3 执行' : `${f3Label(record)} · 开放 ${f3Of(record).open} / 规则 ${f3Of(record).total}；点击查看操作级明细`">
        <a-tag :color="meta(f3Of(record).verdict).color" size="small" class="clickable" @click="emit('openF3', record)">
          {{ f3Label(record) }}
        </a-tag>
      </a-tooltip>
    </template>
    <template #f4="{ record }">
      <a-tooltip :content="tipOf(record, 'f4_url')">
        <a-tag
          :color="meta(itemOf(record, 'f4_url').verdict).color"
          :class="{ clickable: !!itemOf(record, 'f4_url').result_id }"
          size="small"
          @click="itemOf(record, 'f4_url').result_id && emit('openResult', record, 'f4_url')"
        >
          {{ meta(itemOf(record, 'f4_url').verdict).label }}
        </a-tag>
      </a-tooltip>
    </template>
    <template #conclusion="{ record }">
      <a-tag :color="conclusionMeta(record.verdict).color" size="small">
        {{ conclusionMeta(record.verdict).label }}
      </a-tag>
    </template>
    <template #actions="{ record }">
      <a-space>
        <a-link
          v-if="allowTest"
          @click="emit('testForm', record)"
        >
          {{ testLabel }}
        </a-link>
        <a-dropdown v-if="itemOf(record, 'f1_perm').result_id || itemOf(record, 'f2_inject').result_id || itemOf(record, 'f4_url').result_id" trigger="click">
          <a-link>证据</a-link>
          <template #content>
            <a-doption v-if="itemOf(record, 'f1_perm').result_id" @click="emit('openResult', record, 'f1_perm')">
              F1 权限
            </a-doption>
            <a-doption v-if="itemOf(record, 'f2_inject').result_id" @click="emit('openResult', record, 'f2_inject')">
              F2 注入
            </a-doption>
            <a-doption v-if="itemOf(record, 'f4_url').result_id" @click="emit('openResult', record, 'f4_url')">
              F4 URL 直达
            </a-doption>
          </template>
        </a-dropdown>
      </a-space>
    </template>
    <template #empty>
      <a-empty description="暂无表单数据：先同步实体元数据，或点击「测试」发起一次表单测试" />
    </template>
  </a-table>
</template>

<style scoped>
.muted { color: var(--color-text-3); font-size: 12px; }
.clickable { cursor: pointer; }
</style>
