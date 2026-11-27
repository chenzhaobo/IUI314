<script setup lang="ts">
import type { AgentDispatch, AgentPipelineStep, AgentPipelineView } from '@/types/api-agent'
import type { GateItem } from '@/views/sechub/composables/useApiAgentRunDetail'
import { gateMeta, modeMeta, nextActionLabel, stageLabel, statusMeta } from '../apiAgentShared'

defineProps<{
  dispatch?: AgentDispatch
  pipeline?: AgentPipelineView | null
  steps: AgentPipelineStep[]
  gates: GateItem[]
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
      <a-descriptions-item label="失败原因" :span="3">
        {{ dispatch?.failed_reason || '--' }}
      </a-descriptions-item>
    </a-descriptions>

    <a-divider orientation="left">
      阶段与门禁
    </a-divider>
    <a-steps v-if="steps.length" size="small" class="steps">
      <a-step v-for="step in steps" :key="step.key" :title="step.label" :status="step.status" />
    </a-steps>
    <a-space wrap>
      <a-tag v-for="gate in gates" :key="gate.key" :color="gateMeta(gate.value?.status).color">
        {{ gate.label }}：{{ gateMeta(gate.value?.status).label }}
        <template v-if="gate.value?.round">
          R{{ gate.value.round }}
        </template>
      </a-tag>
    </a-space>
  </div>
</template>

<style scoped>
.hint { margin-left: 8px; color: var(--color-text-3); font-size: 12px; }
.steps { margin-bottom: 12px; }
</style>
