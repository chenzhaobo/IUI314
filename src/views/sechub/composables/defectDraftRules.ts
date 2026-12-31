/**
 * 「发版缺陷草稿」页纯规则：状态流转、行操作、筛选查询、导出路径与展示映射。
 *
 * 独立成模块（同 `releaseCoverageRules.ts`）以便脱离 Vue / 请求层单测；
 * 状态流转矩阵必须与后端 `defect_draft::can_transition` 保持一致。
 */
import type {
  DefectBatchResult,
  DefectFilters,
  DefectPriority,
  DefectQuery,
  DefectSource,
  DefectStatus,
  ReleaseDefect,
  ReleaseScopeQuery,
} from '@/types/sechub-release'

export interface DefectStatusMeta {
  label: string
  color: string
}

/** 状态中文名与 Arco Tag 颜色（open / draft → submitted → fixed → closed） */
export const DEFECT_STATUS_META: Record<DefectStatus, DefectStatusMeta> = {
  open: { label: '待处理', color: 'orange' },
  draft: { label: '草稿', color: 'gray' },
  submitted: { label: '已提交', color: 'arcoblue' },
  fixed: { label: '已修复', color: 'green' },
  closed: { label: '已关闭', color: 'gray' },
}

export const DEFECT_STATUS_OPTIONS: Array<{ value: DefectStatus, label: string }> = [
  { value: 'open', label: '待处理' },
  { value: 'draft', label: '草稿' },
  { value: 'submitted', label: '已提交' },
  { value: 'fixed', label: '已修复' },
  { value: 'closed', label: '已关闭' },
]

const DEFECT_SOURCE_META: Record<DefectSource, string> = {
  release_api: 'API 回归',
  release_config: '配置检查',
  api_agent_trial: 'API Agent',
  custom_api_scan: 'API 静态扫描',
  form_scan: '表单回归',
  security_finding: '安全 finding',
  static_scan_agent: '自主审计 Agent',
}

export const DEFECT_SOURCE_OPTIONS: Array<{ value: DefectSource, label: string }> = [
  { value: 'release_api', label: 'API 回归' },
  { value: 'api_agent_trial', label: 'API Agent' },
  { value: 'custom_api_scan', label: 'API 静态扫描' },
  { value: 'form_scan', label: '表单回归' },
  { value: 'release_config', label: '配置检查' },
  { value: 'security_finding', label: '安全 finding' },
  { value: 'static_scan_agent', label: '自主审计 Agent' },
]

export const DEFECT_DOMAIN_OPTIONS: Array<{ value: string, label: string }> = [
  { value: 'api', label: 'API' },
  { value: 'form', label: '表单' },
  { value: 'config', label: '配置' },
  { value: 'other', label: '其他' },
]

const DEFECT_PRIORITY_META: Record<string, DefectStatusMeta> = {
  critical: { label: '严重', color: 'red' },
  high: { label: '高', color: 'red' },
  medium: { label: '中', color: 'orange' },
  low: { label: '低', color: 'blue' },
  info: { label: '提示', color: 'gray' },
}

/** 编辑弹窗 / 筛选共用的优先级选项（不含全部） */
export const DEFECT_PRIORITY_EDIT_OPTIONS: Array<{ value: DefectPriority, label: string }> = [
  { value: 'critical', label: '严重' },
  { value: 'high', label: '高' },
  { value: 'medium', label: '中' },
  { value: 'low', label: '低' },
  { value: 'info', label: '提示' },
]

/** 筛选下拉优先级选项（首项「全部」映射空串） */
export const DEFECT_PRIORITY_FILTER_OPTIONS: Array<{ value: '' | DefectPriority, label: string }> = [
  { value: '', label: '全部优先级' },
  ...DEFECT_PRIORITY_EDIT_OPTIONS,
]

/** 自动分诊原因展示与筛选（focus=需关注，其余=无需关注原因） */
export const DEFECT_TRIAGE_REASON_META: Record<string, DefectStatusMeta> = {
  submitted: { label: '已提交灵基', color: 'green' },
  closed: { label: '已关闭/已处理', color: 'gray' },
  excluded: { label: '已排除/结论不成立', color: 'gray' },
  static_covered: { label: '静态已被动态覆盖', color: 'arcoblue' },
  duplicate: { label: '同接口同类型重复', color: 'orange' },
  needs_evidence: { label: '证据/报告未就绪', color: 'gold' },
}

export const DEFECT_TRIAGE_FILTER_OPTIONS: Array<{ value: string, label: string }> = [
  { value: '', label: '全部关注状态' },
  { value: 'focus', label: '需关注' },
  { value: 'ignored', label: '无需关注（全部）' },
  { value: 'ignored:submitted', label: '无需关注 · 已提交灵基' },
  { value: 'ignored:closed', label: '无需关注 · 已关闭/已处理' },
  { value: 'ignored:excluded', label: '无需关注 · 已排除' },
  { value: 'ignored:static_covered', label: '无需关注 · 静态已被动态覆盖' },
  { value: 'ignored:duplicate', label: '无需关注 · 同接口同类型重复' },
  { value: 'ignored:needs_evidence', label: '无需关注 · 证据/报告未就绪' },
]

