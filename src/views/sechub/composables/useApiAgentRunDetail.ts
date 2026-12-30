import type { Ref } from 'vue'
import type { AgentAudit, AgentChecklist, AgentPipelineGate, AgentPipelineStep, AgentResult, AgentRunDefect, AgentRunDefectRelated, AgentRunDetail } from '@/types/api-agent'
import { Message } from '@arco-design/web-vue'
import { computed, onUnmounted, ref, watch } from 'vue'
import { ApiSecDefect, ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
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

interface ResultsPayload {
  results: AgentResult[]
  trial_run_id?: string | null
  execution_total?: number
}

/** Agent 任务详情弹窗的数据与动作：加载/轮询/页签/试跑轮次/报告下载。 */
export function useApiAgentRunDetail(visible: Ref<boolean>, runId: Ref<string>, initialTab?: () => string | undefined) {
  const detail = ref<AgentRunDetail | null>(null)
  const checklist = ref<AgentChecklist | null>(null)
  const loading = ref(false)
  const resultsLoading = ref(false)
  const checklistLoading = ref(false)
  const activeTab = ref('overview')
  const selectedTrialRunId = ref<string | undefined>(undefined)
  const defectReports = ref<AgentRunDefect[]>([])
  const defectRelated = ref<AgentRunDefectRelated | null>(null)
  const defectReportsLoading = ref(false)
  let timer: ReturnType<typeof setInterval> | null = null

  const dispatch = computed(() => detail.value?.dispatch)
  const pipeline = computed(() => detail.value?.pipeline)
  // 最新一轮审计全量（含 md）由后端 audit_latest 提供；历史轮 md 走 audit-md 懒加载。
  const latestAudit = computed<AgentAudit | undefined>(
    () => detail.value?.audit_latest || pipeline.value?.audit || detail.value?.audit_history?.[0],
  )
  const auditHistory = computed<AgentAudit[]>(() => detail.value?.audit_history || [])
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

  // 展示层合成「静态补审」step：它是写用例前的前置（提示词排在阶段 1 需求/风险之前），
  // 后端 STAGES 不含补审，agent 状态机不受影响。
  const steps = computed<AgentPipelineStep[]>(() => {
    const base = pipeline.value?.steps || []
    const extra: AgentPipelineStep = { key: 'custom_audit', label: '静态补审', status: customAuditStepStatus.value }
    const reqIdx = base.findIndex(s => s.key === 'requirements')
    const out = [...base]
    out.splice(reqIdx >= 0 ? reqIdx : 0, 0, extra)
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

  /** 检查项摘要由详情页顶部结论卡与检查项矩阵共用；独立于详情轮询，按需刷新。 */
  async function loadChecklist() {
    if (!runId.value)
      return
    checklistLoading.value = true
    try {
      const url = resolveStaticScanApi(ApiSecScan.apiAgentChecklist, { run_id: runId.value })
      const data = await getAction<AgentChecklist>(url)
      if (data)
        checklist.value = data
    }
    finally {
      checklistLoading.value = false
    }
  }

  /** 切轮次只拉轻量去重结果，不重跑全量详情（enrich/audit/pipeline/journal）。 */
  async function loadResults(trialRunId?: string) {
    if (!runId.value || !detail.value)
      return
    resultsLoading.value = true
    try {
      const url = resolveStaticScanApi(ApiSecScan.apiAgentRunResults, { run_id: runId.value })
      const query = trialRunId ? { trial_run_id: trialRunId } : undefined
      const data = await getAction<ResultsPayload>(url, query)
      if (data && detail.value) {
        detail.value.results = data.results || []
        detail.value.results_trial_run_id = data.trial_run_id ?? null
        detail.value.results_execution_total = data.execution_total ?? 0
      }
    }
    finally {
      resultsLoading.value = false
    }
  }

  /** 按轮懒加载审计报告 md（校验属本 run）。 */
  async function fetchAuditMd(auditId: string): Promise<AgentAudit | null> {
    if (!runId.value || !auditId)
      return null
    const url = resolveStaticScanApi(ApiSecScan.apiAgentAuditMd, { run_id: runId.value })
    return (await getAction<AgentAudit>(url, { audit_id: auditId })) || null
  }

  /** 本派发自动创建的缺陷 + 轮次报告（缺陷报告页签）。 */
  async function loadDefectReports() {
    if (!runId.value)
      return
    defectReportsLoading.value = true
    try {
      const data = await getAction<{ list: AgentRunDefect[], related?: AgentRunDefectRelated }>(ApiSecDefect.byRun, { run_id: runId.value })
      defectReports.value = data?.list || []
      defectRelated.value = data?.related || null
    }
    finally {
      defectReportsLoading.value = false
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
    }, 15000)
  }

  function onTrialRunChange(id: string) {
    selectedTrialRunId.value = id || undefined
    void loadResults(id || undefined)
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
      checklist.value = null
      defectReports.value = []
      defectRelated.value = null
      activeTab.value = initialTab?.() || 'overview'
      selectedTrialRunId.value = undefined
      void load()
      void loadChecklist()
      ensureTimer()
    }
    else {
      stopTimer()
    }
  }, { immediate: true })

  watch(
    () => [dispatch.value?.status, dispatch.value?.final_audit_status] as const,
    ([status, audit], previous) => {
      if (!visible.value || !previous)
        return
      const [prevStatus, prevAudit] = previous
      if (status !== prevStatus || audit !== prevAudit)
        void loadChecklist()
    },
  )

  onUnmounted(stopTimer)

  return {
    detail,
    checklist,
    loading,
    resultsLoading,
    checklistLoading,
    activeTab,
    selectedTrialRunId,
    dispatch,
    pipeline,
    latestAudit,
    auditHistory,
    gateItems,
    steps,
    customAuditCounts,
    trialOptions,
    defectReports,
    defectRelated,
    defectReportsLoading,
    load,
    loadChecklist,
    loadResults,
    fetchAuditMd,
    loadDefectReports,
    onTrialRunChange,
    downloadAuditReport,
    downloadRunReport,
  }
}
