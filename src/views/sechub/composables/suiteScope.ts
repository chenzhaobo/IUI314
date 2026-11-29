/**
 * 回归套件 scope 的“维度 + 多值”解析/合并。
 *
 * 套件只保存 `suite_scope: { dimension, values }`；真正的 case_pool/form_ids
 * 由后端在套件触发时按环境解析。旧版 scope（发版套件等）不带 suite_scope，
 * 保持原样，直到用户显式选择维度。
 */

export type SuiteScopeDimension = 'product_domain' | 'business_area' | 'project_group' | 'cloud' | 'app' | 'form'

export const SUITE_SCOPE_DIMENSIONS: Array<{ value: SuiteScopeDimension, label: string }> = [
  { value: 'product_domain', label: '产品领域' },
  { value: 'business_area', label: '业务领域' },
  { value: 'project_group', label: '项目组' },
  { value: 'cloud', label: '云' },
  { value: 'app', label: '应用' },
  { value: 'form', label: '表单' },
]

export interface ParsedSuiteScope {
  dimension: SuiteScopeDimension | ''
  values: string[]
  /** 维度模式：除 suite_scope/case_pool/form_ids 外的高级参数；旧版 JSON：完整 scope */
  advancedText: string
  /** 非 JSON 旧版 scope，保存时原样保留 */
  legacyRaw: string
}

export interface SuiteScopeBuildInput {
  dimension: SuiteScopeDimension | ''
  values: string[]
  advancedText: string
  legacyRaw: string
}

export interface SuiteScopeBuildResult {
  value: string | null
  error: string | null
}

const DIMENSION_VALUES = new Set<string>(SUITE_SCOPE_DIMENSIONS.map(item => item.value))

function isDimension(value: unknown): value is SuiteScopeDimension {
  return typeof value === 'string' && DIMENSION_VALUES.has(value)
}

export function normalizeScopeValues(values: unknown[]): string[] {
  return [...new Set(values.map(value => String(value ?? '').trim()).filter(Boolean))]
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  }
  catch {
    // 非 JSON 旧版 scope
  }
  return null
}

function formatAdvanced(data: Record<string, unknown>): string {
  return Object.keys(data).length ? JSON.stringify(data, null, 2) : ''
}

export function parseSuiteScope(raw?: string | null): ParsedSuiteScope {
  const text = (raw ?? '').trim()
  if (!text || text === 'null') {
    return { dimension: '', values: [], advancedText: '', legacyRaw: '' }
  }
  const object = parseJsonObject(text)
  if (!object) {
    return { dimension: '', values: [], advancedText: '', legacyRaw: text }
  }
  const selection = object.suite_scope
  if (selection && typeof selection === 'object' && !Array.isArray(selection)) {
    const record = selection as Record<string, unknown>
    if (isDimension(record.dimension) && Array.isArray(record.values)) {
      const values = normalizeScopeValues(record.values)
      if (values.length) {
        const advanced = { ...object }
        delete advanced.suite_scope
        delete advanced.case_pool
        delete advanced.form_ids
        return {
          dimension: record.dimension,
          values,
          advancedText: formatAdvanced(advanced),
          legacyRaw: '',
        }
      }
    }
  }
  // 未带 suite_scope（或不是合法的 suite_scope）：视为旧版范围，完整保留
  return { dimension: '', values: [], advancedText: formatAdvanced(object), legacyRaw: '' }
}

function parseAdvanced(text: string): { data: Record<string, unknown> | null, error: string | null } {
  const raw = text.trim()
  if (!raw) {
    return { data: {}, error: null }
  }
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { data: null, error: '高级参数必须是 JSON 对象' }
    }
    return { data: parsed as Record<string, unknown>, error: null }
  }
  catch {
    return { data: null, error: '高级参数不是合法 JSON' }
  }
}

export function buildSuiteScope(input: SuiteScopeBuildInput): SuiteScopeBuildResult {
  if (input.dimension) {
    const values = normalizeScopeValues(input.values)
    if (!values.length) {
      return { value: null, error: '请至少选择一个范围值' }
    }
    const advanced = parseAdvanced(input.advancedText)
    if (!advanced.data) {
      return { value: null, error: advanced.error }
    }
    const payload = { ...advanced.data }
    delete payload.suite_scope
    delete payload.case_pool
    delete payload.form_ids
    return {
      value: JSON.stringify({ ...payload, suite_scope: { dimension: input.dimension, values } }),
      error: null,
    }
  }

  if (input.legacyRaw.trim() && !input.advancedText.trim()) {
    return { value: input.legacyRaw.trim(), error: null }
  }
  const advanced = parseAdvanced(input.advancedText)
  if (!advanced.data) {
    return { value: null, error: advanced.error }
  }
  return {
    value: Object.keys(advanced.data).length ? JSON.stringify(advanced.data) : null,
    error: null,
  }
}

/** 高级参数里是否已有某个键（用于表单范围/case_pool 的提示） */
export function advancedHasKey(text: string, key: string): boolean {
  const parsed = parseAdvanced(text)
  return Boolean(parsed.data && key in parsed.data)
}
