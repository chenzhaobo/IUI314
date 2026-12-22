import type { Component, PropType, Slot, Slots, VNode, VNodeChild } from 'vue'
import type { ColumnFilterState } from '@/hooks'
import type { RemoteTableChange } from '@/hooks'
import type { ColumnSorter, FilterRenderPayload, TableColumnLike, TableRow } from './tableEnhance'
import { Fragment, cloneVNode, createVNode, defineComponent, h, isVNode, ref } from 'vue'
import { Table } from '@arco-design/web-vue'
import { isFilterActive, matchFilter, toServerFilters } from '@/hooks'
import DataTableFilter from './DataTableFilter.vue'
import { createColumnSorter, encodeFilterState, isBooleanColumn, isOperationColumn, normalizeFilterState, readCellValue } from './tableEnhance'

/**
 * 平台通用表格（全局注册为 <data-table>）：在 Arco a-table 之上默认补齐
 * 「表头列过滤 + 列排序」。
 *
 * - 不改页面数据流：过滤/排序在传给 a-table 前完成，客户端分页表能对全量数据生效，
 *   服务端分页表至少也能对当前页做展示筛选（页面若已有服务端筛选/排序仍照常工作）。
 * - 同时支持 `:columns` 数组与 `<template #columns><a-table-column /></template>` 两种写法。
 * - 列已显式声明 `filterable` / `sortable` 时保留原配置；操作列、无 dataIndex 列自动跳过。
 * - 需要单列关闭增强时，用 `:disabled-filter-columns="['col']"` / `:disabled-sort-columns="['col']"`。
 */
interface SortState {
  field?: string
  direction?: 'ascend' | 'descend'
}

interface RenderContext {
  rawData: TableRow[]
  filterState: Record<string, ColumnFilterState>
  externalFilterValues: Record<string, string[]>
  sortState: SortState
  autoFilterKeys: Set<string>
  externalFilterKeys: Set<string>
  autoSortKeys: Set<string>
  sortableKeys: Set<string>
  sorterMap: Map<string, ColumnSorter | true>
  booleanFilterFields: Set<string>
  disabledFilterKeys: Set<string>
  disabledSortKeys: Set<string>
  defaultSort?: { field: string, direction: 'ascend' | 'descend' }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object'
}

function readProp(props: Record<string, unknown> | null | undefined, ...names: string[]): unknown {
  if (!props)
    return undefined
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(props, name))
      return props[name]
  }
  return undefined
}

