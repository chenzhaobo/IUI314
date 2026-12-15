/**
 * Agent / 模型 / 账号 选择器共用逻辑：选项加载、模型随 Agent 联动、账号按 CLI 系过滤。
 */
import type { AiAgentOption, AiCliAccountOption } from '@/api/aiApis'
import { computed, ref, watch } from 'vue'
import { ApiAiAccount, ApiAiAgent } from '@/api/aiApis'
import { getAction } from '@/hooks'

import { agentCliKind, parseModels } from '../components/apiAgentShared'

export function useAgentChoices() {
  const agents = ref<AiAgentOption[]>([])
  const accounts = ref<AiCliAccountOption[]>([])
  const agentCode = ref('')
  const model = ref('')
  const accountCode = ref('')
  const optionsLoading = ref(false)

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
      .map(account => ({ value: account.account_code, label: account.account_name || account.account_code }))
  })

  watch(agentCode, () => {
    if (model.value && !modelOptions.value.some(option => option.value === model.value))
      model.value = ''
    if (accountCode.value && !accountOptions.value.some(option => option.value === accountCode.value))
      accountCode.value = ''
  })

  async function loadOptions() {
    optionsLoading.value = true
    try {
      const [agentList, accountList] = await Promise.all([
        getAction<AiAgentOption[]>(ApiAiAgent.options),
        getAction<AiCliAccountOption[]>(ApiAiAccount.options),
      ])
      agents.value = Array.isArray(agentList) ? agentList : []
      accounts.value = Array.isArray(accountList) ? accountList : []
    }
    finally {
      optionsLoading.value = false
    }
  }

  function reset() {
    agentCode.value = ''
    model.value = ''
    accountCode.value = ''
  }

  return {
    agents,
    accounts,
    agentCode,
    model,
    accountCode,
    optionsLoading,
    agentOptions,
    modelOptions,
    accountOptions,
    loadOptions,
    reset,
  }
}
