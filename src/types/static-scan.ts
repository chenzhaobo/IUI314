export type StaticScanDomain = 'security' | 'performance'
export type RequestedScopeType = 'repository' | 'modules' | 'files'
export type ScopeNodeType = 'repository' | 'module' | 'file'
export type EvaluationOutcome = 'pass' | 'fail' | 'not_applicable' | 'unknown'
export type ResultAuthority = 'authoritative' | 'non_authoritative'
export type RunTerminalStatus = 'succeeded' | 'failed' | 'cancelled'
export type RunStatus
  = | 'pending'
    | 'preparing'
    | 'planning'
    | 'pre_scanning'
    | 'agent_reviewing'
    | 'evaluating'
    | 'reconciling'
    | 'reporting'
    | 'retry_wait'
    | 'resuming'
    | RunTerminalStatus
export type ExecutionStatus
  = | 'pending'
    | 'running'
    | 'succeeded'
    | 'failed'
    | 'timed_out'
    | 'invalid_output'
    | 'unknown'
    | 'missing'
    | 'cancelled'
    | 'needs_human_review'
export type AssuranceMode
  = | 'deterministic_complete'
    | 'candidate_review'
    | 'rule_scope_review'
    | 'hybrid'
export type RuleReleaseStatus
  = | 'draft'
    | 'candidate_only'
    | 'reconstructed_pending_confirmation'
    | 'released'
    | 'retired'
export type VerificationOutcome = 'fixed' | 'still_present' | 'unverifiable'

export interface PageResult<T> {
  list: T[]
  total: number
}

export interface SelectOption {
  label: string
  value: string
}

export interface ModuleSummary {
  id: string
  code: string
  name: string
  module_code: string
  status: string
  scrum_team?: string
  project_group_id?: string
  product_group?: string
  owner?: string
  requirement_owner?: string
  offering_product?: string
  material_code?: string
  material_name?: string
  material_short_code?: string
  material_type?: string
  parent_cloud?: string
  /** 产品线（星瀚/星空）；存量后端未升级时可能为空 */
  product_line?: string
}

export interface RepositoryBindingView {
  relation_id: string
  module_id: string
  repository_id: string
  code: string
  name: string
  git_url: string
  credential_ref?: string | null
  default_branch: string
  root_path?: string | null
  default_scan_branch?: string | null
  scan_enabled: boolean
  is_primary: boolean
  status: string
}

export type RepositoryBinding = RepositoryBindingView

export interface RepositoryListResponse {
  list: RepositoryBindingView[]
  total: number
}

export interface RepositoryBindRequest {
  module_id: string
  code: string
  name: string
  git_url: string
  credential_ref?: string | null
  default_branch: string
  root_path?: string | null
  default_scan_branch?: string | null
  scan_enabled: boolean
  is_primary: boolean
  allow_local_test_repository: boolean
  idempotency_key: string
}

export interface MutationReceipt {
  id: string
  status: string
}

// 代码仓库编辑请求。除 module_id/relation_id/idempotency_key 外全部可选，
// 只提交实际改动的字段；后端要求至少有一项变更。
export interface RepositoryEditRequest {
  module_id: string
  relation_id: string
  name?: string
  code?: string
  git_url?: string
  credential_ref?: string | null
  clear_credential?: boolean
  ai_account_code?: string
  clear_ai_account?: boolean
  default_branch?: string
  root_path?: string
  // root_path 不接受空串，清空根路径必须用这个开关
  clear_root_path?: boolean
  default_scan_branch?: string
  scan_enabled?: boolean
  is_primary?: boolean
  allow_local_test_repository?: boolean
  idempotency_key: string
}

export interface WorkerJobReceipt {
  job_id: string
  status: string
  job_kind: string
}

export interface SourceJobStatus extends WorkerJobReceipt {
  attempt_count: number
  max_attempts: number
  output_snapshot_id?: string | null
  output_commit_sha?: string | null
  artifact_digest?: string | null
  error_class?: string | null
  error_message?: string | null
  finished_at?: string | null
}

export interface ReadySourceSnapshotView {
  snapshot_id: string
  repository_id: string
  source_job_id: string
  job_kind: 'clone' | 'update' | 'checkout'
  branch_name?: string | null
  ref_name?: string | null
  commit_sha: string
  artifact_digest: string
  created_at: string
}

export interface ReadySourceSnapshotListResponse {
  list: ReadySourceSnapshotView[]
  total: number
}

export interface StaticScanTaskOption {
  id: string
  name: string
  tool_code: string
  status: string
  create_by: string
  target_json?: {
    module_id?: string
    repository_id?: string
  } | null
}

export interface RepositoryBranch {
  name: string
  commit_sha: string
  is_default: boolean
}

