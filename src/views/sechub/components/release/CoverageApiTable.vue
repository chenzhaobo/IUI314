<script setup lang="ts">
/**
 * 接口覆盖列表：勾选 + 覆盖状态 + 用例事实。
 *
 * 只有「未覆盖 / 待评审」允许勾选（其余行 checkbox disabled）；
 * 勾选状态由页面持有（跨页保留），本组件只负责渲染与 emit。
 */
import type { ReleaseApi } from '@/types/sechub-release'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { formatTime, useTableAutoHeight } from '@/hooks'

import {
  apiSelectionKey,
  coverageStatusColor,
  coverageStatusLabel,
  formatTestTypes,
  isSelectable,
} from '../../composables/releaseCoverageRules'
import { toApiCases, toRunResults } from '../../composables/secNavigation'

const props = defineProps<{
  list: ReleaseApi[]
  loading: boolean
  pagination: TablePagination
  /** 已勾选键（api_path|METHOD） */
  selectedKeys: string[]
  /** 本页可勾选行是否已全选 */
  pageAllSelected: boolean
  /** 本页是否有可勾选行（决定表头全选是否可用） */
  hasPageSelectable: boolean
  /** 当前时间排序字段（与表格排序箭头同步） */
  sortBy?: string
  sortOrder?: 'asc' | 'desc' | ''
}>()

const emit = defineEmits<{
  (e: 'toggle', api: ReleaseApi): void
  (e: 'toggleAll'): void
  (e: 'pageChange', page: number): void
  (e: 'pageSizeChange', size: number): void
  (e: 'sortChange', field: string, order: 'asc' | 'desc' | ''): void
}>()

const router = useRouter()

/** 接口路径 / 有效用例数 → 用例脚本页并按该接口过滤 */
function goCases(record: ReleaseApi) {
  const target = toApiCases(record.api_path, record.http_method)
  if (target)
    void router.push(target)
}

/** 最近一次执行（不限窗口）→ 执行记录 */
function goRun(record: ReleaseApi) {
  const target = toRunResults(record.last_run_id)
  if (target)
    void router.push(target)
}

/** 覆盖状态只统计所选迭代窗口内的结果；窗口外执行过的话在这里说清楚，避免误读成「从没跑过」 */
function outOfWindowTip(record: ReleaseApi): string {
  return `所选迭代窗口内没有执行记录。窗口外最近一次执行：${formatTime(record.last_tested_at_any)}，判定 ${record.last_verdict_any || '-'}`
}

/** 窗口内与窗口外最近执行时间不同才需要额外提示 */
function hasOutOfWindow(record: ReleaseApi): boolean {
  return Boolean(record.last_tested_at_any) && record.last_tested_at_any !== record.last_tested_at
}

interface TablePagination {
  current: number
  pageSize: number
  total: number
  showTotal: boolean
  showPageSize: boolean
}

const SORTABLE = { sortDirections: ['descend', 'ascend'] as ('ascend' | 'descend')[] }

function onSorterChange(field: string, direction: string) {
  if (direction === 'ascend')
    emit('sortChange', field, 'asc')
  else if (direction === 'descend')
    emit('sortChange', field, 'desc')
  else
    emit('sortChange', field, '')
}

function rowKey(record: { api_path: string, http_method: string | null }): string {
  return apiSelectionKey(record.api_path, record.http_method)
}

/** Arco 的 row-key 只能是字段名：给每行补一个由路径 + 方法拼出的唯一键 */
const rows = computed(() => props.list.map(api => ({ ...api, row_key: rowKey(api) })))

/**
 * 表格体高度自适应视口：分页条与表头由 hook 实测扣除，
 * 翻页按钮不用滚屏就能点到。
 */
const tableWrap = ref<HTMLElement>()
const { tableHeight } = useTableAutoHeight(tableWrap)

function isChecked(record: { api_path: string, http_method: string | null }): boolean {
  return props.selectedKeys.includes(rowKey(record))
}
</script>

