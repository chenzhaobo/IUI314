<script setup lang="ts">
import type { TableData } from '@arco-design/web-vue'
import type { AgentCase, AgentResult, AgentRunDefect, CaseDetailRow } from '@/types/api-agent'
import { computed, ref } from 'vue'
import { resultVerdictMeta, REVIEW_VERDICT_HINTS, TRIAL_VERDICT_HINTS } from '../apiAgentShared'
import ApiCaseDetailDrawer from '../ApiCaseDetailDrawer.vue'
import ResultEvidenceDrawer from '../ResultEvidenceDrawer.vue'

const props = defineProps<{
  cases: AgentCase[]
  /** 最近一轮试跑的结果（与「试跑与复核」页签同源），按 case_id 关联 */
  results?: AgentResult[]
  resultsTrialRunId?: string | null
  /** 本派发自动创建的缺陷（详情弹窗的 ApiSecDefect.byRun 结果），按 case_code 匹配 */
  defects?: AgentRunDefect[]
}>()

const detailVisible = ref(false)
const selected = ref<CaseDetailRow | null>(null)

function open(record: TableData) {
  selected.value = record as unknown as CaseDetailRow
  detailVisible.value = true
}

// 执行详情抽屉：脚本 / 请求响应断言 / 关联缺陷
const evidenceVisible = ref(false)
const evidenceResult = ref<AgentResult | null>(null)
function openResultDetail(record: TableData) {
  const result = resultOf(record)
  if (!result)
    return
  evidenceResult.value = result
  evidenceVisible.value = true
}

function reviewMeta(status?: string | null) {
  switch (status) {
    case 'approved': return { label: '已通过', color: 'green' }
    case 'rejected': return { label: '已驳回', color: 'red' }
    default: return { label: '待评审', color: 'gray' }
  }
}

/** 断言引擎的执行结论：通过/未通过只是断言结果，是否真安全看复核结论。 */
const EXEC_VERDICT_META: Record<string, { label: string, color: string }> = {
  PASS: { label: '通过', color: 'green' },
  FAIL: { label: '未通过', color: 'red' },
  REVIEW: { label: '待判定', color: 'orange' },
  BLOCKED: { label: '阻塞', color: 'gray' },
  ERROR: { label: '执行错误', color: 'purple' },
}

function execMeta(verdict?: string | null) {
  return EXEC_VERDICT_META[verdict || ''] || { label: verdict || '未执行', color: 'gray' }
}

const resultByCaseId = computed(() => {
  const map = new Map<string, AgentResult>()
  for (const r of props.results || []) {
    if (r.case_id && !map.has(r.case_id))
      map.set(r.case_id, r)
  }
  return map
})

function resultOf(record: TableData) {
  return resultByCaseId.value.get(String((record as unknown as AgentCase).id))
}

function trialHint(verdict?: string | null) {
  return (verdict && TRIAL_VERDICT_HINTS[verdict]) || '本轮没有这条用例的执行结果'
}

function reviewHint(verdict?: string | null) {
  return (verdict && REVIEW_VERDICT_HINTS[verdict]) || '待复核：尚未提交复核定性'
}

function reviewTooltip(record: TableData) {
  const result = resultOf(record)
  const hint = reviewHint(result?.review_verdict)
  const comment = result?.review_comment?.trim()
  return comment ? `${hint}：${comment}（点击查看执行证据）` : `${hint}（点击查看执行证据）`
}

const summary = computed(() => {
  const counts: Record<string, number> = { PASS: 0, FAIL: 0, REVIEW: 0, BLOCKED: 0, ERROR: 0, 未执行: 0 }
  for (const c of props.cases) {
    const r = resultByCaseId.value.get(c.id)
    const key = r?.verdict && counts[r.verdict] !== undefined ? r.verdict : '未执行'
    counts[key] += 1
  }
  return counts
})

const hasResults = computed(() => (props.results || []).length > 0)
</script>

