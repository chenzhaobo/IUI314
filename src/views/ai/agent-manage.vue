<script lang="ts" setup>
import type { AgentModelSyncResult, AiAgent, AiAgentQueueRow, AiAgentQueueStat, AiCliAccountOption, AiListResult } from '@/api/aiApis'
import { Message, Modal } from '@arco-design/web-vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { ApiAiAccount, ApiAiAgent, ApiAiExecution } from '@/api/aiApis'
import { ErrorFlag } from '@/api/apis'
import { postAction, useDelete, useGet, usePost, usePut, useTableAutoHeight, withTableDefaults } from '@/hooks'

defineOptions({ name: 'ai-agent-manage' })

// ── 列表数据 ──────────────────────────────────
const queryParams = ref({ agent_name: '', status: '', page_num: 1, page_size: 10 })
const { isFetching: loading, data: listRaw, execute: fetchList } = useGet<AiListResult<AiAgent>>(
  ApiAiAgent.getList,
  queryParams,
  { immediate: true },
)
const list = computed(() => listRaw.value?.list || [])
const total = computed(() => listRaw.value?.total || 0)

function handleSearch() { queryParams.value.page_num = 1; fetchList() }
function handlePageChange(page: number) { queryParams.value.page_num = page; fetchList() }

// ── 新增/编辑弹窗 ──────────────────────────────────
const modalVisible = ref(false)
const isEdit = ref(false)
const form = ref<Partial<AiAgent>>({})
const submitting = ref(false)

const { data: accountOptionData } = useGet<AiCliAccountOption[]>(ApiAiAccount.options, undefined, { immediate: true })
const accountOptions = computed<AiCliAccountOption[]>(() => (Array.isArray(accountOptionData.value) ? accountOptionData.value : []))

/** 账号绑定资格与后端 ensure_supported 一致：优先 agent_type，旧数据回退到编码前缀。 */
function agentCliKind(agentCode?: string, agentType?: string): 'qoder' | 'lingeebuild' | 'kiro' | 'dsh' | 'other' {
  const type = (agentType || '').trim().toLowerCase()
  if (type === 'qoder' || type === 'lingeebuild' || type === 'kiro' || type === 'dsh')
    return type
  const code = (agentCode || '').trim().toLowerCase()
  if (code.startsWith('qoder-cli'))
    return 'qoder'
  if (code.startsWith('lingeebuild') || code.startsWith('lingee-build'))
    return 'lingeebuild'
  return 'other'
}

const currentAgentCliKind = computed(() => agentCliKind(form.value.agent_code, form.value.agent_type))
const filteredAccountOptions = computed(() => {
  const kind = currentAgentCliKind.value
  if (kind === 'other')
    return []
  return accountOptions.value.filter(account => account.cli_kind === kind)
})
const defaultAccountPlaceholder = computed(() => {
  if (currentAgentCliKind.value === 'other')
    return '当前 Agent 类型不使用 CLI 账号'
  if (!filteredAccountOptions.value.length)
    return `暂无 ${currentAgentCliKind.value} 账号`
  return '留空不指定；由全局默认或 ~/.qoder 兜底'
})

// 改 Agent 编码后，旧账号可能已不属于新 CLI 系，避免保存一个必然失败的绑定。
watch(currentAgentCliKind, (kind, previous) => {
  if (!previous || kind === previous || !form.value.default_account_code)
    return
  const selected = accountOptions.value.find(account => account.account_code === form.value.default_account_code)
  if (!selected || selected.cli_kind !== kind)
    form.value.default_account_code = null
})

function onDefaultAccountChange(value: unknown) {
  form.value.default_account_code = typeof value === 'string' && value.trim() ? value : null
}

function handleAdd() {
  isEdit.value = false
  form.value = {
    agent_code: '', agent_type: 'qoder', agent_name: '', executable_path: '', invoke_template: '["chat", "{prompt}", "--no-interactive", "--trust-all-tools", "-f", "json", "--model", "{model}"]',
    supported_models_json: '[]', default_model: 'auto', default_account_code: '', max_timeout_secs: 300, max_concurrent: 2, health_check_cmd: '--help', skill_mount_path: '.qoder/skills/{skill_code}', mcp_mode: 'none', status: 'active', remark: '',
  }
  modalVisible.value = true
}

