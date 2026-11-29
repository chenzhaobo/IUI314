/**
 * 灵基导入模板导出（纯函数，无副作用，便于单测）。
 *
 * 契约：23 列、两行表头（行1字段标识 / 行2字段名称），数据自第 3 行起。
 * 必填列 tf_parentus 与 origin_workspace_id 由导出弹窗提供（localStorage 记忆），留空禁止导出。
 * 列序与映射见 docs 契约；此处是唯一真源，前端导出与单测都依赖它。
 */

/** 导出弹窗必填默认值（缺省配置键 defect_export.lingji_defaults） */
export interface LingjiDefaults {
  tf_parentus: string
  origin_workspace_id: string
}

/** 导出行（/sechub/defect/export-rows：缺陷模型 + 最新报告 md） */
export interface DefectExportRow {
  defect_code?: string | null
  defect_title?: string | null
  defect_status?: string | null
  assignee_names?: string | null
  discoverer_names?: string | null
  project_group_name?: string | null
  description?: string | null
  remark?: string | null
  module_path?: string | null
  defect_type?: string | null
  is_security?: string | null
  priority?: string | null
  defect_source?: string | null
  iteration_phase?: string | null
  release_window_code?: string | null
  aging_days?: number | null
  modify_method?: string | null
  test_points?: string | null
  related_stories?: string | null
  raw_json?: Record<string, unknown> | null
  latest_report_md?: string | null
}

/** 23 列：字段标识 + 字段名称（顺序即契约，不可调整） */
export const LINGJI_COLUMNS: ReadonlyArray<{ id: string, name: string }> = [
  { id: 'gf_name', name: '缺陷标题' },
  { id: 'assignee_id', name: '负责人' },
  { id: 'gf_description', name: '缺陷描述' },
  { id: 'tf_dataenv', name: '数据环境' },
  { id: 'tf_remark', name: '备注' },
  { id: 'tf_module', name: '模块' },
  { id: 'tf_bugtype', name: '缺陷类型' },
  { id: 'tf_discoverystage', name: '发现阶段' },
  { id: 'gf_priority', name: '优先级' },
  { id: 'tf_bugsource', name: '缺陷来源' },
  { id: 'tf_customer', name: '客户' },
  { id: 'tf_iteration', name: '迭代' },
  { id: 'tf_release_window', name: '发布窗口' },
  { id: 'tf_database', name: '数据库' },
  { id: 'tf_testitem', name: '测试项' },
  { id: 'tf_parentus', name: '父用户故事' },
  { id: 'tf_parentreview', name: '父评审' },
  { id: 'tf_labels', name: '标签' },
  { id: 'tf_aging', name: '老化天数' },
  { id: 'tf_repairfuncation', name: '修复功能' },
  { id: 'tf_testpoint', name: '测试点' },
  { id: 'related_issues', name: '关联问题' },
  { id: 'origin_workspace_id', name: '源工作区ID' },
]

const PRIORITY_LABEL: Record<string, string> = {
  urgent: '紧急',
  high: '高（P0）',
  medium: '中（P1）',
  low: '低（P2）',
}

const BUG_SOURCE_LABEL: Record<string, string> = {
  api_agent_trial: '接口自动化',
  custom_api_scan: '内部发现',
  release_api: '迭代回归',
  release_config: '配置检查',
  security_finding: '安全扫描',
}

function str(v: unknown): string {
  return v === null || v === undefined ? '' : String(v)
}

function rawStr(raw: Record<string, unknown> | null | undefined, key: string): string {
  return str(raw?.[key])
}

/** 优先级映射；未知值兜底「中（P1）」 */
export function priorityLabel(p?: string | null): string {
  return PRIORITY_LABEL[str(p)] ?? '中（P1）'
}

/** 缺陷来源映射；未知值原样返回 */
export function bugSourceLabel(s?: string | null): string {
  const v = str(s)
  return BUG_SOURCE_LABEL[v] ?? v
}

/** 缺陷类型：安全缺陷固定「安全漏洞」，否则按 defect_type 原样 */
export function bugTypeLabel(row: DefectExportRow): string {
  return str(row.is_security) === '1' ? '安全漏洞' : str(row.defect_type)
}

/** 两行表头：行1字段标识、行2字段名称 */
export function lingjiHeader(): string[][] {
  return [
    LINGJI_COLUMNS.map(c => c.id),
    LINGJI_COLUMNS.map(c => c.name),
  ]
}

/** 必填默认值校验：返回错误信息（null 表示通过） */
export function validateLingjiDefaults(defaults: LingjiDefaults): string | null {
  if (!defaults.tf_parentus.trim())
    return '请填写父用户故事（tf_parentus）'
  if (!defaults.origin_workspace_id.trim())
    return '请填写源工作区ID（origin_workspace_id）'
  return null
}

/** 单条缺陷 → 23 列值（顺序与 LINGJI_COLUMNS 一致） */
export function lingjiRow(row: DefectExportRow, defaults: LingjiDefaults): string[] {
  const raw = row.raw_json
  const module = str(row.module_path) || rawStr(raw, 'api_path')
  const description = str(row.latest_report_md) || str(row.description)
  return [
    str(row.defect_title),
    str(row.assignee_names),
    description,
    rawStr(raw, 'env_name'),
    str(row.remark),
    module,
    bugTypeLabel(row),
    'SIT主干测试',
    priorityLabel(row.priority),
    bugSourceLabel(row.defect_source),
    '',
    str(row.iteration_phase),
    str(row.release_window_code),
    '',
    '安全与隐私',
    defaults.tf_parentus.trim(),
    '',
    '',
    str(row.aging_days),
    str(row.modify_method),
    str(row.test_points),
    str(row.related_stories),
    defaults.origin_workspace_id.trim(),
  ]
}

/** 整表 aoa（两行表头 + 数据行），供 XLSX.utils.aoa_to_sheet */
export function lingjiSheet(rows: DefectExportRow[], defaults: LingjiDefaults): string[][] {
  return [...lingjiHeader(), ...rows.map(r => lingjiRow(r, defaults))]
}
