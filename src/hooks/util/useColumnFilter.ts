/**
 * 表格列过滤器（前端过滤，配合 Arco 的 column.filterable）。
 *
 * 为什么自己做而不用 Arco 自带的 filters：
 * 自带的是「枚举多选」——先给一组固定候选值，用户勾选。但这两个表格里要过滤的是
 * 文件路径、匹配文本、AI 理由这类**自由文本**，候选值是无穷的，枚举不适用。
 * 用户要的是「包含某个关键字」「不等于某个值」这种运算符语义。
 *
 * 三类字段各给一组运算符：
 *   文本  等于 / 不等于 / 包含 / 不包含
 *   数字  大于 / 小于（含等于的边界由用户自己用相邻值表达，避免面板过于复杂）
 *   时间  从…到…（区间，两端都可留空表示不限）
 *
 * 过滤在前端做：这两个表格的数据量都是一页几十条（结果详情分页、扫描运行是聚合行），
 * 走后端要给每个字段加查询参数，改动面大且收益有限。
 */

export type ColumnFilterKind = 'text' | 'number' | 'date'

/** 空值判定：null / 空串 都算「为空」（与后端 dyn_filter 的 IsNull/NotNull 同口径） */
export type NullOp = 'isNull' | 'notNull'

export type TextOp = 'eq' | 'ne' | 'contains' | 'notContains' | NullOp
export type NumberOp = 'gt' | 'lt' | NullOp
/** 时间列：区间 / 为空 / 不为空 */
export type DateOp = 'range' | NullOp

export interface ColumnFilterState {
  kind: ColumnFilterKind
  /** 文本/数字/时间运算符；时间为 range / isNull / notNull */
  op?: TextOp | NumberOp | DateOp
  /** 文本与数字的比较值（空值运算符不需要） */
  value?: string
  /** 时间区间 [从, 到]，元素可为空串表示该端不限（仅 op=range 时使用） */
  range?: [string, string]
}

/** `<data-table remote>` 在筛选/排序变化时抛出的服务端查询载荷 */
export interface RemoteTableChange {
  filters: Record<string, ColumnFilterState>
  filtersJson?: string
  sortBy: string
  sortOrder: 'asc' | 'desc' | ''
}

export const TEXT_OPS: Array<{ value: TextOp, label: string }> = [
  { value: 'contains', label: '包含' },
  { value: 'notContains', label: '不包含' },
  { value: 'eq', label: '等于' },
  { value: 'ne', label: '不等于' },
  { value: 'isNull', label: '为空' },
  { value: 'notNull', label: '不为空' },
]

export const NUMBER_OPS: Array<{ value: NumberOp, label: string }> = [
  { value: 'gt', label: '大于' },
  { value: 'lt', label: '小于' },
  { value: 'isNull', label: '为空' },
  { value: 'notNull', label: '不为空' },
]

export const DATE_OPS: Array<{ value: DateOp, label: string }> = [
  { value: 'range', label: '区间' },
  { value: 'isNull', label: '为空' },
  { value: 'notNull', label: '不为空' },
]

/** 是否为空值判定（不需要输入值） */
export function isNullOp(op: ColumnFilterState['op'] | undefined): boolean {
  return op === 'isNull' || op === 'notNull'
}

/** 该过滤条件是否真的会生效（空条件不参与过滤，避免把全部数据滤掉） */
export function isFilterActive(f: ColumnFilterState | undefined): boolean {
  if (!f)
    return false
  // 空值判定没有输入值，但它是有效条件
  if (isNullOp(f.op))
    return true
  if (f.kind === 'date')
    return Boolean(f.range?.[0] || f.range?.[1])
  return Boolean(f.value && f.value.trim())
}

/**
 * 判断一行的某个字段是否通过过滤。
 *
 * 空值处理：字段为 null/undefined/'' 时，除「不等于」「不包含」外一律不通过 ——
 * 否则「包含 abc」会把一堆空值行也留下，反直觉。
 */
export function matchFilter(raw: unknown, f: ColumnFilterState): boolean {
  if (!isFilterActive(f))
    return true

  const text = raw == null ? '' : String(raw)

  // 空值判定优先：null / 空串 都算「为空」（与后端 is_null/eq('') 同口径）
  if (f.op === 'isNull')
    return text === ''
  if (f.op === 'notNull')
    return text !== ''

  if (f.kind === 'date') {
    const [from, to] = f.range ?? ['', '']
    if (!text)
      return false
    // 直接比字符串：这两个表格的时间都是 'YYYY-MM-DD HH:MM:SS' 或 ISO，
    // 同格式下字典序等价于时间序，不用引入 dayjs 解析。
    // 取前 10 位与日期选择器的 'YYYY-MM-DD' 对齐，避免同一天因带时分秒被判超出上界。
    const day = text.slice(0, 10)
    if (from && day < from)
      return false
    if (to && day > to)
      return false
    return true
  }

  if (f.kind === 'number') {
    const n = Number(text)
    const target = Number(f.value)
    if (!Number.isFinite(n) || !Number.isFinite(target))
      return false
    return f.op === 'lt' ? n < target : n > target
  }

  const needle = (f.value ?? '').trim()
  const nee = needle.toLowerCase()
  // 布尔列展示为 是/否，兼容用户输入 是/否、true/false、1/0
  const candidates = typeof raw === 'boolean'
    ? [text, raw ? '是' : '否', raw ? '1' : '0']
    : [text]
  const contains = candidates.some(item => item.toLowerCase().includes(nee))
  const equals = candidates.some(item => item === needle)
  switch (f.op) {
    case 'eq': return equals
    case 'ne': return !equals
    case 'notContains': return !contains
    default: return contains
  }
}