<template>
  <div>
    <div class="pane-head">
      <div class="head-left">
        <span class="pane-title">用例</span>
        <a-tooltip content="本轮 Agent 生成/回写的用例（含脚本绑定与测试点），点击任意行查看用例详情与脚本内容。执行结果取自最近一轮试跑：通过/未通过只是断言结果，是否真安全以复核结论为准。" mini>
          <icon-info-circle class="info-icon" />
        </a-tooltip>
      </div>
      <div class="result-tags">
        <template v-if="hasResults">
          <span class="muted">最近一轮 {{ resultsTrialRunId ? resultsTrialRunId.slice(-8) : '未知' }} · {{ cases.length }} 条</span>
          <a-tag v-if="summary.PASS" color="green" size="small">
            通过 {{ summary.PASS }}
          </a-tag>
          <a-tag v-if="summary.FAIL" color="red" size="small">
            未通过 {{ summary.FAIL }}
          </a-tag>
          <a-tag v-if="summary.REVIEW" color="orange" size="small">
            待判定 {{ summary.REVIEW }}
          </a-tag>
          <a-tag v-if="summary.BLOCKED" color="gray" size="small">
            阻塞 {{ summary.BLOCKED }}
          </a-tag>
          <a-tag v-if="summary.ERROR" color="purple" size="small">
            执行错误 {{ summary.ERROR }}
          </a-tag>
          <a-tag v-if="summary['未执行']" color="gray" size="small">
            未执行 {{ summary['未执行'] }}
          </a-tag>
        </template>
        <a-tag v-else color="gray" size="small">
          尚无试跑结果
        </a-tag>
      </div>
    </div>
    <a-table :data="cases" :pagination="false" row-key="id" size="small" :scroll="{ x: 1880, y: 400 }" class="case-table" @row-click="open">
      <template #columns>
        <a-table-column title="用例标题" :width="340" ellipsis tooltip>
          <template #cell="{ record }">
            <div class="case-title" :title="record.title || record.test_point || ''">
              {{ record.title || record.test_point || '--' }}
            </div>
            <div class="case-code">
              {{ record.case_code || record.id?.slice(-8) }}
            </div>
          </template>
        </a-table-column>
        <a-table-column title="接口" data-index="api_path" :width="200" ellipsis tooltip />
        <a-table-column title="类型" data-index="test_type" :width="100" />
        <a-table-column title="角色" data-index="test_role" :width="70" />
        <a-table-column :width="110">
          <template #title>
            <a-tooltip content="断言引擎的原始执行结论（最近一轮试跑）">
              <span>执行结果</span>
            </a-tooltip>
          </template>
          <template #cell="{ record }">
            <a-tooltip :content="`${trialHint(resultOf(record)?.verdict)}（点击查看执行证据）`">
              <a-tag
                :color="execMeta(resultOf(record)?.verdict).color"
                :style="{ cursor: resultOf(record) ? 'pointer' : undefined }"
                @click.stop="openResultDetail(record)"
              >
                {{ execMeta(resultOf(record)?.verdict).label }}
              </a-tag>
            </a-tooltip>
          </template>
        </a-table-column>
        <a-table-column :width="120">
          <template #title>
            <a-tooltip content="AI 读证据后的定性；未复核的结果不允许 API 判 passed">
              <span>复核结论</span>
            </a-tooltip>
          </template>
          <template #cell="{ record }">
            <a-tooltip :content="reviewTooltip(record)">
              <a-tag
                :color="resultVerdictMeta(resultOf(record)?.review_verdict ?? undefined).color"
                :style="{ cursor: resultOf(record) ? 'pointer' : undefined }"
                @click.stop="openResultDetail(record)"
              >
                {{ resultVerdictMeta(resultOf(record)?.review_verdict ?? undefined).label }}
              </a-tag>
            </a-tooltip>
          </template>
        </a-table-column>
        <a-table-column title="复核意见" :width="260" ellipsis tooltip>
          <template #cell="{ record }">
            {{ resultOf(record)?.review_comment || '--' }}
          </template>
        </a-table-column>
        <a-table-column title="HTTP / 耗时" :width="120">
          <template #cell="{ record }">
            <span v-if="resultOf(record)">
              {{ resultOf(record)?.http_status ?? '--' }} / {{ resultOf(record)?.elapsed_ms ?? '--' }}ms
            </span>
            <span v-else>--</span>
          </template>
        </a-table-column>
        <a-table-column title="测试点" data-index="test_point" :width="260" ellipsis tooltip />
        <a-table-column title="脚本" data-index="script_path" :width="170" ellipsis tooltip />
        <a-table-column title="评审" :width="90">
          <template #cell="{ record }">
            <a-tag :color="reviewMeta(record.review_status).color">
              {{ reviewMeta(record.review_status).label }}
            </a-tag>
          </template>
        </a-table-column>
      </template>
      <template #empty>
        <a-empty description="本轮暂无用例" />
      </template>
    </a-table>
    <ApiCaseDetailDrawer v-model:visible="detailVisible" :row="selected" />
    <ResultEvidenceDrawer
      v-model:visible="evidenceVisible"
      :run-id="resultsTrialRunId || null"
      :result-id="evidenceResult?.result_id || null"
      :script-path="evidenceResult?.script_path || null"
      :case-code="evidenceResult?.case_code || null"
      :defects="defects || []"
    />
  </div>
</template>

<style scoped>
.pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.head-left {
  display: flex;
  align-items: center;
  gap: 6px;
}
.pane-title {
  color: var(--color-text-1);
  font-size: 14px;
  font-weight: 600;
}
.info-icon {
  color: var(--color-text-3);
  cursor: help;
}
.result-tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.muted {
  color: var(--color-text-3);
  font-size: 12px;
}
.case-table { cursor: pointer; }
.case-title {
  overflow: hidden;
  color: var(--color-text-1);
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.case-code {
  margin-top: 1px;
  color: var(--color-text-3);
  font-family: var(--font-mono, monospace);
  font-size: 11px;
}
</style>
