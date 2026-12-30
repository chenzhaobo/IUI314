<script setup lang="ts">
import type {
  AgentAudit,
  AgentCoverageGap,
  AgentFinding,
  AgentRunDefect,
  AgentRunDefectRelated,
} from '@/types/api-agent'
import { computed, ref, watch } from 'vue'
import { auditVerdictMeta } from '../apiAgentShared'
import RunAuditReportPane from './RunAuditReportPane.vue'
import RunDefectReportPane from './RunDefectReportPane.vue'
import RunFindingsPane from './RunFindingsPane.vue'

const props = defineProps<{
  latestAudit?: AgentAudit | null
  auditHistory: AgentAudit[]
  reportMd?: string | null
  runId: string
  fetchAuditMd: (auditId: string) => Promise<AgentAudit | null>
  defects: AgentRunDefect[]
  defectsLoading: boolean
  defectRelated?: AgentRunDefectRelated | null
  focusDefectId?: string
  findings: AgentFinding[]
  coverageGaps: AgentCoverageGap[]
}>()

const emit = defineEmits<{
  reloadDefects: []
  findingsChanged: []
}>()

type Section = 'audit' | 'defects' | 'findings'
const section = ref<Section>(props.focusDefectId ? 'defects' : 'audit')
const openFindings = computed(() => props.findings.filter(item => item.status === 'open').length)

watch(() => props.focusDefectId, (value) => {
  if (value)
    section.value = 'defects'
}, { immediate: true })
</script>

<template>
  <div class="audit-defect-pane">
    <div class="section-bar">
      <a-radio-group v-model="section" type="button" size="small">
        <a-radio value="audit">
          审计报告
        </a-radio>
        <a-radio value="defects">
          缺陷报告 {{ defects.length }}
        </a-radio>
        <a-radio value="findings">
          评审与缺口 {{ openFindings }}/{{ findings.length }}
        </a-radio>
      </a-radio-group>
      <div class="spacer" />
      <a-tag
        v-if="latestAudit"
        :color="auditVerdictMeta(latestAudit.verdict).color"
        size="small"
      >
        最新审计 R{{ latestAudit.round }} · {{ auditVerdictMeta(latestAudit.verdict).label }}
      </a-tag>
    </div>

    <RunAuditReportPane
      v-if="section === 'audit'"
      :latest-audit="latestAudit"
      :audit-history="auditHistory"
      :report-md="reportMd"
      :run-id="runId"
      :fetch-audit-md="fetchAuditMd"
    />
    <RunDefectReportPane
      v-else-if="section === 'defects'"
      :defects="defects"
      :loading="defectsLoading"
      :related="defectRelated"
      :focus-defect-id="focusDefectId"
      @reload="emit('reloadDefects')"
    />
    <RunFindingsPane
      v-else
      :findings="findings"
      :coverage-gaps="coverageGaps"
      :run-id="runId"
      @changed="emit('findingsChanged')"
    />
  </div>
</template>

<style scoped>
.section-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}
.spacer {
  flex: 1;
}
</style>
