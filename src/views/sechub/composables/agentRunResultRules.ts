import type {
  AgentAudit,
  AgentCandidate,
  AgentChecklist,
  AgentChecklistApi,
  AgentChecklistStatus,
  AgentCoverageGap,
  AgentDispatch,
  AgentFinding,
  AgentPatternStatus,
  AgentResult,
} from '@/types/api-agent'

export type AgentRunTone = 'green' | 'red' | 'orange' | 'blue' | 'gray'

export interface AgentRunStatusDisplay {
  label: string
  color: AgentRunTone
  detail: string
}

/** 任务整体状态：执行态优先；完成后按最终审计定性。 */
export function overallRunStatus(dispatch?: AgentDispatch | null, latestAudit?: AgentAudit | null): AgentRunStatusDisplay {
  if (!dispatch)
    return { label: '加载中', color: 'gray', detail: '--' }
  const status = (dispatch.status || '').trim()
  const auditStatus = (dispatch.final_audit_status || '').trim()
  if (status === 'queued')
    return { label: '排队中', color: 'gray', detail: '等待调度' }
  if (status === 'running') {
    const auditing = auditStatus === 'running'
    return {
      label: auditing ? '审计中' : '执行中',
      color: 'blue',
      detail: auditing ? '最终审计进行中' : '任务执行中，页面每 15 秒自动刷新',
    }
  }
  if (status === 'failed')
    return { label: '执行失败', color: 'red', detail: dispatch.failed_reason?.trim() || '执行失败' }
  if (status === 'timeout')
    return { label: '执行超时', color: 'orange', detail: dispatch.failed_reason?.trim() || '执行超时' }
  if (status === 'stopped')
    return { label: '已停止', color: 'gray', detail: '任务已停止' }

  const auditVerdict = (latestAudit?.verdict || '').trim()
  const round = latestAudit?.round ? ` R${latestAudit.round}` : ''
  if (auditStatus === 'running')
    return { label: '审计中', color: 'blue', detail: '最终审计进行中' }
  if (auditVerdict === 'rejected' || auditStatus === 'failed')
    return { label: '审计驳回', color: 'red', detail: `最终审计${round}未通过` }
  if (auditVerdict === 'needs_fix' || auditStatus === 'needs_fix')
    return { label: '审计需修复', color: 'orange', detail: `最终审计${round}提出待修项` }
  if (auditVerdict === 'passed' || auditStatus === 'passed')
    return { label: '审计通过', color: 'green', detail: `最终审计${round}通过` }
  if (status === 'completed')
    return { label: '已完成', color: 'green', detail: '任务已完成' }
  return { label: status || '未知状态', color: 'gray', detail: '--' }
}

export interface AgentRunMetrics {
  apiTotal: number
  appCount: number
  caseTotal: number
  approvedTotal: number
  checklistTotal: number
  checklistPassed: number
  checklistNa: number
  checklistFail: number
  checklistReview: number
  checklistUncovered: number
  resultTotal: number
  resultPass: number
  resultFail: number
  resultReview: number
  resultBlocked: number
  resultError: number
  truePositive: number
  openFindings: number
  coverageGaps: number
}

/** 结论卡指标：全部来自已有结构化字段，缺数据按 0/空展示。 */
export function summarizeAgentRun(input: {
  dispatch?: AgentDispatch | null
  checklist?: AgentChecklist | null
  results?: AgentResult[]
  findings?: AgentFinding[]
  coverageGaps?: AgentCoverageGap[]
  candidates?: AgentCandidate[]
}): AgentRunMetrics {
  const { dispatch, checklist } = input
  const results = input.results || []
  const findings = input.findings || []
  const gaps = input.coverageGaps || []
  const candidates = input.candidates || []
  let resultPass = 0
  let resultFail = 0
  let resultReview = 0
  let resultBlocked = 0
  let resultError = 0
  let truePositive = 0
  for (const item of results) {
    switch ((item.verdict || '').trim().toUpperCase()) {
      case 'PASS':
        resultPass += 1
        break
      case 'FAIL':
        resultFail += 1
        break
      case 'REVIEW':
        resultReview += 1
        break
      case 'BLOCKED':
        resultBlocked += 1
        break
      case 'ERROR':
        resultError += 1
        break
      default:
        break
    }
    if ((item.review_verdict || '').trim() === 'true_positive')
      truePositive += 1
  }
  const summary = checklist?.summary
  const appSet = new Set<string>()
  for (const candidate of candidates) {
    const code = (candidate.app_number || '').trim()
    if (code)
      appSet.add(code)
  }
  return {
    apiTotal: dispatch?.candidate_total || checklist?.apis.length || 0,
    appCount: appSet.size,
    caseTotal: dispatch?.case_cnt || 0,
    approvedTotal: dispatch?.approved_cnt || 0,
    checklistTotal: summary?.total || 0,
    checklistPassed: summary?.pass || 0,
    checklistNa: summary?.na || 0,
    checklistFail: summary?.fail || 0,
    checklistReview: summary?.review || 0,
    checklistUncovered: summary?.uncovered || 0,
    resultTotal: results.length,
    resultPass,
    resultFail,
    resultReview,
    resultBlocked,
    resultError,
    truePositive,
    openFindings: findings.filter(item => item.status === 'open').length,
    coverageGaps: gaps.length,
  }
}

