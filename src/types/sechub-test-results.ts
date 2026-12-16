/**
 * API / 表单「测试结果」页的响应形状。
 *
 * 以后端实际出参为准（`axum_admin/api/src/sechub/test_results.rs` 与
 * `service/src/sechub/test_results_view/` 的 aggregate 组包）：
 *   - `GET /sechub/test-results/apis`        → 接口列表 + 五格 summary
 *   - `GET /sechub/test-results/apis/detail` → { api, cases, open_defects }
 *   - `GET /sechub/test-results/forms`       → 表单分组列表（无 summary）
 *   - `GET /sechub/test-results/forms/detail`→ { form, cases, open_defects }
 */

/** 接口测试状态（sec_api_test_status.test_status） */
export type ApiTestStatus = 'untested' | 'testing' | 'passed' | 'failed'

/** 单个测试类型的最新判定（verdict 为 null 表示该类型还没跑过） */
export interface TestTypeVerdict {
  test_type: string
  label: string
  verdict: string | null
  case_cnt: number
}

/** 接口维度一行（列表若查不到接口级状态，后端只给 api_path/http_method/test_status） */
export interface ApiResultRow {
  api_path: string
  http_method: string
  api_version: string | null
  app_number: string | null
  app_name: string | null
  project_group_code: string | null
  project_group_name: string | null
  product_line?: string | null
  business_area: string | null
  product_domain: string | null
  test_status: string
  case_total: number
  case_passed: number
  case_failed: number
  by_type: TestTypeVerdict[]
  last_tested_at: string | null
  last_fail_detail: string | null
  open_defect_cnt: number
}

/** 五格汇总（按测试状态计数，不受 test_status 筛选影响） */
export interface ApiResultSummary {
  total: number
  untested: number
  testing: number
  passed: number
  failed: number
}

export interface ApiResultListResponse {
  list: ApiResultRow[]
  total: number
  page_num: number
  page_size: number
  summary: ApiResultSummary
}

/** 接口列表查询参数（后端 ApiResultQuery） */
export interface ApiResultQuery {
  env_id?: string
  project_group?: string
  business_area?: string
  product_domain?: string
  /** 产品线（矩阵下钻带入，解析默认环境） */
  product_line?: string
  /** 迭代窗口：只保留窗口内有结果的接口 */
  iteration_id?: string
  app_number?: string
  test_status?: string
  test_type?: string
  verdict?: string
  keyword?: string
  /** 排序字段：last_tested_at(默认)|api_path|app_number|test_status|open_defect_cnt */
  sort_by?: string
  /** asc | desc（缺省 desc） */
  sort_order?: 'asc' | 'desc'
  page_num?: number
  page_size?: number
}

/** 详情里的接口信息 */
export interface ApiDetailInfo {
  env_id?: string
  api_path: string
  http_method?: string | null
  api_version?: string | null
  app_number?: string | null
  app_name?: string | null
  project_group_code?: string | null
  business_area?: string | null
  product_domain?: string | null
  test_status: string
  case_total?: number
  case_passed?: number
  case_failed?: number
}

/** 用例最近一次执行（每次执行都带运行 / 任务 / 套件信息） */
export interface CaseResultItem {
  id: string
  verdict: string
  detail: string | null
  http_status_code: number | null
  response_time_ms: number | null
  tested_at: string | null
  review_verdict: string | null
  review_comment: string | null
  run_id: string
  run_name: string | null
  run_status: string | null
  trigger_mode: string | null
  task_id: string | null
  task_name: string | null
  suite_id: string | null
  suite_code: string | null
  suite_name: string | null
}

/** 详情里的一条用例（最多带最近 5 次结果） */
export interface CaseResultInfo {
  id: string
  case_code: string | null
  title: string | null
  case_type: string
  test_type: string | null
  test_type_code: string
  test_type_label: string
  test_role: string | null
  latest_verdict: string | null
  results: CaseResultItem[]
}

/** 详情里的未关闭缺陷 */
export interface TestResultDefect {
  id: string
  defect_code: string
  defect_title: string
  defect_status: string
  priority: string | null
  source_no: string | null
}

export interface ApiResultDetailResponse {
  api: ApiDetailInfo
  cases: CaseResultInfo[]
  open_defects: TestResultDefect[]
}

export interface ApiResultDetailQuery {
  api_path: string
  http_method?: string
  env_id?: string
}

/** 按表单分组的一行 */
export interface FormResultRow {
  form_number: string
  form_name: string | null
  case_total: number
  by_type: FormTypeVerdict[]
  last_tested_at: string | null
  last_fail_detail: string | null
}