export interface BranchesListResponse {
  relation_id: string
  snapshot_id?: string | null
  branches: RepositoryBranch[]
  stale: boolean
}

export type BranchesControlResponse
  = | { result: 'cached', data: BranchesListResponse }
    | { result: 'refresh_queued', job: WorkerJobReceipt }

export interface GitRevisionRequest {
  branch?: string
  tag?: string
  commit?: string
}

export interface SourceSnapshotRequest {
  module_id: string
  relation_id: string
  operation: 'clone' | 'update' | 'checkout'
  revision: GitRevisionRequest
  idempotency_key: string
}

export interface ScopePreviewRequest {
  repository_id: string
  snapshot_id: string
  scope_type: RequestedScopeType
  module_ids: string[]
  file_paths: string[]
  include_dependencies: boolean
}

export type ManifestOrigin = 'user_selected' | 'expanded' | 'supporting' | 'excluded'

export interface ScopeManifestItem {
  path: string
  module_id?: string | null
  size_bytes: number
  origin: ManifestOrigin
  reason?: string | null
}

export interface ScopeManifest {
  user_selected: ScopeManifestItem[]
  expanded: ScopeManifestItem[]
  supporting: ScopeManifestItem[]
  excluded: ScopeManifestItem[]
  stable_digest: string
}

export interface InventorySummary {
  user_selected_files: number
  expanded_files: number
  supporting_files: number
  excluded_files: number
  total_included_files: number
  total_included_bytes: number
}

export interface CapacityViolation {
  resource: string
  requested: number
  limit: number
}

export type ScopePreflightOutcome
  = | { decision: 'accepted', summary: InventorySummary }
    | {
      decision: 'rejected'
      code: string
      message: string
      summary: InventorySummary
      violations: CapacityViolation[]
      retry_with_smaller_request_required: boolean
    }

export interface ScopePreviewResponse {
  repository_id: string
  snapshot_id: string
  commit_sha: string
  scope_type: RequestedScopeType
  manifest: ScopeManifest
  preflight: ScopePreflightOutcome
}

export interface WorkCounts {
  source: number
  file: number
  batch: number
  rule: number
  agent: number
  evaluation: number
  reconcile: number
  report: number
}

/** Legacy scan-run list payload; static complete-scan control-plane uses WorkCounts. */
export interface ExpectedCountSet {
  source: number
  files: number
  batches: number
  rules: number
  agents: number
  evaluations: number
  reconcile: number
  reports: number
}

export interface CompleteScanRequest {
  task_id: string
  repository_id: string
  snapshot_id: string
  rule_set_id: string
  scope_type: RequestedScopeType
  module_ids: string[]
  file_paths: string[]
  include_dependencies: boolean
  branch_name?: string | null
  ref_name?: string | null
  commit_sha?: string | null
  domains: StaticScanDomain[]
  idempotency_key: string
}

export interface ContractViolation {
  code: string
  message: string
}

export interface PreflightDecision {
  accepted: boolean
  contract_digest: string
  commit_sha: string
  expected: WorkCounts
  violations: ContractViolation[]
}

export interface TriggerResult {
  run_id: string
  run_status: string
  frozen_contract_digest: string
  idempotent_replay: boolean
}

export interface ScanRun {
  id: string
  task_id?: string
  repository_id: string
  repository_name: string
  branch: string
  ref_name?: string
  commit_sha: string
  scope_type: RequestedScopeType
  domains: StaticScanDomain[]
  run_kind: 'complete_scan' | 'defect_verification'
  status: RunStatus
  authority: ResultAuthority
  execution_error?: string
  business_outcome?: 'pass' | 'fail' | 'unknown'
  finding_count: number
  expected_counts: ExpectedCountSet
  completed_counts: ExpectedCountSet
  coverage_complete: boolean
  started_at?: string
  finished_at?: string
  created_at: string
}

export interface RunStage {
  key: Exclude<RunStatus, RunTerminalStatus | 'retry_wait' | 'resuming'>
  label: string
  status: 'wait' | 'process' | 'finish' | 'error'
  expected: number
  completed: number
  error?: string
}

export interface RunProgress {
  run_id: string
  status: RunStatus
  authority: ResultAuthority
  business_outcome?: 'pass' | 'fail' | 'unknown'
  coverage_complete: boolean
  expected_counts: ExpectedCountSet
  completed_counts: ExpectedCountSet
  stages: RunStage[]
  execution_error?: string
}

export interface AgentReviewTask {
  id: string
  run_id: string
  frozen_contract_digest: string
  scope_id: string
  rule_version_id: string
  scan_point_id: string
  candidate_id?: string | null
  task_kind: string
  provider: string
  model: string
  profile: string
  context_digest: string
  required: boolean
  status: string
  verdict?: string | null
  attempt_count: number
  evidence: unknown
  error_code?: string | null
  error_message?: string | null
}

