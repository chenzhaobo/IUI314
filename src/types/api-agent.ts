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
  /** 会话/动作 span 的开始时间（仅 review/audit 等事件有值） */
  started_at?: string | null
  /** 会话/动作 span 的结束时间 */
  finished_at?: string | null
  /** span 耗时（毫秒） */
  duration_ms?: number | null
  created_at?: string | null
}

/** 一次 AI 会话（主会话/评审/复核/审计）的排队与执行耗时 */
export interface AgentSessionSpan {
  module: string
  agent_code?: string | null
  status: string
  enqueued_at?: string | null
  started_at?: string | null
  finished_at?: string | null
  queue_wait_secs: number
  run_secs: number
  error?: string | null
}

/** 阶段耗时聚合（按工作日志时间戳） */
export interface AgentStageTiming {
  stage: string
  label: string
  started_at?: string | null
  finished_at?: string | null
  secs: number
  events: number
  status: string
}

export interface AgentTimings {
  total_secs: number
  stages: AgentStageTiming[]
  wait: {
    main_queue_secs: number
    review_queue_secs: number
    result_review_queue_secs: number
    audit_queue_secs: number
  }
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
  /** AI 会话排队/执行耗时（含排队被取消的会话） */
  sessions?: AgentSessionSpan[]
  timings?: AgentTimings | null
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
  app_name?: string | null
  project_group_code?: string | null
  project_group_name?: string | null
  product_domain?: string | null
  custom_audit_status?: 'usable' | 'pending' | 'not_found' | 'none'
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
  counts: { usable: number, pending: number, not_found: number, none: number }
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
  case_type?: string | null
  case_source?: string | null
  test_point?: string | null
  background_data?: string | null
  script_path?: string | null
  expected_verdict?: string | null
  expected_hint?: string | null
  review_status: string
  review_comment?: string | null
  review_issues_json?: string | null
  review_round?: number
  reviewer_agent?: string | null
  reviewed_by?: string | null
  reviewed_at?: string | null
  enabled?: string
  created_at?: string | null
}

/** Agent 详情「需求」页签：候选 API 的背景需求（meta_api_context） */
export interface AgentRunContext {
  api_path: string
  biz_summary?: string | null
  human_requirement?: string | null
  related_forms?: string | null
  form_relations?: string | null
  source_type?: string | null
  confidence?: number | null
  review_status?: string | null
  review_comment?: string | null
}

/** 用例详情抽屉的可展示字段（列表全量行 / Agent 详情用例子集均可传入） */
export interface CaseDetailRow {
  id?: string
  case_code?: string | null
  title?: string | null
  api_path?: string | null
  http_method?: string | null
  entity_name?: string | null
  app_name?: string | null
  product_line?: string | null
  case_type?: string | null
  case_source?: string | null
  exec_mode?: string | null
  test_type?: string | null
  test_role?: string | null
  assertion?: string | null
  test_point?: string | null
  background_data?: string | null
  expected_verdict?: string | null
  expected_hint?: string | null
  script_path?: string | null
  script_params?: string | null
  review_status?: string | null
  review_round?: number | null
  review_comment?: string | null
  review_issues_json?: string | null
  enabled?: string | null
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
  /** 发现时所处的编排阶段（dispatch.stage 快照） */
  origin_stage?: string | null
  /** 处理说明（结构化，替代塞进 detail） */
  resolution?: string | null
  resolved_by?: string | null
  resolved_at?: string | null
  /** 处理完成时的修复轮次 */
  resolved_round?: number | null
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
  script_path?: string | null
  script_case_id?: string | null
  probe_case_code?: string | null
  verdict?: string | null
  http_status?: number | null
  elapsed_ms?: number | null
  tested_at?: string | null
  review_verdict?: string | null
  /** 同一脚本折叠后的执行次数 */
  run_cnt?: number
  /** 覆盖的探针数 */
  probe_cnt?: number
  /** 归属脚本所在用例 id 集合 */
  script_case_ids?: string[]
  /** 覆盖的探针 case_code 集合 */
  probe_case_codes?: string[]
  /** 各次执行结论 */
  verdicts?: Array<string | null>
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
  /** 该用例绑定的执行脚本路径（evidence.script_path 或用例 script_path） */
  script_path?: string | null
  /** 归属脚本（evidence.script_case_id）；== case_id 表示探针自己的脚本执行 */
  script_case_id?: string | null
  /** 探针用例编码（evidence.case_code） */
  probe_case_code?: string | null
  /** 该用例在本轮的执行次数（探针×脚本交叉上报，去重前） */
  execution_cnt?: number
  /** 本轮涉及的不同脚本数（按 evidence.script_path 折叠） */
  script_cnt?: number
  /** 同一脚本重复运行次数之和 */
  script_run_total?: number
  /** 全部执行（按脚本折叠），供展开追溯 */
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
  /** 本轮派发填写的任务需求说明 */
  requirement_text?: string | null
}

