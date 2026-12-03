<script setup lang="ts">
/**
 * 表单自动化回归：可复用任务（环境 + 维度范围 + 测试项）+ 运行记录。
 * 任务执行后产生 sec_form_run；结果进表单测试结果。
 */
import { Message, Modal } from '@arco-design/web-vue'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'

import { formatTime } from '@/hooks'
import FormAutomationRunModal from './components/FormAutomationRunModal.vue'
import { fetchFormRuns, fetchFormTasks, runFormTask } from './services/formTestService'

// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'form-scan' })

interface TaskRow {
  id: string
  name: string
  env_id: string
  product_line?: string
  dimension?: string
  scope_values?: string[]
  time_range?: string | null
  form_numbers?: string[]
  test_items?: string[]
  status?: string
  last_run?: {
    id: string
    status: string
    pass_cnt: number
    fail_cnt: number
    total_cases?: number
    total_forms?: number
    result_count?: number
    done_forms?: number
    created_at: string | null
  } | null
}

const router = useRouter()
const taskLoading = ref(false)
const tasks = ref<TaskRow[]>([])
const taskTotal = ref(0)
const taskPage = ref(1)
const taskPageSize = ref(20)
const taskPagination = computed(() => ({
  current: taskPage.value,
  pageSize: taskPageSize.value,
  total: taskTotal.value,
  showTotal: true,
  showPageSize: true,
}))

const loading = ref(false)
const rows = ref<any[]>([])
const total = ref(0)
const pageNum = ref(1)
const pageSize = ref(20)
const pagination = computed(() => ({
  current: pageNum.value,
  pageSize: pageSize.value,
  total: total.value,
  showTotal: true,
  showPageSize: true,
}))
const createVisible = ref(false)
const editingTask = ref<TaskRow | null>(null)

function openCreate() {
  editingTask.value = null
  createVisible.value = true
}

function openEdit(record: TaskRow) {
  editingTask.value = record
  createVisible.value = true
}

const STATUS: Record<string, { label: string, color: string }> = {
  pending: { label: '待执行', color: 'gray' },
  running: { label: '运行中', color: 'blue' },
  success: { label: 'PASS', color: 'green' },
  failed: { label: 'FAIL', color: 'red' },
  partial: { label: '部分通过', color: 'orange' },
}
function statusMeta(value?: string | null) {
  return STATUS[value || ''] ?? { label: value || '--', color: 'gray' }
}
const DIMENSION_LABEL: Record<string, string> = {
  project_group: '项目组',
  business_area: '业务领域',
  product_domain: '产品领域',
  cloud: '云',
  app: '应用',
  recent: '最近新增/修改',
}
function formatScopeToken(token: string): string {
  if (token === 'quarter')
    return '本季度'
  if (token === 'month')
    return '本月'
  if (token.startsWith('since:'))
    return `${token.slice(6)} 起`
  if (token.startsWith('days:'))
    return `最近 ${token.slice(5)} 天`
  return token
}

async function loadTasks() {
  taskLoading.value = true
  try {
    const res = await fetchFormTasks({ page_num: taskPage.value, page_size: taskPageSize.value })
    tasks.value = (res?.list || []) as unknown as TaskRow[]
    taskTotal.value = Number(res?.total || 0)
  }
  finally {
    taskLoading.value = false
  }
}

async function loadRuns() {
  loading.value = true
  try {
    const res = await fetchFormRuns({ page_num: pageNum.value, page_size: pageSize.value })
    rows.value = res?.list || []
    total.value = Number(res?.total || 0)
  }
  finally {
    loading.value = false
  }
}

function refreshAll() {
  void Promise.all([loadTasks(), loadRuns()])
}

function progressOf(record: Record<string, unknown>): number {
  const total = Number(record.total_cases || 0)
  const done = Number(record.result_count || 0)
  return total > 0 ? Math.min(1, done / total) : 0
}

let pollTimer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  refreshAll()
  pollTimer = setInterval(() => {
    const running = rows.value.some(row => ['pending', 'running'].includes(String(row.status || '')))
      || tasks.value.some(task => ['pending', 'running'].includes(String(task.last_run?.status || '')))
    if (running)
      refreshAll()
  }, 5000)
})
onUnmounted(() => {
  if (pollTimer)
    clearInterval(pollTimer)
})

function executeTask(record: TaskRow) {
  Modal.confirm({
    title: '执行表单测试任务',
    content: `确认执行「${record.name}」？将按任务保存的范围创建一次运行。`,
    okText: '执行',
    onOk: async () => {
      const res = await runFormTask(record.id)
      if (!res)
        return
      Message.success('已创建运行，稍后可在运行记录查看')
      refreshAll()
    },
  })
}

function openResults(record: any) {
  if (!record?.id)
    return
  void router.push({ name: 'form-results', query: { run_id: record.id } })
}

function openLastRun(record: TaskRow) {
  if (record.last_run?.id)
    openResults(record.last_run)
}

function onTaskSaved() {
  editingTask.value = null
  refreshAll()
}

function timeRangeLabel(raw?: string | null) {
  return !raw ? '不限' : formatScopeToken(raw)
}
</script>