export interface AgentReviewPage {
  items: AgentReviewTask[]
  total: number
  page: number
  page_size: number
}

export interface RuleVersion {
  id: string
  rule_key: string
  scan_point_id: string
  scan_point_key: string
  scan_point_name: string
  scan_point_status?: string
  domain: StaticScanDomain
  category: string
  name: string
  version: string
  release_status: RuleReleaseStatus
  publication_status?: string
  assurance_mode: AssuranceMode
  agent_required_on_zero_hit: boolean
  context_completeness_predicate: string
  engine: string
  provider?: string
  profile?: string
  required_input_selectors: string[]
  matcher_json?: Record<string, any>
  evidence_schema_json?: Record<string, any>
  required_input_selectors_json?: string[]
  search_roots_json?: string[]
  provider_profile_json?: { provider?: string, profile?: string }
  sample_manifest_json?: { status?: string, dataset?: string }
  non_authoritative?: boolean
  enabled?: boolean
  implementation_status?: string
  updated_at: string
}

export interface ReadinessBlocker {
  code: string
  message: string
  rule_version_id?: string
  scan_point_id?: string
}

export interface RuleSet {
  id: string
  rule_set_key: string
  version: number
  name: string
  domains: StaticScanDomain[]
  publish_status: string
  release_status: string
  is_complete: boolean
  non_authoritative: boolean
  publish_block_reason?: string | null
  content_digest?: string | null
  published_at?: string | null
  created_at: string
  updated_at: string
  item_count: number
  required_item_count: number
  complete_scan_ready: boolean
  blockers: ReadinessBlocker[]
  /** 20261008 E：是否为平台默认目录（perf_config 配置）；旧后端不返回 */
  is_default?: boolean
  /** 能否直接用于发起扫描（运行时快照校验） */
  runnable?: boolean
  /** runnable=false 时的原因 */
  runnable_reason?: string | null
}

export interface Finding {
  id: string
  title: string
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info'
  status: 'open' | 'triaging' | 'confirmed' | 'fixed' | 'false_positive' | 'reopened'
  scan_point_key: string
  rule_version_id: string
  repository_name: string
  module_name?: string
  file_path: string
  line_start?: number
  line_end?: number
  branch: string
  first_commit_sha: string
  latest_commit_sha: string
  occurrence_count: number
  closure_candidate: boolean
  authority: ResultAuthority
  latest_verification_outcome?: VerificationOutcome
  updated_at: string
}

export interface FindingOccurrence {
  id: string
  finding_id: string
  run_id: string
  scope_id: string
  fingerprint: string
  file_path?: string | null
  symbol_name?: string | null
  line_no?: number | null
  commit_sha: string
  evidence: unknown
  authoritative: boolean
  lifecycle_applied: boolean
  observed_at: string
}

export interface FindingEvent {
  id: string
  finding_id: string
  event_type: string
  from_value?: string | null
  to_value?: string | null
  related_run_id?: string | null
  comment?: string | null
  operator: string
  created_at?: string | null
}

export type VerificationStatus
  = | 'pending'
    | 'preparing'
    | 'pre_scanning'
    | 'agent_reviewing'
    | 'retry_wait'
    | 'running'
    | 'failed'
    | 'timed_out'
    | 'invalid_output'
    | 'fixed'
    | 'still_present'
    | 'unverifiable'
    | 'cancelled'

export interface DefectVerification {
  id: string
  finding_id: string
  original_run_id: string
  original_commit_sha: string
  new_snapshot_id: string
  new_commit_sha: string
  rule_version_id: string
  scan_point_id: string
  plan_digest: string
  status: VerificationStatus
  result?: VerificationOutcome | null
  closure_candidate: boolean
  attempt_count: number
  evidence: unknown
  error_code?: string | null
  error_message?: string | null
}

export interface VerificationPage {
  items: DefectVerification[]
  total: number
  page: number
  page_size: number
}

export interface VerifyFindingRequest {
  new_snapshot_id: string
  branch_name?: string | null
  ref_name?: string | null
  commit_sha?: string | null
  idempotency_key: string
}

export interface VerificationCommandRequest {
  idempotency_key: string
  reason?: string | null
}

export interface VerificationCommandReceipt {
  verification_id: string
  finding_id: string
  status: string
  attempt_id?: string | null
  attempt_no: number
  idempotent_replay: boolean
  plan_digest: string
}

// ── 预扫描相关类型 ──────────────────────────────────

export interface ModuleWithRepository {
  relation_id: string
  module_id: string
  module_name: string
  module_code: string
  repository_id: string
  repository_name: string
  repository_code: string
  git_url: string
  default_branch: string
  root_path: string
  scan_enabled: boolean
  status: string
  project_group_id: string
  project_group_name: string
  business_area: string
  product_domain: string
  ai_account_code?: string | null
}

