/**
 * 达标率看板 / 趋势共用的维度过滤（产品领域、业务领域、项目组、客户、产品版本、苍穹版本）。
 *
 * 客户 / 产品版本 / 苍穹版本由 `useCustomerVersionOptions` 统一管理，问题台账
 * 复用同一份远程搜索与级联逻辑；本文件只保留产品领域 → 业务领域 → 项目组的
 * 配置表级联。
 */
import { ref, type Ref } from 'vue'
import { ApiPerfCompliance, type DimensionOption } from '@/api/perfApis'
import { useGet } from '@/hooks'
import { useCustomerVersionOptions } from './useCustomerVersionOptions'

interface UseComplianceFiltersOptions {
  /** 任一过滤值变化后触发页面重载（树 / 明细 / 趋势） */
  onChange?: () => void
}

export function useComplianceFilters(productLine: Ref<string>, options: UseComplianceFiltersOptions = {}) {
  const { onChange } = options
  const customerVersion = useCustomerVersionOptions(productLine, onChange)

  const productDomain = ref('')
  const businessArea = ref('')
  const projectGroupCode = ref('')

  const productDomainOptions = ref<DimensionOption[]>([])
  const businessAreaOptions = ref<DimensionOption[]>([])
  const projectGroupOptions = ref<DimensionOption[]>([])

  const toOptions = (data: DimensionOption[] | undefined): DimensionOption[] => (Array.isArray(data) ? data : [])

  // ── 项目组体系选项（产品领域 → 业务领域 → 项目组 级联） ─────────────
  const productDomainPayload = ref<Record<string, unknown>>({ level: 'product_domain', product_line: productLine.value })
  const { execute: fetchProductDomains } = useGet<DimensionOption[]>(ApiPerfCompliance.dimensionOptions, productDomainPayload, {
    immediate: true,
    onSuccess(d) { productDomainOptions.value = toOptions(d) },
  })

  const businessAreaPayload = ref<Record<string, unknown>>({ level: 'business_area', product_line: productLine.value })
  const { execute: fetchBusinessAreas } = useGet<DimensionOption[]>(ApiPerfCompliance.dimensionOptions, businessAreaPayload, {
    immediate: true,
    onSuccess(d) { businessAreaOptions.value = toOptions(d) },
  })

  const projectGroupPayload = ref<Record<string, unknown>>({ level: 'project_group', product_line: productLine.value })
  const { execute: fetchProjectGroups } = useGet<DimensionOption[]>(ApiPerfCompliance.dimensionOptions, projectGroupPayload, {
    immediate: true,
    onSuccess(d) { projectGroupOptions.value = toOptions(d) },
  })

  function reloadBusinessAreaOptions() {
    businessAreaPayload.value = {
      level: 'business_area',
      product_line: productLine.value,
      ...(productDomain.value ? { product_domain: productDomain.value } : {}),
    }
    fetchBusinessAreas()
  }

  function reloadProjectGroupOptions() {
    projectGroupPayload.value = {
      level: 'project_group',
      product_line: productLine.value,
      ...(productDomain.value ? { product_domain: productDomain.value } : {}),
      ...(businessArea.value ? { business_area: businessArea.value } : {}),
    }
    fetchProjectGroups()
  }

  /**
   * 产品线切换后重载全部选项。筛选值由调用方先 resetFilters（或自行清空），
   * 避免旧产品线的客户/版本留在下拉里误导选择。
   */
  function reloadDimensionOptions() {
    productDomainPayload.value = { level: 'product_domain', product_line: productLine.value }
    fetchProductDomains()
    businessAreaPayload.value = { level: 'business_area', product_line: productLine.value }
    fetchBusinessAreas()
    projectGroupPayload.value = { level: 'project_group', product_line: productLine.value }
    fetchProjectGroups()
    customerVersion.reloadOptions()
  }

  // ── 过滤值变化 ────────────────────────────────────────────
  function onProductDomainFilterChange() {
    businessArea.value = ''
    projectGroupCode.value = ''
    reloadBusinessAreaOptions()
    reloadProjectGroupOptions()
    onChange?.()
  }

  function onBusinessAreaFilterChange() {
    projectGroupCode.value = ''
    reloadProjectGroupOptions()
    onChange?.()
  }

  /** 非空过滤值 → 请求参数（空值不带，避免后端把它当成过滤条件） */
  function dimFilterParams(): Record<string, string> {
    const params: Record<string, string> = {}
    if (productDomain.value)
      params.product_domain = productDomain.value
    if (businessArea.value)
      params.business_area = businessArea.value
    if (projectGroupCode.value)
      params.project_group_code = projectGroupCode.value
    return { ...params, ...customerVersion.dimensionParams() }
  }

  /** 清空全部过滤值并重载选项（产品线切换 / 重置按钮） */
  function resetFilters() {
    productDomain.value = ''
    businessArea.value = ''
    projectGroupCode.value = ''
    customerVersion.reset()
    reloadDimensionOptions()
  }

  return {
    productDomain,
    businessArea,
    projectGroupCode,
    ...customerVersion,
    productDomainOptions,
    businessAreaOptions,
    projectGroupOptions,
    onProductDomainFilterChange,
    onBusinessAreaFilterChange,
    dimFilterParams,
    resetFilters,
    reloadDimensionOptions,
  }
}
