/** 表单测试独立运行/结果 API（不再经过用例表）。 */
import type {
  FormF3Detail,
  FormOverviewResponse,
  FormRunResultDetail,
  FormRunResultResponse,
  FormRunStatus,
} from '@/types/sechub-test-results'
import { ErrorFlag } from '@/api/apis'
import { ApiSecFormTest, resolveStaticScanApi } from '@/api/sechubApis'
import { getAction, postAction, usePut } from '@/hooks'

export function fetchFormOverview(query: Record<string, unknown>): Promise<FormOverviewResponse | null> {
  return getAction<FormOverviewResponse>(ApiSecFormTest.overview, query)
}

export function createFormRun(input: {
  env_id?: string
  sec_env_id?: string
  product_line?: string
  form_numbers: string[]
  dimension?: string
  scope_values?: string[]
  time_range?: string
  test_items: string[]
}): Promise<{ run_id: string } | null> {
  return postAction<{ run_id: string }>(ApiSecFormTest.runs, input)
}

export function fetchFormTasks(query: Record<string, unknown>): Promise<{ list: Array<Record<string, unknown>>, total: number } | null> {
  return getAction(ApiSecFormTest.tasks, query)
}

export interface FormTaskPayload {
  name: string
  env_id?: string
  sec_env_id?: string
  product_line?: string
  dimension?: string
  scope_values: string[]
  time_range?: string
  form_numbers: string[]
  test_items: string[]
}

export function createFormTask(input: FormTaskPayload): Promise<{ task_id: string } | null> {
  return postAction<{ task_id: string }>(ApiSecFormTest.tasks, input)
}

export async function updateFormTask(taskId: string, input: FormTaskPayload): Promise<boolean> {
  const request = usePut<unknown>(resolveStaticScanApi(ApiSecFormTest.task, { id: taskId }), input, { immediate: false })
  await request.execute()
  // 编辑接口成功时 data 为空，不能用 putAction 的 null 判失败。
  return !request.error.value && request.data.value !== ErrorFlag
}

export function runFormTask(taskId: string): Promise<{ run_id: string, task_id: string } | null> {
  return postAction(resolveStaticScanApi(ApiSecFormTest.taskRun, { id: taskId }), {})
}

export function fetchFormRuns(query: Record<string, unknown>): Promise<{ list: FormRunStatus[], total: number } | null> {
  return getAction<{ list: FormRunStatus[], total: number }>(ApiSecFormTest.runs, query)
}

export function fetchFormRun(runId: string): Promise<FormRunStatus | null> {
  return getAction<FormRunStatus>(resolveStaticScanApi(ApiSecFormTest.run, { id: runId }))
}

export function fetchFormRunResults(query: Record<string, unknown>): Promise<FormRunResultResponse | null> {
  return getAction<FormRunResultResponse>(ApiSecFormTest.results, query)
}

export function fetchFormResultsTree(query: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  return getAction(ApiSecFormTest.tree, query)
}

export function fetchFormF3Detail(query: { env_id: string, form_number: string }): Promise<FormF3Detail | null> {
  return getAction<FormF3Detail>(ApiSecFormTest.f3Detail, query)
}

export function fetchFormRunResultDetail(resultId: string): Promise<FormRunResultDetail | null> {
  return getAction<FormRunResultDetail>(resolveStaticScanApi(ApiSecFormTest.resultDetail, { id: resultId }))
}

/** 处置动作：confirm = 处理（生成/更新缺陷草稿）；wont_fix = 不处理（原因 + 理由） */
export type FormResultReviewAction = 'confirm' | 'wont_fix'

export interface FormResultReviewPayload {
  result_ids: string[]
  action: FormResultReviewAction
  reason_code?: string
  comment?: string
}

export interface FormResultReviewOutcome {
  action: string
  updated: number
  skipped: Array<{ id: string, reason: string }>
  /** effect: created / updated / reopened / closed / none */
  defects: Array<{ result_id: string, defect_id: string | null, effect: string }>
}

/** 批量处置表单测试结果（单条即数组长度 1） */
export function reviewFormResults(input: FormResultReviewPayload): Promise<FormResultReviewOutcome | null> {
  return postAction<FormResultReviewOutcome>(ApiSecFormTest.resultsReview, input)
}
