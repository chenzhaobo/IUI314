import type { AiAccountResolution } from '@/api/aiApis'
import { ref } from 'vue'
import { ApiAiAccount } from '@/api/aiApis'
import { ErrorFlag } from '@/api/apis'
import { useGet } from '@/hooks'

export interface AccountResolveInput {
  agent_code: string
  product_line?: string
  product_domain?: string
  business_area?: string
  project_group?: string
  app?: string
}

/** 业务弹窗懒加载账号规则；空 agent_code 不请求。 */
export function useAccountResolve() {
  const payload = ref<Record<string, string>>({})
  const { data, isFetching, execute } = useGet<AiAccountResolution>(ApiAiAccount.resolve, payload, { immediate: false })

  async function resolve(input: AccountResolveInput): Promise<AiAccountResolution | null> {
    if (!input.agent_code.trim())
      return null
    payload.value = {
      agent_code: input.agent_code.trim(),
      ...(input.product_line?.trim() ? { product_line: input.product_line.trim() } : {}),
      ...(input.product_domain?.trim() ? { product_domain: input.product_domain.trim() } : {}),
      ...(input.business_area?.trim() ? { business_area: input.business_area.trim() } : {}),
      ...(input.project_group?.trim() ? { project_group: input.project_group.trim() } : {}),
      ...(input.app?.trim() ? { app: input.app.trim() } : {}),
    }
    await execute()
    // afterFetch 在业务 code != 200 时把 data 置成 ErrorFlag 字符串，与声明类型不符
    return data.value && (data.value as unknown as string) !== ErrorFlag ? data.value : null
  }

  return { resolution: data, resolving: isFetching, resolve }
}
