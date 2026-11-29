<script setup lang="ts">
/**
 * 自动化回归 → 扫描任务面板
 *
 * 普通任务：单环境执行单元，可编辑/定时/删除/执行。
 * 套件生成的任务（suite_id 非空）：由套件维护 test_types/scope，面板只读，
 * 保留执行与执行记录；修改请到套件，否则下次触发会被覆盖。
 */
import type { AiCliAccountOption } from '@/api/aiApis'
import { Message, Modal } from '@arco-design/web-vue'
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'

import { ApiAiAccount } from '@/api/aiApis'
import { ApiSecScan, ApiSecTestEnv, resolveStaticScanApi } from '@/api/sechubApis'
import ListPage from '@/components/common/ListPage.vue'
import { formatTime, postAction, useGet } from '@/hooks'
import { validateCron } from '@/utils/cron'
import { SCAN_ACTIVE_STATUSES, scanRunStatus, testTypesText } from '../../composables/scanTaskMeta'
import { toTaskRuns } from '../../composables/secNavigation'
import ScanTaskFormModal from './ScanTaskFormModal.vue'

const props = withDefaults(defineProps<{
  /** 执行记录等页面深链跳来时定位任务 */
  initialTaskId?: string
}>(), { initialTaskId: '' })

const router = useRouter()

const searchForm = reactive({
  keyword: '',
  last_run_status: '',
  task_id: props.initialTaskId,
})

const pageNum = ref(1)
const pageSize = ref(20)

/**
 * `filters` 是后端 dyn_filter 的通用筛选协议：JSON 数组字符串，
 * 每项 `{field, op, value}`，`field` 必须能在实体 Column 上解析出来。
 */
const queryParams = computed(() => {
  const filters: Array<{ field: string, op: string, value: string }> = []
  if (searchForm.last_run_status)
    filters.push({ field: 'last_run_status', op: 'eq', value: searchForm.last_run_status })
  if (searchForm.task_id)
    filters.push({ field: 'id', op: 'eq', value: searchForm.task_id })
  return {
    page_num: pageNum.value,
    page_size: pageSize.value,
    keyword: searchForm.keyword,
    filters: filters.length ? JSON.stringify(filters) : '',
  }
})

const {
  isFetching: loading,
  data: rawData,
  execute: fetchData,
} = useGet<any>(ApiSecScan.taskList, queryParams, { immediate: true })

const tableData = computed(() => rawData.value?.list || [])
const pagination = computed(() => ({
  current: pageNum.value,
  pageSize: pageSize.value,
  total: rawData.value?.total || 0,
  showTotal: true,
  showPageSize: true,
}))

function isSuiteTask(record: Record<string, any>): boolean {
  return String(record.suite_id || '').trim().length > 0
}

/** 从执行记录跳来时只保留该任务，命中行加底色便于确认定位结果 */
function rowClass(record: Record<string, unknown>): string {
  return searchForm.task_id && record.id === searchForm.task_id ? 'pinned-row' : ''
}

function clearPinnedTask() {
  searchForm.task_id = ''
  handleSearch()
}

// ── 环境下拉 / AI 账号 ─────────────────────────────
const { data: envRes } = useGet<any>(ApiSecTestEnv.getList, { page_num: 1, page_size: 200 }, { immediate: true })
const envOptions = computed(() => {
  const list = envRes.value?.list
  return (Array.isArray(list) ? list : []).map((e: any) => ({
    value: e.id,
    label: e.env_name ? `${e.env_name}（${e.env_type || e.id}）` : e.id,
  }))
})
function envName(id?: string | null) {
  return id ? envOptions.value.find(o => o.value === id)?.label || id : '--'
}

const { data: accountData } = useGet<AiCliAccountOption[]>(ApiAiAccount.options, undefined, { immediate: true })
const accountOptions = computed<AiCliAccountOption[]>(() => (Array.isArray(accountData.value) ? accountData.value : []))

// ── 新建 / 编辑 ───────────────────────────────────
const modalVisible = ref(false)
const editingRecord = ref<Record<string, any> | null>(null)

function openAdd() {
  editingRecord.value = null
  modalVisible.value = true
}

