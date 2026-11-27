<script setup lang="ts">
import type { AgentAudit, AgentDispatch, AgentPipelineView } from '@/types/api-agent'
import { auditVerdictMeta, modeMeta, nextActionLabel, stageLabel, statusMeta } from '../apiAgentShared'

defineProps<{
  dispatch?: AgentDispatch
  pipeline?: AgentPipelineView | null
  latestAudit?: AgentAudit | null
}>()
</script>

<template>
  <div>
    <a-descriptions :column="3" bordered size="small">
      <a-descriptions-item label="任务编码">
        {{ dispatch?.task_code || '--' }}
      </a-descriptions-item>
      <a-descriptions-item label="任务名称" :span="2">
        {{ dispatch?.task_name || '--' }}
      </a-descriptions-item>
      <a-descriptions-item label="状态">
        <a-tag :color="statusMeta(dispatch?.status).color">
          {{ statusMeta(dispatch?.status).label }}
        </a-tag>
      </a-descriptions-item>
      <a-descriptions-item label="流水线">
        <a-tag :color="modeMeta(dispatch?.pipeline_mode).color">
          {{ modeMeta(dispatch?.pipeline_mode).label }}
        </a-tag>
        <span class="hint">{{ stageLabel(pipeline?.stage) }} / {{ pipeline?.stage_status }}</span>
      </a-descriptions-item>
      <a-descriptions-item label="下一步">
        {{ nextActionLabel(pipeline?.next_action) }}
      </a-descriptions-item>
      <a-descriptions-item label="候选 / 用例 / approved">
        {{ dispatch?.candidate_total }} / {{ dispatch?.case_cnt }} / {{ dispatch?.approved_cnt }}
      </a-descriptions-item>
      <a-descriptions-item label="试跑轮次">
        {{ dispatch?.trial_round || 0 }}
      </a-descriptions-item>
      <a-descriptions-item label="Findings / 覆盖缺口">
        {{ dispatch?.finding_cnt || 0 }} / {{ dispatch?.coverage_gap_cnt || 0 }}
      </a-descriptions-item>
      <a-descriptions-item label="最新审计">
        <a-tag v-if="latestAudit" :color="auditVerdictMeta(latestAudit.verdict).color">
          R{{ latestAudit.round }} · {{ auditVerdictMeta(latestAudit.verdict).label }}
        </a-tag>
        <span v-else>--</span>
      </a-descriptions-item>
      <a-descriptions-item label="失败原因" :span="3">
        {{ dispatch?.failed_reason || '--' }}
      </a-descriptions-item>
    </a-descriptions>

    <a-alert v-if="latestAudit?.summary" type="info" class="audit-summary" :title="`审计摘要（R${latestAudit.round}）`">
      {{ latestAudit.summary }}
    </a-alert>
  </div>
</template>

<style scoped>
.hint { margin-left: 8px; color: var(--color-text-3); font-size: 12px; }
.audit-summary { margin-top: 12px; }
</style>