export interface DefectRelationMeta {
  label: string
  color: string
  kind: string
  status: string
  suggested: boolean
}

export function defectRelationMeta(row: {
  relation_kind?: string | null
  relation_status?: string | null
  related_defect_id?: string | null
  related_defect_code?: string | null
}): DefectRelationMeta | null {
  const kind = (row.relation_kind || '').trim()
  const status = (row.relation_status || '').trim()
  if (!kind || !status || status === 'dismissed')
    return null
  const target = row.related_defect_code || (row.related_defect_id ? row.related_defect_id.slice(-8) : '')
  const suffix = target ? ` ${target}` : ''
  if (kind === 'follow_up')
    return { label: `后续更新自${suffix}`, color: 'arcoblue', kind, status, suggested: false }
  if (kind === 'duplicate') {
    return status === 'confirmed'
      ? { label: `重复于${suffix}`, color: 'gray', kind, status, suggested: false }
      : { label: `疑似重复于${suffix}`, color: 'orange', kind, status, suggested: true }
  }
  if (kind === 'static_covered') {
    return status === 'confirmed'
      ? { label: `已由动态验证覆盖${suffix}`, color: 'arcoblue', kind, status, suggested: false }
      : { label: `疑似已被动态验证覆盖${suffix}`, color: 'gold', kind, status, suggested: true }
  }
  return null
}

export interface DefectTriageMeta {
  label: string
  color: string
  ignored: boolean
}

export function defectTriageMeta(row: { triage_status?: string | null, triage_reason?: string | null }): DefectTriageMeta {
  if ((row.triage_status || 'focus') === 'focus')
    return { label: '需关注', color: 'orange', ignored: false }
  const reason = row.triage_reason || ''
  const meta = DEFECT_TRIAGE_REASON_META[reason]
  return {
    label: meta?.label ?? '无需关注',
    color: meta?.color ?? 'gray',
    ignored: true,
  }
}

/** 处理人筛选的「未指定」哨兵（与后端 handler=`__none__` 一致） */
export const DEFECT_HANDLER_NONE = '__none__'

/** 处理人下拉：scopeOptions.handlers + 未指定 */
export function defectHandlerOptions(handlers: string[]): Array<{ value: string, label: string }> {
  const seen = new Set<string>()
  const options: Array<{ value: string, label: string }> = []
  for (const raw of handlers) {
    const name = raw.trim()
    if (!name || name === DEFECT_HANDLER_NONE || seen.has(name))
      continue
    seen.add(name)
    options.push({ value: name, label: name })
  }
  options.push({ value: DEFECT_HANDLER_NONE, label: '未指定处理人' })
  return options
}

export function defectStatusLabel(status: string): string {
  return DEFECT_STATUS_META[status as DefectStatus]?.label ?? status
}

export function defectStatusColor(status: string): string {
  return DEFECT_STATUS_META[status as DefectStatus]?.color ?? 'gray'
}

export function defectSourceLabel(source: string | null | undefined): string {
  if (!source)
    return '-'
  return DEFECT_SOURCE_META[source as DefectSource] ?? source
}

export function defectPriorityLabel(priority: string | null | undefined): string {
  if (!priority)
    return '-'
  return DEFECT_PRIORITY_META[priority]?.label ?? priority
}

export function defectPriorityColor(priority: string | null | undefined): string {
  return DEFECT_PRIORITY_META[priority ?? '']?.color ?? 'gray'
}

/** 状态流转矩阵（与后端 `defect_draft::can_transition` 一致） */
export function canTransition(from: DefectStatus, to: DefectStatus): boolean {
  return (from === 'draft' && to === 'submitted')
    || (from === 'submitted' && to === 'draft')
    || (from === 'submitted' && to === 'fixed')
    || (from === 'open' && to === 'submitted')
    || to === 'closed'
}

export type DefectActionKey = 'submit' | 'fix' | 'draft' | 'close'

export interface DefectAction {
  key: DefectActionKey
  label: string
  target: DefectStatus
  /** 标记已提交时允许补录外部缺陷编号 */
  needsExternalNo: boolean
}

const CLOSE_ACTION: DefectAction = { key: 'close', label: '关闭', target: 'closed', needsExternalNo: false }
const SUBMIT_ACTION: DefectAction = { key: 'submit', label: '标记已提交', target: 'submitted', needsExternalNo: true }
const FIX_ACTION: DefectAction = { key: 'fix', label: '标记已修复', target: 'fixed', needsExternalNo: false }
const BACK_TO_DRAFT_ACTION: DefectAction = { key: 'draft', label: '退回草稿', target: 'draft', needsExternalNo: false }