function handleEdit(record: AiAgent) {
  isEdit.value = true
  form.value = { ...record }
  modalVisible.value = true
}

async function handleSubmit() {
  submitting.value = true
  try {
    let execFn: () => Promise<any>
    if (isEdit.value) {
      const { data, execute, error } = usePut(ApiAiAgent.edit, form.value)
      execFn = async () => { await execute(); return { data, error } }
    } else {
      const { data, execute, error } = usePost(ApiAiAgent.add, form.value)
      execFn = async () => { await execute(); return { data, error } }
    }
    const { data, error } = await execFn()
    if (error.value || data.value === ErrorFlag) return
    Message.success(isEdit.value ? '编辑成功' : '添加成功')
    modalVisible.value = false
    fetchList()
  } finally {
    submitting.value = false
  }
}

// ── 删除 ──────────────────────────────────
async function handleDelete(record: AiAgent) {
  const { data, execute, error } = useDelete(ApiAiAgent.delete, { id: record.id })
  await execute()
  if (error.value || data.value === ErrorFlag) return
  Message.success('删除成功')
  fetchList()
}

// ── 健康检查 ──────────────────────────────────
const healthResult = ref<any>(null)
// 按行记录正在检查的 agent id。原先用一个全局 boolean，点任意一行的「健康检查」
// 会让表格里所有行的按钮同时进入 loading，看起来像"触发了所有 agent"。
const healthCheckingAgentId = ref('')
async function handleHealthCheck(record: AiAgent) {
  healthCheckingAgentId.value = record.id
  healthResult.value = null
  const { data, execute, error } = useGet<any>(ApiAiAgent.healthCheck, { id: record.id })
  await execute()
  healthCheckingAgentId.value = ''
  if (error.value || data.value === ErrorFlag) {
    Message.error('健康检查失败')
    return
  }
  healthResult.value = data.value
  if (data.value?.reachable) {
    Message.success(`${record.agent_name} 可达`)
  } else {
    Message.warning(`${record.agent_name} 不可达`)
  }
}

// ── CLI 模型探测与同步 ──────────────────────────────────
const syncingAgentId = ref('')

async function syncAgentModels(record: AiAgent, applyRecommendedTemplate = false, expectedUpdatedAt?: string) {
  if (syncingAgentId.value) {
    return
  }
  syncingAgentId.value = record.id
  try {
    const { data, execute, error } = usePost<AgentModelSyncResult>(ApiAiAgent.syncModels, {
      id: record.id,
      apply_recommended_template: applyRecommendedTemplate,
      expected_updated_at: expectedUpdatedAt,
    })
    await execute()
    const response = data.value as AgentModelSyncResult | string | null
    if (error.value || !response || response === ErrorFlag || typeof response === 'string') {
      Message.error('模型同步失败，请检查 Agent 路径、登录状态和服务端日志')
      return
    }

    const result = response
    Message.success(
      applyRecommendedTemplate
        ? `已同步 ${result.model_count} 个模型并更新执行命令`
        : `已从 ${result.cli_kind} CLI 同步 ${result.model_count} 个模型`,
    )
    await fetchList()
    // 列表刷新不会带动编辑弹窗里的 form —— 若正在编辑同一个 agent，
    // 「支持的模型 (JSON 数组)」还是打开弹窗那一刻的旧值，看起来像同步没生效。
    if (modalVisible.value && form.value.id === record.id) {
      form.value.supported_models_json = JSON.stringify(result.models)
      if (result.default_model)
        form.value.default_model = result.default_model
    }

    if (!applyRecommendedTemplate && result.recommended_invoke_template !== record.invoke_template) {
      Modal.confirm({
        title: '模型同步完成',
        content: '检测到当前执行命令与推荐模板不同。是否应用推荐模板？该操作会覆盖现有命令中的自定义 MCP、权限和其他参数；不确定时请选择“保留当前命令”。',
        okText: '应用推荐命令',
        cancelText: '保留当前命令',
        onOk: () => syncAgentModels(record, true, result.config_updated_at),
      })
    }
  }
  finally {
    syncingAgentId.value = ''
  }
}