const CHECKLIST_SHORT_LABELS: Record<string, string> = {
  unauthorized: '未授权',
  horizontal: '横向越权',
  vertical: '纵向越权',
  sensitive_data: '敏感数据',
  file_io: '文件上传下载',
  reflection_injection: '反射注入',
  command_injection: '命令注入',
  deserialization: '反序列化',
  reflection_privilege: '权限字段',
  dynamic_service: '动态服务',
  mass_assignment: '批量赋值',
  write_side_effect: '写副作用',
  race_condition: '竞态重放',
  business_logic: '业务逻辑',
  code_audit: '代码审计',
  hardcoded: '硬编码',
  info_leak: '信息泄露',
  injection: '注入',
  file_upload: '文件上传',
  file_download: '文件下载',
  crypto: '加密算法',
}

export function checklistShortLabel(key: string, label: string): string {
  const mapped = CHECKLIST_SHORT_LABELS[key]
  if (mapped)
    return mapped
  const text = (label || key).trim()
  return text.length > 6 ? `${text.slice(0, 6)}…` : text
}

export interface ChecklistItemDef {
  key: string
  label: string
  short: string
  group: string
}

export interface ChecklistGroup {
  label: string
  items: ChecklistItemDef[]
}

/** 从各 API 的检查项里提取统一的列定义与分组（保持后端返回顺序）。 */
export function buildChecklistGroups(apis: AgentChecklistApi[]): { items: ChecklistItemDef[], groups: ChecklistGroup[] } {
  const seen = new Map<string, ChecklistItemDef>()
  const items: ChecklistItemDef[] = []
  for (const api of apis) {
    for (const item of api.items || []) {
      if (seen.has(item.key))
        continue
      const def: ChecklistItemDef = {
        key: item.key,
        label: item.label,
        short: checklistShortLabel(item.key, item.label),
        group: item.group || '检查项',
      }
      seen.set(item.key, def)
      items.push(def)
    }
  }
  const groups: ChecklistGroup[] = []
  for (const item of items) {
    let group = groups.find(entry => entry.label === item.group)
    if (!group) {
      group = { label: item.group, items: [] }
      groups.push(group)
    }
    group.items.push(item)
  }
  return { items, groups }
}

export const CHECKLIST_STATUS_META: Record<AgentChecklistStatus, { label: string, short: string, color: string }> = {
  pass: { label: '通过', short: '✓', color: 'green' },
  na: { label: '不涉及（通过）', short: '–', color: 'gray' },
  review: { label: '待确认', short: '?', color: 'orange' },
  fail: { label: '未通过', short: '✕', color: 'red' },
}

export function checklistStatusMeta(status?: string | null): { label: string, short: string, color: string } {
  if (status && status in CHECKLIST_STATUS_META)
    return CHECKLIST_STATUS_META[status as AgentChecklistStatus]
  return { label: status || '--', short: '·', color: 'gray' }
}

export const PATTERN_STATUS_META: Record<AgentPatternStatus, { label: string, short: string, color: string }> = {
  pass: { label: '通过', short: '✓', color: 'green' },
  fail: { label: '不通过', short: '✕', color: 'red' },
  review: { label: '待确认', short: '?', color: 'orange' },
  na: { label: '不涉及', short: '–', color: 'gray' },
  untested: { label: '未测', short: '·', color: 'arcoblue' },
}

export function patternStatusMeta(status?: string | null): { label: string, short: string, color: string } {
  if (status && status in PATTERN_STATUS_META)
    return PATTERN_STATUS_META[status as AgentPatternStatus]
  return { label: status || '--', short: '·', color: 'gray' }
}

export interface AccountRoleMeta {
  label: string
  color: string
  purpose: string
}

export function accountRoleMeta(role?: string | null): AccountRoleMeta {
  const key = (role || '').trim().toUpperCase()
  if (key === 'ALL')
    return { label: 'ALL · 有权限账号', color: 'green', purpose: '正向基线（全功能）' }
  if (key === 'LIM')
    return { label: 'LIM · 数据范围受限账号', color: 'blue', purpose: '横向（水平）越权' }
  if (key === 'NONE')
    return { label: 'NONE · 无权限账号', color: 'gray', purpose: '纵向越权' }
  return { label: role || '--', color: 'gray', purpose: '--' }
}
