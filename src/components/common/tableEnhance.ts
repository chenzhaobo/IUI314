import type { ColumnFilterKind, ColumnFilterState } from '@/hooks'

/** 表格行：Arco Table 默认按字段名取值，这里只做只读访问 */
export type TableRow = Record<string, unknown>

/** Arco 列配置的最小形态（兼容 :columns 数组与 <a-table-column> 编译后的 props） */
export interface TableColumnLike {
  dataIndex?: string
  title?: unknown
  slotName?: string
  sortable?: unknown
  filterable?: unknown
  children?: TableColumnLike[]
  [key: string]: unknown
}

export interface FilterRenderPayload {
  filterValue: string[]
  setFilterValue: (value: string[]) => void
  handleFilterConfirm: (event?: Event) => void
  handleFilterReset: (event?: Event) => void
}

export interface SortExtra {
  dataIndex: string
  direction: 'ascend' | 'descend'
}

export type ColumnSorter = (a: TableRow, b: TableRow, extra: SortExtra) => number


/** 读取单元格值：支持 `a.b` 形式的嵌套路径，与 Arco Table 的 dataIndex 语义保持一致 */
export function readCellValue(row: unknown, dataIndex: string): unknown {
  if (!row || typeof row !== 'object' || !dataIndex)
    return undefined
  if (!dataIndex.includes('.'))
    return (row as Record<string, unknown>)[dataIndex]
  let current: unknown = row
  for (const part of dataIndex.split('.')) {
    if (!current || typeof current !== 'object')
      return undefined
    current = (current as Record<string, unknown>)[part]
  }
  return current
}

function isEmptyValue(value: unknown): boolean {
  return value === null || value === undefined || value === ''
}

/**
 * 自动过滤面板使用的字段类型推断：
 * 数字列给数值比较，ISO 日期列给日期区间，其余给文本运算符。
 */
export function inferFilterKind(rows: TableRow[], dataIndex: string): ColumnFilterKind {
  for (const row of rows) {
    const value = readCellValue(row, dataIndex)
    if (isEmptyValue(value))
      continue
    if (typeof value === 'number')
      return 'number'
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:[ T]|$)/.test(value.trim()))
      return 'date'
    return 'text'
  }
  return 'text'
}

/** 判断该列原始值是否为布尔列（用于服务端过滤值转换 是/否 -> true/false） */
export function isBooleanColumn(rows: TableRow[], dataIndex: string): boolean {
  for (const row of rows) {
    const value = readCellValue(row, dataIndex)
    if (isEmptyValue(value))
      continue
    return typeof value === 'boolean'
  }
  return false
}

/** 操作/勾选等纯展示列不注入筛选与排序 */
export function isOperationColumn(column: Pick<TableColumnLike, 'dataIndex' | 'title' | 'slotName'>): boolean {
  const dataIndex = (column.dataIndex ?? '').trim()
  if (!dataIndex)
    return true
  if (/^(operations?|actions?|ops|selection|checkbox|expand)$/i.test(dataIndex))
    return true
  if (column.slotName && /^(operations?|actions?|ops)$/i.test(column.slotName))
    return true
  if (typeof column.title === 'string' && /^操作/.test(column.title.trim()))
    return true
  return false
}

function bothNumericStrings(a: string, b: string): [number, number] | null {
  const numeric = /^\s*-?\d+(?:\.\d+)?\s*$/
  if (!numeric.test(a) || !numeric.test(b))
    return null
  const na = Number(a)
  const nb = Number(b)
  return Number.isFinite(na) && Number.isFinite(nb) ? [na, nb] : null
}

/** 单元格基础比较：数字按数值，其余按中文自然序（字符串含数字时 2 排在 10 前） */
export function compareCellValues(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number')
    return a - b
  if (typeof a === 'boolean' && typeof b === 'boolean')
    return Number(a) - Number(b)
  const sa = String(a)
  const sb = String(b)
  const numbers = bothNumericStrings(sa, sb)
  if (numbers)
    return numbers[0] - numbers[1]
  return sa.localeCompare(sb, 'zh-CN', { numeric: true, sensitivity: 'base' })
}

/** 自动排序的默认比较器：空值始终排在最后，方向由 extra.direction 决定 */
export function createColumnSorter(dataIndex: string): ColumnSorter {
  return (a, b, extra) => {
    const va = readCellValue(a, dataIndex)
    const vb = readCellValue(b, dataIndex)
    const aEmpty = isEmptyValue(va)
    const bEmpty = isEmptyValue(vb)
    if (aEmpty || bEmpty) {
      if (aEmpty && bEmpty)
        return 0
      return aEmpty ? 1 : -1
    }
    const base = compareCellValues(va, vb)
    return extra.direction === 'descend' ? -base : base
  }
}

export function encodeFilterState(state: ColumnFilterState): string {
  return JSON.stringify(state)
}

export function parseFilterState(raw?: string): ColumnFilterState | null {
  if (!raw)
    return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object')
      return null
    const object = parsed as Record<string, unknown>
    if (object.kind !== 'text' && object.kind !== 'number' && object.kind !== 'date')
      return null
    return parsed as ColumnFilterState
  }
  catch {
    return null
  }
}

export function normalizeFilterState(raw?: string): ColumnFilterState | null {
  const state = parseFilterState(raw)
  if (!state)
    return null
  if (state.range && !Array.isArray(state.range))
    return null
  return state
}
