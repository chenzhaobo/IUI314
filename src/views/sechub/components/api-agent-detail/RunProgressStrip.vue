<script setup lang="ts">
import type { AgentPipelineStep } from '@/types/api-agent'
import type { GateItem } from '@/views/sechub/composables/useApiAgentRunDetail'
import { gateMeta } from '../apiAgentShared'

defineProps<{
  steps: AgentPipelineStep[]
  gates: GateItem[]
}>()

function gateRound(g: GateItem): number | undefined {
  return g.value?.trial_round ?? g.value?.round
}
</script>

<template>
  <div class="progress-strip">
    <a-steps v-if="steps.length" size="small" class="strip-steps">
      <a-step v-for="s in steps" :key="s.key" :title="s.label" :status="s.status" />
    </a-steps>
    <a-space wrap :size="6" class="strip-gates">
      <a-tag v-for="g in gates" :key="g.key" :color="gateMeta(g.value?.status).color" size="small">
        {{ g.label }}：{{ gateMeta(g.value?.status).label }}
        <template v-if="gateRound(g)">
          R{{ gateRound(g) }}
        </template>
      </a-tag>
    </a-space>
  </div>
</template>

<style scoped>
.progress-strip {
  flex-shrink: 0;
  padding: 8px 4px 10px;
  margin-bottom: 4px;
  border-bottom: 1px solid var(--color-border-2);
}
.strip-steps { margin-bottom: 8px; }
.strip-gates { max-height: 28px; overflow: hidden; }
</style>
