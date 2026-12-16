export const STATUS_META: Record<string, { label: string, color: string }> = {
  queued: { label: '排队中', color: 'gray' },
  running: { label: '执行中', color: 'blue' },
  completed: { label: '已完成', color: 'green' },
  failed: { label: '失败', color: 'red' },
  timeout: { label: '超时', color: 'orangered' },
  stopped: { label: '已停止', color: 'gray' },
}

export const PIPELINE_MODE_OPTIONS = [
  { value: 'hybrid', label: 'hybrid（推荐：连续执行 + 执行前评审 + 最终审计）' },
  { value: 'strict', label: 'strict（逐步接力：生成/评审/修复/结果复核）' },
  { value: 'continuous', label: 'continuous（全自主：仅最终审计）' },
]

export const PIPELINE_MODE_META: Record<string, { label: string, color: string }> = {
  strict: { label: 'strict', color: 'gray' },
  hybrid: { label: 'hybrid', color: 'arcoblue' },
  continuous: { label: 'continuous', color: 'purple' },
}

export const GATE_META: Record<string, { label: string, color: string }> = {
  none: { label: '未开始', color: 'gray' },
  running: { label: '进行中', color: 'blue' },
  passed: { label: '通过', color: 'green' },
  needs_fix: { label: '待修复', color: 'orange' },
  failed: { label: '失败', color: 'red' },
  completed: { label: '完成', color: 'green' },
  stopped: { label: '已停止', color: 'gray' },
}

export const STAGE_LABELS: Record<string, string> = {
  prepared: '准备',
  strict: '逐步接力',
  requirements: '需求/风险',
  cases: '用例编写',
  cases_gate: '用例评审',
  scripts: '脚本/执行前',
  trial: '试跑',
  results: '结果复核',
  report: '报告',
  audit: '最终审计',
  audit_fix: '审计修复',
  completed: '已完成',
}

export const NEXT_ACTION_LABELS: Record<string, string> = {
  strict: '逐步接力模式',
  fix_context: '修需求/风险清单',
  fix_cases: '修用例/finding',
  wait_cases_review: '等待用例评审',
  fix_scripts: '修脚本/执行前问题',
  wait_result_review: '等待结果复核',
  fix_and_retry: '修用例后重跑',
  write_report: '写报告',
  complete: '提交 complete',
  wait_audit: '等待最终审计',
  fix_audit: '修复审计问题',
  human_review: '转人工处理',
  done: '已完成',
}

export const RESULT_VERDICT_META: Record<string, { label: string, color: string }> = {
  confirmed_safe: { label: '确认安全', color: 'green' },
  true_positive: { label: '真实漏洞', color: 'red' },
  false_positive: { label: '误报', color: 'orange' },
  test_defect: { label: '用例缺陷', color: 'orange' },
  env_blocked: { label: '环境阻塞', color: 'gray' },
  needs_deeper_audit: { label: '需深挖', color: 'blue' },
}

export const CUSTOM_AUDIT_STATUS_META: Record<string, { label: string, color: string }> = {
  usable: { label: '可用', color: 'green' },
  pending: { label: '补审中', color: 'blue' },
  not_found: { label: '未定位到代码/无操作插件', color: 'orange' },
  none: { label: '未补审', color: 'gray' },
}

export const CUSTOM_AUDIT_HINT = '平台为无可用静态审计结论的候选 API 自动创建 [Agent补审] 任务；结论 usable（confirmed/excluded 且证据齐全）才允许该 API 判 passed；“未定位到代码/无操作插件”表示已补审但未定位到实现代码，不等同于“未补审”。'

export const TRIAL_VERDICT_HINTS: Record<string, string> = {
  PASS: '断言通过。是否真实安全仍以复核结论为准。',
  FAIL: '断言失败：可能是真实漏洞，也可能是用例缺陷，以复核结论为准。',
  REVIEW: '断言无法自动判定，交 AI/人工复核定性。',
  BLOCKED: '前置条件不满足（环境/账号/配置/脚本未就绪），未能执行，不代表漏洞；早期轮次大量 BLOCKED 通常是脚本尚未上传。',
  ERROR: '脚本自身运行失败（崩溃/超时），非被测系统结论。',
}

export const REVIEW_VERDICT_HINTS: Record<string, string> = {
  true_positive: '确认漏洞：登记高危 risk_gap finding，API 判 FAIL。',
  false_positive: '误报：用例探针不成立，登记 fix_case finding 修用例。',
  test_defect: '用例/脚本缺陷：登记 fix_case finding，修复后重跑。',
  env_blocked: '环境/数据前置不足导致无法验证：登记 context_issue，非漏洞结论。',
  needs_deeper_audit: '证据不足以定性：登记中危 risk_gap 评审 finding，不阻塞门禁，交最终审计/人工后续深挖，无需用户亲自处理。',
}

