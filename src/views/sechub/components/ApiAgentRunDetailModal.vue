<script setup lang="ts">
/**
 * Agent 任务详情弹窗：结论卡 + 5 个主视图（概览/检查项/测试明细/审计与缺陷/过程详情）。
 * 结果优先、过程后置；数据与动作都在 useApiAgentRunDetail。
 * 壳固定 top + body 定高 + 内容区独立滚动：切页签/滚动时顶部 nav 相对视窗恒定。
 */
import { Message } from '@arco-design/web-vue'
import { computed, ref, toRef, watch } from 'vue'
import { ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
import { postAction } from '@/hooks'
import { useApiAgentRunDetail } from '@/views/sechub/composables/useApiAgentRunDetail'
import RunAuditDefectPane from './api-agent-detail/RunAuditDefectPane.vue'
import RunChecklistPane from './api-agent-detail/RunChecklistPane.vue'
import RunConclusionCard from './api-agent-detail/RunConclusionCard.vue'
import RunOverviewPane from './api-agent-detail/RunOverviewPane.vue'
import RunProcessPane from './api-agent-detail/RunProcessPane.vue'
import RunProgressStrip from './api-agent-detail/RunProgressStrip.vue'
import RunTrialReviewPane from './api-agent-detail/RunTrialReviewPane.vue'
import { statusMeta } from './apiAgentShared'

const props = defineProps<{
  visible: boolean
  runId: string
  initialTab?: string
  focusDefectId?: string
}>()
const emit = defineEmits<{
  'update:visible': [value: boolean]
}>()

const {
  detail,
  checklist,
  loading,
  checklistLoading,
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
  loadChecklist,
  fetchAuditMd,
  loadDefectReports,
  onTrialRunChange,
} = useApiAgentRunDetail(toRef(props, 'visible'), toRef(props, 'runId'), () => props.initialTab)

const overrideVisible = ref(false)
const overrideReason = ref('')
const overrideSubmitting = ref(false)
const overrideTarget = ref<'cases' | 'results' | 'audit'>('cases')
const overrideTitle = computed(() => {
  if (overrideTarget.value === 'cases')
    return '人工放行用例门禁'
  if (overrideTarget.value === 'results')
    return '人工放行结果门禁'
  return '人工放行最终审计'
})

function openOverride(target: 'cases' | 'results' | 'audit') {
  overrideTarget.value = target
  overrideReason.value = ''
  overrideVisible.value = true
}

/** 用例门禁未通过、且还没试跑过时，才允许人工放行（评审是否在跑由后端再校验一次） */
const canOverrideCasesGate = computed(() => {
  const d = dispatch.value
  if (!d || d.pipeline_mode === 'strict')
    return false
  if ((d.trial_round ?? 0) > 0)
    return false
  return d.cases_gate_status !== 'passed'
})

/** 最终审计未通过/待修复时可重新发起审计或人工放行（仅在非 strict 流水线） */
const canAuditActions = computed(() => {
  const d = dispatch.value
  if (!d || d.pipeline_mode === 'strict')
    return false
  return d.final_audit_status === 'failed' || d.final_audit_status === 'needs_fix'
})
const auditRetrying = ref(false)
async function retryAudit() {
  auditRetrying.value = true
  const res = await postAction<{ message?: string, round?: number }>(resolveStaticScanApi(ApiSecScan.apiAgentAudit, { run_id: props.runId }))
  auditRetrying.value = false
  if (res === null)
    return
  Message.success(res.message || `最终审计已启动（第 ${res.round || '?'} 轮）`)
  await load()
  void loadChecklist()
}

/** 结果门禁未通过、且已经试跑过时允许人工放行（复核是否在跑由后端再校验一次） */
const canOverrideResultsGate = computed(() => {
  const d = dispatch.value
  if (!d || d.pipeline_mode === 'strict')
    return false
  if ((d.trial_round ?? 0) === 0)
    return false
  return d.results_gate_status !== 'passed'
})

async function submitOverride() {
  const reason = overrideReason.value.trim()
  if (reason.length < 10) {
    Message.warning('放行理由至少 10 个字')
    return
  }
  overrideSubmitting.value = true
  const api = overrideTarget.value === 'cases'
    ? ApiSecScan.apiAgentCasesGateOverride
    : overrideTarget.value === 'results'
      ? ApiSecScan.apiAgentResultsGateOverride
      : ApiSecScan.apiAgentAuditOverride
  const res = await postAction<{ woke?: boolean }>(resolveStaticScanApi(api, { run_id: props.runId }), { reason })
  overrideSubmitting.value = false
  if (res === null)
    return
  Message.success(overrideTarget.value === 'audit' ? '已人工放行最终审计，任务标记完成' : (res.woke === false ? '已放行，等待唤醒' : '已放行并唤醒主会话'))
  overrideVisible.value = false
  overrideReason.value = ''
  await load()
  void loadChecklist()
}

/** 顶部刷新：详情、检查项、缺陷报告一起刷新，避免只刷一部分。 */
function refreshAll() {
  void load()
  void loadChecklist()
  if (defectReports.value.length || activeTab.value === 'audit-defect' || activeTab.value === 'process')
    void loadDefectReports()
}

function onChildRefresh() {
  void load()
  void loadChecklist()
}

// 进入「审计与缺陷」或「过程详情（用例需要缺陷匹配）」时懒加载缺陷列表。
watch(activeTab, (tab) => {
  if ((tab === 'audit-defect' || tab === 'process') && !defectReports.value.length)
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
        <a-button size="mini" type="outline" @click="refreshAll">
          刷新
        </a-button>
        <a-button
          v-if="canOverrideCasesGate"
          size="mini"
          type="outline"
          status="warning"
          @click="openOverride('cases')"
        >
          人工放行用例门禁
        </a-button>
        <a-button
          v-if="canOverrideResultsGate"
          size="mini"
          type="outline"
          status="warning"
          @click="openOverride('results')"
        >
          人工放行结果门禁
        </a-button>
        <a-button
          v-if="canAuditActions"
          size="mini"
          type="outline"
          :loading="auditRetrying"
          @click="retryAudit"
        >
          重新审计
        </a-button>
        <a-button
          v-if="canAuditActions"
          size="mini"
          type="outline"
          status="warning"
          @click="openOverride('audit')"
        >
          人工放行审计
        </a-button>
      </div>
    </template>
    <a-modal
      v-model:visible="overrideVisible"
      :title="overrideTitle"
      :ok-loading="overrideSubmitting"
      ok-text="确认放行"
      @ok="submitOverride"
    >
      <a-alert type="warning" style="margin-bottom: 8px">
        {{ overrideTarget === 'audit'
          ? '放行后最终审计直接判通过、任务标记完成，理由会写入审计记录留痕。'
          : '放行后门禁直接判通过，Agent 会接着写脚本/试跑。被放行的门禁问题会连同你的理由写进工作日志留痕。' }}
      </a-alert>
      <a-textarea v-model="overrideReason" :auto-size="{ minRows: 3, maxRows: 6 }" placeholder="放行理由（必填，至少 10 个字）：用例/需求为什么可以放行" />
    </a-modal>
    <a-spin :loading="loading" class="detail-spin">
      <RunProgressStrip v-if="detail" :steps="steps" :gates="gateItems" />
      <RunConclusionCard
        v-if="detail"
        :dispatch="dispatch"
        :pipeline="pipeline"
        :latest-audit="latestAudit"
        :checklist="checklist"
        :results="detail.results || []"
        :findings="detail.findings || []"
        :coverage-gaps="detail.coverage_gaps || []"
        :candidates="detail.candidates || []"
      />
      <a-tabs v-if="detail" v-model:active-key="activeTab" lazy-load class="detail-tabs">
        <a-tab-pane key="overview" title="概览">
          <RunOverviewPane :dispatch="dispatch" :pipeline="pipeline" :latest-audit="latestAudit" :candidates="detail.candidates || []" :contexts="detail.contexts || []" />
        </a-tab-pane>
        <a-tab-pane key="checklist" title="检查项">
          <RunChecklistPane
            :run-id="runId"
            :checklist="checklist"
            :loading="checklistLoading"
            :candidates="detail.candidates || []"
            @refresh="loadChecklist"
          />
        </a-tab-pane>
        <a-tab-pane key="trial" title="测试明细">
          <RunTrialReviewPane
            :trial-runs="detail.trial_runs || []"
            :results="detail.results || []"
            :cases="detail.cases || []"
            :selected-trial-run-id="selectedTrialRunId"
            :results-trial-run-id="detail.results_trial_run_id"
            @change="onTrialRunChange"
          />
        </a-tab-pane>
        <a-tab-pane key="audit-defect" title="审计与缺陷">
          <RunAuditDefectPane
            :latest-audit="latestAudit"
            :audit-history="auditHistory"
            :report-md="detail.report_md"
            :run-id="runId"
            :fetch-audit-md="fetchAuditMd"
            :defects="defectReports"
            :defects-loading="defectReportsLoading"
            :defect-related="defectRelated"
            :focus-defect-id="focusDefectId"
            :findings="detail.findings || []"
            :coverage-gaps="detail.coverage_gaps || []"
            @reload-defects="loadDefectReports"
            @findings-changed="onChildRefresh"
          />
        </a-tab-pane>
        <a-tab-pane key="process" title="过程详情">
          <RunProcessPane
            :dispatch="dispatch"
            :pipeline="pipeline"
            :contexts="detail.contexts || []"
            :contexts-missing="detail.contexts_missing || []"
            :run-id="runId"
            :cases="detail.cases || []"
            :results="detail.results || []"
            :results-trial-run-id="detail.results_trial_run_id"
            :defects="defectReports"
            :custom-audit="detail.custom_audit"
            :candidates="detail.candidates || []"
            @refresh="onChildRefresh"
            @triggered="onChildRefresh"
          />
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
