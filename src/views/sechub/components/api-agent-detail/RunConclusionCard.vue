<script setup lang="ts">
import type {
  AgentAudit,
  AgentCandidate,
  AgentChecklist,
  AgentCoverageGap,
  AgentDispatch,
  AgentFinding,
  AgentPipelineView,
  AgentResult,
} from '@/types/api-agent'
import { computed } from 'vue'
import { overallRunStatus, summarizeAgentRun } from '@/views/sechub/composables/agentRunResultRules'
import { splitSummaryParagraphs } from '@/views/sechub/composables/auditSummary'
import { auditVerdictMeta, nextActionLabel, stageLabel, stageStatusMeta } from '../apiAgentShared'

const props = defineProps<{
  dispatch?: AgentDispatch
  pipeline?: AgentPipelineView | null
  latestAudit?: AgentAudit | null
  checklist?: AgentChecklist | null
  results?: AgentResult[]
  findings?: AgentFinding[]
  coverageGaps?: AgentCoverageGap[]
  candidates?: AgentCandidate[]
}>()

const verdict = computed(() => overallRunStatus(props.dispatch, props.latestAudit))
const metrics = computed(() => summarizeAgentRun({
  dispatch: props.dispatch,
  checklist: props.checklist,
  results: props.results,
  findings: props.findings,
  coverageGaps: props.coverageGaps,
  candidates: props.candidates,
}))

const summary = computed(() => {
  const auditSummary = props.latestAudit?.summary?.trim()
  if (auditSummary) {
    const paragraphs = splitSummaryParagraphs(auditSummary)
    return paragraphs[0] || auditSummary
  }
  if (!props.dispatch)
    return ''
  const status = (props.dispatch.status || '').trim()
  const failedReason = props.dispatch.failed_reason?.trim()
  if (failedReason && !['failed', 'timeout', 'stopped'].includes(status))
    return failedReason
  return '暂无审计摘要，详见「测试明细」与「审计与缺陷」'
})

type KpiTone = 'neutral' | 'ok' | 'bad' | 'warn' | 'muted'
interface KpiItem {
  key: string
  label: string
  value: string | number
  hint: string
  tone: KpiTone
}

const kpis = computed<KpiItem[]>(() => {
  const m = metrics.value
  const checklistValue = m.checklistTotal ? `${m.checklistPassed + m.checklistNa}/${m.checklistTotal}` : '—'
  const checklistHint = m.checklistTotal
    ? `未通过 ${m.checklistFail} · 待确认 ${m.checklistReview}${m.checklistUncovered ? ` · 未覆盖 ${m.checklistUncovered}` : ''}`
    : '检查项尚未生成'
  const checklistTone: KpiTone = m.checklistFail > 0
    ? 'bad'
    : (m.checklistReview > 0 || m.checklistUncovered > 0 ? 'warn' : (m.checklistTotal ? 'ok' : 'muted'))
  const pendingTotal = m.openFindings + m.coverageGaps
  return [
    {
      key: 'apis',
      label: '候选 API',
      value: m.apiTotal,
      hint: m.appCount ? `${m.appCount} 个应用` : '按本轮派发范围',
      tone: 'neutral',
    },
    {
      key: 'checklist',
      label: '检查项（通过/不涉及）',
      value: checklistValue,
      hint: checklistHint,
      tone: checklistTone,
    },
    {
      key: 'cases',
      label: '用例',
      value: m.caseTotal,
      hint: `已评审 ${m.approvedTotal} · PASS ${m.resultPass} / FAIL ${m.resultFail}`,
      tone: 'neutral',
    },
    {
      key: 'vuln',
      label: '确认漏洞',
      value: m.resultTotal ? m.truePositive : '—',
      hint: m.resultTotal ? `最新试跑复核 ${m.resultTotal} 条` : '暂无试跑结果',
      tone: m.truePositive > 0 ? 'bad' : (m.resultTotal ? 'ok' : 'muted'),
    },
    {
      key: 'gaps',
      label: '待办与缺口',
      value: pendingTotal,
      hint: `待处理问题 ${m.openFindings} · 覆盖缺口 ${m.coverageGaps}`,
      tone: pendingTotal > 0 ? 'warn' : 'ok',
    },
  ]
})
</script>