function normalizeDataIndex(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function invokeHandler(handler: unknown, ...args: unknown[]) {
  if (typeof handler === 'function')
    handler(...args)
  else if (Array.isArray(handler)) {
    for (const item of handler) {
      if (typeof item === 'function')
        item(...args)
    }
  }
}

function enhanceSortable(dataIndex: string, existingSortable: unknown, ctx: RenderContext): Record<string, unknown> | undefined {
  ctx.sortableKeys.add(dataIndex)
  if (existingSortable === false)
    return undefined
  if (isRecord(existingSortable)) {
    const originalSorter = existingSortable.sorter
    ctx.sorterMap.set(
      dataIndex,
      typeof originalSorter === 'function'
        ? originalSorter as ColumnSorter
        : originalSorter === true
          ? true
          : createColumnSorter(dataIndex),
    )
    const defaultOrder = existingSortable.defaultSortOrder
    if (!ctx.sortState.field && !ctx.defaultSort && (defaultOrder === 'ascend' || defaultOrder === 'descend'))
      ctx.defaultSort = { field: dataIndex, direction: defaultOrder }
    const next: Record<string, unknown> = { ...existingSortable, sorter: true }
    if (ctx.sortState.field === dataIndex && ctx.sortState.direction)
      next.sortOrder = ctx.sortState.direction
    return next
  }

  // 自动排序列：sorter: true 让 Arco 跳过内部排序，由本组件按统一比较器处理
  ctx.autoSortKeys.add(dataIndex)
  ctx.sorterMap.set(dataIndex, createColumnSorter(dataIndex))
  const sortable: Record<string, unknown> = {
    sortDirections: ['descend', 'ascend'],
    sorter: true,
    sortOrder: '',
  }
  if (ctx.sortState.field === dataIndex && ctx.sortState.direction)
    sortable.sortOrder = ctx.sortState.direction
  return sortable
}

function enhanceFilterable(dataIndex: string, existingFilterable: unknown, ctx: RenderContext): unknown {
  if (existingFilterable === false)
    return undefined
  if (isRecord(existingFilterable)) {
    // 页面已通过 filteredValue 受控（如服务端列筛选）时保留其筛选语义；
    // 图标统一左排，避免窄列里与新增的排序箭头叠在一起。
    if (existingFilterable.filteredValue !== undefined) {
      if (existingFilterable.alignLeft !== undefined)
        return existingFilterable
      return { ...existingFilterable, alignLeft: true }
    }
    ctx.externalFilterKeys.add(dataIndex)
    return {
      ...existingFilterable,
      alignLeft: existingFilterable.alignLeft ?? true,
      filteredValue: ctx.externalFilterValues[dataIndex] ?? [],
    }
  }

  ctx.autoFilterKeys.add(dataIndex)
  if (isBooleanColumn(ctx.rawData, dataIndex))
    ctx.booleanFilterFields.add(dataIndex)
  const state = ctx.filterState[dataIndex]
  const active = Boolean(state && isFilterActive(state))
  return {
    filter: () => true,
    alignLeft: true,
    filteredValue: active && state ? [encodeFilterState(state)] : [],
    renderContent: (payload: FilterRenderPayload) => h(DataTableFilter, {
      dataIndex,
      rows: ctx.rawData,
      filterValue: payload.filterValue,
      setFilterValue: payload.setFilterValue,
      handleFilterConfirm: payload.handleFilterConfirm,
      handleFilterReset: payload.handleFilterReset,
    }),
  }
}

function enhanceColumnObject(column: TableColumnLike, ctx: RenderContext): TableColumnLike {
  let next: TableColumnLike = column
  if (Array.isArray(column.children))
    next = { ...next, children: column.children.map(child => enhanceColumnObject(child, ctx)) }

  const dataIndex = normalizeDataIndex(column.dataIndex)
  if (!dataIndex)
    return next
  const title = column.title
  const slotName = typeof column.slotName === 'string' ? column.slotName : undefined
  if (isOperationColumn({ dataIndex, title, slotName }))
    return next

  if (ctx.disabledSortKeys.has(dataIndex))
    next = { ...next, sortable: undefined }
  else {
    const sortable = enhanceSortable(dataIndex, column.sortable, ctx)
    if (sortable)
      next = { ...next, sortable }
  }

  if (ctx.disabledFilterKeys.has(dataIndex))
    next = { ...next, filterable: undefined }
  else {
    const filterable = enhanceFilterable(dataIndex, column.filterable, ctx)
    if (filterable !== undefined)
      next = { ...next, filterable }
  }

  return next
}

function isTableColumnVNode(node: VNode): boolean {
  const type = node.type as { name?: string, __name?: string } | string | null
  if (!type || typeof type === 'string')
    return false
  return type.name === 'TableColumn' || type.__name === 'TableColumn'
}

function transformTableColumnVNode(node: VNode, ctx: RenderContext): VNode {
  const props = (node.props ?? null) as Record<string, unknown> | null
  const dataIndex = normalizeDataIndex(readProp(props, 'data-index', 'dataIndex'))
  const extra: Record<string, unknown> = {}
  if (dataIndex && props) {
    const title = readProp(props, 'title')
    const rawSlotName = readProp(props, 'slot-name', 'slotName')
    const slotName = typeof rawSlotName === 'string' ? rawSlotName : undefined
    if (!isOperationColumn({ dataIndex, title, slotName })) {
      if (!ctx.disabledSortKeys.has(dataIndex)) {
        const existingSortable = readProp(props, 'sortable')
        const sortable = enhanceSortable(dataIndex, existingSortable, ctx)
        if (sortable)
          extra.sortable = sortable
      }
      if (!ctx.disabledFilterKeys.has(dataIndex)) {
        const existingFilterable = readProp(props, 'filterable')
        const filterable = enhanceFilterable(dataIndex, existingFilterable, ctx)
        if (filterable !== undefined)
          extra.filterable = filterable
      }
    }
  }

  // 分组表头：外层 a-table-column 的 default 插槽里是子列，必须递归增强并同步求值，
  // 否则子列在 Table 渲染时才创建，排序所需的 sorter 上下文来不及在 data 处理前就绪。
  let nextChildren = node.children
  let nestedChanged = false
  if (isRecord(node.children) && typeof node.children.default === 'function') {
    const defaultSlot = node.children.default as Slot
    const transformed = transformSlotChild(defaultSlot(), ctx)
    nextChildren = {
      ...node.children,
      default: (() => transformed) as unknown as Slot,
    }
    nestedChanged = true
  }

  if (!nestedChanged) {
    if (Object.keys(extra).length === 0)
      return node
    return cloneVNode(node, extra)
  }
  const mergedProps: Record<string, unknown> = { ...(props ?? {}), ...extra }
  if (node.key !== null && node.key !== undefined)
    mergedProps.key = node.key
  return createVNode(node.type as Component, mergedProps, nextChildren as Slots)
}
function transformSlotChild(node: VNodeChild, ctx: RenderContext): VNodeChild {
  if (Array.isArray(node))
    return node.map(child => transformSlotChild(child, ctx))
  if (!isVNode(node))
    return node
  if (node.type === Fragment) {
    const children = Array.isArray(node.children) ? node.children : []
    return createVNode(Fragment, node.props ?? null, children.map(child => transformSlotChild(child, ctx)))
  }
  if (isTableColumnVNode(node))
    return transformTableColumnVNode(node, ctx)
  return node
}

function filterRows(rows: TableRow[], active: Array<[string, ColumnFilterState]>): TableRow[] {
  if (active.length === 0)
    return rows
  const result: TableRow[] = []
  for (const row of rows) {
    const pass = active.every(([key, state]) => matchFilter(readCellValue(row, key), state))
    if (!pass)
      continue
    if (Array.isArray(row.children))
      result.push({ ...row, children: filterRows(row.children as TableRow[], active) })
    else
      result.push(row)
  }
  return result
}

function sortRows(rows: TableRow[], field: string, direction: 'ascend' | 'descend', sorter: ColumnSorter | true): TableRow[] {
  if (sorter === true)
    return rows
  const extra = { dataIndex: field, direction }
  return [...rows].sort((a, b) => {
    const result = sorter(a, b, extra)
    return Number.isFinite(result) ? result : 0
  })
}

export default defineComponent({
  name: 'DataTable',
  inheritAttrs: false,
  props: {
    /** 服务端分页模式：过滤/排序不在本地处理，改为监听 remote-change 把条件交给后端 */
    remote: {
      type: Boolean,
      default: false,
    },
    /** 不注入列筛选的 dataIndex 列表（如派生展示列/后端不支持筛选的列） */
    disabledFilterColumns: {
      type: Array as PropType<string[]>,
      default: () => [],
    },
    /** 不注入列排序的 dataIndex 列表 */
    disabledSortColumns: {
      type: Array as PropType<string[]>,
      default: () => [],
    },
  },
  emits: ['remote-change'],
  setup(props, { attrs, slots, emit }) {
    const filters = ref<Record<string, ColumnFilterState>>({})
    const externalFilters = ref<Record<string, string[]>>({})
    const sortState = ref<SortState>({})

    function updateAutoFilter(dataIndex: string, values: string[]) {
      const next = { ...filters.value }
      const state = values?.length ? normalizeFilterState(values[0]) : null
      if (state)
        next[dataIndex] = state
      else
        delete next[dataIndex]
      filters.value = next
    }

    function updateExternalFilter(dataIndex: string, values: string[]) {
      externalFilters.value = { ...externalFilters.value, [dataIndex]: values ?? [] }
    }

    return () => {
      const rawAttrs = attrs as Record<string, unknown>
      const rawData = Array.isArray(rawAttrs.data) ? rawAttrs.data as TableRow[] : []
      const ctx: RenderContext = {
        rawData,
        filterState: filters.value,
        externalFilterValues: externalFilters.value,
        sortState: sortState.value,
        autoFilterKeys: new Set(),
        externalFilterKeys: new Set(),
        autoSortKeys: new Set(),
        sortableKeys: new Set(),
        sorterMap: new Map(),
        booleanFilterFields: new Set(),
        disabledFilterKeys: new Set(props.disabledFilterColumns),
        disabledSortKeys: new Set(props.disabledSortColumns),
      }

      const forwarded: Record<string, unknown> = { ...rawAttrs }
      if (Array.isArray(rawAttrs.columns))
        forwarded.columns = (rawAttrs.columns as TableColumnLike[]).map(column => enhanceColumnObject(column, ctx))

      const nextSlots: Record<string, Slot | undefined> = {}
      for (const [name, slot] of Object.entries(slots as Slots)) {
        if (!slot)
          continue
        if (name === 'columns' || name === 'default') {
          // 列 VNode 必须先在此处求值并完成增强：sorterMap / autoKey 等上下文
          // 要在下面处理 data 之前就绪（表列插槽本身不接收参数）。
          const rendered = transformSlotChild(slot(), ctx)
          nextSlots[name] = (() => rendered) as unknown as Slot
        }
        else {
          nextSlots[name] = slot
        }
      }

      const activeFilters = props.remote ? [] : Object.entries(ctx.filterState).filter(([, state]) => isFilterActive(state))
      const filteredData = filterRows(rawData, activeFilters)
      const effectiveSort = !props.remote && ctx.sortState.field && ctx.sortState.direction
        ? { field: ctx.sortState.field, direction: ctx.sortState.direction }
        : (!props.remote ? ctx.defaultSort : undefined)
      const sorter = effectiveSort ? ctx.sorterMap.get(effectiveSort.field) : undefined
      const displayData = effectiveSort && sorter
        ? sortRows(filteredData, effectiveSort.field, effectiveSort.direction, sorter)
        : filteredData
      forwarded.data = displayData

      const emitRemote = () => {
        if (!props.remote)
          return
        const payload: RemoteTableChange = {
          filters: { ...filters.value },
          filtersJson: toServerFilters(filters.value, { booleanFields: ctx.booleanFilterFields }),
          sortBy: sortState.value.field ?? '',
          sortOrder: sortState.value.direction === 'ascend' ? 'asc' : sortState.value.direction === 'descend' ? 'desc' : '',
        }
        emit('remote-change', payload)
      }

      const userFilterChange = rawAttrs.onFilterChange
      forwarded.onFilterChange = (dataIndex: string, values: string[]) => {
        if (ctx.autoFilterKeys.has(dataIndex)) {
          updateAutoFilter(dataIndex, values)
          emitRemote()
        }
        else if (ctx.externalFilterKeys.has(dataIndex)) {
          updateExternalFilter(dataIndex, values)
        }
        invokeHandler(userFilterChange, dataIndex, values)
      }

      const userSorterChange = rawAttrs.onSorterChange
      forwarded.onSorterChange = (dataIndex: string, direction: string) => {
        if (ctx.sortableKeys.has(dataIndex)) {
          if (direction === 'ascend' || direction === 'descend')
            sortState.value = { field: dataIndex, direction }
          else
            sortState.value = {}
          emitRemote()
        }
        invokeHandler(userSorterChange, dataIndex, direction)
      }

      // slots 里除 columns/default 外全部原样透传；columns/default 中的 a-table-column 逐个增强
      return h(Table as Component, forwarded, nextSlots)
    }
  },
})