export function customAuditStatusMeta(s?: string) {
  return CUSTOM_AUDIT_STATUS_META[s || ''] || { label: s || '未补审', color: 'gray' }
}

export function statusMeta(s?: string) {
  return STATUS_META[s || ''] || { label: s || '--', color: 'gray' }
}

/** 秒数 → 紧凑耗时文案（45s / 12m30s / 4h / 4h2m） */
export function durationText(secs?: number | null): string {
  if (secs === null || secs === undefined || Number.isNaN(secs))
    return '--'
  const total = Math.max(0, Math.round(secs))
  if (total < 60)
    return `${total}s`
  const minutes = Math.floor(total / 60)
  const rest = total % 60
  if (minutes < 60)
    return rest ? `${minutes}m${rest}s` : `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const restMinutes = minutes % 60
  return restMinutes ? `${hours}h${restMinutes}m` : `${hours}h`
}

/** AI 会话模块 → 中文标签（耗时面板/工作日志共用） */
export const SESSION_MODULE_LABELS: Record<string, string> = {
  api_test_agent: '主会话',
  api_test_review: '用例评审',
  api_test_result_review: '结果复核',
  api_test_audit: '最终审计',
  api_test_repair: '修复会话',
  api_test_resume: '恢复会话',
}

export function sessionModuleLabel(module?: string | null): string {
  return SESSION_MODULE_LABELS[module || ''] || module || '--'
}

export function modeMeta(s?: string) {
  return PIPELINE_MODE_META[s || ''] || { label: s || '--', color: 'gray' }
}

export function gateMeta(s?: string) {
  return GATE_META[s || ''] || { label: s || '--', color: 'gray' }
}

export const STAGE_STATUS_META: Record<string, { label: string, color: string }> = {
  none: { label: '未开始', color: 'gray' },
  running: { label: '执行中', color: 'blue' },
  paused: { label: '已暂停', color: 'orange' },
  done: { label: '已完成', color: 'green' },
  waiting_gate: { label: '等待门禁', color: 'arcoblue' },
  needs_fix: { label: '待修复', color: 'orange' },
  failed: { label: '失败', color: 'red' },
  completed: { label: '已完成', color: 'green' },
  stopped: { label: '已停止', color: 'gray' },
}
export function stageStatusMeta(s?: string | null) {
  return STAGE_STATUS_META[s || ''] || { label: s || '--', color: 'gray' }
}

export const RUN_STATUS_META: Record<string, { label: string, color: string }> = {
  pending: { label: '排队中', color: 'gray' },
  queued: { label: '排队中', color: 'gray' },
  running: { label: '执行中', color: 'blue' },
  succeeded: { label: '已成功', color: 'green' },
  completed: { label: '已完成', color: 'green' },
  failed: { label: '失败', color: 'red' },
  timeout: { label: '超时', color: 'orangered' },
  cancelled: { label: '已取消', color: 'gray' },
  stopped: { label: '已停止', color: 'gray' },
  cleared: { label: '已清理', color: 'gray' },
}
export function runStatusMeta(s?: string | null) {
  return RUN_STATUS_META[s || ''] || { label: s || '--', color: 'gray' }
}

export const REVIEW_STATUS_META: Record<string, { label: string, color: string }> = {
  draft: { label: '草稿', color: 'gray' },
  approved: { label: '已通过', color: 'green' },
  rejected: { label: '已驳回', color: 'red' },
  needs_fix: { label: '待修复', color: 'orange' },
}
export function reviewStatusMeta(s?: string | null) {
  return REVIEW_STATUS_META[s || ''] || { label: s || '--', color: 'gray' }
}

export const CUSTOM_TASK_STATUS_META: Record<string, { label: string, color: string }> = {
  pending: { label: '待执行', color: 'gray' },
  running: { label: '执行中', color: 'blue' },
  succeeded: { label: '已完成', color: 'green' },
  failed: { label: '失败', color: 'red' },
  cancelled: { label: '已取消', color: 'gray' },
}
export function customTaskStatusMeta(s?: string | null) {
  return CUSTOM_TASK_STATUS_META[s || ''] || { label: s || '--', color: 'gray' }
}

export function resultVerdictMeta(s?: string) {
  return RESULT_VERDICT_META[s || ''] || { label: s || '待复核', color: 'gray' }
}

export function stageLabel(s?: string) {
  return STAGE_LABELS[s || ''] || s || '--'
}

export function nextActionLabel(s?: string) {
  return NEXT_ACTION_LABELS[s || ''] || s || '--'
}

// ── 评审 findings（评审与缺口页签）─────────────────────────────
// 评审对象：用例评审（reviewer）与最终审计（auditor）对用例/结果/上下文给出的整改项。
export const FINDING_KIND_META: Record<string, { label: string, color: string, hint: string }> = {
  missing_case: { label: '缺失用例', color: 'orangered', hint: '该 API 缺少必要的测试用例，需补充覆盖。' },
  delete_case: { label: '删除用例', color: 'gray', hint: '用例无效或重复，建议删除。' },
  fix_case: { label: '修复用例', color: 'orange', hint: '用例/脚本本身有缺陷（断言错误、探针不成立），需修复后重跑。' },
  context_issue: { label: '上下文问题', color: 'blue', hint: '环境/数据/配置前置不足，需补齐背景需求，非漏洞结论。' },
  risk_gap: { label: '风险缺口', color: 'red', hint: '存在未被覆盖的安全风险或确认漏洞，需补充测试或整改。' },
}

export const FINDING_SEVERITY_META: Record<string, { label: string, color: string }> = {
  high: { label: '高', color: 'red' },
  medium: { label: '中', color: 'orange' },
  low: { label: '低', color: 'blue' },
}

export const FINDING_STATUS_META: Record<string, { label: string, color: string, hint: string }> = {
  open: { label: '待处理', color: 'orange', hint: '发现后尚未修复或驳回，等待人工处理或下一轮自动复核。' },
  resolved: { label: '已解决', color: 'green', hint: '问题已修复并通过复核。' },
  rejected: { label: '已驳回', color: 'gray', hint: '判定为误报或不接受，无需处理。' },
}

export const FINDING_SOURCE_META: Record<string, { label: string, color: string }> = {
  reviewer: { label: '用例评审', color: 'arcoblue' },
  auditor: { label: '最终审计', color: 'purple' },
  platform: { label: '平台自动', color: 'cyan' },
}

/// 审计轮次结论中文（passed / needs_fix / rejected）
export const AUDIT_VERDICT_META: Record<string, { label: string, color: string }> = {
  passed: { label: '通过', color: 'green' },
  needs_fix: { label: '需修复', color: 'orange' },
  rejected: { label: '驳回', color: 'red' },
}

export function auditVerdictMeta(v?: string | null) {
  return AUDIT_VERDICT_META[v || ''] || { label: v || '--', color: 'gray' }
}

export const FINDING_REVIEW_HINT = '这里展示 AI 评审提出的整改项：用例评审（reviewer）检查用例覆盖与脚本质量，最终审计（auditor）复核结果与风险缺口，平台自动（platform）为覆盖检查。类型=发现了什么，级别=严重程度，来源=哪个环节提出。状态：待处理=尚未修复或驳回（等待人工/下一轮复核），已解决=已修复并通过复核，已驳回=误报或不接受。展开行可看详细描述与修复建议。'

export function findingKindMeta(s?: string) {
  return FINDING_KIND_META[s || ''] || { label: s || '--', color: 'gray', hint: '' }
}

export function findingSeverityMeta(s?: string) {
  return FINDING_SEVERITY_META[s || ''] || { label: s || '--', color: 'gray' }
}

export function findingStatusMeta(s?: string) {
  return FINDING_STATUS_META[s || ''] || { label: s || '--', color: 'gray', hint: '' }
}

export function findingSourceMeta(s?: string) {
  return FINDING_SOURCE_META[s || ''] || { label: s || '--', color: 'gray' }
}

/** Agent 可绑定的账号类型；null 表示该 Agent 本期没有可绑账号（与后端 agent_cli_kind 一致） */
export function agentCliKind(agentCode?: string, agentType?: string): 'qoder' | 'lingeebuild' | null {
  const type = (agentType || '').trim().toLowerCase()
  if (type === 'qoder')
    return 'qoder'
  if (type === 'lingeebuild' || type === 'lingee-build')
    return 'lingeebuild'
  if (type === 'kiro' || type === 'dsh')
    return null
  const code = (agentCode || '').trim().toLowerCase()
  if (code.startsWith('qoder-cli'))
    return 'qoder'
  if (code.startsWith('lingeebuild') || code.startsWith('lingee-build'))
    return 'lingeebuild'
  return null
}

/** `supported_models_json`（JSON 数组）→ 模型列表；解析失败按空处理 */
export function parseModels(raw: string | null | undefined): string[] {
  if (!raw)
    return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string' && item.length > 0) : []
  }
  catch {
    return []
  }
}