<template>
  <div class="form-scan">
    <a-card :bordered="false" class="section">
      <div class="head">
        <div>
          <div class="title">
            表单测试任务
          </div>
          <div class="hint">
            任务保存环境、表单范围、时间范围和测试项；执行任务才产生运行记录。
          </div>
        </div>
        <a-space>
          <a-button :loading="taskLoading" @click="loadTasks">
            刷新
          </a-button>
          <a-button type="primary" @click="openCreate">
            新建任务
          </a-button>
        </a-space>
      </div>
      <a-table :data="tasks" :loading="taskLoading" :pagination="taskPagination" row-key="id" size="small" @page-change="(page: number) => { taskPage = page; loadTasks() }" @page-size-change="(size: number) => { taskPageSize = size; taskPage = 1; loadTasks() }">
        <template #columns>
          <a-table-column title="任务名称" data-index="name" :width="240" ellipsis tooltip />
          <a-table-column title="维度范围" :width="260" ellipsis tooltip>
            <template #cell="{ record }">
              {{ DIMENSION_LABEL[record.dimension] || record.dimension || '指定表单' }}
              <span class="muted">
                {{ (record.scope_values || []).map(formatScopeToken).join('、') || (record.form_numbers || []).slice(0, 3).join('、') || '--' }}
              </span>
            </template>
          </a-table-column>
          <a-table-column title="时间范围" :width="120">
            <template #cell="{ record }">
              {{ timeRangeLabel(record.time_range) }}
            </template>
          </a-table-column>
          <a-table-column title="测试项" :width="180" ellipsis tooltip>
            <template #cell="{ record }">
              {{ (record.test_items || []).join(' / ') }}
            </template>
          </a-table-column>
          <a-table-column title="最近运行" :width="300">
            <template #cell="{ record }">
              <template v-if="record.last_run">
                <a-tag :color="statusMeta(record.last_run.status).color" size="small">
                  {{ statusMeta(record.last_run.status).label }}
                </a-tag>
                <span class="muted">
                  {{ record.last_run.done_forms || 0 }}/{{ record.last_run.total_forms || 0 }} 表单
                  · {{ record.last_run.result_count || 0 }}/{{ record.last_run.total_cases || 0 }} 结果
                </span>
                <span class="muted">{{ formatTime(record.last_run.created_at) }}</span>
              </template>
              <span v-else class="muted">未执行</span>
            </template>
          </a-table-column>
          <a-table-column title="操作" :width="210" fixed="right">
            <template #cell="{ record }">
              <a-space>
                <a-link @click="executeTask(record)">
                  执行
                </a-link>
                <a-link v-if="record.last_run?.id" @click="openLastRun(record)">
                  最近结果
                </a-link>
                <a-link @click="openEdit(record)">
                  编辑
                </a-link>
              </a-space>
            </template>
          </a-table-column>
        </template>
        <template #empty>
          <a-empty description="暂无表单测试任务：点「新建任务」创建" />
        </template>
      </a-table>
    </a-card>

    <a-card :bordered="false" class="section">
      <div class="head">
        <div>
          <div class="title">
            运行记录
          </div>
          <div class="hint">
            所有任务和一次性测试的运行；F1/F2/F4 结果进表单测试结果。
          </div>
        </div>
        <a-button :loading="loading" @click="loadRuns">
          刷新
        </a-button>
      </div>
      <a-table :data="rows" :loading="loading" :pagination="pagination" row-key="id" size="small" @page-change="(page: number) => { pageNum = page; loadRuns() }" @page-size-change="(size: number) => { pageSize = size; pageNum = 1; loadRuns() }">
        <template #columns>
          <a-table-column title="运行名称" data-index="name" :width="280" ellipsis tooltip />
          <a-table-column title="状态" :width="90">
            <template #cell="{ record }">
              <a-tag :color="statusMeta(record.status).color">
                {{ statusMeta(record.status).label }}
              </a-tag>
            </template>
          </a-table-column>
          <a-table-column title="通过/失败" :width="100">
            <template #cell="{ record }">
              <span class="pass">{{ record.pass_cnt }}</span> / <span class="fail">{{ record.fail_cnt }}</span>
            </template>
          </a-table-column>
          <a-table-column title="进度" :width="200">
            <template #cell="{ record }">
              <a-progress :percent="progressOf(record)" size="small" :show-text="false" />
              <span class="muted">
                {{ record.done_forms || 0 }}/{{ record.total_forms || 0 }} 表单
                · {{ record.result_count || 0 }}/{{ record.total_cases || 0 }} 结果
              </span>
            </template>
          </a-table-column>
          <a-table-column title="创建时间" :width="170">
            <template #cell="{ record }">
              {{ formatTime(record.created_at) }}
            </template>
          </a-table-column>
          <a-table-column title="操作" :width="100" fixed="right">
            <template #cell="{ record }">
              <a-link @click="openResults(record)">
                查看结果
              </a-link>
            </template>
          </a-table-column>
        </template>
        <template #empty>
          <a-empty description="暂无运行记录" />
        </template>
      </a-table>
    </a-card>

    <FormAutomationRunModal
      v-model:visible="createVisible"
      mode="task"
      :task="editingTask"
      @completed="onTaskSaved"
    />
  </div>
</template>

<style scoped>
.form-scan { display: flex; flex-direction: column; gap: 12px; }
.section { width: 100%; }
.head { display: flex; align-items: flex-start; justify-content: space-between; margin-bottom: 12px; }
.title { font-size: 16px; font-weight: 600; }
.hint { color: var(--color-text-3); font-size: 12px; margin-top: 4px; }
.muted { margin-left: 6px; color: var(--color-text-3); font-size: 12px; }
.pass { color: var(--color-success-6); }
.fail { color: var(--color-danger-6); }
</style>
