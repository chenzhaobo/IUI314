<script setup lang="ts">
import type { LingeeListResult, LingeeSubmissionRow, LingeeSubmitResult } from '@/api/lingeeApis'
import type { RemoteTableChange } from '@/hooks'
import { Message } from '@arco-design/web-vue'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ApiLingee } from '@/api/lingeeApis'
import { formatTime, mergeServerFilters, postAction, remoteTableQueryPatch, useGet, useTableAutoHeight } from '@/hooks'
import ApiAgentRunDetailModal from '@/views/sechub/components/ApiAgentRunDetailModal.vue'
import SubmissionDetailModal from './components/SubmissionDetailModal.vue'

// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'lingee-submissions' })

const router = useRouter()
const tableWrap = ref<HTMLElement>()
const { tableHeight } = useTableAutoHeight(tableWrap)

const keyword = ref('')
const statusFilter = ref('')
const pageNum = ref(1)
const pageSize = ref(20)
const tableQuery = ref<{ filters?: string, sort_by?: string, sort_order?: string }>({})
/** 来自请求 JSON/来源缺陷的派生列不参与后端列筛选/排序 */
const derivedColumns = ['title', 'assignee_name', 'creator_name', 'iteration_name']

const statusFilters = computed(() => {
  if (!statusFilter.value)
    return undefined
  return JSON.stringify([{ field: 'status', op: 'eq', value: statusFilter.value }])
})

const queryParams = computed(() => ({
  keyword: keyword.value.trim() || undefined,
  filters: mergeServerFilters(tableQuery.value.filters, statusFilters.value),
  sort_by: tableQuery.value.sort_by,
  sort_order: tableQuery.value.sort_order,
  page_num: pageNum.value,
  page_size: pageSize.value,
}))

const { isFetching: loading, data: rawData, execute: fetchList } = useGet<LingeeListResult<LingeeSubmissionRow>>(
  ApiLingee.submissionList,
  queryParams,
  { immediate: true },
)

const rows = computed<LingeeSubmissionRow[]>(() => {
  const list = rawData.value?.list
  return Array.isArray(list) ? list : []
})
const total = computed(() => Number(rawData.value?.total || 0))
const pagination = computed(() => ({
  current: pageNum.value,
  pageSize: pageSize.value,
  total: total.value,
  showTotal: true,
  showPageSize: true,
}))

function search() {
  pageNum.value = 1
  fetchList()
}

function handleRemoteChange(change: RemoteTableChange) {
  const patch = remoteTableQueryPatch(change)
  tableQuery.value = { filters: patch.filters, sort_by: patch.sort_by, sort_order: patch.sort_order }
  pageNum.value = 1
  fetchList()
}

function handlePageChange(page: number) {
  pageNum.value = page
  fetchList()
}

function handlePageSizeChange(size: number) {
  pageSize.value = size
  pageNum.value = 1
  fetchList()
}

function statusMeta(status: string) {
  switch (status) {
    case 'success':
      return { label: '成功', color: 'green' }
    case 'failed':
      return { label: '失败', color: 'red' }
    case 'submitting':
    case 'pending':
      return { label: '提交中', color: 'blue' }
    default:
      return { label: status || '--', color: 'gray' }
  }
}

const detailVisible = ref(false)
const detail = ref<LingeeSubmissionRow | null>(null)
const retryingId = ref('')
const agentDetailVisible = ref(false)
const agentRunId = ref('')
const agentFocusDefectId = ref('')

function openDetail(row: LingeeSubmissionRow) {
  detail.value = row
  detailVisible.value = true
}

function openSource(row: LingeeSubmissionRow, closeDetail = false) {
  if (row.origin_type === 'agent_run' && row.origin_run_id) {
    if (closeDetail)
      detailVisible.value = false
    agentRunId.value = row.origin_run_id
    agentFocusDefectId.value = row.source_id
    agentDetailVisible.value = true
    return
  }
  void router.push({ name: 'defect', query: { defect_id: row.source_id } })
}

async function retry(row: LingeeSubmissionRow) {
  retryingId.value = row.id
  try {
    const res = await postAction<LingeeSubmitResult>(ApiLingee.submissionRetry, { id: row.id })
    if (!res)
      return
    Message.success(res.dmp_number ? `重试成功：${res.dmp_number}` : '重试成功')
    fetchList()
  }
  finally {
    retryingId.value = ''
  }
}
</script>