<template>
  <div class="conclusion-card" :class="`tone-${verdict.color}`">
    <div class="top-row">
      <span class="verdict-pill">{{ verdict.label }}</span>
      <span class="verdict-detail">{{ verdict.detail }}</span>
      <a-tag
        v-if="latestAudit"
        :color="auditVerdictMeta(latestAudit.verdict).color"
        size="small"
      >
        最新审计 R{{ latestAudit.round }} · {{ auditVerdictMeta(latestAudit.verdict).label }}
      </a-tag>
      <span v-if="pipeline" class="stage-hint">
        阶段：{{ stageLabel(pipeline.stage) }} / {{ stageStatusMeta(pipeline.stage_status).label }} · 下一步：{{ nextActionLabel(pipeline.next_action) }}
      </span>
      <div class="spacer" />
      <a-tooltip :content="summary || '暂无摘要'" :disabled="!summary" mini>
        <span class="summary-text">{{ summary || '暂无摘要' }}</span>
      </a-tooltip>
    </div>
    <div class="kpi-grid">
      <div v-for="item in kpis" :key="item.key" class="kpi-card" :class="`tone-${item.tone}`">
        <div class="kpi-label">
          {{ item.label }}
        </div>
        <div class="kpi-value">
          {{ item.value }}
        </div>
        <div class="kpi-hint" :title="item.hint">
          {{ item.hint }}
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.conclusion-card {
  flex-shrink: 0;
  padding: 10px 14px;
  margin-bottom: 8px;
  background: var(--color-bg-2);
  border: 1px solid var(--color-border-2);
  border-left: 4px solid var(--color-border-3);
  border-radius: 6px;
}
.top-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.verdict-pill {
  display: inline-flex;
  align-items: center;
  padding: 3px 12px;
  font-size: 14px;
  font-weight: 600;
  border-radius: 999px;
}
.tone-green {
  border-left-color: rgb(var(--green-6));
}
.tone-green .verdict-pill {
  color: rgb(var(--green-6));
  background: var(--color-success-light-1);
}
.tone-red {
  border-left-color: rgb(var(--red-6));
}
.tone-red .verdict-pill {
  color: rgb(var(--red-6));
  background: var(--color-danger-light-1);
}
.tone-orange {
  border-left-color: rgb(var(--orange-6));
}
.tone-orange .verdict-pill {
  color: rgb(var(--orange-6));
  background: var(--color-warning-light-1);
}
.tone-blue {
  border-left-color: rgb(var(--arcoblue-6));
}
.tone-blue .verdict-pill {
  color: rgb(var(--arcoblue-6));
  background: var(--color-primary-light-1);
}
.tone-gray {
  border-left-color: var(--color-border-3);
}
.tone-gray .verdict-pill {
  color: var(--color-text-2);
  background: var(--color-fill-2);
}
.verdict-detail {
  color: var(--color-text-2);
  font-size: 12px;
}
.stage-hint {
  color: var(--color-text-3);
  font-size: 12px;
}
.spacer {
  flex: 1;
  min-width: 8px;
}
.summary-text {
  max-width: 42%;
  overflow: hidden;
  color: var(--color-text-2);
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 8px;
  margin-top: 8px;
}
.kpi-card {
  padding: 6px 10px;
  background: var(--color-fill-1);
  border-left: 2px solid var(--color-border-2);
  border-radius: 4px;
}
.kpi-label {
  color: var(--color-text-3);
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.kpi-value {
  margin-top: 2px;
  color: var(--color-text-1);
  font-size: 18px;
  font-weight: 600;
  line-height: 1.2;
}
.kpi-hint {
  margin-top: 2px;
  overflow: hidden;
  color: var(--color-text-3);
  font-size: 11px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.kpi-card.tone-ok {
  border-left-color: rgb(var(--green-6));
}
.kpi-card.tone-bad {
  border-left-color: rgb(var(--red-6));
}
.kpi-card.tone-bad .kpi-value {
  color: rgb(var(--red-6));
}
.kpi-card.tone-warn {
  border-left-color: rgb(var(--orange-6));
}
.kpi-card.tone-warn .kpi-value {
  color: rgb(var(--orange-6));
}
.kpi-card.tone-muted {
  border-left-color: var(--color-border-3);
}
.kpi-card.tone-muted .kpi-value {
  color: var(--color-text-3);
}
</style>
