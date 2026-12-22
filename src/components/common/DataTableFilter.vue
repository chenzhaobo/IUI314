<script setup lang="ts">
import type { ColumnFilterState } from '@/hooks'
import type { TableRow } from './tableEnhance'
import { ref, watch } from 'vue'
import { emptyFilter, isFilterActive } from '@/hooks'
import ColumnFilterPanel from './ColumnFilterPanel.vue'
import { encodeFilterState, inferFilterKind, normalizeFilterState } from './tableEnhance'

/**
 * DataTable 自动列过滤弹层内容。
 *
 * 列的筛选状态以 JSON 存在 Arco 的 filteredValue 中（是数组，满足 Arco 接口）；
 * 真正的行过滤由 DataTable 在构造表格 data 前完成，不受分页与列重算影响。
 */
const props = defineProps<{
  dataIndex: string
  rows: TableRow[]
  filterValue: string[]
  setFilterValue: (value: string[]) => void
  handleFilterConfirm: (event?: Event) => void
  handleFilterReset: (event?: Event) => void
}>()

const kind = inferFilterKind(props.rows, props.dataIndex)
const state = ref<ColumnFilterState>(normalizeFilterState(props.filterValue?.[0]) ?? emptyFilter(kind))

watch(() => props.filterValue, (values) => {
  const parsed = normalizeFilterState(values?.[0])
  state.value = parsed ?? emptyFilter(kind)
})

function handleUpdate(value: ColumnFilterState) {
  state.value = value
}

function handleApply() {
  if (isFilterActive(state.value))
    props.setFilterValue([encodeFilterState(state.value)])
  else
    props.setFilterValue([])
  props.handleFilterConfirm()
}

function handleReset() {
  state.value = emptyFilter(kind)
  props.setFilterValue([])
  props.handleFilterReset()
}
</script>

<template>
  <ColumnFilterPanel
    :model-value="state"
    @update:model-value="handleUpdate"
    @apply="handleApply"
    @reset="handleReset"
  />
</template>
