<script setup lang="ts">
import type {
  AgentCandidate,
  AgentCase,
  AgentCustomAuditOverview,
  AgentDispatch,
  AgentPipelineView,
  AgentResult,
  AgentRunContext,
  AgentRunDefect,
} from '@/types/api-agent'
import { ref } from 'vue'
import RunCasePane from './RunCasePane.vue'
import RunCustomAuditPane from './RunCustomAuditPane.vue'
import RunJournalPane from './RunJournalPane.vue'
import RunRequirementPane from './RunRequirementPane.vue'
import RunTimingPanel from './RunTimingPanel.vue'

defineProps<{
  dispatch?: AgentDispatch
  pipeline?: AgentPipelineView | null
  contexts: AgentRunContext[]
  contextsMissing: string[]
  runId: string
  cases: AgentCase[]
  results: AgentResult[]
  resultsTrialRunId?: string | null
  defects?: AgentRunDefect[]
  customAudit?: AgentCustomAuditOverview | null
  candidates: AgentCandidate[]
}>()

const emit = defineEmits<{
  refresh: []
  triggered: []
}>()

type Section = 'requirement' | 'cases' | 'custom-audit' | 'journal'
const section = ref<Section>('requirement')
</script>

<template>
  <div class="process-pane">
    <div class="section-bar">
      <a-radio-group v-model="section" type="button" size="small">
        <a-radio value="requirement">
          需求
        </a-radio>
        <a-radio value="cases">
          用例 {{ cases.length }}
        </a-radio>
        <a-radio value="custom-audit">
          静态补审 {{ candidates.length }}
        </a-radio>
        <a-radio value="journal">
          工作日志 {{ pipeline?.journal?.length || 0 }}
        </a-radio>
      </a-radio-group>
    </div>

    <RunRequirementPane
      v-if="section === 'requirement'"
      :dispatch="dispatch"
      :contexts="contexts"
      :contexts-missing="contextsMissing"
      :run-id="runId"
      @refresh="emit('refresh')"
    />
    <RunCasePane
      v-else-if="section === 'cases'"
      :cases="cases"
      :results="results"
      :results-trial-run-id="resultsTrialRunId"
      :defects="defects || []"
    />
    <RunCustomAuditPane
      v-else-if="section === 'custom-audit'"
      :overview="customAudit"
      :candidates="candidates"
      :run-id="runId"
      @triggered="emit('triggered')"
    />
    <div v-else>
      <RunTimingPanel :timings="pipeline?.timings" :sessions="pipeline?.sessions || []" />
      <RunJournalPane :journal="pipeline?.journal || []" />
    </div>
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
</style>
