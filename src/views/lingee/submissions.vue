<script setup lang="ts">
import type { LingeeListResult, LingeeSubmissionRow, LingeeSubmitResult } from '@/api/lingeeApis'
import type { RemoteTableChange } from '@/hooks'
import { Message } from '@arco-design/web-vue'
import { computed, ref } from 'vue'
import { ApiLingee } from '@/api/lingeeApis'
import { formatTime, mergeServerFilters, postAction, remoteTableQueryPatch, useGet, useTableAutoHeight } from '@/hooks'

// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'lingee-submissions' })

const tableWrap = ref<HTMLElement>()
const { tableHeight } = useTableAutoHeight(tableWrap)

const keyword = ref('')
const statusFilter = ref('')
const pageNum = ref(1)
const pageSize = ref(20)
const tableQuery = ref<{ filters?: string, sort_by?: string, sort_order?: string }>({})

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

function openDetail(row: LingeeSubmissionRow) {
  detail.value = row
  detailVisible.value = true
}

function prettyJson(value: unknown): string {
  if (value === null || value === undefined)
    return '--'
  try {
    return JSON.stringify(value, null, 2)
  }
  catch {
    return String(value)
  }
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
          <a-input v-model="keyword" placeholder="来源编码 / 灵基编码 / 工作区 / 操作人" allow-clear @press-enter="search" />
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
          @remote-change="handleRemoteChange"
          @page-change="handlePageChange"
          @page-size-change="handlePageSizeChange"
        >
          <template #columns>
            <a-table-column data-index="source_code" title="缺陷编号" :width="150" ellipsis tooltip />
            <a-table-column data-index="source_id" title="缺陷 ID" :width="190" ellipsis tooltip />
            <a-table-column data-index="env_code" title="环境" :width="80" />
            <a-table-column data-index="workspace_name" title="灵基工作区" :width="180" ellipsis tooltip />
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
            <a-table-column data-index="attempts" title="尝试次数" :width="90" align="right" />
            <a-table-column data-index="operator_name" title="操作人" :width="110" ellipsis tooltip />
            <a-table-column data-index="error_message" title="错误信息" :width="240" ellipsis tooltip />
            <a-table-column data-index="created_at" title="创建时间" :width="170">
              <template #cell="{ record }">
                {{ record.created_at ? formatTime(record.created_at) : '--' }}
              </template>
            </a-table-column>
            <a-table-column data-index="finished_at" title="完成时间" :width="170">
              <template #cell="{ record }">
                {{ record.finished_at ? formatTime(record.finished_at) : '--' }}
              </template>
            </a-table-column>
            <a-table-column title="操作" :width="140" fixed="right">
              <template #cell="{ record }">
                <a-space>
                  <a-link @click="openDetail(record)">
                    详情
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

    <a-modal v-model:visible="detailVisible" title="灵基提交详情" :width="820" :footer="false">
      <template v-if="detail">
        <a-descriptions :column="2" bordered size="small" class="m-b-12px">
          <a-descriptions-item label="缺陷编号">
            {{ detail.source_code || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="状态">
            {{ statusMeta(detail.status).label }}
          </a-descriptions-item>
          <a-descriptions-item label="环境">
            {{ detail.env_code }}
          </a-descriptions-item>
          <a-descriptions-item label="灵基编码">
            {{ detail.dmp_number || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="工作区">
            {{ detail.workspace_name || detail.workspace_id }}
          </a-descriptions-item>
          <a-descriptions-item label="模块 ID">
            {{ detail.module_id || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="尝试次数">
            {{ detail.attempts }}
          </a-descriptions-item>
          <a-descriptions-item label="操作人">
            {{ detail.operator_name || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="错误信息" :span="2">
            {{ detail.error_message || '--' }}
          </a-descriptions-item>
        </a-descriptions>
        <a-tabs>
          <a-tab-pane key="request" title="请求体">
            <pre class="json-block">{{ prettyJson(detail.request_json) }}</pre>
          </a-tab-pane>
          <a-tab-pane key="response" title="响应体">
            <pre class="json-block">{{ prettyJson(detail.response_json) }}</pre>
          </a-tab-pane>
        </a-tabs>
      </template>
    </a-modal>
  </div>
</template>

<style scoped>
.json-block {
  margin: 0;
  padding: 12px;
  max-height: 360px;
  overflow: auto;
  background: var(--color-fill-2);
  border-radius: 4px;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
