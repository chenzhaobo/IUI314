/** 表单测试独立运行/结果 API（不再经过用例表）。 */
import type {
  FormF3Detail,
  FormOverviewResponse,
  FormRunResultDetail,
  FormRunResultResponse,
  FormRunStatus,
} from '@/types/sechub-test-results'
import { ApiSecFormTest, resolveStaticScanApi } from '@/api/sechubApis'
import { getAction, postAction, putAction } from '@/hooks'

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

export function updateFormTask(taskId: string, input: FormTaskPayload): Promise<string | null> {
  return putAction<string>(resolveStaticScanApi(ApiSecFormTest.task, { id: taskId }), input)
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