/** 把多个列的过滤条件应用到一批行上 */
export function applyColumnFilters<T extends Record<string, any>>(
  rows: T[],
  filters: Record<string, ColumnFilterState>,
): T[] {
  const active = Object.entries(filters).filter(([, f]) => isFilterActive(f))
  if (active.length === 0)
    return rows
  return rows.filter(row => active.every(([key, f]) => matchFilter(row[key], f)))
}

/** 新建一个空过滤条件 */
export function emptyFilter(kind: ColumnFilterKind): ColumnFilterState {
  if (kind === 'date')
    return { kind, op: 'range', range: ['', ''] }
  return { kind, op: kind === 'number' ? 'gt' : 'contains', value: '' }
}

/** 后端 `db::common::dyn_filter::FieldFilter` 的线上形态 */
interface ServerFieldFilter {
  field: string
  op: string
  value?: string
}

/**
 * 把列过滤条件序列化成后端 `filters` 参数（JSON 数组字符串）。
 *
 * ## 什么时候该用它，什么时候用 `applyColumnFilters`
 * - **服务端分页**的页面（把 `page_num` 传后端）→ **必须**用这个，把条件交给后端。
 *   在这种页面上用 `applyColumnFilters` 只会筛当前页 —— 用户搜一个明明存在的记录
 *   却搜不到（它在第 3 页），比没有筛选更糟。
 * - **一次拉全量**的页面 → 用 `applyColumnFilters` 前端筛即可，不必给后端加参数。
 *
 * ## 时间区间的表达
 * 后端没有单独的 between 运算符，拆成 `gte` + `lte` 两条（多条之间是 AND）。
 * 上界补 ` 23:59:59`：用户选的是日期，而列多为 timestamptz，
 * 不补的话 `<= '2026-09-04'` 会把当天 00:00 之后的记录全排除掉。
 *
 * 返回 `undefined` 表示没有任何生效条件 —— 调用方据此**不要**带上该参数，
 * 免得后端收到 `filters=[]` 还去解析一遍。
 */
export function toServerFilters(
  filters: Record<string, ColumnFilterState>,
  options?: { booleanFields?: Iterable<string> },
): string | undefined {
  const booleanFields = new Set(options?.booleanFields ?? [])
  const out: ServerFieldFilter[] = []
  for (const [field, f] of Object.entries(filters)) {
    if (!isFilterActive(f))
      continue
    // 空值判定：不带 value，后端按 IsNull / NotNull 处理
    if (isNullOp(f.op)) {
      out.push({ field, op: f.op === 'isNull' ? 'isNull' : 'notNull' })
      continue
    }
    if (f.kind === 'date') {
      const [from, to] = f.range ?? ['', '']
      if (from)
        out.push({ field, op: 'gte', value: from })
      if (to)
        out.push({ field, op: 'lte', value: `${to} 23:59:59` })
      continue
    }
    const rawValue = (f.value ?? '').trim()
    if (booleanFields.has(field)) {
      const lower = rawValue.toLowerCase()
      const normalized = ['是', 'true', '1', 'yes', 'on'].includes(lower)
        ? 'true'
        : ['否', 'false', '0', 'no', 'off'].includes(lower)
          ? 'false'
          : rawValue
      const op = f.op === 'ne' || f.op === 'notContains' ? 'ne' : 'eq'
      out.push({ field, op, value: normalized })
      continue
    }
    // 文本与数字的运算符名与后端 FilterOp 的 camelCase 完全一致，直接透传
    out.push({ field, op: f.op ?? 'contains', value: rawValue })
  }
  return out.length > 0 ? JSON.stringify(out) : undefined
}

/**
 * 把 remote-change 载荷整理成列表查询参数片段：
 * 默认合并 DataTable 自动筛选与其他既有筛选（extraFilters），并把页码重置到第 1 页。
 */
export function remoteTableQueryPatch(change: RemoteTableChange, extraFilters?: string | undefined) {
  return {
    filters: mergeServerFilters(extraFilters, change.filtersJson),
    sort_by: change.sortBy || undefined,
    sort_order: change.sortBy ? (change.sortOrder || 'desc') : undefined,
    page_num: 1,
  }
}

/** 合并多段后端 filters JSON 数组（保留各自条件，AND 关系）。 */
export function mergeServerFilters(...raws: Array<string | undefined | null>): string | undefined {
  const merged: ServerFieldFilter[] = []
  for (const raw of raws) {
    if (!raw || !raw.trim())
      continue
    try {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object' && typeof (item as ServerFieldFilter).field === 'string')
            merged.push(item as ServerFieldFilter)
        }
      }
    }
    catch {
      // 忽略非法片段，避免一个坏条件让整张表筛选失效
    }
  }
  return merged.length > 0 ? JSON.stringify(merged) : undefined
}
