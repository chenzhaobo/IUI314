<script setup lang="ts">
/**
 * API 清单表格（API清单 / API概览共用）
 *
 * 概览模式（mode=overview）在清单列之后追加 4 列：用例数 / 成功数 / 执行时间 / 状态，
 * 回答「这个接口测过没有、最近一轮结果如何」；清单模式只多一个「背景需求」入口。
 *
 * 列过滤/排序：状态在本组件内维护（Arco 列过滤面板），变化后把序列化条件与服务端排序
 * emit 给页面拼入列表请求（服务端分页必须服务端筛，见 useColumnFilter 注释）。
 */
import type { TableRowSelection } from '@arco-design/web-vue'
import type { ColumnFilterState } from '@/hooks'
import { ref } from 'vue'
import ColumnFilterPanel from '@/components/common/ColumnFilterPanel.vue'
import { emptyFilter, formatTime, isFilterActive, toServerFilters } from '@/hooks'

withDefaults(defineProps<{
  rows: any[]
  loading?: boolean
  pagination: Record<string, any>
  mode?: 'inventory' | 'overview'
  tableHeight?: number
  selectedKeys?: (string | number)[]
}>(), { loading: false, mode: 'inventory', tableHeight: undefined, selectedKeys: () => [] })

const emit = defineEmits<{
  /** 事件名用 camelCase（模板里仍可写 @page-change，编译后即 onPageChange） */
  (e: 'pageChange', page: number): void
  (e: 'pageSizeChange', size: number): void
  (e: 'context', record: any): void
  (e: 'selectionChange', keys: (string | number)[]): void
  /** 列过滤条件变化（序列化后的 filters；undefined=无条件） */
  (e: 'filtersChange', filters?: string): void
  /** 表头排序变化（by 为空=默认排序） */
  (e: 'sortChange', by?: string, order?: 'asc' | 'desc'): void
}>()

const rowSelection: TableRowSelection = {
  type: 'checkbox',
  showCheckedAll: true,
}

/** 概览模式的「测试状态」列（后端字段 test_status）：pass=全部用例执行成功 / fail / none=无用例 */
const STATUS_META: Record<string, { label: string, color: string }> = {
  pass: { label: '通过', color: 'green' },
  fail: { label: '不通过', color: 'red' },
  none: { label: '未测试', color: 'gray' },
}
function statusMeta(s?: string | null) {
  return STATUS_META[s || ''] ?? { label: s || '--', color: 'gray' }
}

function textFilter() {
  return emptyFilter('text')
}
function dateFilter() {
  return emptyFilter('date')
}

const columnFilters = ref<Record<string, ColumnFilterState>>({
  number: textFilter(),
  name: textFilter(),
  api_version: textFilter(),
  http_method: textFilter(),
  call_path: textFilter(),
  dev_mode: textFilter(),
  status: textFilter(),
  biz_object: textFilter(),
  app_number: textFilter(),
  cloud_number: textFilter(),
  source_created_at: dateFilter(),
  source_updated_at: dateFilter(),
})

function filterableOf(key: string) {
  return {
    slotName: `filter-${key}`,
    filteredValue: isFilterActive(columnFilters.value[key]) ? ['1'] : [],
    filter: () => true,
    hideButton: true,
  }
}

function onFilterChanged() {
  emit('filtersChange', toServerFilters(columnFilters.value))
}

function onSorterChange(dataIndex: string, direction: string) {
  if (direction === 'ascend')
    emit('sortChange', dataIndex, 'asc')
  else if (direction === 'descend')
    emit('sortChange', dataIndex, 'desc')
  else
    emit('sortChange', undefined, undefined)
}

function resetFilters() {
  for (const key of Object.keys(columnFilters.value))
    columnFilters.value[key] = columnFilters.value[key].kind === 'date' ? dateFilter() : textFilter()
}

defineExpose({ resetFilters })

const SORTABLE = { sortDirections: ['ascend', 'descend'] as ('ascend' | 'descend')[] }
</script>

