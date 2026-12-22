<script setup lang="ts">
import { computed, onMounted } from 'vue'
import ListPage from '@/components/common/ListPage.vue'
import { useLogSpanAnalysis } from '../composables/useLogSpanAnalysis'

defineOptions({ name: 'log-span-analysis' })

const {
  dimension, treeLoading, treeFieldKeys, selectedKeys,
  filters, dateRange, list, total, pageNum, pageSize, listLoading, sortBy,
  stats, backfillLoading,
  formOptions, formLoading, loadFormOptions, searchFormOptions,
  productDomain, businessArea, projectGroupCode, customer, productVersion, cosmicVersion,
  productDomainOptions, businessAreaOptions, projectGroupOptions,
  customerOptions, productVersionOptions, cosmicVersionOptions, customerLoading, versionLoading,
  onProductDomainFilterChange, onBusinessAreaFilterChange, onCustomerFilterChange, onVersionFilterChange,
  searchCustomerOptions, searchProductVersionOptions, searchCosmicVersionOptions,
  loadTree, loadList, loadStats, handleTreeSelect, handleSearch,
  handlePageChange, handleRemoteChange, handleBackfill, handleDimensionChange,
} = useLogSpanAnalysis()

const statStyle = { fontSize: '16px' }

const avgDiffSeconds = computed(() => (stats.value?.avg_diff_ms != null ? stats.value.avg_diff_ms / 1000 : undefined))
const truncatedPercent = computed(() => (stats.value && stats.value.total > 0 ? stats.value.truncated_pct * 100 : undefined))

function fmtMs(v: number | null | undefined): string {
  return v == null ? '—' : (v / 1000).toFixed(3)
}

onMounted(() => { loadFormOptions(); loadTree(); loadList(); loadStats() })
</script>

