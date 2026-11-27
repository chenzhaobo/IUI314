<script setup lang="ts">
/**
 * Agent 任务详情弹窗：六页签（概览/静态补审/试跑与复核/评审与缺口/审计与报告/工作日志）。
 * 数据与动作都在 useApiAgentRunDetail；本组件只渲染壳与页签。
 */
import { toRef } from 'vue'
import { useApiAgentRunDetail } from '@/views/sechub/composables/useApiAgentRunDetail'
import RunAuditReportPane from './api-agent-detail/RunAuditReportPane.vue'
import RunCustomAuditPane from './api-agent-detail/RunCustomAuditPane.vue'
import RunFindingsPane from './api-agent-detail/RunFindingsPane.vue'
import RunJournalPane from './api-agent-detail/RunJournalPane.vue'
import RunOverviewPane from './api-agent-detail/RunOverviewPane.vue'
import RunTrialReviewPane from './api-agent-detail/RunTrialReviewPane.vue'
import { statusMeta } from './apiAgentShared'

const props = defineProps<{
  visible: boolean
  runId: string
}>()
const emit = defineEmits<{
  'update:visible': [value: boolean]
}>()

const {
  detail,
  loading,
  activeTab,
  selectedTrialRunId,
  dispatch,
  pipeline,
  latestAudit,
  gateItems,
  steps,
  trialOptions,
  load,
  onTrialRunChange,
  downloadAuditReport,
  downloadRunReport,
} = useApiAgentRunDetail(toRef(props, 'visible'), toRef(props, 'runId'))

function close() {
  emit('update:visible', false)
}
</script>

<template>
  <a-modal
    :visible="visible"
    width="85%"
    :footer="false"
    :body-style="{ maxHeight: '78vh', overflowY: 'auto' }"
    unmount-on-close
    @cancel="close"
  >
    <template #title>
      <div class="title-bar">
        <span class="title-text">Agent 任务详情 · {{ dispatch?.task_code || runId }}</span>
        <a-tag v-if="dispatch" :color="statusMeta(dispatch.status).color">
          {{ statusMeta(dispatch.status).label }}
        </a-tag>
        <a-button size="mini" type="outline" @click="load">
          刷新
        </a-button>
      </div>
    </template>
    <a-spin :loading="loading" style="display: block">
      <a-tabs v-if="detail" v-model:active-key="activeTab" lazy-load>
        <a-tab-pane key="overview" title="概览">
          <RunOverviewPane :dispatch="dispatch" :pipeline="pipeline" :steps="steps" :gates="gateItems" />
        </a-tab-pane>
        <a-tab-pane key="custom-audit" title="静态补审">
          <RunCustomAuditPane :overview="detail.custom_audit" :candidates="detail.candidates || []" />
        </a-tab-pane>
        <a-tab-pane key="trial" title="试跑与复核">
          <RunTrialReviewPane
            :trial-runs="detail.trial_runs || []"
            :results="detail.results || []"
            :cases="detail.cases || []"
            :trial-options="trialOptions"
            :selected-trial-run-id="selectedTrialRunId"
            :results-trial-run-id="detail.results_trial_run_id"
            @change="onTrialRunChange"
          />
        </a-tab-pane>
        <a-tab-pane key="findings" title="评审与缺口">
          <RunFindingsPane :findings="detail.findings || []" :coverage-gaps="detail.coverage_gaps || []" />
        </a-tab-pane>
        <a-tab-pane key="audit" title="审计与报告">
          <RunAuditReportPane
            :audit="latestAudit"
            :report-md="detail.report_md"
            :run-id="runId"
            @download-audit="downloadAuditReport"
            @download-report="downloadRunReport"
          />
        </a-tab-pane>
        <a-tab-pane key="journal" title="工作日志">
          <RunJournalPane :journal="pipeline?.journal || []" />
        </a-tab-pane>
      </a-tabs>
      <a-empty v-else-if="!loading" description="暂无详情" />
    </a-spin>
  </a-modal>
</template>

<style scoped>
.title-bar { display: flex; gap: 8px; align-items: center; }
.title-text { font-weight: 600; }
</style>
