/**
 * @description: AI 中心 API
 */

// ── Agent 管理 ──────────────────────────────────────
export enum ApiAiAgent {
  getList = '/ai/agent/list',
  /** 选择 Agent/模型用的精简选项；不受 AI 管理菜单权限约束（业务页面用它，别用 getList） */
  options = '/ai/agent/options',
  getById = '/ai/agent/get_by_id',
  add = '/ai/agent/add',
  edit = '/ai/agent/edit',
  delete = '/ai/agent/delete',
  healthCheck = '/ai/agent/health_check',
  syncModels = '/ai/agent/sync_models',
  queueList = '/ai/agent/queue/list',
  queueStats = '/ai/agent/queue/stats',
  queuePriority = '/ai/agent/queue/priority',
  queueClear = '/ai/agent/queue/clear',
}

// ── CLI 账号管理 ──────────────────────────────────────
export enum ApiAiAccount {
  getList = '/ai/account/list',
  /** 业务页面选择账号用；登录即可读，不挂 AI 管理菜单权限 */
  options = '/ai/account/options',
  getById = '/ai/account/get_by_id',
  add = '/ai/account/add',
  edit = '/ai/account/edit',
  delete = '/ai/account/delete',
  healthCheck = '/ai/account/health_check',
  uploadLoginState = '/ai/account/upload_login_state',
  clearLoginState = '/ai/account/clear_login_state',
  resolve = '/ai/account/resolve',
  ruleList = '/ai/account/rule/list',
  ruleAdd = '/ai/account/rule/add',
  ruleEdit = '/ai/account/rule/edit',
  ruleDelete = '/ai/account/rule/delete',
}

export interface AiAccountMatchRule {
  id: string
  name: string
  priority: number
  enabled: string
  agent_type: string | null
  product_line: string | null
  product_domains: string[]
  business_areas: string[]
  project_groups: string[]
  apps: string[]
  account_code: string
  model: string | null
  created_at: string | null
  updated_at: string | null
}

export interface AiAccountResolution {
  account_code: string | null
  source: 'rule' | 'agent_default' | 'global_default' | 'none' | string
  rule_id: string | null
  rule_name: string | null
  model: string | null
  resolution_note: string | null
}

export interface AiCliAccount {
  id: string
  account_code: string
  account_name: string
  cli_kind: string
  credential_mode: 'pat' | 'oauth' | string
  state_dir: string | null
  credential_hint: string | null
  owner_user_id: string | null
  dept_id: string | null
  max_concurrent: number
  status: string
  last_health_at: string | null
  last_health_ok: boolean | null
  last_health_error: string | null
  remark: string | null
  create_by: string | null
  created_at: string | null
  updated_at: string | null
  /** 登录态元数据（只读，不提供下载） */
  login_state_present: boolean
  login_state_size: number | null
  login_state_updated_at: string | null
}

export interface AiCliAccountOption {
  account_code: string
  account_name: string
  cli_kind: string
  status: string
}

// ── Skill 管理 ──────────────────────────────────────
export enum ApiAiSkill {
  getList = '/ai/skill/list',
  /** 业务页面选择技能用；不受 AI 管理菜单权限约束（别用 getList） */
  options = '/ai/skill/options',
  getById = '/ai/skill/get_by_id',
  add = '/ai/skill/add',
  edit = '/ai/skill/edit',
  delete = '/ai/skill/delete',
  test = '/ai/skill/test',
  fileUpload = '/ai/skill/file/upload',
  fileList = '/ai/skill/file/list',
  fileDelete = '/ai/skill/file/delete',
  deploy = '/ai/skill/deploy',
  deployStatus = '/ai/skill/deploy-status',
}

// ── Skill 部署状态 ──────────────────────────────────────
export interface AiSkillDeployStatus {
  skill_id: string
  skill_code: string
  state: 'deployed' | 'not_deployed' | 'stale'
  deployed_dir: string | null
  stale_files: string[]
}

// ── 执行记录 ──────────────────────────────────────
export enum ApiAiExecution {
  getList = '/ai/execution/list',
  getById = '/ai/execution/get_by_id',
  cancel = '/ai/execution/cancel',
  batchDelete = '/ai/execution/batch-delete',
  queueList = '/ai/execution/queue-list',
  queueStats = '/ai/execution/queue-stats',
  queueDelete = '/ai/execution/queue-delete',
  queueForceFail = '/ai/execution/queue-force-fail',
  stats = '/ai/execution/stats',
}

// ── 通用 Agent 复盘反馈 ──────────────────────────────
export enum ApiAiFeedback {
  list = '/ai/agent-feedback/list',
  export = '/ai/agent-feedback/export',
  prompt = '/ai/agent-feedback/prompt',
  collect = '/ai/agent-feedback/collect',
  status = '/ai/agent-feedback/status',
}

export interface AiAgentFeedbackPrompt {
  execution_id: string
  agent_code: string
  can_resume: boolean
  skip_reason: string | null
  prompt: string
}

export interface AiAgentFeedback {
  id: string
  execution_id: string
  feedback_execution_id: string | null
  caller_module: string
  caller_id: string | null
  domain: string
  agent_code: string | null
  skill_code: string | null
  model: string | null
  session_id: string | null
  source: string
  category: string
  severity: string
  status: string
  title: string
  detail: string
  suggestion: string | null
  evidence_json: unknown
  fingerprint: string
  occurrences: number
  first_execution_id: string | null
  last_execution_id: string | null
  first_seen_at: string | null
  last_seen_at: string | null
  created_by: string | null
  created_at: string | null
  updated_at: string | null
}