<template>
  <a-table
    :data="rows"
    :loading="loading"
    :pagination="pagination"
    :scroll="{ x: mode === 'overview' ? 2444 : 1808, y: tableHeight }"
    row-key="id"
    :row-selection="rowSelection"
    :selected-keys="selectedKeys"
    @page-change="emit('pageChange', $event)"
    @page-size-change="emit('pageSizeChange', $event)"
    @selection-change="emit('selectionChange', $event)"
    @sorter-change="onSorterChange"
  >
    <template #columns>
      <a-table-column title="编号" data-index="number" :width="180" ellipsis tooltip :sortable="SORTABLE" :filterable="filterableOf('number')">
        <template #cell="{ record }">
          <span>{{ record.number }}</span>
          <!-- 已录入背景需求：给人和 AI 复核用的业务上下文 -->
          <a-tag v-if="record.has_context" color="arcoblue" size="small" style="margin-left: 6px">
            已录入
          </a-tag>
        </template>
        <template #filter-number>
          <ColumnFilterPanel v-model="columnFilters.number" @change="onFilterChanged" />
        </template>
      </a-table-column>
      <a-table-column title="名称" data-index="name" :width="190" ellipsis tooltip :sortable="SORTABLE" :filterable="filterableOf('name')">
        <template #filter-name>
          <ColumnFilterPanel v-model="columnFilters.name" @change="onFilterChanged" />
        </template>
      </a-table-column>
      <a-table-column title="版本" data-index="api_version" :width="80" :sortable="SORTABLE" :filterable="filterableOf('api_version')">
        <template #filter-api_version>
          <ColumnFilterPanel v-model="columnFilters.api_version" @change="onFilterChanged" />
        </template>
      </a-table-column>
      <a-table-column title="方法" data-index="http_method" :width="80" :sortable="SORTABLE" :filterable="filterableOf('http_method')">
        <template #filter-http_method>
          <ColumnFilterPanel v-model="columnFilters.http_method" @change="onFilterChanged" />
        </template>
      </a-table-column>
      <a-table-column title="调用路径" data-index="call_path" :width="260" ellipsis tooltip :sortable="SORTABLE" :filterable="filterableOf('call_path')">
        <template #filter-call_path>
          <ColumnFilterPanel v-model="columnFilters.call_path" @change="onFilterChanged" />
        </template>
      </a-table-column>
      <a-table-column title="开发模式" data-index="dev_mode" :width="100" ellipsis tooltip :sortable="SORTABLE" :filterable="filterableOf('dev_mode')">
        <template #cell="{ record }">
          <a-tooltip v-if="record.dev_mode" :content="`原始值：${record.dev_mode}`" mini>
            <span>{{ record.dev_mode_label || record.dev_mode }}</span>
          </a-tooltip>
          <span v-else>--</span>
        </template>
        <template #filter-dev_mode>
          <ColumnFilterPanel v-model="columnFilters.dev_mode" @change="onFilterChanged" />
        </template>
      </a-table-column>
      <a-table-column title="状态" data-index="status" :width="76" :sortable="SORTABLE" :filterable="filterableOf('status')">
        <template #cell="{ record }">
          <a-tooltip v-if="record.status" :content="`原始值：${record.status}`" mini>
            <a-tag :color="record.status === 'C' || record.status === 'enabled' ? 'green' : record.status === 'D' || record.status === 'disabled' ? 'gray' : 'blue'">
              {{ record.status_label || record.status }}
            </a-tag>
          </a-tooltip>
          <span v-else>--</span>
        </template>
        <template #filter-status>
          <ColumnFilterPanel v-model="columnFilters.status" @change="onFilterChanged" />
        </template>
      </a-table-column>
      <a-table-column title="第三方应用授权" :width="120">
        <template #cell="{ record }">
          <a-tag :color="record.thirdapp_auth ? 'orange' : 'gray'">
            {{ record.thirdapp_auth ? '是' : '否' }}
          </a-tag>
        </template>
      </a-table-column>
      <a-table-column title="业务对象" data-index="biz_object" :width="140" ellipsis tooltip :filterable="filterableOf('biz_object')">
        <template #cell="{ record }">
          {{ record.biz_object || '--' }}
        </template>
        <template #filter-biz_object>
          <ColumnFilterPanel v-model="columnFilters.biz_object" @change="onFilterChanged" />
        </template>
      </a-table-column>
      <a-table-column title="数据源" :width="150" ellipsis tooltip>
        <template #cell="{ record }">
          {{ record.env_name || '--' }}
        </template>
      </a-table-column>
      <a-table-column title="应用" data-index="app_number" :width="160" ellipsis tooltip :sortable="SORTABLE" :filterable="filterableOf('app_number')">
        <template #cell="{ record }">
          {{ record.app_number ? `${record.app_number} ${record.app_name || ''}` : '未归属' }}
        </template>
        <template #filter-app_number>
          <ColumnFilterPanel v-model="columnFilters.app_number" @change="onFilterChanged" />
        </template>
      </a-table-column>
      <a-table-column title="云" data-index="cloud_number" :width="100" ellipsis tooltip :sortable="SORTABLE" :filterable="filterableOf('cloud_number')">
        <template #cell="{ record }">
          {{ record.cloud_name || '--' }}
        </template>
        <template #filter-cloud_number>
          <ColumnFilterPanel v-model="columnFilters.cloud_number" @change="onFilterChanged" />
        </template>
      </a-table-column>
      <a-table-column title="创建时间" data-index="source_created_at" :width="156" :sortable="SORTABLE" :filterable="filterableOf('source_created_at')">
        <template #cell="{ record }">
          {{ formatTime(record.source_created_at) }}
        </template>
        <template #filter-source_created_at>
          <ColumnFilterPanel v-model="columnFilters.source_created_at" @change="onFilterChanged" />
        </template>
      </a-table-column>
      <a-table-column title="更新时间" data-index="source_updated_at" :width="156" :sortable="SORTABLE" :filterable="filterableOf('source_updated_at')">
        <template #cell="{ record }">
          {{ formatTime(record.source_updated_at) }}
        </template>
        <template #filter-source_updated_at>
          <ColumnFilterPanel v-model="columnFilters.source_updated_at" @change="onFilterChanged" />
        </template>
      </a-table-column>
      <!-- 概览模式（API测试 → API概览）追加的列 -->
      <template v-if="mode === 'overview'">
        <a-table-column title="用例资产" :width="140">
          <template #cell="{ record }">
            <a-space>
              <span>{{ record.asset_case_count ?? 0 }}</span>
              <a-tag v-if="record.needs_revalidation" color="orangered" size="small">
                需重验
              </a-tag>
            </a-space>
          </template>
        </a-table-column>
        <a-table-column title="生成参考" :width="150">
          <template #cell="{ record }">
            <a-tooltip v-if="record.generated_by_task_id" :content="`生成任务：${record.generated_by_task_id}`" mini>
              <span>Agent 任务</span>
            </a-tooltip>
            <span v-else>--</span>
          </template>
        </a-table-column>
        <a-table-column title="资产更新时间" :width="156">
          <template #cell="{ record }">
            {{ formatTime(record.asset_updated_at) }}
          </template>
        </a-table-column>
        <a-table-column title="最近用例数" :width="100">
          <template #cell="{ record }">
            {{ record.case_count ?? 0 }}
          </template>
        </a-table-column>
        <a-table-column title="最近成功数" :width="100">
          <template #cell="{ record }">
            {{ record.pass_count ?? 0 }}
          </template>
        </a-table-column>
        <a-table-column title="最近执行时间" :width="156">
          <template #cell="{ record }">
            {{ formatTime(record.last_tested_at) }}
          </template>
        </a-table-column>
        <a-table-column title="最近状态" :width="90">
          <template #cell="{ record }">
            <!-- 注意用 test_status：status 是清单自身的发布状态（A/B/C/D） -->
            <a-tag :color="statusMeta(record.test_status).color">
              {{ statusMeta(record.test_status).label }}
            </a-tag>
          </template>
        </a-table-column>
      </template>
      <a-table-column title="操作" :width="100" fixed="right">
        <template #cell="{ record }">
          <a-link @click="emit('context', record)">
            背景需求
          </a-link>
        </template>
      </a-table-column>
    </template>
    <template #empty>
      <a-empty description="暂无数据：点右上角「同步」从测试环境拉取接口定义" />
    </template>
  </a-table>
</template>
