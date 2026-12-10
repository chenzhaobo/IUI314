<script setup lang="ts">
import { onMounted } from 'vue'
import ListPage from '@/components/common/ListPage.vue'
import { useLogSpanAnalysis } from '../composables/useLogSpanAnalysis'

defineOptions({ name: 'log-span-analysis' })

const {
  dimension, treeLoading, treeFieldKeys, selectedKeys,
  filters, dateRange, list, total, pageNum, pageSize, listLoading,
  stats, backfillLoading,
  loadTree, loadList, loadStats, handleTreeSelect, handleSearch,
  handlePageChange, handleSorterChange, handleBackfill, handleDimensionChange,
} = useLogSpanAnalysis()

function fmtMs(v: number | null | undefined): string {
  return v == null ? '—' : (v / 1000).toFixed(3)
}

onMounted(() => { loadTree(); loadList(); loadStats() })
</script>

<template>
  <ListPage aside-title="日志维度" :aside-width="300" aside-resizable>
    <template #filter>
      <a-space wrap>
        <a-range-picker v-model="dateRange" value-format="YYYY-MM-DD" style="width: 240px" allow-clear :placeholder="['开始日期', '结束日期']" />
        <a-input v-model="filters.customer_name" placeholder="客户名称" allow-clear style="width: 150px" />
        <a-input v-model="filters.product_version" placeholder="产品版本" allow-clear style="width: 130px" />
        <a-checkbox v-model="filters.truncated">仅疑似截断</a-checkbox>
        <a-button type="primary" @click="handleSearch">查询</a-button>
        <a-button :loading="backfillLoading" @click="handleBackfill">回扫历史</a-button>
      </a-space>
    </template>

    <template #aside>
      <a-radio-group v-model="dimension" type="button" size="small" style="margin-bottom: 8px" @change="handleDimensionChange">
        <a-radio value="cloud">按云</a-radio>
        <a-radio value="project_group">按项目组</a-radio>
      </a-radio-group>
      <a-spin :loading="treeLoading" style="width: 100%">
        <a-tree
          :data="treeFieldKeys"
          :selected-keys="selectedKeys"
          block-node
          @select="handleTreeSelect"
        />
      </a-spin>
    </template>

    <template #toolbar>
      <a-space v-if="stats" :size="16">
        <a-statistic title="总数" :value="stats.total" :value-style="{ fontSize: '16px' }" />
        <a-statistic title="平均差值(s)" :value-style="{ fontSize: '16px' }">
          <template #value>
            {{ stats.avg_diff_ms != null ? (stats.avg_diff_ms / 1000).toFixed(2) : '—' }}
          </template>
        </a-statistic>
        <a-statistic title="截断率" :value-style="{ fontSize: '16px' }">
          <template #value>
            {{ (stats.truncated_pct * 100).toFixed(1) }}%
          </template>
        </a-statistic>
        <a-statistic title="span>cost" :value="stats.span_gt_cost_count" :value-style="{ fontSize: '16px' }" />
        <a-statistic title="span<cost" :value="stats.span_lt_cost_count" :value-style="{ fontSize: '16px' }" />
      </a-space>
    </template>

    <template #default="{ tableHeight }">
      <a-table
        :data="list"
        :loading="listLoading"
        :scroll="{ y: tableHeight, x: 1600 }"
        :pagination="{ current: pageNum, pageSize, total, showTotal: true, showPageSize: true }"
        row-key="id"
        size="small"
        @page-change="handlePageChange"
        @sorter-change="handleSorterChange"
      >
        <template #columns>
          <a-table-column title="日期" data-index="log_date" :width="100" />
          <a-table-column title="表单" data-index="form_id" :width="140" ellipsis tooltip />
          <a-table-column title="操作" :width="120" ellipsis tooltip>
            <template #cell="{ record }">{{ record.control_name || record.event_name || '—' }}</template>
          </a-table-column>
          <a-table-column title="客户" data-index="customer_name" :width="160" ellipsis tooltip />
          <a-table-column title="版本" data-index="product_version" :width="110" ellipsis tooltip />
          <a-table-column title="cost(s)" :width="90" align="right" :sortable="{ sortDirections: ['descend', 'ascend'] }" data-index="cost_ms">
            <template #cell="{ record }">{{ fmtMs(record.cost_ms) }}</template>
          </a-table-column>
          <a-table-column title="span(s)" :width="90" align="right" :sortable="{ sortDirections: ['descend', 'ascend'] }" data-index="log_span_ms">
            <template #cell="{ record }">{{ fmtMs(record.log_span_ms) }}</template>
          </a-table-column>
          <a-table-column title="diff(s)" :width="90" align="right" :sortable="{ sortDirections: ['descend', 'ascend'] }" data-index="diff_ms">
            <template #cell="{ record }">
              <span :style="{ color: (record.diff_ms ?? 0) < 0 ? '#f53f3f' : '#00b42a' }">{{ fmtMs(record.diff_ms) }}</span>
            </template>
          </a-table-column>
          <a-table-column title="比值" :width="70" align="right">
            <template #cell="{ record }">{{ record.ratio != null ? record.ratio.toFixed(2) : '—' }}</template>
          </a-table-column>
          <a-table-column title="行数" data-index="row_count" :width="70" align="right" />
          <a-table-column title="截断" :width="60" align="center">
            <template #cell="{ record }">
              <a-tag v-if="record.suspected_truncated" color="red" size="small">是</a-tag>
            </template>
          </a-table-column>
          <a-table-column title="Trace ID" data-index="trace_id" :width="180" ellipsis tooltip />
        </template>
      </a-table>
    </template>
  </ListPage>
</template>