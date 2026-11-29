/**
 * 扫描任务 scope 解析/合并。
 *
 * 后端把 scope 当自由 TEXT JSON；表单类只消费 form_ids，其余是并发/上限等高级参数。
 * 旧数据可能直接是逗号分隔的表单清单（执行器同样按逗号回退），这里一并兼容。
 */

export interface ParsedTaskScope {
  formIds: string[]
  rest: Record<string, unknown>
}

function uniqueIds(values: unknown[]): string[] {
  return [...new Set(values.map(value => String(value ?? '').trim()).filter(Boolean))]
}

function splitLegacy(raw: string): string[] {
  return uniqueIds(raw.split(/[,\n;]+/))
}

export function parseTaskScope(raw?: string | null): ParsedTaskScope {
  const text = (raw ?? '').trim()
  if (!text || text === 'null') {
    return { formIds: [], rest: {} }
  }
  try {
    const parsed = JSON.parse(text)
    if (Array.isArray(parsed)) {
      return { formIds: uniqueIds(parsed), rest: {} }
    }
    if (parsed && typeof parsed === 'object') {
      const rest = { ...(parsed as Record<string, unknown>) }
      const formIds = Array.isArray(rest.form_ids)
        ? uniqueIds(rest.form_ids)
        : typeof rest.form_ids === 'string'
          ? splitLegacy(rest.form_ids)
          : []
      delete rest.form_ids
      return { formIds, rest }
    }
  }
  catch {
    // 非 JSON 旧格式：与执行器 parse_scope_forms 一样按逗号拆分
  }
  return { formIds: splitLegacy(text), rest: {} }
}

/** 高级参数编辑区：只展示除 form_ids 外的键 */
export function stringifyScopeRest(rest: Record<string, unknown>): string {
  return Object.keys(rest).length ? JSON.stringify(rest, null, 2) : ''
}

/** 高级参数必须是 JSON 对象；空串视为无参数。form_ids 由选择器维护，这里剔除。 */
export function parseScopeRest(raw: string): Record<string, unknown> {
  const text = raw.trim()
  if (!text) {
    return {}
  }
  const parsed = JSON.parse(text)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('高级参数必须是 JSON 对象')
  }
  const rest = { ...(parsed as Record<string, unknown>) }
  delete rest.form_ids
  return rest
}

export function mergeTaskScope(formIds: string[], rest: Record<string, unknown>): string | null {
  const merged: Record<string, unknown> = { ...rest }
  delete merged.form_ids
  const ids = uniqueIds(formIds)
  if (ids.length) {
    merged.form_ids = ids
  }
  return Object.keys(merged).length ? JSON.stringify(merged) : null
}