function openEdit(record: Record<string, any>) {
  if (isSuiteTask(record)) {
    Message.info('该任务由回归套件维护，请到回归套件修改配置')
    return
  }
  editingRecord.value = record
  modalVisible.value = true
}

// ── 执行 ──────────────────────────────────────────
function handleRun(record: any) {
  Modal.confirm({
    title: '执行扫描',
    content: `确认执行「${record.name}」？将创建一条新的运行记录，运行名称由平台自动生成。`,
    okText: '执行',
    cancelText: '取消',
    onOk: async () => {
      const res = await postAction<string>(resolveStaticScanApi(ApiSecScan.taskRun, { id: record.id }), {})
      if (res === null)
        return
      Message.success('已创建运行记录，进度与结果见「执行记录」')
      await fetchData()
    },
  })
}

// ── 定时开关（列表内联，仅普通任务） ───────────────
async function handleToggleSchedule(record: any, enabled: boolean) {
  if (isSuiteTask(record)) {
    Message.info('套件任务由套件 cron 调度，不能在任务上单独开启定时')
    return
  }
  if (enabled && !validateCron(record.schedule_cron || '')) {
    Message.warning('请先编辑任务并填写合法的 cron 表达式')
    return
  }
  const previous = record.schedule_enabled
  record.schedule_enabled = enabled ? '1' : '0'
  const res = await postAction<string>(
    resolveStaticScanApi(ApiSecScan.taskSchedule, { id: record.id }),
    { enabled, cron: record.schedule_cron || null },
  )
  if (res === null) {
    record.schedule_enabled = previous
    return
  }
  Message.success(enabled ? '已启用定时执行' : '已停用定时执行')
  await fetchData()
}

// ── 删除 ──────────────────────────────────────────
function handleDelete(record: any) {
  if (isSuiteTask(record)) {
    Message.info('套件任务由回归套件维护，请到套件删除或解绑环境')
    return
  }
  Modal.confirm({
    title: '删除任务',
    content: `确认删除「${record.name}」？删除后该任务不再出现在列表中，已产生的执行记录不受影响。`,
    okText: '删除',
    cancelText: '取消',
    onOk: async () => {
      const res = await postAction<string>(resolveStaticScanApi(ApiSecScan.taskDelete, { id: record.id }))
      if (res === null)
        return
      Message.success('删除成功')
      await fetchData()
    },
  })
}

// ── 分页 / 查询 ───────────────────────────────────
function handleSearch() {
  pageNum.value = 1
  fetchData()
}

function handleReset() {
  searchForm.keyword = ''
  searchForm.last_run_status = ''
  searchForm.task_id = ''
  handleSearch()
}

function handlePageChange(page: number) {
  pageNum.value = page
  fetchData()
}

function handlePageSizeChange(size: number) {
  pageSize.value = size
  pageNum.value = 1
  fetchData()
}
</script>

