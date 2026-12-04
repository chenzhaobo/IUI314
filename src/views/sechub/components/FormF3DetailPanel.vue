<script setup lang="ts">
/** F3 元数据配置检查明细（M01-M05，M04 展开到操作级）；按表单矩阵与结果流水共用。 */
import type { FormF3Detail, FormF3DetailItem, FormF3DetailRule, FormF3DetailSummary } from '@/types/sechub-test-results'
import { computed, ref, watch } from 'vue'

import { formatTime } from '@/hooks'
import { fetchFormF3Detail } from '../services/formTestService'

const props = withDefaults(defineProps<{
  formNumber: string
  envId?: string
}>(), { envId: '' })

const loading = ref(false)
const detail = ref<FormF3Detail | null>(null)

const emptySummary: FormF3DetailSummary = {
  rule_count: 0,
  open_rules: 0,
  object_count: 0,
  open_objects: 0,
  info_open_objects: 0,
  na_objects: 0,
  operation_count: 0,
  operation_open_count: 0,
}
const rules = computed(() => detail.value?.rules || [])
const summary = computed(() => detail.value?.summary || emptySummary)

const columns = [
  { title: '操作 / 对象', width: 190, slotName: 'object' },
  { title: '状态', width: 110, slotName: 'state' },
  { title: '检查结果', slotName: 'result' },
  { title: '最近检查', width: 185, slotName: 'last_seen_at' },
]

function stateColor(state: string): string {
  if (state === 'open')
    return 'red'
  if (state === 'info')
    return 'gray'
  if (state === 'waived')
    return 'orange'
  if (state === 'pass')
    return 'green'
  return 'gray'
}
function stateLabel(state: string): string {
  return { open: '待处理', info: '统计', waived: '已豁免', pass: '通过', na: '不涉及' }[state] || state
}
function itemStateLabel(rule: FormF3DetailRule, item: FormF3DetailItem): string {
  if (rule.in_conclusion === false && item.state === 'open')
    return '统计'
  return stateLabel(item.state)
}
function operationText(item: FormF3DetailItem): string {
  if (item.object_name && item.object_name.trim())
    return item.object_name
  if (item.object_type === 'form_op' || item.object_key.includes(':'))
    return item.object_key.split(':').slice(1).join(':') || '表单操作'
  return '表单级'
}
function resultText(item: FormF3DetailItem): string {
  if (item.rule_code === 'M04') {
    if (item.state === 'na')
      return '不涉及：表单没有这个操作'
    const evidence = item.evidence || {}
    const log = evidence.logEnable === true ? '已开启操作日志' : '未开启操作日志'
    return `${log}${evidence.permission_bound ? ' · 权限项已绑定' : ''}`
  }
  return item.hit ? '命中规则' : '未命中（通过）'
}

async function loadDetail() {
  if (!props.formNumber.trim() || !props.envId.trim()) {
    detail.value = null
    return
  }
  loading.value = true
  try {
    detail.value = await fetchFormF3Detail({ env_id: props.envId, form_number: props.formNumber })
  }
  finally {
    loading.value = false
  }
}

watch(() => [props.formNumber, props.envId], () => {
  void loadDetail()
}, { immediate: true })
</script>