/** 表单各用例类型的最新判定 */
export interface FormTypeVerdict {
  case_type: string
  label: string
  verdict: string | null
  case_cnt: number
}

export interface FormResultListResponse {
  list: FormResultRow[]
  total: number
  page_num: number
  page_size: number
}

/** 表单列表查询参数（后端 FormResultGroupQuery） */
export interface FormResultQuery {
  keyword?: string
  case_type?: string
  verdict?: string
  /** 范围键（矩阵 / 左树下钻）：任一非空即触发归属过滤 */
  env_id?: string
  product_line?: string
  iteration_id?: string
  project_group?: string
  business_area?: string
  product_domain?: string
  app_number?: string
  form_number?: string
  /** 只看无项目组归属的表单（与左树「未分类」节点同语义） */
  unclassified?: boolean
  page_num?: number
  page_size?: number
}

export interface FormDetailInfo {
  form_number: string
  form_name: string | null
}

export interface FormResultDetailResponse {
  form: FormDetailInfo
  cases: CaseResultInfo[]
  open_defects: TestResultDefect[]
}

/** 左侧树选中节点（与 ApiInventoryTree 的 select 事件同形） */
export interface TestResultTreeScope {
  dimension?: string
  kind: 'all' | 'group' | 'app' | 'api'
  code: string
}

/** 自定义 API 扫描任务（列表不携带长报告与导入原文） */
export type CustomApiScanDetailItem = Pick<CustomApiScanItem, 'id' | 'call_path' | 'http_method' | 'api_name' | 'api_number' | 'app_number' | 'app_name' | 'verdict' | 'severity' | 'ai_summary' | 'locate_note' | 'impl_json'>

export interface CustomApiScanTask {
  id: string
  name: string
  status: string
  api_count: number
  created_at: string
  started_at: string | null
  finished_at: string | null
  /** 完整扫描报告；仅任务详情返回，列表接口为空 */
  report_md?: string | null
}

export interface CustomApiScanTaskListResponse {
  list: CustomApiScanTask[]
  total: number
}

export interface CustomApiImplTarget {
  role: string
  class_name: string
  method?: string
  operation?: string
  file?: string | null
}

/** 一个 API 的代码定位与 AI 扫描结论 */
export interface CustomApiScanItem {
  id: string
  task_id: string
  call_path: string
  http_method: string | null
  api_number: string | null
  api_name: string | null
  app_number: string | null
  app_name: string | null
  locate_status: string | null
  locate_note: string | null
  impl_json: CustomApiImplTarget[] | null
  verdict: string | null
  severity: string | null
  ai_summary: string | null
  updated_at: string | null
}

export interface CustomApiScanTaskDetail {
  task: CustomApiScanTask
  items: CustomApiScanItem[]
  repository_name: string | null
}

/** V2：API 下当前用例版本的最新结果 */
export interface ApiCaseResultRow {
  case_id: string
  case_version_id: string
  case_code: string | null
  title: string | null
  api_path: string
  http_method: string
  product_line?: string | null
  test_type: string
  test_role: string
  needs_revalidation: boolean
  latest_verdict: string | null
  latest_raw_verdict: string | null
  latest_review_verdict: string | null
  latest_source: string | null
  latest_tested_at: string | null
  latest_run_id: string | null
  latest_result_id: string | null
  latest_run_name: string | null
}

export interface ApiCasesResponse {
  api: { api_path: string, http_method?: string | null, env_id?: string | null } | null
  cases: ApiCaseResultRow[]
  total: number
}

export interface CaseHistoryResult {
  result_id: string
  run_id: string
  run_name: string | null
  verdict: string
  raw_verdict: string
  review_verdict: string | null
  review_comment: string | null
  http_status: number | null
  tested_at: string | null
  source: string | null
}

export interface CaseHistoryResponse {
  case: {
    case_id: string
    case_code: string | null
    title: string | null
    api_path: string
    http_method: string
    test_type: string
    test_role: string
    needs_revalidation: boolean
  } | null
  results: CaseHistoryResult[]
  total: number
}

/** 测试结果左树：API 叶子下的用例节点 */
export interface ResultsTreeCase {
  id: string
  case_code: string | null
  title: string | null
  test_type: string
  needs_revalidation: boolean
  executed: boolean
  verdict: string | null
}

export interface ResultsTreeApi {
  code: string
  name: string
  api_count: number
  cases?: ResultsTreeCase[]
}

export interface ResultsTreeApp {
  app_number: string
  app_name: string
  api_count: number
  apis?: ResultsTreeApi[]
}

