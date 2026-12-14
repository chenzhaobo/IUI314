<script setup lang="ts">
import type { AiAgentOption, AiCliAccountOption } from '@/api/aiApis'
import type { AgentCandidate, AgentCustomAuditOverview } from '@/types/api-agent'
import type { TaskDetail } from '@/views/sechub/composables/customApiTaskTypes'
import { Message } from '@arco-design/web-vue'
import { MdPreview } from 'md-editor-v3'
import { computed, onMounted, ref, watch } from 'vue'
import { ApiAiAccount, ApiAiAgent } from '@/api/aiApis'
import { ApiSecCustomApiTask, ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
import { formatTime, getAction, postAction } from '@/hooks'
import { agentCliKind, CUSTOM_AUDIT_HINT, customAuditStatusMeta, parseModels } from '../apiAgentShared'
import 'md-editor-v3/lib/style.css'

const props = defineProps<{
  overview?: AgentCustomAuditOverview | null
  candidates: AgentCandidate[]
  runId: string
}>()

const emit = defineEmits<{ triggered: [] }>()

// 内联报告弹窗：按 task_id 取任务详情与报告 md，关闭后可再次打开（不再依赖路由同址）
const reportVisible = ref(false)
const reportLoading = ref(false)
const reportTaskId = ref('')
const reportDetail = ref<TaskDetail | null>(null)

const reportTask = computed(() => reportDetail.value?.task || null)
const reportMd = computed(() => reportTask.value?.report_md || '')
const counts = computed(() => {
  const items = reportDetail.value?.items || []
  const confirmed = items.filter(i => i.verdict === 'confirmed').length
  const high = items.filter(i => i.verdict === 'confirmed' && i.severity === 'high').length
  const excluded = items.filter(i => i.verdict === 'excluded').length
  return { total: items.length, confirmed, high, excluded }
})

async function openReport(taskId: string) {
  reportTaskId.value = taskId
  reportDetail.value = null
  reportVisible.value = true
  reportLoading.value = true
  try {
    reportDetail.value = await getAction<TaskDetail>(ApiSecCustomApiTask.detail, { task_id: taskId })
  }
  finally {
    reportLoading.value = false
  }
}

// ── 手动触发补审 ────────────────────────────────────────
const agents = ref<AiAgentOption[]>([])
const accounts = ref<AiCliAccountOption[]>([])
const agentCode = ref('')
const model = ref('')
const accountCode = ref('')
const triggering = ref(false)

const currentAgent = computed(() => agents.value.find(agent => agent.agent_code === agentCode.value) ?? null)
const agentOptions = computed(() => agents.value.map(agent => ({ value: agent.agent_code, label: agent.agent_name || agent.agent_code })))
const modelOptions = computed(() => parseModels(currentAgent.value?.supported_models_json).map(value => ({ value, label: value })))
/** 账号只列与当前 Agent 同 CLI 系且启用的，避免选一个必然失败的绑定 */
const accountOptions = computed(() => {
  const kind = agentCliKind(currentAgent.value?.agent_code, currentAgent.value?.agent_type)
  if (!kind)
    return []
  return accounts.value
    .filter(account => account.status === 'active' && account.cli_kind.trim().toLowerCase() === kind)
    .map(account => ({ value: account.account_code, label: account.account_name || account.account_code }))
})

/** 换 Agent 后模型/账号可能不再适用，清掉避免把上一个 Agent 的选择带过去 */
watch(agentCode, () => {
  if (model.value && !modelOptions.value.some(option => option.value === model.value))
    model.value = ''
  if (accountCode.value && !accountOptions.value.some(option => option.value === accountCode.value))
    accountCode.value = ''
})

onMounted(async () => {
  const [agentList, accountList] = await Promise.all([
    getAction<AiAgentOption[]>(ApiAiAgent.options),
    getAction<AiCliAccountOption[]>(ApiAiAccount.options),
  ])
  agents.value = Array.isArray(agentList) ? agentList : []
  accounts.value = Array.isArray(accountList) ? accountList : []
})

async function triggerAudit() {
  triggering.value = true
  const res = await postAction<{ triggered?: unknown[], reused?: unknown[], waiting?: unknown[], skipped?: unknown[] }>(
    resolveStaticScanApi(ApiSecScan.apiAgentCustomAuditTrigger, { run_id: props.runId }),
    {
      agent_code: agentCode.value || undefined,
      model: model.value || undefined,
      account_code: accountCode.value || undefined,
    },
  )
  triggering.value = false
  if (res === null)
    return
  const count = (list?: unknown[]) => list?.length ?? 0
  Message.success(`补审已触发：新建 ${count(res.triggered)} / 复用 ${count(res.reused)} / 进行中 ${count(res.waiting)} / 跳过 ${count(res.skipped)}`)
  emit('triggered')
}
</script>

<template>
  <div>
    <a-alert type="info" class="hint-alert">
      {{ CUSTOM_AUDIT_HINT }}
    </a-alert>
    <a-space wrap class="trigger-bar">
      <a-select v-model="agentCode" :options="agentOptions" placeholder="Agent（留空=按配置）" allow-clear style="width: 200px" />
      <a-select v-model="model" :options="modelOptions" placeholder="模型（留空=Agent 默认）" allow-clear style="width: 240px" />
      <a-select v-model="accountCode" :options="accountOptions" placeholder="账号（留空=自动）" allow-clear style="width: 200px" />
      <a-button type="primary" :loading="triggering" @click="triggerAudit">
        触发补审
      </a-button>
    </a-space>
    <a-alert type="normal" class="trigger-hint">
      手动触发只针对本批「尚无可用审计、也没在补审中」的候选；已有结论的会复用，正在跑的会跳过，单次最多 20 个 API。
    </a-alert>
    <a-space wrap class="counts">
      <a-tag color="green">
        可用审计 {{ overview?.counts.usable ?? 0 }}
      </a-tag>
      <a-tag color="blue">
        补审中 {{ overview?.counts.pending ?? 0 }}
      </a-tag>
      <a-tag color="gray">
        未补审 {{ overview?.counts.none ?? 0 }}
      </a-tag>
    </a-space>

    <a-divider orientation="left">
      关联补审任务
    </a-divider>
    <a-table :data="overview?.tasks || []" :pagination="false" row-key="task_id" size="small">
      <template #columns>
        <a-table-column title="任务" data-index="name" ellipsis tooltip />
        <a-table-column title="状态" data-index="status" :width="100" />
        <a-table-column title="API 数" data-index="api_count" :width="80" />
        <a-table-column title="开始" :width="150">
          <template #cell="{ record }">
            {{ formatTime(record.started_at) }}
          </template>
        </a-table-column>
        <a-table-column title="结束" :width="150">
          <template #cell="{ record }">
            {{ formatTime(record.finished_at) }}
          </template>
        </a-table-column>
        <a-table-column title="失败原因" data-index="error_message" ellipsis tooltip />
        <a-table-column title="操作" :width="110">
          <template #cell="{ record }">
            <a-button size="mini" type="text" status="success" @click="openReport(record.task_id)">
              查看报告
            </a-button>
          </template>
        </a-table-column>
      </template>
      <template #empty>
        <a-empty description="本派发未关联补审任务" />
      </template>
    </a-table>

    <a-divider orientation="left">
      候选 API
    </a-divider>
    <a-table :data="candidates" :pagination="false" row-key="api_path" size="small">
      <template #columns>
        <a-table-column title="API" data-index="api_path" ellipsis tooltip />
        <a-table-column title="方法" data-index="http_method" :width="80" />
        <a-table-column title="dev_mode" data-index="dev_mode" :width="90" />
        <a-table-column title="thirdapp" data-index="thirdapp_auth" :width="90" />
        <a-table-column title="应用" data-index="app_number" :width="100" />
        <a-table-column :width="110">
          <template #title>
            <a-tooltip :content="CUSTOM_AUDIT_HINT">
              <span>静态补审</span>
            </a-tooltip>
          </template>
          <template #cell="{ record }">
            <a-tooltip :content="record.custom_audit?.ai_summary || CUSTOM_AUDIT_HINT">
              <a-tag :color="customAuditStatusMeta(record.custom_audit_status).color">
                {{ customAuditStatusMeta(record.custom_audit_status).label }}
              </a-tag>
            </a-tooltip>
          </template>
        </a-table-column>
      </template>
    </a-table>

    <a-modal v-model:visible="reportVisible" :width="900" :footer="false" title="补审任务报告" unmount-on-close>
      <a-spin :loading="reportLoading" style="display: block">
        <a-descriptions v-if="reportTask" :column="4" size="small" bordered class="report-head">
          <a-descriptions-item label="任务" :span="2">
            {{ reportTask.name }}
          </a-descriptions-item>
          <a-descriptions-item label="状态">
            {{ reportTask.status }}
          </a-descriptions-item>
          <a-descriptions-item label="API 数">
            {{ reportTask.api_count }}
          </a-descriptions-item>
          <a-descriptions-item label="发现问题">
            {{ counts.confirmed }}
          </a-descriptions-item>
          <a-descriptions-item label="确认高危">
            {{ counts.high }}
          </a-descriptions-item>
          <a-descriptions-item label="已排除">
            {{ counts.excluded }}
          </a-descriptions-item>
          <a-descriptions-item label="共扫描">
            {{ counts.total }}
          </a-descriptions-item>
        </a-descriptions>
        <a-alert v-if="reportTask?.error_message" type="error" class="report-head">
          {{ reportTask.error_message }}
        </a-alert>
        <div v-if="reportMd" class="report-body">
          <MdPreview :editor-id="`custom-audit-${reportTaskId}`" :model-value="reportMd" />
        </div>
        <a-empty v-else-if="!reportLoading" description="该任务暂无报告" />
      </a-spin>
    </a-modal>
  </div>
</template>

<style scoped>
.hint-alert { margin-bottom: 12px; }
.trigger-bar { margin-bottom: 8px; }
.trigger-hint { margin-bottom: 12px; }
.counts { margin-bottom: 4px; }
.report-head { margin-bottom: 12px; }
.report-body {
  max-height: 60vh;
  overflow-y: auto;
  overflow-x: hidden;
}
</style>
