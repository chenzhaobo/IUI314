/**
 * @description: 灵基（DMP）Open API 对接 API 与类型
 */

export enum ApiLingee {
  credentialStatus = '/lingee/credential/status',
  credentialSave = '/lingee/credential/save',
  credentialTest = '/lingee/credential/test',
  workspaceBindingList = '/lingee/workspace-binding/list',
  workspaceBindingSave = '/lingee/workspace-binding/save',
  workspaceBindingDelete = '/lingee/workspace-binding/delete',
  userBindingList = '/lingee/user-binding/list',
  userBindingSave = '/lingee/user-binding/save',
  userBindingDelete = '/lingee/user-binding/delete',
  projectGroups = '/lingee/options/project-groups',
  platformUsers = '/lingee/options/users',
  metaWorkspaces = '/lingee/meta/workspaces',
  metaModules = '/lingee/meta/modules',
  metaUsers = '/lingee/meta/users',
  bugSubmit = '/lingee/bug/submit',
  submissionList = '/lingee/submission/list',
  submissionRetry = '/lingee/submission/retry',
}

export interface LingeeCredentialView {
  id: string
  env_code: string
  base_url: string
  app_key: string
  has_secret: boolean
  is_default: boolean
  enabled: boolean
  remark: string | null
  last_verified_at: string | null
  last_verify_ok: boolean | null
  last_verify_message: string | null
  updated_at: string | null
}

export interface SaveCredentialPayload {
  env_code: string
  base_url: string
  app_key: string
  app_secret?: string
  is_default?: boolean
  enabled?: boolean
  remark?: string
}

export interface LingeeCredentialTestResult {
  ok: boolean
  message: string
  workspace_total: number | null
}

export interface LingeeWorkspaceBinding {
  id: string
  env_code: string
  project_group_id: string
  project_group_name: string
  workspace_id: string
  workspace_code: string
  workspace_name: string
  module_id: string
  module_name: string
  default_dataenv: string
  default_discoverystage: string
  default_bugsource: string
  default_bugtype: string
  default_priority: string
  enabled: boolean
  remark: string | null
  updated_at: string | null
}

export interface SaveWorkspaceBindingPayload {
  env_code: string
  project_group_id: string
  workspace_id: string
  workspace_code?: string
  workspace_name?: string
  module_id: string
  module_name?: string
  default_dataenv?: string
  default_discoverystage?: string
  default_bugsource?: string
  default_bugtype?: string
  default_priority?: string
  enabled?: boolean
  remark?: string
}

export interface LingeeUserBinding {
  id: string
  user_id: string
  user_name: string
  user_nickname: string
  employee_no: string
  dmp_user_id: string
  dmp_user_name: string
  enabled: boolean
  remark: string | null
  updated_at: string | null
}

export interface SaveUserBindingPayload {
  user_id: string
  employee_no: string
  dmp_user_id?: string
  dmp_user_name?: string
  enabled?: boolean
  remark?: string
}

export interface LingeeProjectGroupOption {
  id: string
  name: string
  code: string
  product_line: string
}

export interface LingeePlatformUserOption {
  id: string
  user_name: string
  user_nickname: string
}

export interface LingeeMetaListResult {
  items: Array<Record<string, unknown>>
  total: number
}

export interface LingeeSubmitPayload {
  source_type?: string
  source_id: string
  report_id?: string
  env_code?: string
  dry_run?: boolean
  title?: string
  description?: string
  module_id?: string
  module_name?: string
  assignee_no?: string
  creator_no?: string
  modifier_no?: string
  iteration?: string
  dataenv?: string
  discoverystage?: string
  bugsource?: string
  bugtype?: string
  priority?: string
}

export interface LingeeSubmitResult {
  status: string
  dry_run: boolean
  env_code: string
  workspace_id: string
  workspace_name: string
  module_id: string
  module_name: string
  assignee_no: string
  mapped_fields: Record<string, unknown>
  dmp_number: string | null
  dmp_issue_id: string | null
  submission_id: string | null
  warnings: string[]
}

export interface LingeeSubmissionRow {
  id: string
  env_code: string
  source_type: string
  source_id: string
  source_code: string
  idempotency_key: string
  workspace_id: string
  workspace_name: string
  module_id: string
  module_name: string
  status: string
  dmp_number: string | null
  dmp_issue_id: string | null
  title: string
  content: string
  assignee_no: string
  assignee_name: string
  creator_no: string
  creator_name: string
  modifier_no: string
  modifier_name: string
  iteration_name: string
  origin_type: string
  origin_run_id: string
  origin_defect_source: string
  source_available: boolean
  request_json: Record<string, unknown>
  response_json: Record<string, unknown> | null
  error_message: string | null
  attempts: number
  operator_id: string
  operator_name: string
  created_at: string | null
  updated_at: string | null
  finished_at: string | null
}

export interface LingeeListResult<T> {
  list: T[]
  total: number
  total_pages: number
  page_num: number
}