export interface ScanPointTreeNode {
  label: string
  value: string
  level: 'domain' | 'category' | 'scan_point'
  rule_count: number
  children: ScanPointTreeNode[]
}

export interface PrescanTriggerRequest {
  repository_id: string
  snapshot_id?: string | null
  rule_set_id?: string | null
  domains?: string | null
  branch?: string | null
  commit_sha?: string | null
  scan_mode?: string // 'full' | 'diff'
  base_commit?: string | null
  diff_granularity?: string | null // 'file' | 'hunk'
  force?: boolean
}

export interface PrescanTriggerResponse {
  run_id: string
  status: string
  idempotent: boolean
}

export interface PrescanStatusResponse {
  run_id: string
  repository_id: string
  status: string
  total_files: number
  total_loc: number
  total_candidates: number
  input_digest: string
  error_message?: string | null
  started_at?: string | null
  finished_at?: string | null
  created_at: string
}

export interface DashboardOverview {
  run_id: string
  status: string
  total_files: number
  total_loc: number
  total_candidates: number
  ai_confirmed: number
  ai_rejected: number
  ai_pending: number
  ai_error: number
  risk_high: number
  risk_medium: number
  risk_low: number
  risk_info: number
}

export interface AppRiskRow {
  repository_id: string
  repository_name: string
  module_name: string
  run_id: string
  confirmed: number
  risk_high: number
  risk_medium: number
  risk_low: number
  scanned_at: string
}

export interface DomainCount {
  domain: string
  confirmed: number
}

export interface GlobalOverview {
  total_apps: number
  scanned_apps: number
  total_confirmed: number
  total_risk_high: number
  total_risk_medium: number
  total_risk_low: number
  total_pending: number
  total_error: number
  top_apps: AppRiskRow[]
  all_apps: AppRiskRow[]
  domain_distribution: DomainCount[]
}

export interface ScanPointSummaryRow {
  scan_point_id: string
  domain: string
  category: string
  scan_point_name: string
  candidate_count: number
  file_count: number
  ai_confirmed: number
  ai_rejected: number
  risk_high: number
  risk_medium: number
  risk_low: number
}

export interface CandidateDetailRow {
  id: string
  rule_version_id: string
  scan_point_id: string
  domain: string
  category: string
  file_path: string
  start_line?: number | null
  matched_text?: string | null
  ai_status: string
  ai_risk_level?: string | null
  ai_rationale?: string | null
  ai_confidence?: number | null
  ai_mode?: string | null
  ai_model?: string | null
  ai_detail_report?: string | null
  /** 当前采信结论的写入时间（列表行展示的那条记录；还没有结论时为 null） */
  updated_at?: string | null
  /** 引入该问题的 commit sha（40 位，git 仓库模式才有值，否则为 null） */
  introduced_commit?: string | null
  /** 引入时间，格式 "YYYY-MM-DD HH:mm:ss"，非 git 仓库或未跟踪文件为 null */
  introduced_at?: string | null
  /** 引入者 git 作者名，非 git 仓库或未跟踪文件为 null */
  introduced_author?: string | null
  /** 不修复原因代码（后端新增字段），如 accepted_risk / false_positive 等 */
  wont_fix_reason_code?: string | null
  /** 本候选最近一次被派发确认的批次号（重扫范围追溯用） */
  dispatch_id?: string | null
  /** 采信结论与上一条结论不同（换模型重扫把结论推翻） */
  verdict_changed?: boolean
  /** 上一条结论的 verdict 与模型（配合 verdict_changed 展示「上次：确认（DeepSeek-Flash）」） */
  previous_verdict?: string | null
  previous_ai_model?: string | null
  /**
   * 判定轮次列表（新到旧）。换模型复核会**追加**一轮而不是覆盖，
   * 所以同一条候选下可以并排看到不同模型的判定差异。
   * 顶层每项是一轮判定（kind 不会是 'group'）；AI-01 权限分组行嵌在该轮的 `groups` 里。
   */
  verdicts?: CandidateVerdictRow[]
  /** 009a：同类结论冲突（同文件同位置同问题类别的候选结论对立时非空；null = 无冲突） */
  verdict_conflict?: CandidateVerdictConflict | null
  /** 009a：同 run 同文件同行的其他候选（多规则命中同一位置时对照各规则结论） */
  same_location_candidates?: SameLocationCandidate[]
  /** 009b：并入本候选的证据型候选（ai_status='evidence' 且指向本行） */
  evidence_candidates?: EvidenceCandidateRef[]
}

/** 009a：同类结论冲突标记 */
export interface CandidateVerdictConflict {
  /** 问题类别 code（sec_problem_category.code） */
  category_code: string
  /** 冲突对端候选 id */
  peer_candidate_ids: string[]
}

