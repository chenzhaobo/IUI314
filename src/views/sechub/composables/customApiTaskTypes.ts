/**
 * 自定义API测试共享类型（页面 / 新建弹窗 / 运行弹窗）。
 * 实现定位目标复用 sechub-test-results 的 CustomApiImplTarget，避免两处定义漂移。
 */
import type { CustomApiImplTarget } from '@/types/sechub-test-results'

export type ImplTarget = CustomApiImplTarget

export interface TaskItem {
  id: string
  call_path: string
  http_method: string | null
  api_name: string | null
  api_number: string | null
  app_number: string | null
  app_name: string | null
  dev_mode?: string | null
  locate_status?: string | null
  locate_note: string | null
  impl_json: ImplTarget[] | null
  verdict: string | null
  severity: string | null
  ai_summary: string | null
}

/** 任务内的一个应用（运行弹窗按应用选代码库） */
export interface AppRepoOption {
  /** 空串 = 未归属应用 */
  app_number: string
  app_name?: string | null
  api_count: number
  /** 上次运行为该应用选的代码库 */
  selected_repository_id?: string | null
  /** 该应用的反编译源码库 */
  suggested_repository_id?: string | null
}

/** 任务列表行（页面与弹窗用到的字段） */
export interface CustomApiTaskRow {
  id: string
  name: string
  status: string
  api_count: number
  created_at?: string | null
  agent_code?: string | null
  model?: string | null
  error_message?: string | null
  summary_json?: Record<string, number> | null
  unmatched_json?: string[] | null
}

/** 任务详情里的 task（比列表行多报告与执行信息） */
export interface CustomApiTask extends CustomApiTaskRow {
  report_md?: string | null
  started_at?: string | null
  finished_at?: string | null
  ai_execution_id?: string | null
}

export interface TaskDetail {
  task: CustomApiTask
  items: TaskItem[]
  repositories: { id: string, name: string, default_branch: string, apps: string[] }[]
  repository_name?: string | null
  apps: AppRepoOption[]
}

/** 运行弹窗里一行：应用 → 代码库（'' = 不选） */
export interface AppRepoRow {
  appNumber: string
  label: string
  apiCount: number
  suggested: boolean
  repositoryId: string
}

/** POST /sechub/custom-api-task/import 的返回 */
export interface ImportResult {
  task: CustomApiTaskRow
  /** 有效输入行数（去空行、去重后） */
  input_count: number
  matched_lines: number
  api_count: number
  unmatched: string[]
}