// ── Agent 执行队列（每行抽屉：排队/运行/历史 + 置顶/清空/停止）──────
const { data: queueStatsData, execute: loadQueueStats } = useGet<{ list: AiAgentQueueStat[] }>(ApiAiAgent.queueStats, {}, { immediate: false })
const queueStatsRaw = computed<AiAgentQueueStat[]>(() => queueStatsData.value?.list ?? [])
const queueStatMap = computed(() => {
  const map: Record<string, AiAgentQueueStat> = {}
  for (const stat of queueStatsRaw.value)
    map[stat.agent_id] = stat
  return map
})
function queueStatOf(agentId: string): AiAgentQueueStat {
  return queueStatMap.value[agentId] ?? { agent_id: agentId, pending: 0, running: 0, succeeded: 0, failed: 0, cancelled: 0, cleared: 0, oldest_pending_secs: 0 }
}

const queueVisible = ref(false)
const queueAgent = ref<AiAgent | null>(null)
const queueTab = ref<'pending' | 'running' | 'history'>('pending')
const queueSelected = ref<string[]>([])
const queueQuery = ref({ agent_id: '', limit: 200 })
const { data: queueRowsData, isFetching: queueLoading, execute: loadQueueRows } = useGet<AiAgentQueueRow[]>(ApiAiAgent.queueList, queueQuery, { immediate: false })
const queueRows = computed<AiAgentQueueRow[]>(() => queueRowsData.value ?? [])
const queueFiltered = computed(() => queueRows.value.filter((row) => {
  if (queueTab.value === 'pending')
    return row.status === 'pending'
  if (queueTab.value === 'running')
    return row.status === 'running'
  return row.status !== 'pending' && row.status !== 'running'
}))

let statsTimer: ReturnType<typeof setInterval> | null = null
let queueTimer: ReturnType<typeof setInterval> | null = null