export interface AgentRunDetail {
  dispatch: AgentDispatch
  candidates: AgentCandidate[]
  custom_audit?: AgentCustomAuditOverview | null
  cases: AgentCase[]
  /** 本轮候选 API 的背景需求（meta_api_context） */
  contexts?: AgentRunContext[]
  contexts_total?: number
  /** 候选里尚未录入背景需求的 api_path */
  contexts_missing?: string[]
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
  status: 'pending' | 'ai' | 'fallback' | 'final' | 'superseded'
  /** 是否该缺陷当前最终报告（最新定稿） */
  is_final?: boolean
  /** 缺陷内版本号（从 1 递增） */
  version?: number
  /** 是否该缺陷的当前版本（草稿或最新定稿） */
  is_current?: boolean
  /** 定稿时间 */
  finalized_at?: string | null
  ai_task_id?: string | null
  created_at?: string | null
  updated_at?: string | null
}

/** Agent 详情「缺陷报告」页签：本派发自动创建的缺陷 + 其轮次报告 */
/** 本派发为空时，同接口在别的派发/补审里已有的缺陷数量（只给提示，不混进本派发列表）。 */
export interface AgentRunDefectRelated {
  api_path?: string | null
  other_defect_count?: number
}

export interface AgentRunDefect {
  id: string
  /** 缺陷原始字段（api_agent_trial 里有 case_code / run_id，用于按用例匹配） */
  raw_json?: Record<string, unknown> | null
  defect_code?: string | null
  defect_title?: string | null
  defect_status?: string | null
  priority?: string | null
  status?: string | null
  defect_source?: string | null
  source_no?: string | null
  module_path?: string | null
  app_name?: string | null
  lingee_number?: string | null
  lingee_issue_id?: string | null
  lingee_submitted_at?: string | null
  reports: DefectReport[]
  /** 本任务绑定的报告版本（无变化沿用旧定稿 / 有更新绑定新版） */
  linked_report_id?: string | null
  /** 任务关联类型：created/updated/unchanged/follow_up/legacy */
  change_kind?: string | null
  /** 当前定稿报告 id/版本 */
  latest_final_report_id?: string | null
  latest_final_version?: number | null
  /** 本任务绑定的版本是否已有更新（旧任务显示旧报告并标记有更新） */
  has_update?: boolean
  related_defect_id?: string | null
  relation_kind?: string | null
  relation_status?: string | null
}

