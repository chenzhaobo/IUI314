/**
 * 客户 / 产品版本 / 苍穹版本的下拉选项与远程搜索。
 *
 * 从 `useComplianceFilters` 抽出，供达标率看板与问题台账共用：
 * 客户与版本都是多选，选项走 `keyword + limit` 远程搜索；版本选项按已选客户级联收窄。
 */
import { computed, onUnmounted, ref, type Ref } from 'vue'
import { ApiPerfCompliance, type DimensionOption } from '@/api/perfApis'
import { useGet } from '@/hooks'

const CUSTOMER_OPTION_LIMIT = 200
const VERSION_OPTION_LIMIT = 200
const SEARCH_DEBOUNCE_MS = 300

type VersionLevel = 'product_version' | 'cosmic_version'

export function useCustomerVersionOptions(productLine: Ref<string>, onChange?: () => void, needsProcessing?: Ref<string>) {
  const customer = ref<string[]>([])
  const productVersion = ref<string[]>([])
  const cosmicVersion = ref<string[]>([])

  const customerOptions = ref<DimensionOption[]>([])
  const productVersionOptions = ref<DimensionOption[]>([])
  const cosmicVersionOptions = ref<DimensionOption[]>([])

  const toOptions = (data: DimensionOption[] | undefined): DimensionOption[] => (Array.isArray(data) ? data : [])
  // “需要处理”筛选值（1/0），空串表示全部、不作为请求条件
  const needsProcessingParam = (): Record<string, string> =>
    needsProcessing?.value ? { needs_processing: needsProcessing.value } : {}

  const customerPayload = ref<Record<string, unknown>>({
    level: 'customer',
    product_line: productLine.value,
    keyword: '',
    limit: CUSTOMER_OPTION_LIMIT,
    ...needsProcessingParam(),
  })
  const { execute: fetchCustomers, isFetching: customerLoading } = useGet<DimensionOption[]>(ApiPerfCompliance.dimensionOptions, customerPayload, {
    immediate: true,
    onSuccess(d) { customerOptions.value = toOptions(d) },
  })

  const productVersionPayload = ref<Record<string, unknown>>({
    level: 'product_version',
    product_line: productLine.value,
    keyword: '',
    limit: VERSION_OPTION_LIMIT,
    ...needsProcessingParam(),
  })
  const { execute: fetchProductVersions, isFetching: productVersionLoading } = useGet<DimensionOption[]>(ApiPerfCompliance.dimensionOptions, productVersionPayload, {
    immediate: true,
    onSuccess(d) { productVersionOptions.value = toOptions(d) },
  })

  const cosmicVersionPayload = ref<Record<string, unknown>>({
    level: 'cosmic_version',
    product_line: productLine.value,
    keyword: '',
    limit: VERSION_OPTION_LIMIT,
    ...needsProcessingParam(),
  })
  const { execute: fetchCosmicVersions, isFetching: cosmicVersionLoading } = useGet<DimensionOption[]>(ApiPerfCompliance.dimensionOptions, cosmicVersionPayload, {
    immediate: true,
    onSuccess(d) { cosmicVersionOptions.value = toOptions(d) },
  })

  const versionLoading = computed(() => productVersionLoading.value || cosmicVersionLoading.value)

  function versionPayload(level: VersionLevel, keyword = ''): Record<string, unknown> {
    return {
      level,
      product_line: productLine.value,
      keyword: keyword.trim(),
      limit: VERSION_OPTION_LIMIT,
      ...(customer.value.length ? { customer: customer.value.join(',') } : {}),
      ...needsProcessingParam(),
    }
  }

  function loadVersionOptions(level: VersionLevel, keyword = '') {
    if (level === 'product_version') {
      productVersionPayload.value = versionPayload(level, keyword)
      fetchProductVersions()
    }
    else {
      cosmicVersionPayload.value = versionPayload(level, keyword)
      fetchCosmicVersions()
    }
  }

  function reloadOptions() {
    customerPayload.value = {
      level: 'customer',
      product_line: productLine.value,
      keyword: '',
      limit: CUSTOMER_OPTION_LIMIT,
      ...needsProcessingParam(),
    }
    fetchCustomers()
    loadVersionOptions('product_version')
    loadVersionOptions('cosmic_version')
  }

  function reset() {
    customer.value = []
    productVersion.value = []
    cosmicVersion.value = []
  }

  function onCustomerFilterChange() {
    productVersion.value = []
    cosmicVersion.value = []
    loadVersionOptions('product_version')
    loadVersionOptions('cosmic_version')
    onChange?.()
  }

  function onVersionFilterChange() {
    onChange?.()
  }

  // ── 远程搜索（防抖，避免每敲一个字都打后端） ──────────────────────
  let customerTimer: ReturnType<typeof setTimeout> | null = null
  let productVersionTimer: ReturnType<typeof setTimeout> | null = null
  let cosmicVersionTimer: ReturnType<typeof setTimeout> | null = null

  function searchCustomerOptions(keyword: string) {
    if (customerTimer)
      clearTimeout(customerTimer)
    customerTimer = setTimeout(() => {
      customerPayload.value = { ...customerPayload.value, keyword: keyword.trim() }
      fetchCustomers()
    }, SEARCH_DEBOUNCE_MS)
  }

  function searchProductVersionOptions(keyword: string) {
    if (productVersionTimer)
      clearTimeout(productVersionTimer)
    productVersionTimer = setTimeout(() => loadVersionOptions('product_version', keyword), SEARCH_DEBOUNCE_MS)
  }

  function searchCosmicVersionOptions(keyword: string) {
    if (cosmicVersionTimer)
      clearTimeout(cosmicVersionTimer)
    cosmicVersionTimer = setTimeout(() => loadVersionOptions('cosmic_version', keyword), SEARCH_DEBOUNCE_MS)
  }

  onUnmounted(() => {
    if (customerTimer)
      clearTimeout(customerTimer)
    if (productVersionTimer)
      clearTimeout(productVersionTimer)
    if (cosmicVersionTimer)
      clearTimeout(cosmicVersionTimer)
  })

  /** 非空选择 → 请求参数（空值不带，避免后端把它当成过滤条件） */
  function dimensionParams(): Record<string, string> {
    const params: Record<string, string> = {}
    if (customer.value.length)
      params.customer = customer.value.join(',')
    if (productVersion.value.length)
      params.product_version = productVersion.value.join(',')
    if (cosmicVersion.value.length)
      params.cosmic_version = cosmicVersion.value.join(',')
    return params
  }

  return {
    customer,
    productVersion,
    cosmicVersion,
    customerOptions,
    productVersionOptions,
    cosmicVersionOptions,
    customerLoading,
    versionLoading,
    onCustomerFilterChange,
    onVersionFilterChange,
    searchCustomerOptions,
    searchProductVersionOptions,
    searchCosmicVersionOptions,
    reloadOptions,
    reset,
    dimensionParams,
  }
}