/** 009a：同位置其他规则的候选摘要 */
export interface SameLocationCandidate {
  candidate_id: string
  rule_key: string
  rule_name: string
  ai_status: string
}

/** 009b：并入的证据型候选摘要 */
export interface EvidenceCandidateRef {
  candidate_id: string
  rule_key: string
  matched_text?: string | null
}

/**
 * 结论行类型：
 * - aggregate：AI-01 候选聚合结论（本轮采信口径，分组明细在 groups）；
 * - single：普通单条判定；
 * - propagated：同问题键传播来的结论；
 * - group_partial：只有分组行、找不到聚合行的不完整轮次（verdict 也为 'group_partial'）；
 * - group：权限分组结论，只出现在某轮的 groups 里，不会出现在顶层。
 */
export type CandidateVerdictKind = 'aggregate' | 'single' | 'propagated' | 'group_partial' | 'group'

/** 单条候选的一轮 AI 判定（多模型对比用）；groups 内的分组行复用同一形状 */
export interface CandidateVerdictRow {
  /** 不完整轮次为合成 id："group_partial:<首条分组行 id>" */
  id: string
  ai_model?: string | null
  ai_mode?: string | null
  /** confirmed / rejected / review_needed / error / group_partial */
  verdict: string
  risk_level?: string | null
  confidence?: number | null
  rationale?: string | null
  /** 是否有落盘报告正文 */
  has_report: boolean
  detail_report?: string | null
  dispatch_id?: string | null
  /** 是否为当前采信的结论（列表页 ai_* 字段来自这一条）；分组行与不完整轮次恒为 false */
  adopted: boolean
  created_at: string
  /** 结论行类型（旧后端不返回，按 single 处理） */
  kind?: CandidateVerdictKind
  /** 分组行：本组 key；聚合行：采信的分组 key */
  group_key?: string | null
  /** 本轮的权限分组结论（仅 aggregate / group_partial 非空，按 group_key 升序） */
  groups?: CandidateVerdictRow[]
}

export interface CandidateDetailPage {
  list: CandidateDetailRow[]
  total: number
  /** 009a：本 run 带同类结论冲突标记的候选数（run 级，与本页筛选无关；旧后端不返回） */
  run_verdict_conflicts?: number
}

/** 规则维度聚合统计行（扫描结果详情左树） */
export interface RuleStatRow {
  rule_version_id: string
  rule_name: string
  scan_point_id: string
  scan_point_name: string
  domain: string
  category: string
  total: number
  confirmed: number
  rejected: number
  pending: number
  error: number
  review_needed: number
}

/** 缺陷规则维度聚合行（缺陷页左树） */
export interface IssueRuleStatRow {
  rule_version_id: string
  rule_name: string
  scan_point_id: string
  scan_point_name: string
  domain: string
  category: string
  total: number
  /** 待修复 = open + reopened（对外同一个状态名） */
  pending: number
  /** 处理中 = 修复中 + 验证不通过 + AI 复核中（与治理看板同口径） */
  in_progress: number
  /** 已处理 = 已修复 + 已验证且未失活 */
  handled: number
  wont_fix: number
}

/** 白名单规则维度聚合行（白名单页左树） */
export interface WaiverRuleStatRow {
  rule_version_id: string
  rule_name: string
  scan_point_id: string
  scan_point_name: string
  domain: string
  category: string
  total: number
  active: number
  pending: number
}