export interface AgentRunListItem {
  dispatch_id: string
  run_id: string
  task_id?: string | null
  task_code?: string | null
  task_name?: string | null
  sec_env_id: string
  dimension: string
  code: string
  /** 批次 id：一次派发拆成多个单 API 任务时共享；单任务为 null */
  batch_id?: string | null
  /** 同批次任务总数（含跨页） */
  batch_total?: number
  /** 单 API 任务对应的调用路径（批次拆分/单候选时填） */
  api_path?: string | null
  /** 环境产品线（perf_env.product_line） */
  product_line?: string | null
  status: string
  /** 阶段加权进度，0-100 整数；Arco a-progress 需 /100 */
  progress: number
  candidate_total: number
  case_cnt: number
  approved_cnt: number
  trial_pass: number
  trial_fail: number
  trial_total: number
  /** 最新一轮试跑的复核结论分布（true_positive/confirmed_safe/.../unreviewed → 条数） */
  review_verdicts?: Record<string, number>
  /** 任意一轮试跑里 true_positive 的条数（过滤与提示用） */
  true_positive_any?: number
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

// ── 检查项清单（Agent 详情「检查项」页签）──────────────────────
export type AgentChecklistStatus = 'pass' | 'na' | 'review' | 'fail'

export interface AgentChecklistRiskView {
  risk: string
  status: string
  evidence: string
}

export interface AgentChecklistCaseView {
  case_code?: string | null
  test_type?: string | null
  verdict?: string | null
  review_verdict?: string | null
  defect_id?: string | null
  defect_code?: string | null
  defect_title?: string | null
}

export interface AgentChecklistDefectView {
  id: string
  defect_code?: string | null
  defect_title?: string | null
  app_name?: string | null
  lingee_number?: string | null
}

export interface AgentChecklistAuditView {
  task_id: string
  verdict?: string | null
  locate_status?: string | null
  summary?: string | null
}

export interface AgentChecklistItem {
  key: string
  group: string
  label: string
  status: AgentChecklistStatus
  legacy: boolean
  /// 是否已有对应用例覆盖 / 静态检查已执行
  covered?: boolean
  executed?: boolean
  case_count?: number
  reasons: string[]
  evidence: {
    risks: AgentChecklistRiskView[]
    missing_risks: string[]
    cases: AgentChecklistCaseView[]
    defects?: AgentChecklistDefectView[]
    audit: AgentChecklistAuditView | null
  }
}

export interface AgentChecklistSummary {
  pass: number
  na: number
  review: number
  fail: number
  total: number
  covered?: number
  uncovered?: number
  legacy_uncovered: number
}

export type AgentPatternStatus = 'pass' | 'fail' | 'review' | 'na' | 'untested'

export interface AgentPatternCaseView {
  case_code?: string | null
  title?: string | null
  test_type?: string | null
  test_role?: string | null
  verdict?: string | null
  review_verdict?: string | null
  defect_code?: string | null
}

export interface AgentPatternBlindGroupView {
  case_code?: string | null
  group: string
  payload?: string | null
  verdict?: string | null
  reason?: string | null
  waived?: boolean
}

/** 基准测试套路（平台固定目录；状态由用例/盲扫/静态补审确定性派生） */
export interface AgentPatternItem {
  code: string
  checklist_key: string
  group: string
  risk: string
  name: string
  goal: string
  method: string
  payload: string
  expectation: string
  roles: string[]
  tests: string[]
  status: AgentPatternStatus
  covered: boolean
  reasons: string[]
  cases: AgentPatternCaseView[]
  blind_groups?: AgentPatternBlindGroupView[]
  source?: string
}

export interface AgentPatternSummary {
  pass: number
  fail: number
  review: number
  na: number
  untested: number
  total: number
  covered?: number
}

export interface AgentChecklistApi {
  api_path: string
  summary: AgentChecklistSummary
  pattern_summary?: AgentPatternSummary
  patterns?: AgentPatternItem[]
  items: AgentChecklistItem[]
}

export interface AgentChecklist {
  run_id: string
  trial_run_id?: string | null
  apis: AgentChecklistApi[]
  summary: AgentChecklistSummary
  pattern_summary?: AgentPatternSummary
}

/** 测试环境角色账号（脱敏，不含密码） */
export interface AgentEnvAccount {
  id: string
  env_id: string
  role: string
  username: string
  user_id?: string | null
  org_id?: string | null
  remark?: string | null
}