<template>
  <div ref="tableWrap">
    <a-table
      :data="rows"
      :loading="loading"
      :pagination="pagination"
      row-key="row_key"
      :scroll="{ minWidth: 1500, y: tableHeight }"
      size="small"
      @page-change="emit('pageChange', $event)"
      @page-size-change="emit('pageSizeChange', $event)"
      @sorter-change="onSorterChange"
    >
      <template #columns>
        <a-table-column :width="52">
          <template #title>
            <a-checkbox
              :disabled="!hasPageSelectable"
              :model-value="pageAllSelected"
              @change="emit('toggleAll')"
            />
          </template>
          <template #cell="{ record }">
            <a-checkbox
              :disabled="!isSelectable(record.coverage)"
              :model-value="isChecked(record)"
              @change="emit('toggle', record)"
            />
          </template>
        </a-table-column>
        <a-table-column title="标签" :width="100">
          <template #cell="{ record }">
            <a-space :size="4">
              <a-tag v-if="record.tags?.is_new" color="green" size="small">
                新增
              </a-tag>
              <a-tag v-if="record.tags?.is_changed" color="orange" size="small">
                变更
              </a-tag>
              <a-tag v-if="record.tags?.is_removed" color="gray" size="small">
                下线
              </a-tag>
              <span v-if="!record.tags?.is_new && !record.tags?.is_changed && !record.tags?.is_removed">-</span>
            </a-space>
          </template>
        </a-table-column>
        <a-table-column title="接口路径" :width="300" ellipsis tooltip>
          <template #cell="{ record }">
            <a-link @click.stop="goCases(record)">
              {{ record.api_path }}
            </a-link>
          </template>
        </a-table-column>
        <a-table-column title="方法" :width="80">
          <template #cell="{ record }">
            {{ record.http_method || '-' }}
          </template>
        </a-table-column>
        <a-table-column title="名称" :width="180" ellipsis tooltip>
          <template #cell="{ record }">
            {{ record.name || '-' }}
          </template>
        </a-table-column>
        <a-table-column title="应用" :width="160" ellipsis tooltip>
          <template #cell="{ record }">
            <div>{{ record.app_name || record.app_number || '-' }}</div>
            <div class="sub-text">
              {{ record.app_number || '-' }}
            </div>
          </template>
        </a-table-column>
        <a-table-column title="产品线" :width="90" ellipsis tooltip>
          <template #cell="{ record }">
            {{ record.product_line || '--' }}
          </template>
        </a-table-column>
        <a-table-column title="覆盖状态" :width="120">
          <template #cell="{ record }">
            <a-tooltip v-if="record.coverage === 'not_run' && record.last_tested_at_any" :content="outOfWindowTip(record)">
              <a-tag :color="coverageStatusColor(record.coverage)" size="small">
                {{ coverageStatusLabel(record.coverage) }}
              </a-tag>
            </a-tooltip>
            <a-tag v-else :color="coverageStatusColor(record.coverage)" size="small">
              {{ coverageStatusLabel(record.coverage) }}
            </a-tag>
          </template>
        </a-table-column>
        <a-table-column title="有效用例数" :width="110">
          <template #cell="{ record }">
            <a-link v-if="record.valid_case_cnt > 0" @click.stop="goCases(record)">
              {{ record.valid_case_cnt }}
            </a-link>
            <span v-else>0</span>
          </template>
        </a-table-column>
        <a-table-column title="测试类型" :width="140">
          <template #cell="{ record }">
            {{ formatTestTypes(record.test_types || []) }}
          </template>
        </a-table-column>
        <a-table-column title="源库创建时间" :width="150" :sortable="SORTABLE">
          <template #cell="{ record }">
            {{ formatTime(record.source_created_at) }}
          </template>
        </a-table-column>
        <a-table-column title="源库修改时间" :width="150" :sortable="SORTABLE">
          <template #cell="{ record }">
            {{ formatTime(record.source_updated_at) }}
          </template>
        </a-table-column>
        <a-table-column title="最近执行时间" :width="200" :sortable="SORTABLE">
          <template #cell="{ record }">
            <div>
              <a-link v-if="record.last_run_id" @click.stop="goRun(record)">
                {{ formatTime(record.last_tested_at) }}
              </a-link>
              <span v-else>{{ formatTime(record.last_tested_at) }}</span>
            </div>
            <div v-if="hasOutOfWindow(record)" class="sub-text">
              窗口外：{{ formatTime(record.last_tested_at_any) }} · {{ record.last_verdict_any || '-' }}
              <a-link v-if="record.last_run_id" size="small" @click.stop="goRun(record)">
                执行记录
              </a-link>
            </div>
          </template>
        </a-table-column>
      </template>
    </a-table>
  </div>
</template>

<style scoped>
.sub-text {
  color: var(--color-text-3);
  font-size: 12px;
}
</style>