/** 扫描问题行（确认候选回写生成，缺陷页数据源） */
export interface ScanIssueRow {
  id: string
  fingerprint: string
  repository_id: string
  rule_version_id: string
  domain: string
  category: string
  title: string
  file_path: string
  start_line?: number | null
  branch?: string | null
  /** 首次检出的 commit；历史行为 null */
  first_seen_commit?: string | null
  /** 最近一次检出的 commit（代码预览「检出时」版本用） */
  last_seen_commit?: string | null
  hit_count: number
  risk_level?: string | null
  status: string
  /** 覆盖状态；inactive 表示扫描语义关闭，不等同于代码修复 */
  coverage_state: string
  /** verdict_rejected / finding_absent / file_deleted 等关闭原因 */
  coverage_reason?: string | null
  assignee?: string | null
  ai_detail_report?: string | null
  created_at: string
  updated_at: string
  /** 引入该问题的 commit sha（40 位，git 仓库模式才有值，否则为 null） */
  introduced_commit?: string | null
  /** 引入时间，格式 "YYYY-MM-DD HH:mm:ss"，非 git 仓库或未跟踪文件为 null */
  introduced_at?: string | null
  /** 引入者 git 作者名，非 git 仓库或未跟踪文件为 null */
  introduced_author?: string | null
  /** 不修复原因代码（后端新增字段），如 accepted_risk / false_positive 等 */
  wont_fix_reason_code?: string | null
  /** 不处理原因说明（自由文本；重开时清空） */
  wont_fix_reason?: string | null
  /** 暂缓原因（status=deferred 时填写；恢复处理时清空） */
  defer_reason?: string | null
  /** DMP 缺陷编码：关联到 DMP 系统的缺陷单号 */
  dmp_defect_code?: string | null
  /** 缺陷编号：DEF-YYYYMMDD-NNNN（平台内唯一，导出/导入以它为准） */
  defect_code?: string | null
  /** 缺陷来源：scan=平台扫描检出 / import=Excel 导入 */
  source?: string
  /** 计划处理完成时间（项目组标注）：纯日期 "YYYY-MM-DD"，未标注为 null */
  plan_finish_date?: string | null
  /** 最近一次复核（AI 复核/规则验证）的时间；没有复核过为 null */
  last_verify_at?: string | null
  /** 最近一次复核的事件类型：verified（有结论）/ verify_error（执行失败） */
  last_verify_type?: string | null
  /** 最近一次复核的说明（含模型、结论与判定依据），供状态列悬浮展示 */
  last_verify_reason?: string | null
  /** 最近一次复核前的状态：fixed = 人工标记过「已修复」；open/fixing 等 = AI 直接判过（状态列标「AI直判」） */
  last_verify_from_status?: string | null
  /** 最近一次复核的发起人（登录名；历史事件为 system） */
  last_verify_operator?: string | null
  /** 最近一次复核事件的 id：状态悬浮里按它精确打开那一轮的报告 */
  last_verify_event_id?: string | null
  /** 最近一次复核是否留了报告正文（正文不在列表里，点开时才按事件取） */
  last_verify_has_report?: boolean
  /** 不处理审批当前态：none/pending/approved/rejected/withdrawn */
  nofix_approval_state?: string
  nofix_approval_id?: string | null
  nofix_requested_at?: string | null
  nofix_decided_at?: string | null
  /** 缺陷归属项目组（转交时可覆盖，优先于仓库映射） */
  project_group_id?: string | null
  project_group_name?: string | null
}

export interface ScanIssuePage {
  list: ScanIssueRow[]
  total: number
}

/** 缺陷页左树：单节点计数（口径与列表一致，含 Excel 导入行） */
export interface IssueScopeCounts {
  total: number
  /** 待修复：open + reopened */
  pending: number
  /** 处理中：fixing + 验证不通过 + AI 复核中 */
  in_progress: number
  /** 已处理：已修复 + 已验证且覆盖未失活 */
  handled: number
  /** 不处理 */
  wont_fix: number
}

/** 缺陷页左树节点；key 自带语义前缀（root/dom:/sp:/rule:/pg:/ba:/pd:/repo:） */
export interface IssueScopeNode {
  key: string
  title: string
  /** root / domain / scan_point / rule / project_group / business_area / product_domain / app */
  level: string
  counts: IssueScopeCounts
  children: IssueScopeNode[]
}

/** 缺陷批量流转/转交结果 */
export interface IssueTransitionSummary {
  updated: number
  skipped: number
  /** 提示文案（含跳过原因） */
  message: string
}

/** 差量基线（比较域内的 active 基线；差量向导展示用） */
export interface ScanBaselineView {
  id: string
  repository_id: string
  branch: string
  scope_type: string
  scope_key: string
  /** 基线提交（差量基准） */
  commit_sha?: string | null
  /** 短 sha（列表展示） */
  commit_short?: string | null
  /** adopted / provisional */
  trust_level: string
  /** 承载基线的扫描 run */
  baseline_run_id: string
  created_at: string
}

/** 人工采纳基线结果 */
export interface ScanBaselineAdoptResult {
  baseline: ScanBaselineView
  /** false = 该 run 已是当前基线（幂等） */
  created: boolean
  replaced_baseline_id?: string | null
  message: string
}

/** 缺陷 Excel 导入结果（逐行错误带 Excel 行号） */
export interface IssueImportSummary {
  total: number
  inserted: number
  updated: number
  skipped: number
  errors: string[]
}

/** 缺陷治理看板：单组指标 */
export interface DefectGovernanceMetrics {
  total: number
  in_progress: number
  handled: number
  wont_fix: number
  /** 不处理原因为「误报」的数量 */
  false_positive: number
  /** 已处理 ÷ (总数 − 不处理)，0~1 */
  fix_progress: number
  /** 误报数 ÷ 总数，0~1 */
  false_positive_rate: number
}