function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined)
    return '-'
  const seconds = Math.round(ms / 1000)
  if (seconds < 60)
    return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m${seconds % 60}s`
}

function stopQueuePoll() {
  if (queueTimer) {
    clearInterval(queueTimer)
    queueTimer = null
  }
}
function startQueuePoll() {
  stopQueuePoll()
  queueTimer = setInterval(() => void loadQueueRows(), 3000)
}
function openQueue(record: AiAgent) {
  queueAgent.value = record
  queueTab.value = 'pending'
  queueSelected.value = []
  queueQuery.value = { agent_id: record.id, limit: 200 }
  queueVisible.value = true
  void loadQueueRows()
  startQueuePoll()
}
function closeQueue() {
  queueVisible.value = false
  stopQueuePoll()
}
function switchQueueTab() {
  queueSelected.value = []
  void loadQueueRows()
}
async function prioritizeQueued() {
  if (queueSelected.value.length === 0)
    return
  const res = await postAction<{ updated: number, message?: string }>(ApiAiAgent.queuePriority, { ids: queueSelected.value })
  if (res) {
    Message.success(res.message ?? '已置顶')
    queueSelected.value = []
    void loadQueueRows()
    void loadQueueStats()
  }
}
function clearQueued() {
  const agent = queueAgent.value
  if (!agent)
    return
  Modal.warning({
    title: '清空排队任务？',
    content: '只清空该 Agent 排队中的作业（运行中的不受影响）；等待方会收到明确的失败结果。',
    okText: '清空',
    cancelText: '取消',
    okButtonProps: { status: 'danger' },
    onOk: async () => {
      const res = await postAction<{ cleared: number, message?: string }>(ApiAiAgent.queueClear, { agent_id: agent.id })
      if (res) {
        Message.success(res.message ?? '已清空排队任务')
        queueSelected.value = []
        void loadQueueRows()
        void loadQueueStats()
      }
    },
  })
}
async function stopQueued(row: AiAgentQueueRow) {
  if (!row.execution_id)
    return
  const res = await postAction<string>(ApiAiExecution.cancel, { id: row.execution_id })
  if (res)
    Message.success(res)
}

const queueColumns = [
  { title: '状态', dataIndex: 'status', width: 80 },
  { title: '调用方', dataIndex: 'caller_module', width: 110 },
  { title: '技能/模型', slotName: 'skillModel', width: 160 },
  { title: '等待', slotName: 'wait', width: 80 },
  { title: '执行', slotName: 'run', width: 80 },
  { title: '执行记录', slotName: 'exec', width: 140 },
  { title: '错误', dataIndex: 'last_error', ellipsis: true, tooltip: true },
  { title: '操作', slotName: 'queueOps', width: 90 },
]

onMounted(() => {
  void loadQueueStats()
  statsTimer = setInterval(() => void loadQueueStats(), 15000)
})
onUnmounted(() => {
  if (statsTimer) {
    clearInterval(statsTimer)
    statsTimer = null
  }
  stopQueuePoll()
})

// ── 表格列 ──────────────────────────────────
const columns = withTableDefaults([
  { title: 'Agent Code', dataIndex: 'agent_code', width: 120 },
  { title: '类型', dataIndex: 'agent_type', width: 100 },
  { title: '名称', dataIndex: 'agent_name', width: 120 },
  { title: '可执行路径', dataIndex: 'executable_path', width: 260 },
  { title: '默认模型', dataIndex: 'default_model', width: 100 },
  { title: '最大并发', dataIndex: 'max_concurrent', width: 80 },
  { title: '超时(s)', dataIndex: 'max_timeout_secs', width: 80 },
  { title: '队列', dataIndex: 'queue', width: 120, slotName: 'queue' },
  { title: '状态', dataIndex: 'status', width: 80, slotName: 'status' },
  { title: '操作', dataIndex: 'operations', slotName: 'operations', width: 300, fixed: 'right' as const },
])

// ── 表格高度自适应（表头固定，滚动条落在表格内）──────────────
const tableWrap = ref<HTMLElement>()
const { tableHeight } = useTableAutoHeight(tableWrap)
</script>

<template>
  <div class="ai-agent-manage">
    <!-- 查询区 -->
    <a-card :bordered="false" class="m-b-8px">
      <a-row :gutter="16" align="center">
        <a-col :span="6">
          <a-input-search v-model="queryParams.agent_name" placeholder="搜索 Agent 名称" allow-clear @search="handleSearch" @press-enter="handleSearch" />
        </a-col>
        <a-col :span="4">
          <a-select v-model="queryParams.status" placeholder="状态" allow-clear @change="handleSearch">
            <a-option value="active">启用</a-option>
            <a-option value="disabled">禁用</a-option>
          </a-select>
        </a-col>
        <a-col :span="8">
          <a-space>
            <a-button type="primary" @click="handleSearch">搜索</a-button>
            <a-button type="primary" status="success" @click="handleAdd">
              <template #icon><icon-plus /></template>
              新增 Agent
            </a-button>
          </a-space>
        </a-col>
      </a-row>
    </a-card>

    <!-- 表格 -->
    <div ref="tableWrap">
      <a-card :bordered="false">
        <a-table
          :loading="loading"
          :data="list"
          :columns="columns"
          row-key="id"
          :pagination="{ total, current: queryParams.page_num, pageSize: queryParams.page_size, showTotal: true }"
          column-resizable
          @page-change="handlePageChange"
          :scroll="{ minWidth: 1100, y: tableHeight }"
        >
          <template #queue="{ record }">
            <a-space :size="4">
              <a-tag v-if="queueStatOf(record.id).pending" color="orange" size="small">排队 {{ queueStatOf(record.id).pending }}</a-tag>
              <a-tag v-if="queueStatOf(record.id).running" color="blue" size="small">运行 {{ queueStatOf(record.id).running }}</a-tag>
              <span v-if="!queueStatOf(record.id).pending && !queueStatOf(record.id).running">-</span>
            </a-space>
          </template>
          <template #status="{ record }">
            <a-tag :color="record.status === 'active' ? 'green' : 'red'">{{ record.status === 'active' ? '启用' : '禁用' }}</a-tag>
          </template>
          <template #operations="{ record }">
            <a-space>
              <a-button type="text" size="small" @click="openQueue(record)">队列</a-button>
              <a-button type="text" size="small" @click="handleEdit(record)">编辑</a-button>
              <a-button type="text" size="small" :loading="healthCheckingAgentId === record.id" @click="handleHealthCheck(record)">健康检查</a-button>
              <a-button type="text" size="small" :disabled="syncingAgentId === record.id" :loading="syncingAgentId === record.id" @click="syncAgentModels(record)">同步模型</a-button>
              <a-popconfirm content="确认删除该 Agent？" @ok="handleDelete(record)">
                <a-button type="text" size="small" status="danger">删除</a-button>
              </a-popconfirm>
            </a-space>
          </template>
        </a-table>
      </a-card>
    </div>

    <!-- Agent 执行队列抽屉 -->
    <a-drawer
      :visible="queueVisible"
      :width="860"
      title="Agent 执行队列"
      unmount-on-close
      @cancel="closeQueue"
    >
      <a-space class="m-b-8px" wrap>
        <a-tag color="orange">排队 {{ queueStatOf(queueAgent?.id ?? '').pending }}</a-tag>
        <a-tag color="blue">运行 {{ queueStatOf(queueAgent?.id ?? '').running }}</a-tag>
        <a-tag v-if="queueStatOf(queueAgent?.id ?? '').oldest_pending_secs">最久等待 {{ formatMs(queueStatOf(queueAgent?.id ?? '').oldest_pending_secs * 1000) }}</a-tag>
        <a-button type="primary" size="small" :disabled="queueTab !== 'pending' || queueSelected.length === 0" @click="prioritizeQueued">
          置顶选中{{ queueSelected.length ? `(${queueSelected.length})` : '' }}
        </a-button>
        <a-button status="danger" size="small" :disabled="queueTab !== 'pending'" @click="clearQueued">
          清空排队
        </a-button>
        <a-button size="small" :loading="queueLoading" @click="() => loadQueueRows()">刷新</a-button>
      </a-space>
      <a-tabs v-model:active-key="queueTab" @change="switchQueueTab">
        <a-tab-pane key="pending" title="排队中" />
        <a-tab-pane key="running" title="运行中" />
        <a-tab-pane key="history" title="历史" />
      </a-tabs>
      <a-table
        v-model:selected-keys="queueSelected"
        :data="queueFiltered"
        :columns="queueColumns"
        :loading="queueLoading"
        row-key="id"
        size="small"
        :pagination="{ pageSize: 20 }"
        :row-selection="queueTab === 'pending' ? { type: 'checkbox', showCheckedAll: true } : undefined"
      >
        <template #skillModel="{ record }">
          {{ record.skill_code || '-' }} / {{ record.model || '-' }}
        </template>
        <template #wait="{ record }">
          {{ formatMs(record.wait_ms) }}
        </template>
        <template #run="{ record }">
          {{ formatMs(record.run_ms) }}
        </template>
        <template #exec="{ record }">
          <span v-if="record.execution_id">{{ record.execution_id.slice(0, 8) }}</span>
          <span v-else>-</span>
        </template>
        <template #queueOps="{ record }">
          <a-button
            v-if="record.status === 'running' && record.execution_id"
            type="text"
            size="small"
            status="danger"
            @click="stopQueued(record)"
          >
            停止
          </a-button>
        </template>
      </a-table>
    </a-drawer>

    <!-- 健康检查结果 -->
    <a-card v-if="healthResult" :bordered="false" class="m-t-8px" title="健康检查结果">
      <a-descriptions :column="2" bordered size="small">
        <a-descriptions-item label="可达">{{ healthResult.reachable ? '是' : '否' }}</a-descriptions-item>
        <a-descriptions-item label="Exit Code">{{ healthResult.exit_code ?? '-' }}</a-descriptions-item>
        <a-descriptions-item label="stdout" :span="2">
          <pre class="health-output">{{ healthResult.stdout || healthResult.error || '-' }}</pre>
        </a-descriptions-item>
      </a-descriptions>
    </a-card>

    <!-- 新增/编辑弹窗 -->
    <a-modal v-model:visible="modalVisible" :title="isEdit ? '编辑 Agent' : '新增 Agent'" :width="720" :ok-loading="submitting" @ok="handleSubmit">
      <a-form :model="form" layout="vertical">
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="Agent Code" required><a-input v-model="form.agent_code" placeholder="如：kiro-cli" :disabled="isEdit" /></a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="显示名称" required><a-input v-model="form.agent_name" placeholder="如：Kiro CLI" /></a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="Agent 类型" required>
          <a-select v-model="form.agent_type" placeholder="选择 CLI 类型">
            <a-option value="qoder">qoder</a-option>
            <a-option value="lingeebuild">lingeebuild</a-option>
            <a-option value="kiro">kiro</a-option>
            <a-option value="dsh">dsh</a-option>
          </a-select>
          <template #extra>账号绑定和认证方式按此类型过滤；kiro/dsh 不使用 CLI 账号。</template>
        </a-form-item>
        <a-form-item label="可执行文件路径" required><a-input v-model="form.executable_path" placeholder="如：/home/user/.local/bin/kiro-cli" /></a-form-item>
        <a-form-item label="命令模板 (JSON 数组)">
          <a-textarea v-model="form.invoke_template" :auto-size="{ minRows: 2, maxRows: 5 }" placeholder='["chat", "{prompt}", "--no-interactive", "-f", "json", "--model", "{model}"]' />
        </a-form-item>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="支持的模型 (JSON 数组)">
              <a-textarea :model-value="form.supported_models_json ?? undefined" :auto-size="{ minRows: 1, maxRows: 3 }" placeholder='["auto","claude-sonnet-4"]' @update:model-value="(value: string) => { form.supported_models_json = value }" />
              <template #extra>列表中的“同步模型”会调用本机 CLI 自动更新，无需手工复制。</template>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="默认模型"><a-input :model-value="form.default_model ?? undefined" placeholder="auto" @update:model-value="(value: string) => { form.default_model = value }" /></a-form-item>
          </a-col>
        </a-row>
        <a-row :gutter="16">
          <a-col :span="8"><a-form-item label="最大超时(秒)"><a-input-number v-model="form.max_timeout_secs" :min="10" :max="3600" /></a-form-item></a-col>
          <a-col :span="8"><a-form-item label="最大并发"><a-input-number v-model="form.max_concurrent" :min="1" :max="10" /></a-form-item></a-col>
          <a-col :span="8">
            <a-form-item label="状态">
              <a-select v-model="form.status"><a-option value="active">启用</a-option><a-option value="disabled">禁用</a-option></a-select>
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="任务级 MCP 接入">
          <a-select v-model="form.mcp_mode" placeholder="选择 MCP 注入方式">
            <a-option value="none">不支持任务级 MCP</a-option>
            <a-option value="qoder">Qoder（--mcp-config）</a-option>
            <a-option value="opencode">灵基（OPENCODE_CONFIG_CONTENT）</a-option>
            <a-option value="dsh">DSH（dsh-mcp-client patch）</a-option>
          </a-select>
          <template #extra>由 AI 中心声明注入方式；业务只提供 mcpServers 定义。dsh 需配合 dsh-mcp-client。</template>
        </a-form-item>
        <a-form-item label="默认 CLI 账号">
          <a-select
            :model-value="form.default_account_code ?? undefined"
            allow-clear
            allow-search
            :placeholder="defaultAccountPlaceholder"
            @update:model-value="onDefaultAccountChange"
          >
            <a-option v-for="a in filteredAccountOptions" :key="a.account_code" :value="a.account_code">
              {{ a.account_name || a.account_code }}（{{ a.account_code }} · {{ a.status }}）
            </a-option>
          </a-select>
          <template #extra>
            只显示与当前 Agent 编码匹配的账号：qoder-cli* 用 qoder 账号，lingeebuild*/lingee-build* 用灵基账号；
            任务未显式指定账号时使用；账号停用会导致该 Agent 调用失败，不会静默换号。
          </template>
        </a-form-item>
        <a-form-item label="健康检查命令"><a-input :model-value="form.health_check_cmd ?? undefined" placeholder="如：--help 或 --version" @update:model-value="(value: string) => { form.health_check_cmd = value }" /></a-form-item>
        <a-form-item label="技能挂载路径">
          <a-input :model-value="form.skill_mount_path ?? undefined" placeholder="如：.qoder/skills/{skill_code} 或 .kiro/skills/{skill_code}" @update:model-value="(value: string) => { form.skill_mount_path = value }" />
          <template #extra>执行时 Skill 文件会同步到 工作目录/{此路径} 下，{skill_code} 为占位符</template>
        </a-form-item>
        <a-form-item label="备注"><a-textarea :model-value="form.remark ?? undefined" :auto-size="{ minRows: 2, maxRows: 4 }" @update:model-value="(value: string) => { form.remark = value }" /></a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<style scoped>
.ai-agent-manage { padding: 0; }
.health-output { max-height: 200px; overflow: auto; font-size: 12px; white-space: pre-wrap; word-break: break-all; }
</style>