/** 当前状态允许的操作（不含到自身的流转） */
export function defectActions(status: DefectStatus): DefectAction[] {
  switch (status) {
    case 'open':
      return [SUBMIT_ACTION, CLOSE_ACTION]
    case 'draft':
      return [SUBMIT_ACTION, CLOSE_ACTION]
    case 'submitted':
      return [FIX_ACTION, BACK_TO_DRAFT_ACTION, CLOSE_ACTION]
    case 'fixed':
      return [CLOSE_ACTION]
    case 'closed':
      return []
  }
}

/**
 * 页面筛选 → 查询参数：空值不下发，项目组与关键词 trim。
 *
 * `scopeQuery` 是 `buildScopeQuery` 的产物（产品领域 / 业务领域 / 应用 / 处理人 / 只看我的），
 * 直接并入查询；同名筛选字段以页面显式传入的非空值为准（trim 后非空才覆盖）。
 */
export function defectQueryOf(
  filters: DefectFilters,
  pageNum: number,
  pageSize: number,
  scopeQuery: ReleaseScopeQuery = {},
): DefectQuery {
  const query: DefectQuery = { ...scopeQuery, page_num: pageNum, page_size: pageSize }
  if (filters.productLine)
    query.product_line = filters.productLine
  if (filters.iterationId)
    query.iteration_id = filters.iterationId
  if (filters.roundId?.trim())
    query.round_id = filters.roundId.trim()
  if (filters.productDomains?.trim())
    query.product_domains = filters.productDomains.trim()
  if (filters.businessArea?.trim())
    query.business_area = filters.businessArea.trim()
  const projectGroup = filters.projectGroup?.trim() ?? ''
  if (projectGroup)
    query.project_group = projectGroup
  if (filters.appNumber?.trim())
    query.app_number = filters.appNumber.trim()
  if (filters.handler?.trim())
    query.handler = filters.handler.trim()
  if (filters.mine !== undefined)
    query.mine = filters.mine
  if (filters.status)
    query.status = filters.status
  if (filters.source)
    query.source = filters.source
  if (filters.domain)
    query.domain = filters.domain
  if (filters.priority)
    query.priority = filters.priority
  applyTriageFilter(query, filters.triage)
  const keyword = filters.keyword.trim()
  if (keyword)
    query.keyword = keyword
  return query
}

function applyTriageFilter(query: DefectQuery, triage?: string) {
  const value = triage?.trim()
  if (!value)
    return
  if (value === 'focus' || value === 'ignored') {
    query.triage_status = value
    return
  }
  if (value.startsWith('ignored:')) {
    query.triage_status = 'ignored'
    query.triage_reason = value.slice('ignored:'.length)
  }
}

/** 导出路径：只带筛选条件，翻页参数不下发；覆盖全部筛选字段 */
export function defectExportPath(base: string, query: DefectQuery): string {
  const params = new URLSearchParams()
  function setText(key: string, value: string | undefined) {
    const trimmed = value?.trim()
    if (trimmed)
      params.set(key, trimmed)
  }
  setText('product_line', query.product_line)
  setText('iteration_id', query.iteration_id)
  setText('round_id', query.round_id)
  setText('product_domains', query.product_domains)
  setText('business_area', query.business_area)
  setText('project_group', query.project_group)
  setText('app_number', query.app_number)
  setText('handler', query.handler)
  if (query.mine === true)
    params.set('mine', 'true')
  setText('priority', query.priority)
  setText('status', query.status)
  setText('source', query.source)
  setText('domain', query.domain)
  setText('triage_status', query.triage_status)
  setText('triage_reason', query.triage_reason)
  setText('keyword', query.keyword)
  const search = params.toString()
  return search ? `${base}?${search}` : base
}

/** 批量操作汇总里的失败项 */
export interface DefectBatchFailureRow {
  id: string
  defectCode: string
  message: string
}

/** 批量操作结果汇总（成功数 + 失败项 defect_code/id 与原因） */
export interface DefectBatchSummary {
  total: number
  success: number
  failed: number
  failures: DefectBatchFailureRow[]
}

export function defectBatchSummary(result: DefectBatchResult): DefectBatchSummary {
  const failures = result.items
    .filter(item => !item.ok)
    .map<DefectBatchFailureRow>(item => ({
      id: item.id,
      defectCode: item.defect_code?.trim() || item.id,
      message: item.message?.trim() || '未知原因',
    }))
  return {
    total: result.total,
    success: result.success,
    failed: result.failed,
    failures,
  }
}

/** 复制标题：去掉首尾空白 */
export function defectTitleText(defect: Pick<ReleaseDefect, 'title'>): string {
  return defect.title.trim()
}

/** 复制内容：Markdown 原文，空值返回空串 */
export function defectContentText(defect: Pick<ReleaseDefect, 'content'>): string {
  return defect.content ?? ''
}
