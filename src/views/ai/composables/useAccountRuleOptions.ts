import type { Ref } from 'vue'
import type { ReleaseScopeOptions } from '@/types/sechub-release'
import { computed, onMounted, ref, watch } from 'vue'
import { ApiSysDictData } from '@/api/apis'
import { ApiPerfApp } from '@/api/perfApis'
import { getAction } from '@/hooks'
import { fetchScopeOptions } from '@/views/sechub/services/releaseScopeService'

export interface AccountRuleOption {
  value: string
  label: string
}

interface AccountRuleOptionInput {
  productLine: Ref<string>
  productDomains: Ref<string[]>
  businessAreas: Ref<string[]>
  apps: Ref<string[]>
}

function withSelected(options: AccountRuleOption[], selected: string[]): AccountRuleOption[] {
  const seen = new Set(options.map(item => item.value))
  const extras = selected.filter(value => value && !seen.has(value)).map(value => ({ value, label: value }))
  return extras.length ? [...options, ...extras] : options
}

/**
 * 账号匹配规则的维度下拉。
 *
 * 领域/业务领域/项目组来自发版范围树，随当前产品线加载；应用走元数据级联选项，
 * 输入关键字时远程搜索。用户已保存但不在当前选项里的值会保留为裸值，避免编辑时丢范围。
 */
export function useAccountRuleOptions(params: AccountRuleOptionInput) {
  const productLineOptions = ref<AccountRuleOption[]>([])
  const scopeOptions = ref<ReleaseScopeOptions | null>(null)
  const scopeLoading = ref(false)
  const appOptions = ref<AccountRuleOption[]>([])
  const appLoading = ref(false)
  let scopeSeq = 0
  let appSeq = 0

  const productLineSelectOptions = computed(() => withSelected(productLineOptions.value, [params.productLine.value]))

  const domainOptions = computed(() => {
    const items = (scopeOptions.value?.domains ?? [])
      .filter(domain => domain.name && domain.name !== '__none__')
      .map(domain => ({ value: domain.name, label: domain.name }))
    return withSelected(items, params.productDomains.value)
  })

  const businessAreaOptions = computed(() => {
    const selectedDomains = new Set(params.productDomains.value)
    const items: AccountRuleOption[] = []
    const seen = new Set<string>()
    for (const domain of scopeOptions.value?.domains ?? []) {
      if (selectedDomains.size && !selectedDomains.has(domain.name))
        continue
      for (const area of domain.business_areas) {
        if (!area.value || area.value === '__none__' || seen.has(area.value))
          continue
        seen.add(area.value)
        items.push({ value: area.value, label: area.label || area.value })
      }
    }
    return withSelected(items, params.businessAreas.value)
  })

  const projectGroupOptions = computed(() => {
    const selectedDomains = new Set(params.productDomains.value)
    const selectedAreas = new Set(params.businessAreas.value)
    const items: AccountRuleOption[] = []
    const seen = new Set<string>()
    for (const domain of scopeOptions.value?.domains ?? []) {
      if (selectedDomains.size && !selectedDomains.has(domain.name))
        continue
      for (const area of domain.business_areas) {
        if (selectedAreas.size && !selectedAreas.has(area.value))
          continue
        for (const group of area.project_groups) {
          if (!group.code || seen.has(group.code))
            continue
          seen.add(group.code)
          items.push({ value: group.code, label: group.name || group.code })
        }
      }
    }
    return items
  })

  const appSelectOptions = computed(() => withSelected(appOptions.value, params.apps.value))

  async function loadProductLines() {
    const rows = await getAction<Array<Record<string, string>>>(ApiSysDictData.getByType, { dict_type: 'perf_product_line' })
    productLineOptions.value = (Array.isArray(rows) ? rows : [])
      .filter(row => row.dict_value)
      .map(row => ({ value: row.dict_value, label: row.dict_label || row.dict_value }))
  }

  async function loadScopeOptions() {
    const ticket = ++scopeSeq
    scopeLoading.value = true
    try {
      const data = await fetchScopeOptions(params.productLine.value || undefined)
      if (ticket === scopeSeq && data)
        scopeOptions.value = data
    }
    finally {
      if (ticket === scopeSeq)
        scopeLoading.value = false
    }
  }

  async function loadApps() {
    const productLine = params.productLine.value || scopeOptions.value?.product_line
    if (!productLine) {
      appOptions.value = []
      return
    }
    const ticket = ++appSeq
    appLoading.value = true
    try {
      const data = await getAction<Array<Record<string, string>>>(ApiPerfApp.getList, { product_line: productLine })
      if (ticket === appSeq) {
        appOptions.value = (Array.isArray(data) ? data : [])
          .filter(row => row.app_number)
          .map(row => ({ value: row.app_number, label: row.app_name ? `${row.app_number} ${row.app_name}` : row.app_number }))
      }
    }
    finally {
      if (ticket === appSeq)
        appLoading.value = false
    }
  }

  function onAppPopupVisible(visible: boolean) {
    if (visible && !appOptions.value.length)
      void loadApps()
  }

  onMounted(() => {
    void loadProductLines()
    void loadScopeOptions()
  })

  watch(params.productLine, () => {
    appOptions.value = []
    void loadScopeOptions()
  })

  return {
    appLoading,
    appSelectOptions,
    businessAreaOptions,
    domainOptions,
    loadApps,
    onAppPopupVisible,
    productLineSelectOptions,
    projectGroupOptions,
    scopeLoading,
  }
}
