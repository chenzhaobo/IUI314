/**
 * 「一键测试」派发：选安全测试环境 / Agent / 模型 / 账号，整批选中接口**一次**调用
 * `POST /sechub/scan/api-agent/run`（不再按项目组拆成多次）。
 *
 * 候选 >1 时后端会拆成单 API 任务入队，返回 batch_id + run_ids。
 */
import type { AiAgentOption, AiCliAccountOption } from '@/api/aiApis'
import type { ReleaseSecEnv } from '@/types/sechub-release'
import { Message } from '@arco-design/web-vue'
import { computed, ref, watch } from 'vue'
import { ApiAiAccount, ApiAiAgent } from '@/api/aiApis'
import { getAction } from '@/hooks/util/useRequest'

import { fetchSecEnvs, startAgentRun } from '../services/releaseService'

/** 本次派发的结果（整批一条） */
export interface BatchDispatchResult {
  ok: boolean
  message: string
  apiCount: number
  /** 单候选直接派发 */
  runId: string | null
  /** 多候选拆批 */
  batchId: string | null
  runIds: string[]
}

interface EnvOption {
  value: string
  label: string
}

/** Agent 可绑定的账号类型；null 表示本期没有可绑账号（与后端 agent_cli_kind 一致） */
function agentCliKind(agentCode?: string, agentType?: string): 'qoder' | 'lingeebuild' | null {
  const type = (agentType || '').trim().toLowerCase()
  if (type === 'qoder')
    return 'qoder'
  if (type === 'lingeebuild' || type === 'lingee-build')
    return 'lingeebuild'
  if (type === 'kiro' || type === 'dsh')
    return null
  const code = (agentCode || '').trim().toLowerCase()
  if (code.startsWith('qoder-cli'))
    return 'qoder'
  if (code.startsWith('lingeebuild') || code.startsWith('lingee-build'))
    return 'lingeebuild'
  return null
}

function parseModels(raw: string | null | undefined): string[] {
  if (!raw)
    return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  }
  catch {
    return []
  }
}

export function useAgentBatchRun() {
  const visible = ref(false)
  const envId = ref('')
  const envLoading = ref(false)
  const running = ref(false)
  const envs = ref<ReleaseSecEnv[]>([])
  const apiPaths = ref<string[]>([])
  const results = ref<BatchDispatchResult[]>([])

  const agents = ref<AiAgentOption[]>([])
  const accounts = ref<AiCliAccountOption[]>([])
  const agentCode = ref('')
  const model = ref('')
  const accountCode = ref('')

  const envOptions = computed<EnvOption[]>(() => envs.value.map(env => ({
    value: env.id,
    label: env.env_name ? `${env.env_name}（${env.env_type || env.id}）` : env.id,
  })))

  const agentOptions = computed(() => agents.value.map(agent => ({
    value: agent.agent_code,
    label: agent.agent_name || agent.agent_code,
  })))

  const currentAgent = computed(() => agents.value.find(agent => agent.agent_code === agentCode.value) ?? null)

  const modelOptions = computed(() => parseModels(currentAgent.value?.supported_models_json).map(value => ({ value, label: value })))

  /** 账号只列与当前 Agent 同 CLI 系且启用的，避免选一个必然失败的绑定 */
  const accountOptions = computed(() => {
    const kind = agentCliKind(currentAgent.value?.agent_code, currentAgent.value?.agent_type)
    if (!kind)
      return []
    return accounts.value
      .filter(account => account.status === 'active' && account.cli_kind.trim().toLowerCase() === kind)
      .map(account => ({
        value: account.account_code,
        label: account.account_name || account.account_code,
      }))
  })

  const totalApis = computed(() => apiPaths.value.length)

  /** 换 Agent 后模型/账号可能不再适用，清掉避免把上一个 Agent 的选择带过去 */
  watch(agentCode, () => {
    if (model.value && !modelOptions.value.some(option => option.value === model.value))
      model.value = ''
    if (accountCode.value && !accountOptions.value.some(option => option.value === accountCode.value))
      accountCode.value = ''
  })

  const successCount = computed(() => results.value.filter(item => item.ok).length)
  const failedCount = computed(() => results.value.filter(item => !item.ok).length)
  const hasSuccess = computed(() => results.value.some(item => item.ok))

  async function loadOptions() {
    envLoading.value = true
    try {
      const [envList, agentList, accountList] = await Promise.all([
        fetchSecEnvs(),
        getAction<AiAgentOption[]>(ApiAiAgent.options),
        getAction<AiCliAccountOption[]>(ApiAiAccount.options),
      ])
      envs.value = envList
      agents.value = Array.isArray(agentList) ? agentList : []
      accounts.value = Array.isArray(accountList) ? accountList : []
    }
    finally {
      envLoading.value = false
    }
  }

  /** 打开弹窗：按值快照本次要派发的接口，避免页面后续勾选变化影响文案 */
  function open(nextPaths: string[]) {
    apiPaths.value = [...nextPaths]
    envId.value = ''
    agentCode.value = ''
    model.value = ''
    accountCode.value = ''
    results.value = []
    visible.value = true
    void loadOptions()
  }

  function close() {
    visible.value = false
  }

  async function dispatch(): Promise<BatchDispatchResult[] | null> {
    if (!envId.value) {
      Message.warning('请选择安全测试环境')
      return null
    }
    if (!apiPaths.value.length) {
      Message.warning('没有选中任何接口')
      return null
    }
    running.value = true
    try {
      const res = await startAgentRun({
        secEnvId: envId.value,
        apiPaths: apiPaths.value,
        agentCode: agentCode.value || undefined,
        model: model.value || undefined,
        accountCode: accountCode.value || undefined,
      })
      const runIds = res?.run_ids ?? []
      const runId = res?.run_id ?? null
      const result: BatchDispatchResult = {
        ok: Boolean(runId || runIds.length),
        message: res?.message ?? '派发请求失败',
        apiCount: apiPaths.value.length,
        runId,
        batchId: res?.batch_id ?? null,
        runIds,
      }
      results.value = [result]
      return results.value
    }
    finally {
      running.value = false
    }
  }

  return {
    visible,
    envId,
    envLoading,
    running,
    envOptions,
    apiPaths,
    totalApis,
    results,
    successCount,
    failedCount,
    hasSuccess,
    agentCode,
    agentOptions,
    model,
    modelOptions,
    accountCode,
    accountOptions,
    open,
    close,
    dispatch,
  }
}
