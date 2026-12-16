/**
 * 「API / 表单测试结果」取数（View → Composable → Service → Api 的 service 层）。
 *
 * 查询失败统一返回 null（拦截器已提示），由 composable 决定是否保留旧数据。
 */
import type {
  ApiCasesResponse,
  ApiResultDetailQuery,
  ApiResultDetailResponse,
  ApiResultListResponse,
  ApiResultQuery,
  CaseHistoryResponse,
  CustomApiScanTaskDetail,
  CustomApiScanTaskListResponse,
  FormResultDetailResponse,
  FormResultListResponse,
  FormResultQuery,
  ResultsTreeResponse,
} from '@/types/sechub-test-results'
import { ApiSecCustomApiTask, ApiSecTestResults } from '@/api/sechubApis'
import { getAction } from '@/hooks'

/** 接口维度列表（含五分格 summary）；失败返回 null */
export function fetchApiResults(query: ApiResultQuery): Promise<ApiResultListResponse | null> {
  return getAction<ApiResultListResponse>(ApiSecTestResults.apis, query)
}

/** V2：结果页左树（维度 → 应用 → API → 用例）；失败返回 null */
export function fetchResultsTree(query: { dimension?: string, env_id?: string, product_line?: string, keyword?: string, test_type?: string, verdict?: string, only_executed?: boolean }): Promise<ResultsTreeResponse | null> {
  return getAction<ResultsTreeResponse>(ApiSecTestResults.tree, query)
}

/** V2：API 下各用例当前版本最新结果；失败返回 null */
export function fetchApiCases(query: { env_id?: string, api_path?: string, http_method?: string, app_number?: string, product_line?: string, project_group_code?: string, business_area?: string, product_domain?: string, keyword?: string, test_type?: string, verdict?: string, only_executed?: boolean }): Promise<ApiCasesResponse | null> {
  return getAction<ApiCasesResponse>(ApiSecTestResults.apiCases, query)
}

/** V2：单个用例历史执行；失败返回 null */
export function fetchCaseHistory(query: { env_id?: string, case_id: string }): Promise<CaseHistoryResponse | null> {
  return getAction<CaseHistoryResponse>(ApiSecTestResults.caseHistory, query)
}

/** 单接口明细（用例 + 最近结果 + 未关闭缺陷）；失败返回 null */
export function fetchApiResultDetail(query: ApiResultDetailQuery): Promise<ApiResultDetailResponse | null> {
  return getAction<ApiResultDetailResponse>(ApiSecTestResults.apiDetail, query)
}

/** 表单维度列表（按表单编码分组）；失败返回 null */
export function fetchFormResults(query: FormResultQuery): Promise<FormResultListResponse | null> {
  return getAction<FormResultListResponse>(ApiSecTestResults.forms, query)
}

/** 单表单明细（与接口明细同结构）；失败返回 null */
export function fetchFormResultDetail(formNumber: string): Promise<FormResultDetailResponse | null> {
  return getAction<FormResultDetailResponse>(ApiSecTestResults.formDetail, { form_number: formNumber })
}

/** 自定义扫描任务列表；明细仍读取原任务表，不复制到标准测试结果表 */
export function fetchCustomApiScanTasks(pageNum: number): Promise<CustomApiScanTaskListResponse | null> {
  return getAction<CustomApiScanTaskListResponse>(ApiSecCustomApiTask.list, { page_num: pageNum, page_size: 200 })
}

/** 自定义扫描的逐接口结论、代码定位与 AI 说明 */
export function fetchCustomApiScanDetail(taskId: string): Promise<CustomApiScanTaskDetail | null> {
  return getAction<CustomApiScanTaskDetail>(ApiSecCustomApiTask.detail, { task_id: taskId })
}