<template>
  <ListPage aside-title="日志维度" :aside-width="300" aside-resizable>
    <template #filter>
      <a-space wrap>
        <a-range-picker v-model="dateRange" value-format="YYYY-MM-DD" style="width: 240px" allow-clear :placeholder="['开始日期', '结束日期']" />
        <a-select v-model="productDomain" placeholder="产品领域" allow-clear allow-search style="width: 130px" @change="onProductDomainFilterChange">
          <a-option v-for="o in productDomainOptions" :key="o.code" :value="o.code">{{ o.name }}</a-option>
        </a-select>
        <a-select v-model="businessArea" placeholder="业务领域" allow-clear allow-search style="width: 130px" @change="onBusinessAreaFilterChange">
          <a-option v-for="o in businessAreaOptions" :key="o.code" :value="o.code">{{ o.name }}</a-option>
        </a-select>
        <a-select v-model="projectGroupCode" placeholder="项目组" allow-clear allow-search style="width: 150px" @change="handleSearch">
          <a-option v-for="o in projectGroupOptions" :key="o.code" :value="o.code">{{ o.name }}</a-option>
        </a-select>
        <a-select
          v-model="customer"
          placeholder="客户"
          multiple
          :max-tag-count="1"
          allow-clear
          allow-search
          :loading="customerLoading"
          style="width: 180px"
          @search="searchCustomerOptions"
          @change="onCustomerFilterChange"
        >
          <a-option v-for="o in customerOptions" :key="o.code" :value="o.code">{{ o.name }}</a-option>
        </a-select>
        <a-select
          v-model="productVersion"
          placeholder="产品版本"
          multiple
          :max-tag-count="1"
          allow-clear
          allow-search
          :loading="versionLoading"
          style="width: 170px"
          @search="searchProductVersionOptions"
          @change="onVersionFilterChange"
        >
          <a-option v-for="o in productVersionOptions" :key="o.code" :value="o.code">{{ o.name }}</a-option>
        </a-select>
        <a-select
          v-model="cosmicVersion"
          placeholder="苍穹版本"
          multiple
          :max-tag-count="1"
          allow-clear
          allow-search
          :loading="versionLoading"
          style="width: 170px"
          @search="searchCosmicVersionOptions"
          @change="onVersionFilterChange"
        >
          <a-option v-for="o in cosmicVersionOptions" :key="o.code" :value="o.code">{{ o.name }}</a-option>
        </a-select>
        <a-select
          v-model="filters.form_id"
          placeholder="表单"
          allow-clear
          allow-search
          :loading="formLoading"
          style="width: 220px"
          @search="searchFormOptions"
          @change="handleSearch"
        >
          <a-option v-for="o in formOptions" :key="o.code" :value="o.code">
            {{ o.name === o.code ? o.code : `${o.name} (${o.code})` }}
          </a-option>
        </a-select>
        <a-input v-model="filters.control_name" placeholder="操作名称" allow-clear style="width: 130px" />
        <a-input-number v-model="filters.min_diff_s" placeholder="diff 最小(s)" hide-button style="width: 120px" />
        <a-input-number v-model="filters.max_diff_s" placeholder="diff 最大(s)" hide-button style="width: 120px" />
        <a-select v-model="filters.truncated" placeholder="截断状态" allow-clear style="width: 130px" @change="handleSearch">
          <a-option value="true">疑似截断</a-option>
          <a-option value="false">非疑似截断</a-option>
        </a-select>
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
      <a-space v-if="stats" :size="18" wrap>
        <a-statistic :value="stats.total" :value-style="statStyle">
          <template #title>
            <a-tooltip content="当前筛选条件与左树选择范围内纳入统计的慢日志条数（每行 = 一个 trace 的一次 Ops 日志导出）">
              <span>总数</span>
            </a-tooltip>
          </template>
        </a-statistic>
        <a-statistic :value="avgDiffSeconds" :precision="2" placeholder="—" :value-style="statStyle">
          <template #title>
            <a-tooltip content="差值 = 日志首尾时间跨度 − 请求耗时(cost)。平均差值为负：日志覆盖不足（采集起点晚或导出截断）；为正：日志包含请求前后的上下文">
              <span>平均差值(s)</span>
            </a-tooltip>
          </template>
          <template #suffix>s</template>
        </a-statistic>
        <a-statistic :value="truncatedPercent" :precision="1" placeholder="—" :value-style="statStyle">
          <template #title>
            <a-tooltip content="疑似截断占比：日志行数达到 Ops 导出上限 10000 行，或日志跨度小于请求耗时的一半">
              <span>截断率</span>
            </a-tooltip>
          </template>
          <template #suffix>%</template>
        </a-statistic>
        <a-statistic :value="stats.span_gt_cost_count" :value-style="statStyle">
          <template #title>
            <a-tooltip content="日志时间跨度大于请求耗时的条数（diff > 0，日志含请求前后上下文）">
              <span>span&gt;cost</span>
            </a-tooltip>
          </template>
        </a-statistic>
        <a-statistic :value="stats.span_lt_cost_count" :value-style="statStyle">
          <template #title>
            <a-tooltip content="日志时间跨度小于请求耗时的条数（diff < 0，日志覆盖不足或导出截断）">
              <span>span&lt;cost</span>
            </a-tooltip>
          </template>
        </a-statistic>
      </a-space>
    </template>

    <template #default="{ tableHeight }">
      <data-table
        :data="list"
        :loading="listLoading"
        :scroll="{ y: tableHeight, x: 2000 }"
        :pagination="{ current: pageNum, pageSize, total, showTotal: true, showPageSize: true }"
        row-key="id"
        size="small"
        @page-change="handlePageChange"
        @remote-change="handleRemoteChange"
        :disabled-filter-columns="['ratio']"
        :disabled-sort-columns="['ratio']"
        remote
      >
        <template #columns>
          <a-table-column title="日期" data-index="log_date" :width="100" />
          <a-table-column title="表单" data-index="form_id" :width="140" ellipsis tooltip />
          <a-table-column title="操作" :width="120" ellipsis tooltip>
            <template #cell="{ record }">{{ record.control_name || record.event_name || '—' }}</template>
          </a-table-column>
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
          <a-table-column data-index="ratio" title="比值" :width="70" align="right">
            <template #cell="{ record }">{{ record.ratio != null ? record.ratio.toFixed(2) : '—' }}</template>
          </a-table-column>
          <a-table-column title="行数" data-index="row_count" :width="70" align="right" />
          <a-table-column data-index="suspected_truncated" title="截断" :width="60" align="center">
            <template #cell="{ record }">
              <a-tag v-if="record.suspected_truncated" color="red" size="small">是</a-tag>
            </template>
          </a-table-column>
          <a-table-column title="客户" data-index="customer_name" :width="160" ellipsis tooltip />
          <a-table-column data-index="cloud_name" title="云" :width="120" ellipsis tooltip>
            <template #cell="{ record }">{{ record.cloud_name || '—' }}</template>
          </a-table-column>
          <a-table-column data-index="app_name" title="应用" :width="140" ellipsis tooltip>
            <template #cell="{ record }">{{ record.app_name || record.app_number || '—' }}</template>
          </a-table-column>
          <a-table-column data-index="project_group_name" title="项目组" :width="130" ellipsis tooltip>
            <template #cell="{ record }">{{ record.project_group_name || '—' }}</template>
          </a-table-column>
          <a-table-column title="版本" data-index="product_version" :width="110" ellipsis tooltip />
          <a-table-column title="Trace ID" data-index="trace_id" :width="180" ellipsis tooltip />
        </template>
      </data-table>
    </template>
  </ListPage>
</template>