// ── 统一调用 ──────────────────────────────────────
export enum ApiAiInvoke {
  invoke = '/ai/invoke',
  result = '/ai/invoke/result',
}

// ── 智能助手配置 ──────────────────────────────────
export enum ApiBotConfig {
  list = '/notification/bot/config/list',
  update = '/notification/bot/config/update',
  accessList = '/notification/bot/access/list',
  accessAdd = '/notification/bot/access/add',
  accessRemove = '/notification/bot/access/remove',
}

export interface BotConfigItem {
  id: string
  config_key: string
  config_value: string
  description: string | null
  updated_at: string | null
}

export interface BotUserAccess {
  id: string
  user_identifier: string
  user_name: string | null
  access_type: string
  remark: string | null
  created_at: string | null
}

// ── 类型定义 ──────────────────────────────────────
export interface AgentModelSyncResult {
  agent_id: string
  agent_code: string
  cli_kind: 'qoder' | 'lingeebuild' | 'kiro' | 'dsh'
  models: string[]
  model_count: number
  default_model: string
  recommended_invoke_template: string
  invoke_template_updated: boolean
  config_updated_at: string
}

/** `/ai/agent/options` 的返回项：只含选择 Agent 与模型所需字段 */
export type AiAgentOption = Pick<AiAgent, 'agent_code' | 'agent_name' | 'agent_type' | 'supported_models_json' | 'default_model' | 'default_account_code'>

export interface AiAgent {
  id: string
  agent_code: string
  /** CLI 类型：qoder / lingeebuild / kiro / dsh */
  agent_type: string
  agent_name: string
  executable_path: string
  invoke_template: string
  supported_models_json: string | null
  default_model: string | null
  /** 未显式指定账号时的兜底 CLI 账号 */
  default_account_code: string | null
  max_timeout_secs: number
  max_concurrent: number
  health_check_cmd: string | null
  skill_mount_path: string | null
  /** 任务级 MCP 注入方式：none / qoder / opencode / dsh */
  mcp_mode: string
  status: string
  remark: string | null
  created_at: string
  updated_at: string
}

export type AiSkillOption = Pick<AiSkill, 'skill_code' | 'skill_name'>

export interface AiSkill {
  id: string
  skill_code: string
  skill_name: string
  description: string | null
  domain: string
  agent_id: string | null
  prompt_template: string
  work_dir_type: string
  work_dir_path: string | null
  required_env_json: string | null
  input_schema_json: string | null
  output_format: string
  output_path_pattern: string | null
  tags_json: string | null
  version: number
  status: string
  remark: string | null
  created_at: string
  updated_at: string
}

export interface AiExecution {
  id: string
  agent_id: string
  /** 执行时的 Agent 快照，Agent 改名/下线后仍可读 */
  agent_code: string | null
  agent_name: string | null
  skill_id: string | null
  caller_module: string
  caller_id: string | null
  session_id: string | null
  parent_execution_id: string | null
  work_dir: string | null
  rendered_prompt: string | null
  raw_command: string | null
  input_json: string | null
  output_json: string | null
  output_files_json: string | null
  exit_code: number | null
  duration_ms: number | null
  /** 本次实际使用的模型 */
  model: string | null
  /** 本次实际使用的 CLI 账号 */
  account_code: string | null
  input_tokens: number | null
  output_tokens: number | null
  total_tokens: number | null
  cache_read_input_tokens: number | null
  /** qoder-cli 的计费单位；token 恒为 0 时以它为准 */
  credits: number | null
  cost_usd: number | null
  num_turns: number | null
  status: string
  error_message: string | null
  feedback_status: string
  feedback_started_at: string | null
  feedback_finished_at: string | null
  feedback_error: string | null
  created_by: string | null
  /** 展示用调用人名称；解析不到时后端留空，前端回退 created_by */
  created_by_name: string | null
  created_at: string
  started_at: string | null
  finished_at: string | null
}

export interface AiInvokeRequest {
  agent_code: string
  skill_code?: string | null
  prompt?: string | null
  caller_module: string
  caller_id?: string | null
  variables?: Record<string, unknown> | null
  session_id?: string | null
  work_dir_override?: string | null
  model_override?: string | null
  timeout_secs?: number | null
}

export interface AiInvokeResponse {
  execution_id: string
  status: string
  output_json: unknown
  output_files: { path: string, size_bytes: number }[]
  session_id: string | null
  duration_ms: number
  error_message: string | null
}

export interface AiExecutionStats {
  total: number
  succeeded: number
  failed: number
  running: number
  success_rate: number
  avg_duration_ms: number
  /** 已上报的 token 合计（kiro/灵基/dsh 不上报） */
  total_tokens: number
  /** qoder-cli 的积分合计 */
  total_credits: number
}

export interface AiListResult<T> {
  list: T[]
  total: number
  total_pages: number
  page_num: number
}

export interface AiSkillFile {
  id: string
  skill_id: string
  file_name: string
  file_path: string
  file_size: number
  content_type: string | null
  uploaded_by: string | null
  created_at: string
}

// ── Agent 执行队列 ──────────────────────────────────
export interface AiAgentQueueRow {
  id: string
  agent_id: string
  agent_code: string
  caller_module: string
  caller_id: string | null
  skill_code: string | null
  model: string | null
  status: string
  priority: number
  execution_id: string | null
  last_error: string | null
  wait_ms: number
  run_ms: number | null
  created_at: string
}

export interface AiAgentQueueStat {
  agent_id: string
  pending: number
  running: number
  succeeded: number
  failed: number
  cancelled: number
  cleared: number
  oldest_pending_secs: number
}