<template>
  <a-spin :loading="loading" style="display: block">
    <template v-if="detail">
      <div class="scan-summary">
        <div class="stat">
          <div class="stat-num">
            {{ summary.rule_count }}
          </div>
          <div class="stat-label">
            检查项
          </div>
        </div>
        <div class="stat danger">
          <div class="stat-num">
            {{ summary.open_objects }}
          </div>
          <div class="stat-label">
            待处理对象
          </div>
        </div>
        <div v-if="summary.info_open_objects" class="stat muted">
          <div class="stat-num">
            {{ summary.info_open_objects }}
          </div>
          <div class="stat-label">
            统计项（不计入结论）
          </div>
        </div>
        <div class="stat">
          <div class="stat-num">
            {{ summary.operation_count }}
          </div>
          <div class="stat-label">
            敏感操作
          </div>
        </div>
        <div class="stat muted">
          <div class="stat-num">
            {{ summary.na_objects }}
          </div>
          <div class="stat-label">
            不涉及
          </div>
        </div>
      </div>

      <div class="scan-note">
        M04 只检查 6 个敏感操作（删除、审核、反审核、导出、导入、打印），不是表单全部按钮；未列出的按钮不在该规则范围内。M05 仅作统计，不参与通过/不通过结论。
      </div>

      <div v-for="rule in rules" :key="rule.rule_code" class="rule-card">
        <div class="rule-head">
          <div class="rule-title">
            <span class="rule-code">{{ rule.rule_code }}</span>
            <span>{{ rule.rule_title }}</span>
          </div>
          <div class="rule-meta">
            <a-tag :color="stateColor(rule.state)" size="small">
              {{ stateLabel(rule.state) }}
            </a-tag>
            <span>{{ rule.count }} 个检查对象</span>
            <span v-if="rule.pending_count" class="rule-open">待处理 {{ rule.pending_count }}</span>
            <span v-if="rule.in_conclusion === false && rule.open_count" class="rule-info">统计 {{ rule.open_count }}</span>
          </div>
        </div>
        <div class="rule-desc">
          {{ rule.rule_code === 'M04' ? '检查 6 个敏感操作是否开启操作日志；未开启的操作无法追溯。' : rule.rule_description }}
          <span v-if="rule.in_conclusion === false">（统计项，不参与结论）</span>
        </div>
        <a-table :data="rule.items" :columns="columns" :pagination="false" row-key="id" size="small">
          <template #object="{ record }">
            <span>{{ operationText(record) }}</span>
            <div v-if="record.rule_code === 'M04'" class="object-key">
              {{ record.object_key }}
            </div>
          </template>
          <template #state="{ record }">
            <a-tag :color="rule.in_conclusion === false && record.state === 'open' ? 'gray' : stateColor(record.state)" size="small">
              {{ itemStateLabel(rule, record) }}
            </a-tag>
          </template>
          <template #result="{ record }">
            <span :class="{ 'result-open': record.state === 'open' && rule.in_conclusion !== false }">{{ resultText(record) }}</span>
          </template>
          <template #last_seen_at="{ record }">
            {{ formatTime(record.last_seen_at) }}
          </template>
        </a-table>
      </div>
    </template>
    <a-empty v-else-if="!loading" description="该表单暂无 F3 检查结果；可在表单概览勾选 F3 执行一次检查" />
  </a-spin>
</template>

<style scoped>
.scan-summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 12px; margin-bottom: 12px; }
.stat { padding: 12px 14px; background: #fff; border-radius: 8px; border-left: 3px solid var(--color-primary); }
.stat.danger { border-left-color: rgb(var(--danger-6)); }
.stat.muted { border-left-color: var(--color-border-3); }
.stat-num { font-size: 22px; font-weight: 700; line-height: 1.2; color: var(--color-text-1); }
.stat-label { margin-top: 4px; color: var(--color-text-3); font-size: 12px; }
.scan-note { margin-bottom: 12px; padding: 10px 12px; color: var(--color-text-2); font-size: 12px; line-height: 1.6; background: #fff; border-radius: 8px; }
.rule-card { margin-bottom: 12px; padding: 14px 16px; background: #fff; border-radius: 8px; }
.rule-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.rule-title { display: flex; align-items: center; gap: 8px; font-weight: 600; color: var(--color-text-1); }
.rule-code { display: inline-flex; min-width: 44px; justify-content: center; padding: 1px 8px; color: var(--color-text-2); font-size: 12px; font-weight: 500; background: var(--color-fill-2); border-radius: 4px; }
.rule-meta { display: flex; align-items: center; gap: 10px; color: var(--color-text-3); font-size: 12px; }
.rule-open { color: rgb(var(--danger-6)); }
.rule-info { color: var(--color-text-3); }
.rule-desc { margin: 8px 0 10px; color: var(--color-text-3); font-size: 12px; line-height: 1.6; }
.object-key { margin-top: 2px; color: var(--color-text-3); font-size: 11px; }
.result-open { color: rgb(var(--danger-6)); font-weight: 600; }
</style>