export interface ResultsTreeGroup {
  code: string
  name: string
  api_count: number
  apps: ResultsTreeApp[]
}

export interface ResultsTreeResponse {
  dimension: string
  total: number
  groups: ResultsTreeGroup[]
  unclassified: ResultsTreeApp[]
}

/** 表单测试项（F1/F2/F4；F3 走配置检查） */
export type FormTestItemKey = 'f1_perm' | 'f2_inject' | 'f4_url'

export interface FormTestItemResult {
  verdict: string
  tested_at: string | null
  detail?: string | null
  run_id?: string | null
  result_id?: string | null
}

export interface FormTestF3Result {
  verdict: string
  tested_at: string | null
  open: number
  total: number
}

export interface FormF3OperationEvidence {
  logEnable?: boolean
  oper_key?: string
  oper_name?: string
  permission_bound?: boolean
}

export interface FormF3DetailItem {
  id: string
  rule_code: string
  rule_title: string
  rule_description: string
  object_type: string
  object_key: string
  object_name: string | null
  severity: string
  state: 'open' | 'waived' | 'pass' | 'na' | string
  hit: boolean
  exists?: boolean
  last_seen_at: string | null
  evidence?: FormF3OperationEvidence | null
}

export interface FormF3DetailRule {
  rule_code: string
  rule_title: string
  rule_description: string
  severity: string
  object_type: string
  /** false=M05 等统计项，不参与通过/不通过结论 */
  in_conclusion?: boolean
  state: 'open' | 'waived' | 'pass' | 'na' | 'info' | string
  hit: boolean
  count: number
  open_count: number
  pending_count?: number
  waived_count?: number
  pass_count: number
  na_count: number
  items: FormF3DetailItem[]
}

export interface FormF3DetailSummary {
  rule_count: number
  open_rules: number
  object_count: number
  open_objects: number
  info_open_objects?: number
  na_objects: number
  operation_count: number
  operation_open_count: number
}

export interface FormF3Detail {
  form_number: string
  summary: FormF3DetailSummary
  rules: FormF3DetailRule[]
  list: FormF3DetailItem[]
  total: number
}

export interface FormOverviewItemRow {
  env_id?: string
  env_name?: string
  product_line?: string
  form_number: string
  entity_name: string
  app_number: string
  app_name: string
  cloud_number: string
  cloud_name: string
  product_domain: string
  business_area: string
  project_group_code: string
  project_group_name: string
  items: {
    f1_perm: FormTestItemResult
    f2_inject: FormTestItemResult
    f4_url: FormTestItemResult
    f3_meta: FormTestF3Result
  }
  verdict: 'pass' | 'fail' | 'untested'
}

export interface FormOverviewResponse {
  env: { id: string, name: string } | null
  product_line: string
  total: number
  page_num: number
  page_size: number
  summary: { total: number, pass: number, fail: number, untested: number }
  list: FormOverviewItemRow[]
}

export interface FormRunResultRow {
  id: string
  run_id: string
  run_name: string | null
  env_id: string
  form_number: string
  form_name: string | null
  app_number: string | null
  app_name: string | null
  project_group_code: string | null
  project_group_name: string | null
  business_area: string | null
  product_domain: string | null
  test_item: FormTestItemKey | 'f3_meta'
  test_role: string
  verdict: string
  detail: string | null
  http_status: number | null
  elapsed_ms: number | null
  tested_at: string
  review_verdict: string | null
  review_reason_code: string | null
  review_comment: string | null
  reviewed_by: string | null
  reviewed_at: string | null
}

export interface FormRunResultResponse {
  total: number
  total_pages: number
  page_num: number
  list: FormRunResultRow[]
}

export interface FormRunStatus {
  id: string
  name: string
  env_id: string
  sec_env_id: string
  status: string
  total_cases: number
  pass_cnt: number
  fail_cnt: number
  review_cnt: number
  block_cnt: number
  error_cnt: number
  started_at: string | null
  finished_at: string | null
  result_count: number
}

export interface FormRunResultDetail {
  id: string
  run_id: string
  run_name: string | null
  env_id: string
  form_number: string
  form_name: string | null
  test_item: FormTestItemKey | 'f3_meta'
  test_role: string
  verdict: string
  detail: string | null
  http_status: number | null
  elapsed_ms: number | null
  tested_at: string
  evidence: unknown
  review_verdict: string | null
  review_reason_code: string | null
  review_comment: string | null
  reviewed_by: string | null
  reviewed_at: string | null
}