<template>
  <div class="automation-panel">
    <ListPage>
      <template #filter>
        <div class="filter-bar">
          <div class="f-wide">
            <a-input
              v-model="searchForm.keyword"
              placeholder="任务名称 / 描述"
              allow-clear
              @press-enter="handleSearch"
              @clear="handleSearch"
            />
          </div>
          <div class="f-mid">
            <a-select v-model="searchForm.last_run_status" placeholder="最新状态" allow-clear @change="handleSearch">
              <a-option value="success">
                PASS
              </a-option>
              <a-option value="failed">
                FAIL
              </a-option>
              <a-option value="running">
                运行中
              </a-option>
            </a-select>
          </div>
          <a-button type="primary" @click="handleSearch">
            查询
          </a-button>
          <a-button @click="handleReset">
            重置
          </a-button>
          <a-tag v-if="searchForm.task_id" closable color="arcoblue" @close="clearPinnedTask">
            仅看任务：{{ searchForm.task_id }}
          </a-tag>
        </div>
      </template>

      <template #toolbar>
        <div class="toolbar-spacer" />
        <a-button type="primary" @click="openAdd">
          新建扫描
        </a-button>
      </template>

      <template #default="{ tableHeight }">
        <a-table
          :data="tableData"
          :loading="loading"
          :pagination="pagination"
          :scroll="{ minWidth: 1360, y: tableHeight }"
          row-key="id"
          :row-class="rowClass"
          @page-change="handlePageChange"
          @page-size-change="handlePageSizeChange"
        >
          <template #columns>
            <a-table-column title="来源" data-index="suite_id" :width="100">
              <template #cell="{ record }">
                <a-tooltip v-if="isSuiteTask(record)" content="由回归套件维护，修改请到套件；下次触发会同步测试类型与范围">
                  <a-tag color="arcoblue" size="small">
                    回归套件
                  </a-tag>
                </a-tooltip>
                <a-tag v-else size="small">
                  手动
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="任务名称" data-index="name" :width="220" ellipsis tooltip />
            <a-table-column title="测试类型" data-index="test_types" :width="220" ellipsis tooltip>
              <template #cell="{ record }">
                {{ testTypesText(record.test_types) }}
              </template>
            </a-table-column>
            <a-table-column title="环境" data-index="env_id" :width="150" ellipsis tooltip>
              <template #cell="{ record }">
                {{ envName(record.env_id) }}
              </template>
            </a-table-column>
            <a-table-column title="定时" data-index="schedule_enabled" :width="90">
              <template #cell="{ record }">
                <span v-if="isSuiteTask(record)" class="muted-text">套件维护</span>
                <a-switch
                  v-else
                  :model-value="record.schedule_enabled === '1'"
                  @change="value => handleToggleSchedule(record, Boolean(value))"
                />
              </template>
            </a-table-column>
            <a-table-column title="Cron" data-index="schedule_cron" :width="150" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.schedule_cron || '--' }}
              </template>
            </a-table-column>
            <a-table-column title="下次执行" data-index="next_run_at" :width="160">
              <template #cell="{ record }">
                {{ record.schedule_enabled === '1' ? formatTime(record.next_run_at) : '--' }}
              </template>
            </a-table-column>
            <a-table-column title="最新状态" data-index="last_run_status" :width="90">
              <template #cell="{ record }">
                <a-tag v-if="record.last_run_status" :color="scanRunStatus(record.last_run_status).color">
                  {{ scanRunStatus(record.last_run_status).label }}
                </a-tag>
                <span v-else class="muted-text">未执行</span>
              </template>
            </a-table-column>
            <a-table-column title="最近执行时间" data-index="last_run_at" :width="160">
              <template #cell="{ record }">
                {{ formatTime(record.last_run_at) }}
              </template>
            </a-table-column>
            <a-table-column title="操作" :width="210" fixed="right">
              <template #cell="{ record }">
                <a-space>
                  <a-link @click="router.push(toTaskRuns(record.id))">
                    执行记录
                  </a-link>
                  <a-link v-if="!isSuiteTask(record)" @click="openEdit(record)">
                    编辑
                  </a-link>
                  <a-popconfirm v-if="!isSuiteTask(record)" content="确认删除该任务？" @ok="handleDelete(record)">
                    <a-link status="danger">
                      删除
                    </a-link>
                  </a-popconfirm>
                  <a-tooltip :content="SCAN_ACTIVE_STATUSES.includes(record.last_run_status) ? '存在未结束的运行记录，需等待完成或先取消' : '创建一条新的运行记录'">
                    <span>
                      <a-link
                        status="success"
                        :disabled="SCAN_ACTIVE_STATUSES.includes(record.last_run_status)"
                        @click="handleRun(record)"
                      >
                        执行
                      </a-link>
                    </span>
                  </a-tooltip>
                </a-space>
              </template>
            </a-table-column>
          </template>
        </a-table>
      </template>
    </ListPage>

    <ScanTaskFormModal
      v-model:visible="modalVisible"
      :task="editingRecord"
      :env-options="envOptions"
      :account-options="accountOptions"
      @saved="fetchData"
    />
  </div>
</template>

<style scoped>
.automation-panel {
  height: 100%;
  min-height: 0;
}

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.f-wide {
  width: 240px;
}

.f-mid {
  width: 150px;
}

/* Arco 的 Input / Select 是 inheritAttrs: false，宽度必须落在包裹 div 上 */
.filter-bar > div :deep(.arco-select),
.filter-bar > div :deep(.arco-input-wrapper) {
  width: 100%;
}

.toolbar-spacer {
  flex: 1;
}

.muted-text {
  color: var(--color-text-3);
}

:deep(.pinned-row) td {
  background: var(--color-primary-light-1);
}
</style>
