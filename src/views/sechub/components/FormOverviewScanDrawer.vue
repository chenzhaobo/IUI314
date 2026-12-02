<script setup lang="ts">
/** 表单概览/结果 → F3 元数据配置检查明细（M01-M05）。 */
import type { TableColumnData } from '@arco-design/web-vue'
import { computed, ref, watch } from 'vue'

import { formatTime } from '@/hooks'
import { fetchFormF3Detail } from '../services/formTestService'

interface F3Row {
  id: string
  rule_code: string
  rule_title: string
  rule_description: string
  object_type: string
  object_key: string
  object_name: string | null
  severity: string
  state: string
  hit?: boolean
  evidence?: unknown
  last_seen_at: string | null
}

const props = withDefaults(defineProps<{
  formNumber: string
  envId?: string
  productLine?: string
}>(), { envId: '', productLine: '' })

const visible = defineModel<boolean>('visible', { required: true })
const loading = ref(false)
const rows = ref<F3Row[]>([])

const columns: TableColumnData[] = [
  { title: '规则', dataIndex: 'rule_code', width: 76 },
  { title: '检查项', dataIndex: 'rule_title', width: 190, ellipsis: true, tooltip: true },
  { title: '操作 / 对象', dataIndex: 'object_name', width: 200, ellipsis: true, tooltip: true },
  { title: '级别', dataIndex: 'severity', width: 76 },
  { title: '状态', dataIndex: 'state', width: 76, slotName: 'state' },
  { title: '说明', dataIndex: 'rule_description', width: 240, ellipsis: true, tooltip: true },
  { title: '最近命中', dataIndex: 'last_seen_at', width: 170, slotName: 'last_seen_at' },
]
const openCount = computed(() => rows.value.filter(row => row.state === 'open').length)

function operationText(row: F3Row): string {
  if (row.object_name && row.object_name.trim())
    return row.object_name
  if (row.object_type === 'form_op' || row.object_key.includes(':'))
    return row.object_key.split(':').slice(1).join(':') || '表单操作'
  return '表单级'
}
function detailText(row: F3Row): string {
  if (!row.hit)
    return `未命中（${row.rule_title}）`
  if (row.rule_code === 'M04' && row.evidence && typeof row.evidence === 'object') {
    const ev = row.evidence as Record<string, unknown>
    const enable = ev.logEnable
    return `${ev.oper_name || ev.oper_key || '操作'}：${enable ? '已开日志' : '未开启操作日志'}`
  }
  return row.rule_description || '命中规则'
}

async function loadDetail() {
  if (!props.formNumber.trim() || !props.envId.trim()) {
    rows.value = []
    return
  }
  loading.value = true
  try {
    const res = await fetchFormF3Detail({ env_id: props.envId, form_number: props.formNumber })
    rows.value = (res?.list || []) as unknown as F3Row[]
  }
  finally {
    loading.value = false
  }
}

watch(() => [visible.value, props.formNumber, props.envId], () => {
  if (visible.value)
    void loadDetail()
}, { immediate: true })
</script>

<template>
  <a-drawer v-model:visible="visible" :width="760" :title="`F3 元数据检查：${formNumber}`" unmount-on-close>
    <a-spin :loading="loading" style="display: block">
      <div class="summary">
        开放 {{ openCount }} / 检查项 {{ rows.length }}；F3 来自全环境配置检查，按表单过滤展示。
      </div>
      <a-table :data="rows" :columns="columns" :pagination="false" row-key="id" size="small">
        <template #object_name="{ record }">
          <span>{{ operationText(record) }}</span>
        </template>
        <template #rule_description="{ record }">
          <span>{{ detailText(record) }}</span>
        </template>
        <template #state="{ record }">
          <a-tag :color="record.state === 'open' ? 'red' : record.state === 'waived' ? 'orange' : 'green'" size="small">
            {{ record.state }}
          </a-tag>
        </template>
        <template #last_seen_at="{ record }">
          {{ formatTime(record.last_seen_at) }}
        </template>
        <template #empty>
          <a-empty description="该表单暂无 F3 配置检查项；可到「配置检查 → 表单配置」执行全环境检查" />
        </template>
      </a-table>
    </a-spin>
  </a-drawer>
</template>

<style scoped>
.summary { margin-bottom: 12px; color: var(--color-text-3); font-size: 12px; }
</style>
