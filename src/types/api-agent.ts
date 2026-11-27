export interface AgentPipelineStep {
  key: string
  label: string
  status: 'wait' | 'process' | 'finish' | 'error'
}

export interface AgentPipelineGate {
  status: string
  round?: number
  trial_round?: number
  agent?: string | null
  started_at?: string | null
  finished_at?: string | null
}

export interface AgentAudit {
  id?: string
  round: number
  verdict: string
  summary?: string | null
  report_md?: string | null
  metrics?: Record<string, unknown>
  agent?: string | null
  created_at?: string | null
}

export interface AgentJournalItem {
  id: string
  stage: string
  event: string
  status: string
  summary?: string | null
  detail?: Record<string, unknown>
  source: string
  created_at?: string | null
}

export interface AgentPipelineView {
  run_id: string
  pipeline_mode: string
  stage: string
  stage_status: string
  next_action: string
  steps: AgentPipelineStep[]
  gates: Record<string, AgentPipelineGate>
  counts: Record<string, number>
  audit?: AgentAudit | null
  journal: AgentJournalItem[]
}

export interface AgentCandidateAudit {
  status?: string
  task_id?: string
  verdict?: string | null
  severity?: string | null
  locate_status?: string | null
  ai_summary?: string | null
  impl_json?: unknown
  finished_at?: string | null
}

export interface AgentCandidate {
  api_path: string
  http_method?: string
  dev_mode?: number | string
  thirdapp_auth?: string
  app_number?: string
  custom_audit_status?: 'usable' | 'pending' | 'none'
  custom_audit?: AgentCandidateAudit | null
  custom_audit_task_id?: string
}

export interface AgentCustomAuditTask {
  task_id: string
  name: string
  status: string
  api_count: number
  started_at?: string | null
  finished_at?: string | null
  error_message?: string | null
}

export interface AgentCustomAuditOverview {
  counts: { usable: number, pending: number, none: number }
  tasks: AgentCustomAuditTask[]
}

export interface AgentCase {
  id: string
  case_code?: string | null
  title?: string | null
  api_path?: string | null
  http_method?: string | null
  test_type?: string | null
  test_role?: string | null
  assertion?: string | null
  exec_mode?: string | null
  review_status: string
  review_comment?: string | null
  review_round?: number
  reviewer_agent?: string | null
  enabled?: string
}

export interface AgentFinding {
  id: string
  api_path: string
  kind: string
  severity: string
  status: string
  source?: string
  title?: string
  detail?: string | null
  suggestion?: string | null
  target_case_id?: string | null
}

export interface AgentCoverageGap {
  api_path: string
  risk: string
  level: string
  expected_tests?: string[]
  reason?: string
}

export interface AgentTrialRun {
  run_id: string
  run_name: string
  status: string
  /** 用例数（sec_sec_run.total_cases） */
  total: number
  pass: number
  fail: number
  review: number
  block: number
  error: number
  started_at?: string | null
  finished_at?: string | null
}

export interface AgentResultExecution {
  result_id?: string | null
  script_case_id?: string | null
  probe_case_code?: string | null
  verdict?: string | null
  http_status?: number | null
  elapsed_ms?: number | null
  tested_at?: string | null
  review_verdict?: string | null
}

export interface AgentResult {
  result_id: string
  case_id: string
  case_code?: string | null
  api_path?: string | null
  http_method?: string | null
  test_type?: string | null
  test_role?: string | null
  title?: string | null
  verdict: string
  detail?: string | null
  actual_hint?: string | null
  http_status?: number | null
  elapsed_ms?: number | null
  review_verdict?: string | null
  review_comment?: string | null
  review_evidence?: Record<string, unknown>
  review_round?: number
  tested_at?: string | null
  /** 归属脚本（evidence.script_case_id）；== case_id 表示探针自己的脚本执行 */
  script_case_id?: string | null
  /** 探针用例编码（evidence.case_code） */
  probe_case_code?: string | null
  /** 该用例在本轮的执行次数（探针×脚本交叉上报） */
  execution_cnt?: number
  /** 全部执行轻字段，供展开追溯 */
  executions?: AgentResultExecution[]
}

export interface AgentDispatch {
  id: string
  run_id: string
  task_id: string
  task_code?: string | null
  task_name?: string | null
  env_id: string
  sec_env_id: string
  dimension: string
  code: string
  candidate_total: number
  case_cnt: number
  approved_cnt: number
  status: string
  failed_reason?: string | null
  pipeline_mode: string
  stage: string
  stage_status: string
  requirements_gate_status: string
  cases_gate_status: string
  cases_gate_round: number
  pre_trial_gate_status: string
  results_gate_status: string
  trial_round: number
  result_review_status: string
  final_audit_status: string
  final_audit_round: number
  finding_cnt: number
  coverage_gap_cnt: number
  report_md?: string | null
}

export interface AgentRunDetail {
  dispatch: AgentDispatch
  candidates: AgentCandidate[]
  custom_audit?: AgentCustomAuditOverview | null
  cases: AgentCase[]
  findings: AgentFinding[]
  coverage_gaps: AgentCoverageGap[]
  trial_runs: AgentTrialRun[]
  results: AgentResult[]
  results_trial_run_id?: string | null
  /** 本轮执行结论条数（探针×脚本上报，去重前）；用例级见 results.length */
  results_execution_total?: number
  pipeline?: AgentPipelineView | null
  audit_history: AgentAudit[]
  /** 最新一轮审计全量（含 report_md）；历史轮 md 走 audit-md 懒加载 */
  audit_latest?: AgentAudit | null
  report_md?: string | null
}

/** 缺陷的每轮 AI 报告（一个缺陷×一个轮次一份；pending=生成中，fallback=兜底模板） */
export interface DefectReport {
  id: string
  defect_id: string
  round_key: string
  round_label?: string | null
  report_md?: string | null
  status: 'pending' | 'ai' | 'fallback'
  ai_task_id?: string | null
  created_at?: string | null
  updated_at?: string | null
}

/** Agent 详情「缺陷报告」页签：本派发自动创建的缺陷 + 其轮次报告 */
export interface AgentRunDefect {
  id: string
  defect_code?: string | null
  defect_title?: string | null
  priority?: string | null
  status?: string | null
  defect_source?: string | null
  source_no?: string | null
  module_path?: string | null
  app_name?: string | null
  reports: DefectReport[]
}

export interface AgentRunListItem {
  dispatch_id: string
  run_id: string
  task_code?: string | null
  task_name?: string | null
  sec_env_id: string
  dimension: string
  code: string
  status: string
  /** 阶段加权进度，0-100 整数；Arco a-progress 需 /100 */
  progress: number
  candidate_total: number
  case_cnt: number
  approved_cnt: number
  trial_pass: number
  trial_fail: number
  trial_total: number
  finding_cnt: number
  coverage_gap_cnt: number
  pipeline: {
    mode: string
    stage: string
    stage_status: string
    next_action: string
    requirements_gate_status: string
    cases_gate_status: string
    cases_gate_round: number
    pre_trial_gate_status: string
    results_gate_status: string
    trial_round: number
    final_audit_status: string
    final_audit_round: number
  }
  reviewer_status: string
  repair_status: string
  repair_round: number
  result_review_status: string
  failed_reason?: string | null
  created_at?: string | null
}