/** 缺陷治理看板：处理中缺陷的「计划完成时间」统计（只算处理中；超期按业务时区今天算，计划日当天不算超期） */
export interface DefectGovernancePlanStats {
  /** 处理中且已标注 */
  set: number
  /** 处理中且未标注（这个要进通报：不填日期就无从判断延期） */
  missing: number
  /** 已超期 */
  overdue: number
  /** 3 天内到期 */
  due_soon: number
  /** 超期且风险为 critical/high */
  high_overdue: number
  /** 超期最久多少天（通报里「超期 N 条」要附这个才有压力） */
  overdue_max_days: number
  /** 计划日距今 > 30 天（自填日期的防灌水观察项） */
  far_future: number
}

/** 缺陷治理看板：全平台汇总（按领域） */
export interface DefectGovernanceSummary extends DefectGovernanceMetrics {
  domain: string
  plan: DefectGovernancePlanStats
}

/** 缺陷治理看板：处理中缺陷按优先级（risk_level）分档计数；空/未知值计入 unclassified */
export interface DefectGovernancePriorityCounts {
  critical: number
  high: number
  medium: number
  low: number
  info: number
  unclassified: number
}

/** 缺陷治理看板：项目组 × 领域明细行 */
export interface DefectGovernanceGroupRow extends DefectGovernanceMetrics {
  project_group_id: string
  project_group_name: string
  domain: string
  /** 处理中缺陷按优先级分档（六档之和 = in_progress） */
  in_progress_by_priority: DefectGovernancePriorityCounts
  /** 处理中缺陷的计划完成时间统计（标注率 / 超期 / 临期 / 高危超期） */
  plan: DefectGovernancePlanStats
}

export interface DefectGovernanceDashboard {
  generated_at: string
  /** 恒为 [security, performance] 两行 */
  summaries: DefectGovernanceSummary[]
  groups: DefectGovernanceGroupRow[]
}

/** 问题状态变更历史行（流转记录） */
export interface ScanIssueEventRow {
  id: string
  issue_id: string
  event_type: string
  from_status?: string | null
  to_status?: string | null
  reason?: string | null
  operator?: string | null
  commit_sha?: string | null
  /** 随事件留档的完整报告正文（AI 复核报告）；无报告的事件为 null */
  detail_report?: string | null
  /** 结构化上下文 JSON（分支 / commit 摘要 / AI 复核结论等）；老事件为 null，界面退回 reason 文案 */
  meta_json?: string | null
  created_at: string
}

/** 问题验证结果（一键重新验证） */
export interface IssueVerifyResult {
  issue_id: string
  /** 验证后状态：fixed / verification_failed */
  new_status: string
  /** 是否仍命中该 fingerprint */
  still_hit: boolean
  branch?: string | null
  commit_sha?: string | null
  message: string
}

export interface CodeTreeNode {
  label: string
  path: string
  candidate_count: number
  children: CodeTreeNode[]
}

export interface AiConfirmRequest {
  run_id: string
  scope?: string
  /** AI 确认模式：batch（平台编排批量，默认）/ agent（Agent 自主审计） */
  mode?: string
  /** AI 模型标识（如 Qwen3.8-Max-Preview / GLM-5.2 / Kimi-K3），空则用 Agent 默认模型 */
  model?: string | null
}

export interface AiConfirmResponse {
  total_pending: number
  confirmed_now: number
  message: string
}

/** Agent 自主审计进度（/prescan/agent-status） */
export interface AgentRunProgress {
  run_id: string
  run_status: string
  total: number
  analyzed: number
  confirmed: number
  rejected: number
  review_needed: number
  error: number
  pending: number
}

/** 按模式聚合的对比统计 */
export interface ModeAgg {
  ai_mode: string
  total: number
  confirmed: number
  rejected: number
  review_needed: number
  error: number
  avg_confidence?: number | null
}

/** AI 确认效果对比（/prescan/confirm-compare） */
export interface RunCompare {
  run_id: string
  run_status: string
  by_mode: ModeAgg[]
  duration_ms?: number | null
}

/** 统一扫描运行行（预扫描 + 正式扫描合并展示） */
export interface UnifiedScanRunRow {
  id: string
  source: string
  repository_name: string
  branch?: string | null
  commit_sha?: string | null
  trigger_type?: string | null
  status: string
  /** 本次运行实际拉取的仓库地址（历史运行未记录时为空） */
  git_url?: string | null
  candidate_count?: number | null
  confirmed_count?: number | null
  started_at?: string | null
}

