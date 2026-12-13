<script setup lang="ts">
/**
 * Agent 任务详情弹窗：七页签（概览/静态补审/试跑与复核/评审与缺口/审计报告/缺陷报告/工作日志）。
 * 数据与动作都在 useApiAgentRunDetail；本组件只渲染壳与页签。
 * 壳固定 top + body 定高 + 内容区独立滚动：切页签/滚动时顶部 nav 相对视窗恒定。
 */
import { toRef, watch } from 'vue'
import { useApiAgentRunDetail } from '@/views/sechub/composables/useApiAgentRunDetail'
import RunAuditReportPane from './api-agent-detail/RunAuditReportPane.vue'
import RunCasePane from './api-agent-detail/RunCasePane.vue'
import RunCustomAuditPane from './api-agent-detail/RunCustomAuditPane.vue'
import RunDefectReportPane from './api-agent-detail/RunDefectReportPane.vue'
import RunFindingsPane from './api-agent-detail/RunFindingsPane.vue'
import RunJournalPane from './api-agent-detail/RunJournalPane.vue'
import RunOverviewPane from './api-agent-detail/RunOverviewPane.vue'
import RunProgressStrip from './api-agent-detail/RunProgressStrip.vue'
import RunRequirementPane from './api-agent-detail/RunRequirementPane.vue'
import RunTimingPanel from './api-agent-detail/RunTimingPanel.vue'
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
  auditHistory,
  gateItems,
  steps,
  defectReports,
  defectRelated,
  defectReportsLoading,
  load,
  fetchAuditMd,
  loadDefectReports,
  onTrialRunChange,
} = useApiAgentRunDetail(toRef(props, 'visible'), toRef(props, 'runId'))

// 缺陷报告页签首次激活时懒加载本派发的自动缺陷。
watch(activeTab, (tab) => {
  if (tab === 'defect-report' && !defectReports.value.length)
    void loadDefectReports()
})

function close() {
  emit('update:visible', false)
}
</script>

<template>
  <a-modal
    :visible="visible"
    width="85%"
    :footer="false"
    :align-center="false"
    wrap-class-name="agent-detail-wrap"
    :body-style="{ height: 'calc(100vh - 160px)', boxSizing: 'border-box', overflow: 'hidden', display: 'flex', flexDirection: 'column' }"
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
    <a-spin :loading="loading" class="detail-spin">
      <RunProgressStrip v-if="detail" :steps="steps" :gates="gateItems" />
      <a-tabs v-if="detail" v-model:active-key="activeTab" lazy-load class="detail-tabs">
        <a-tab-pane key="overview" title="概览">
          <RunOverviewPane :dispatch="dispatch" :pipeline="pipeline" :latest-audit="latestAudit" :candidates="detail.candidates || []" :contexts="detail.contexts || []" />
        </a-tab-pane>
        <a-tab-pane key="requirement" title="需求">
          <RunRequirementPane
            :dispatch="dispatch"
            :contexts="detail.contexts || []"
            :contexts-missing="detail.contexts_missing || []"
            :run-id="runId"
            @refresh="load"
          />
        </a-tab-pane>
        <a-tab-pane key="cases" title="用例">
          <RunCasePane :cases="detail.cases || []" :results="detail.results || []" :results-trial-run-id="detail.results_trial_run_id" />
        </a-tab-pane>
        <a-tab-pane key="custom-audit" title="静态补审">
          <RunCustomAuditPane :overview="detail.custom_audit" :candidates="detail.candidates || []" />
        </a-tab-pane>
        <a-tab-pane key="trial" title="试跑与复核">
          <RunTrialReviewPane
            :trial-runs="detail.trial_runs || []"
            :results="detail.results || []"
            :cases="detail.cases || []"
            :selected-trial-run-id="selectedTrialRunId"
            :results-trial-run-id="detail.results_trial_run_id"
            @change="onTrialRunChange"
          />
        </a-tab-pane>
        <a-tab-pane key="findings" title="评审与缺口">
          <RunFindingsPane :findings="detail.findings || []" :coverage-gaps="detail.coverage_gaps || []" />
        </a-tab-pane>
        <a-tab-pane key="audit" title="审计报告">
          <RunAuditReportPane
            :latest-audit="latestAudit"
            :audit-history="auditHistory"
            :report-md="detail.report_md"
            :run-id="runId"
            :fetch-audit-md="fetchAuditMd"
          />
        </a-tab-pane>
        <a-tab-pane key="defect-report" title="缺陷报告">
          <RunDefectReportPane :defects="defectReports" :loading="defectReportsLoading" :related="defectRelated" @reload="loadDefectReports" />
        </a-tab-pane>
        <a-tab-pane key="journal" title="工作日志">
          <RunTimingPanel :timings="pipeline?.timings" :sessions="pipeline?.sessions || []" />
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

<style>
/* 弹窗 teleport 到 body；wrap-class-name 不在 DOM 祖先链上，故直接用本弹窗独有类名定壳与独立滚动区。 */
.detail-spin { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.detail-spin > .arco-spin-children { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.detail-tabs { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.detail-tabs > .arco-tabs-nav { flex-shrink: 0; }
/* 内容区定高不滚，改由每个页签 pane 独立滚动，长报告（审计/缺陷）才能滚到底。
   Arco 结构：content > content-list(flex) > content-item > pane，逐层定高才能约束 pane。 */
.detail-tabs > .arco-tabs-content { flex: 1; min-height: 0; overflow: hidden; }
.detail-tabs .arco-tabs-content-list { height: 100%; }
.detail-tabs .arco-tabs-content-item { height: 100%; }
.detail-tabs .arco-tabs-pane { height: 100%; overflow-y: auto; overflow-x: hidden; }
</style>