<template>
  <div class="lingee-submissions">
    <a-card :bordered="false" class="m-b-8px">
      <a-row :gutter="16" align="center">
        <a-col :span="6">
          <a-input v-model="keyword" placeholder="缺陷编号 / 灵基编码 / 工作区 / 操作人" allow-clear @press-enter="search" />
        </a-col>
        <a-col :span="4">
          <a-select v-model="statusFilter" placeholder="全部状态" allow-clear @change="search">
            <a-option value="">
              全部状态
            </a-option>
            <a-option value="success">
              成功
            </a-option>
            <a-option value="failed">
              失败
            </a-option>
            <a-option value="submitting">
              提交中
            </a-option>
          </a-select>
        </a-col>
        <a-col :span="14">
          <a-space>
            <a-button type="primary" @click="search">
              搜索
            </a-button>
            <a-button @click="() => fetchList()">
              刷新
            </a-button>
          </a-space>
        </a-col>
      </a-row>
    </a-card>
    <div ref="tableWrap">
      <a-card :bordered="false">
        <data-table
          remote
          :data="rows"
          :loading="loading"
          :pagination="pagination"
          row-key="id"
          column-resizable
          :scroll="{ y: tableHeight }"
          :disabled-filter-columns="derivedColumns"
          :disabled-sort-columns="derivedColumns"
          @remote-change="handleRemoteChange"
          @page-change="handlePageChange"
          @page-size-change="handlePageSizeChange"
        >
          <template #columns>
            <a-table-column data-index="source_code" title="缺陷编号" :width="150" ellipsis tooltip />
            <a-table-column data-index="title" title="缺陷标题" :width="240" ellipsis tooltip />
            <a-table-column data-index="env_code" title="环境" :width="80" />
            <a-table-column data-index="workspace_name" title="灵基工作区" :width="160" ellipsis tooltip />
            <a-table-column data-index="module_name" title="模块" :width="140" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.module_name || record.module_id || '--' }}
              </template>
            </a-table-column>
            <a-table-column data-index="status" title="状态" :width="90">
              <template #cell="{ record }">
                <a-tag :color="statusMeta(record.status).color" size="small">
                  {{ statusMeta(record.status).label }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column data-index="dmp_number" title="灵基编码" :width="150">
              <template #cell="{ record }">
                <a-typography-text v-if="record.dmp_number" copyable :copy-text="record.dmp_number">
                  {{ record.dmp_number }}
                </a-typography-text>
                <span v-else>--</span>
              </template>
            </a-table-column>
            <a-table-column data-index="assignee_name" title="处理人" :width="110" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.assignee_name || record.assignee_no || '--' }}
              </template>
            </a-table-column>
            <a-table-column data-index="creator_name" title="创建人" :width="110" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.creator_name || record.creator_no || '--' }}
              </template>
            </a-table-column>
            <a-table-column data-index="iteration_name" title="迭代阶段" :width="130" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.iteration_name || '--' }}
              </template>
            </a-table-column>
            <a-table-column data-index="created_at" title="创建时间" :width="170">
              <template #cell="{ record }">
                {{ record.created_at ? formatTime(record.created_at) : '--' }}
              </template>
            </a-table-column>
            <a-table-column title="操作" :width="180" fixed="right">
              <template #cell="{ record }">
                <a-space>
                  <a-link @click="openDetail(record)">
                    详情
                  </a-link>
                  <a-link v-if="record.source_available" @click="openSource(record)">
                    {{ record.origin_type === 'agent_run' ? '查看任务' : '查看缺陷' }}
                  </a-link>
                  <a-link
                    v-if="record.status !== 'success'"
                    :loading="retryingId === record.id"
                    @click="retry(record)"
                  >
                    重试
                  </a-link>
                </a-space>
              </template>
            </a-table-column>
          </template>
        </data-table>
      </a-card>
    </div>

    <SubmissionDetailModal v-model:visible="detailVisible" :detail="detail" @view-source="row => openSource(row, true)" />
    <ApiAgentRunDetailModal
      v-model:visible="agentDetailVisible"
      :run-id="agentRunId"
      initial-tab="audit-defect"
      :focus-defect-id="agentFocusDefectId"
    />
  </div>
</template>