/** 跨 Run 横评对比行（多模型 A/B 评测） */
export interface CrossRunAggRow {
  run_id: string
  repository_id: string
  repository_name: string
  branch?: string | null
  commit_sha?: string | null
  commit_time?: string | null
  /** 本次运行实际拉取的仓库地址（历史运行未记录时为空） */
  git_url?: string | null
  /** 扫描策略：差量类型（见 deltaKindLabels；空=全量） */
  delta_kind?: string | null
  /** 差量基线 commit（差量运行的比对基准） */
  base_commit?: string | null
  /** 领域范围（空=全部领域） */
  domains?: string | null
  created_at: string
  status: string
  ai_model?: string | null
  ai_mode?: string | null
  total: number
  confirmed: number
  /** AI 已确认但尚未生成缺陷（缺检出链接）的候选数 */
  missing_writeback?: number
  rejected: number
  error: number
  pending: number
  /** 兜底对账收敛来的「待人工复核」，与 pending/error 同属"没有有效 AI 结论"，可重跑 */
  review_needed: number
  /** 白名单第二层豁免，不需要 AI 判定（不计入确认进度） */
  waived: number
  /** 证据型规则候选，已并入同行权威候选，不派发 AI（不计入确认进度） */
  evidence: number
  /** 预扫描失败后中止的候选，不派发 AI（不计入确认进度） */
  aborted: number
  risk_high: number
  risk_medium: number
  risk_low: number
  avg_confidence?: number | null
  confirm_rate?: number | null
  /** 该 run 关联的 AI 执行记录总数（batch 与 agent 模式的 caller_id 均为 run_id） */
  ai_exec_total?: number | null
  /** 排队中：执行记录已建但未抢到后端全局并发槽位 */
  ai_exec_pending?: number | null
  /** 正在跑：已拿到槽位，CLI 执行中 */
  ai_exec_running?: number | null
  /** 当前排队中或执行中的 AI 执行请求所用模型（逗号拼接），结果回写前候选 ai_model 为空时展示 */
  ai_pending_model?: string | null
  /** 失败原因（status='failed' 时非空）；之前只入库不返回，现补出用于前端直接展示 */
  error_message?: string | null
  /** 队列中该 run 仍待领取的任务数（真正的「排队中」，替代旧的 ai_exec_pending） */
  queue_pending?: number | null
  /** 队列中该 run 正在执行的任务数 */
  queue_running?: number | null
  /** 006：扫描范围（unified = 统一扫描；repository/form/microservice = 过渡期旧轨；旧后端不返回） */
  target_type?: string | null
  /** 006：判定生命周期（null = 历史 run；pending/judging/finalized/finalize_failed） */
  confirm_state?: string | null
  /** 20261008 C/D：扫描方式 full / partial / incremental（历史 run 为空，不展示） */
  scan_scope?: string | null
  /** 20261008 C：部分扫描实际执行的规则数 */
  rule_count?: number | null
}

// ── 仓库 Commit 相关类型 ────────────────────────────

/** 单条 commit 记录（对应 /sechub/module/repository/commits 与 /sechub/prescan/commits） */
export interface RepositoryCommit {
  sha: string
  short_sha: string
  subject: string
  author: string
  commit_time: string
}

/** commit 列表响应，包含所在分支与提交列表 */
export interface RepositoryCommitListResponse {
  branch: string
  list: RepositoryCommit[]
}

/** 仓库同步操作响应（对应 /sechub/module/repository/sync） */
export interface RepositorySyncResponse {
  repository_id: string
  action: string
  branch_count: number
  head_sha: string
  message: string
  duration_ms: number
}

/** 代码预览的一行：n 是文件真实行号 */
export interface IssueCodeLine {
  n: number
  text: string
}

/** 预览版本：current=仓库分支最新 commit；detection=缺陷最近一次命中；custom=指定 commit */
export type IssueCodeVersion = 'current' | 'detection' | 'custom'

/**
 * 代码预览契约（缺陷 / 候选两个入口共用，响应结构一致）：
 * - GET /sechub/prescan/issue-code?issue_id=
 * - GET /sechub/prescan/candidate-code?candidate_id=
 * source=git 为 mirror 实时读取；source=snippet 表示回退到扫描时存的命中上下文。
 */
export interface IssueCodePreview {
  available: boolean
  source: 'git' | 'snippet'
  version: IssueCodeVersion
  repository_name?: string | null
  branch?: string | null
  commit?: string | null
  commit_short?: string | null
  /** ISO8601 提交时间 */
  commit_time?: string | null
  commit_author?: string | null
  commit_subject?: string | null
  /** 本地镜像最近刷新时间：落后远端时提示用 */
  mirror_updated_at?: string | null
  /** 本次是否成功把 mirror 拉到远端最新（false 时不保证是最新，必须提示） */
  remote_synced: boolean
  file_path: string
  /** 路径纠偏后实际读取的文件（与 file_path 不同时前端要提示） */
  resolved_path?: string | null
  encoding?: string | null
  total_lines: number
  start_line: number
  end_line: number
  highlight_lines: number[]
  lines: IssueCodeLine[]
  truncated: boolean
  note?: string | null
}
