import type { Ref } from 'vue'
import type { AgentAudit, AgentPipelineGate, AgentPipelineStep, AgentRunDetail } from '@/types/api-agent'
import { Message } from '@arco-design/web-vue'
import { computed, onUnmounted, ref, watch } from 'vue'
import { ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
import { downloadText, getAction } from '@/hooks'

export interface GateItem {
  key: string
  label: string
  value?: AgentPipelineGate
}

export interface TrialOption {
  value: string
  label: string
}

/** Agent 任务详情弹窗的数据与动作：加载/轮询/页签/试跑轮次/报告下载。 */
export function useApiAgentRunDetail(visible: Ref<boolean>, runId: Ref<string>) {
  const detail = ref<AgentRunDetail | null>(null)
  const loading = ref(false)
  const activeTab = ref('overview')
  const selectedTrialRunId = ref<string | undefined>(undefined)
  let timer: ReturnType<typeof setInterval> | null = null

  const dispatch = computed(() => detail.value?.dispatch)
  const pipeline = computed(() => detail.value?.pipeline)
  const latestAudit = computed<AgentAudit | undefined>(() => pipeline.value?.audit || detail.value?.audit_history?.[0])
  const customAuditCounts = computed(() => detail.value?.custom_audit?.counts)

  const gateItems = computed<GateItem[]>(() => {
    const gates = pipeline.value?.gates
    if (!gates)
      return []
    return [
      { key: 'requirements', label: '需求', value: gates.requirements },
      { key: 'cases', label: '用例', value: gates.cases },
      { key: 'pre_trial', label: '执行前', value: gates.pre_trial },
      { key: 'results', label: '结果', value: gates.results },
      { key: 'result_review', label: '结果复核', value: gates.result_review },
      { key: 'final_audit', label: '审计', value: gates.final_audit },
    ]
  })

  const customAuditStepStatus = computed<AgentPipelineStep['status']>(() => {
    const c = customAuditCounts.value
    if (!c)
      return 'wait'
    if (c.pending > 0)
      return 'process'
    if (c.usable > 0)
      return 'finish'
    return 'wait'
  })

  // 展示层合成「静态补审」step（后端 STAGES 不含补审，agent 状态机不受影响）
  const steps = computed<AgentPipelineStep[]>(() => {
    const base = pipeline.value?.steps || []
    const extra: AgentPipelineStep = { key: 'custom_audit', label: '静态补审', status: customAuditStepStatus.value }
    const out = [...base]
    const idx = out.findIndex(s => s.key === 'cases')
    out.splice(idx >= 0 ? idx + 1 : out.length, 0, extra)
    return out
  })

  const trialOptions = computed<TrialOption[]>(() =>
    (detail.value?.trial_runs || []).map((r, i) => ({
      value: r.run_id,
      label: `R${i + 1} · ${r.run_name} · P${r.pass}/F${r.fail}/B${r.block}`,
    })),
  )

  async function load() {
    if (!runId.value)
      return
    loading.value = true
    try {
      const url = resolveStaticScanApi(ApiSecScan.apiAgentRunDetail, { run_id: runId.value })
      const query = selectedTrialRunId.value ? { trial_run_id: selectedTrialRunId.value } : undefined
      const data = await getAction<AgentRunDetail>(url, query)
      if (data)
        detail.value = data
    }
    finally {
      loading.value = false
    }
  }

  function stopTimer() {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  }

  function ensureTimer() {
    stopTimer()
    timer = setInterval(() => {
      const d = dispatch.value
      const auditing = d?.final_audit_status === 'running'
      if (visible.value && (d?.status === 'queued' || d?.status === 'running' || auditing))
        void load()
    }, 5000)
  }

  function onTrialRunChange(id: string) {
    selectedTrialRunId.value = id
    void load()
  }

  function downloadAuditReport() {
    const md = latestAudit.value?.report_md
    if (!md) {
      Message.warning('暂无审计报告')
      return
    }
    const base = dispatch.value?.task_code || runId.value
    downloadText(md, `${base}-审计报告-R${latestAudit.value?.round ?? 1}.md`)
  }

  function downloadRunReport() {
    const md = detail.value?.report_md
    if (!md) {
      Message.warning('暂无任务报告')
      return
    }
    downloadText(md, `${dispatch.value?.task_code || runId.value}-Agent报告.md`)
  }

  watch(() => [visible.value, runId.value] as const, ([v]) => {
    if (v) {
      detail.value = null
      activeTab.value = 'overview'
      selectedTrialRunId.value = undefined
      void load()
      ensureTimer()
    }
    else {
      stopTimer()
    }
  }, { immediate: true })

  onUnmounted(stopTimer)

  return {
    detail,
    loading,
    activeTab,
    selectedTrialRunId,
    dispatch,
    pipeline,
    latestAudit,
    gateItems,
    steps,
    customAuditCounts,
    trialOptions,
    load,
    onTrialRunChange,
    downloadAuditReport,
    downloadRunReport,
  }
}
