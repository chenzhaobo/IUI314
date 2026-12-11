<script setup lang="ts">
import type { KeyedColumn } from '../composables/useColumnSettings'
import type { FormResultReviewAction } from '../services/formTestService'

/**
 * 结果流水（表单测试结果 → 「结果流水」Tab）。
 *
 * 从 form-results.vue 原样抽出：一条条原始测试结果（sec_form_result），
 * 按结果维度筛选与分页。数据：GET /sechub/form-test/results。
 *
 * 人工处置也在本组件：多选后「标记处理 / 标记不处理」，处置状态与原因理由直接展示在行上。
 */
import { Message } from '@arco-design/web-vue'
import { computed, ref, watch } from 'vue'
import { ApiSecFormTest } from '@/api/sechubApis'
import { useDicts, useGet, withTableDefaults } from '@/hooks'
import { useColumnSettings } from '../composables/useColumnSettings'
import FormResultReviewModal from './FormResultReviewModal.vue'

const props = defineProps<{
  query: FormFlowQuery
  tableHeight?: number
}>()

const emit = defineEmits<{
  openResult: [id: string]
}>()

const WONT_FIX_REASON_DICT = 'form_scan_wont_fix_reason'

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
  review_verdict: string | null
  review_reason_code: string | null
  review_comment: string | null
  reviewed_by: string | null
  reviewed_at: string | null
}

interface FormFlowResponse {
  list: FormFlowRow[]
  total: number
}

const VERDICT_COLOR: Record<string, string> = {
  PASS: 'green',
  FAIL: 'red',
  REVIEW: 'orange',
  BLOCKED: 'gray',
  ERROR: 'orangered',
}

const REVIEW_LABEL: Record<string, string> = {
  confirmed: '已处理',
  wont_fix: '不处理',
}

const pageNum = ref(1)
const pageSize = ref(20)
const reviewVerdict = ref('')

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
    review_verdict: reviewVerdict.value || undefined,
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

// ── 人工处置 ──────────────────────────────────────
const reasonDicts = useDicts(WONT_FIX_REASON_DICT)
const reasonLabelMap = computed(() => {
  const map: Record<string, string> = {}
  for (const item of reasonDicts.value[WONT_FIX_REASON_DICT] ?? [])
    map[item.value] = item.label
  return map
})

const selectedKeys = ref<string[]>([])
const rowSelection = computed(() => ({
  type: 'checkbox' as const,
  selectedRowKeys: selectedKeys.value,
  showCheckedAll: true,
}))

const reviewVisible = ref(false)
const reviewAction = ref<FormResultReviewAction>('confirm')

function openReview(action: FormResultReviewAction) {
  if (!selectedKeys.value.length) {
    Message.warning('请先勾选要处置的结果')
    return
  }
  reviewAction.value = action
  reviewVisible.value = true
}

function handleSelectionChange(keys: (string | number)[]) {
  selectedKeys.value = keys.map(String)
}

function handleReviewed() {
  selectedKeys.value = []
  void fetchList()
}

// 页面点「查询 / 重置」会换一个新对象：回到第 1 页再取
watch(() => props.query, () => {
  pageNum.value = 1
  selectedKeys.value = []
  void fetchList()
}, { deep: true })

function handleReviewFilterChange() {
  pageNum.value = 1
  selectedKeys.value = []
  void fetchList()
}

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

function reviewText(record: FormFlowRow): string {
  const reason = record.review_reason_code ? (reasonLabelMap.value[record.review_reason_code] || record.review_reason_code) : ''
  return [reason, record.review_comment || ''].filter(Boolean).join('｜')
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
  { key: 'review_verdict', title: '处置', dataIndex: 'review_verdict', width: 100, slotName: 'review_verdict' },
  { key: 'review_reason', title: '原因 / 理由', dataIndex: 'review_comment', width: 220, slotName: 'review_reason' },
  { key: 'reviewed_at', title: '复核', dataIndex: 'reviewed_at', width: 180, slotName: 'reviewed_at' },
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
  <div class="flow-panel">
    <div class="review-bar">
      <a-select
        v-model="reviewVerdict"
        placeholder="处置状态"
        allow-clear
        style="width: 150px"
        @change="handleReviewFilterChange"
      >
        <a-option value="unreviewed">
          未处置
        </a-option>
        <a-option value="confirmed">
          已处理
        </a-option>
        <a-option value="wont_fix">
          不处理
        </a-option>
      </a-select>
      <div class="review-spacer" />
      <span class="review-hint">已选 {{ selectedKeys.length }} 条</span>
      <a-button size="small" :disabled="!selectedKeys.length" @click="openReview('confirm')">
        标记处理
      </a-button>
      <a-button size="small" :disabled="!selectedKeys.length" @click="openReview('wont_fix')">
        标记不处理
      </a-button>
    </div>

    <a-table
      :data="rows"
      :columns="visibleColumns"
      :loading="loading"
      :pagination="pagination"
      :row-selection="rowSelection"
      :scroll="{ y: tableHeight, x: 1800 }"
      row-key="id"
      size="small"
      @page-change="handlePageChange"
      @page-size-change="handlePageSizeChange"
      @selection-change="handleSelectionChange"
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
      <template #review_verdict="{ record }">
        <a-tag v-if="record.review_verdict" :color="record.review_verdict === 'confirmed' ? 'green' : 'gray'" size="small">
          {{ REVIEW_LABEL[record.review_verdict] || record.review_verdict }}
        </a-tag>
        <span v-else class="review-empty">未处置</span>
      </template>
      <template #review_reason="{ record }">
        <a-tooltip v-if="reviewText(record)" :content="reviewText(record)">
          <span class="review-text">{{ reviewText(record) }}</span>
        </a-tooltip>
        <span v-else class="review-empty">--</span>
      </template>
      <template #reviewed_at="{ record }">
        <span v-if="record.reviewed_at" class="review-text">
          {{ record.reviewed_by || '--' }} · {{ formatTimeText(record.reviewed_at) }}
        </span>
        <span v-else class="review-empty">--</span>
      </template>
      <template #tested_at="{ record }">
        {{ formatTimeText(record.tested_at) }}
      </template>
    </a-table>

    <FormResultReviewModal
      v-model:visible="reviewVisible"
      :action="reviewAction"
      :result-ids="selectedKeys"
      @submitted="handleReviewed"
    />
  </div>
</template>

<style scoped>
.clickable { cursor: pointer; }
.flow-panel {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.review-bar {
  display: flex;
  align-items: center;
  gap: 8px;
}
.review-spacer {
  flex: 1;
}
.review-hint {
  color: var(--color-text-3);
  font-size: 12px;
}
.review-text {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
}
.review-empty {
  color: var(--color-text-3);
}
</style>
