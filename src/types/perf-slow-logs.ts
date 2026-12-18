/** 达标率看板「查看慢日志」：后端 `form_slow_logs` 的响应形状。 */

/** 统计周期口径，与达标率看板一致 */
export type SlowLogPeriodType = 'monthly' | 'weekly' | 'daily'

/** 列表 / 打包的查询条件（date / control_name / tenant_key / trace_id 仅打包时作为二次筛选下发） */
export interface SlowLogQuery {
  product_line: string
  period_type: SlowLogPeriodType
  period: string
  form_id: string
  date?: string
  control_name?: string
  tenant_key?: string
  /** 客户名称筛选；支持逗号分隔多值（看板客户条件带过来） */
  customer_name?: string
  /** 版本筛选；支持逗号分隔多值，`__unknown_version__` 表示未匹配版本 */
  product_version?: string
  cosmic_version?: string
  /** trace id 过滤：项目组从缺陷报告里抄 id 来找日志，支持 `3eab…6028` 缩写形态 */
  trace_id?: string
  /** 需要处理过滤（同达标率看板）：1/true/yes=仅需要处理，0/false/no=仅不需要处理 */
  needs_processing?: string
}

/** 单个已下载的天梯日志文件；`task_id + path` 是下载凭据 */
export interface SlowLogFile {
  task_id: string
  /** 相对任务工作目录：<日期>/<维度目录>/<客户>/<文件> */
  path: string
  date: string
  bucket: string
  event_name: string
  /** 下载分组（桶）的按钮名：桶按「表单 + 事件编码」划分，只是桶内第一条请求的按钮 */
  control_name: string
  /** 这条请求自己的按钮名；null = 旧日志未记录，'' = 未归因操作 */
  request_control: string | null
  tenant_key: string
  customer_name: string
  /** 客户清单里该客户的产品/苍穹版本（按客户名关联，未匹配为空） */
  product_version: string | null
  cosmic_version: string | null
  /** 客户清单里该客户的「需要处理」标记（同达标率看板口径；客户未匹配为 null） */
  needs_processing: boolean | null
  trace_id: string
  /** 请求耗时（毫秒）；缺 manifest 时为空 */
  cost: number | null
  /** 日志首尾时间跨度（毫秒）；旧 manifest 无此字段时为 null */
  log_span_ms: number | null
  first_time: string | null
  last_time: string | null
  log_row_count: number | null
  file_name: string
  size: number
}

export interface SlowLogList {
  period_start: string
  period_end: string
  files: SlowLogFile[]
  total: number
  truncated: boolean
  root_count: number
}

/** 看板统计周期选项（/perf/compliance/period-options） */
export interface SlowLogPeriodOption {
  period: string
  label: string
}
