<script setup lang="ts">
import type { KeyedColumn } from '../composables/useColumnSettings'

/**
 * 结果流水（表单测试结果 → 「结果流水」Tab）。
 *
 * 从 form-results.vue 原样抽出：一条条原始测试结果（sec_sec_result join 用例 + 运行），
 * 按结果维度筛选与分页。数据：GET /sechub/form-test/results。
 */
import { computed, ref, watch } from 'vue'
import { ApiSecFormTest } from '@/api/sechubApis'
import { useGet, withTableDefaults } from '@/hooks'
import { useColumnSettings } from '../composables/useColumnSettings'

export interface FormFlowQuery {
  form_number: string
  test_item: string
  verdict: string
  keyword: string
  run_id?: string
}

interface FormFlowRow {
  id: string
  form_number: string
  form_name: string | null
  test_item: string
  test_role: string
  verdict: string
  detail: string | null
  http_status: number | null
  elapsed_ms: number | null
  run_name: string | null
  tested_at: string | null
}

interface FormFlowResponse {
  list: FormFlowRow[]
  total: number
}

const props = defineProps<{
  query: FormFlowQuery
  tableHeight?: number
}>()
const emit = defineEmits<{
  openResult: [id: string]
}>()

const VERDICT_COLOR: Record<string, string> = {
  PASS: 'green',
  FAIL: 'red',
  REVIEW: 'orange',
  BLOCKED: 'gray',
  ERROR: 'orangered',
}

const pageNum = ref(1)
const pageSize = ref(20)

const { isFetching: loading, data: rawData, execute: fetchList } = useGet<FormFlowResponse>(
  ApiSecFormTest.results,
  computed(() => ({
    page_num: pageNum.value,
    page_size: pageSize.value,
    run_id: props.query.run_id || undefined,
    form_number: props.query.form_number || undefined,
    test_item: props.query.test_item || undefined,
    verdict: props.query.verdict || undefined,
    keyword: props.query.keyword || undefined,
  })),
  { immediate: true },
)

const rows = computed<FormFlowRow[]>(() => rawData.value?.list || [])
const total = computed(() => Number(rawData.value?.total || 0))

const pagination = computed(() => ({
  current: pageNum.value,
  pageSize: pageSize.value,
  total: total.value,
  showTotal: true,
  showPageSize: true,
}))

// 页面点「查询 / 重置」会换一个新对象：回到第 1 页再取
watch(() => props.query, () => {
  pageNum.value = 1
  void fetchList()
}, { deep: true })

function handlePageChange(page: number) {
  pageNum.value = page
  void fetchList()
}

function handlePageSizeChange(size: number) {
  pageSize.value = size
  pageNum.value = 1
  void fetchList()
}

function formatTimeText(val: unknown): string {
  if (!val)
    return '--'
  const d = new Date(String(val))
  return Number.isNaN(d.getTime()) ? String(val) : d.toLocaleString('zh-CN', { hour12: false })
}

const ITEM_LABEL: Record<string, string> = {
  f1_perm: 'F1 表单权限',
  f2_inject: 'F2 字段注入',
  f3_meta: 'F3 元数据检查',
  f4_url: 'F4 URL直达',
}

const allColumns = computed<KeyedColumn[]>(() => withTableDefaults([
  { key: 'form_number', title: '表单', dataIndex: 'form_number', width: 180, ellipsis: true, tooltip: true },
  { key: 'form_name', title: '表单名称', dataIndex: 'form_name', width: 160, ellipsis: true, tooltip: true },
  { key: 'test_item', title: '测试项', dataIndex: 'test_item', width: 130, slotName: 'test_item' },
  { key: 'test_role', title: '角色', dataIndex: 'test_role', width: 90 },
  { key: 'verdict', title: '判定', dataIndex: 'verdict', width: 90, slotName: 'verdict' },
  { key: 'detail', title: '判定说明', dataIndex: 'detail', ellipsis: true, tooltip: true },
  { key: 'http_status', title: 'HTTP', dataIndex: 'http_status', width: 70 },
  { key: 'elapsed_ms', title: '耗时(ms)', dataIndex: 'elapsed_ms', width: 90 },
  { key: 'run_name', title: '运行', dataIndex: 'run_name', width: 220, ellipsis: true, tooltip: true },
  { key: 'tested_at', title: '执行时间', dataIndex: 'tested_at', width: 170, slotName: 'tested_at' },
]) as KeyedColumn[])
const { visibleColumns, columnOptions, isColumnVisible, toggleColumn, moveColumn, resetColumns }
  = useColumnSettings('sechub.form-flow.columns', () => allColumns.value)

defineExpose({ columnOptions, isColumnVisible, toggleColumn, moveColumn, resetColumns })
</script>

<template>
  <a-table
    :data="rows"
    :columns="visibleColumns"
    :loading="loading"
    :pagination="pagination"
    :scroll="{ y: tableHeight, x: 1500 }"
    row-key="id"
    size="small"
    @page-change="handlePageChange"
    @page-size-change="handlePageSizeChange"
  >
    <template #test_item="{ record }">
      <a-tag v-if="record.test_item" size="small">
        {{ ITEM_LABEL[record.test_item] || record.test_item }}
      </a-tag>
    </template>
    <template #verdict="{ record }">
      <a-tag
        :color="VERDICT_COLOR[String(record.verdict)] || 'gray'"
        size="small"
        class="clickable"
        @click="emit('openResult', record.id)"
      >
        {{ record.verdict }}
      </a-tag>
    </template>
    <template #tested_at="{ record }">
      {{ formatTimeText(record.tested_at) }}
    </template>
  </a-table>
</template>

<style scoped>
.clickable { cursor: pointer; }
</style>
