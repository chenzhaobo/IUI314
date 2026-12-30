/**
 * 「发版范围筛选」纯规则：下拉级联、联动重置、范围 query 与范围说明。
 *
 * 独立成模块（同 `releaseCoverageRules.ts`）是为了能脱离 Vue / 请求层单测；
 * 后续其他发版页面复用同一套规则。
 */
import type {
  ReleaseScopeGroup,
  ReleaseScopeOptions,
  ReleaseScopeQuery,
  ReleaseTreeScope,
} from '@/types/sechub-release'

/** 未归属哨兵（产品领域 / 业务领域 / 项目组 / 应用 / 处理人通用） */
export const SCOPE_NONE = '__none__'

/** 范围筛选项（产品线 / 迭代 / 产品领域 / 业务领域 / 项目组） */
export interface ScopeOptionItem {
  value: string
  label: string
}

/** 范围筛选当前选择 */
export interface ReleaseScopeSelection {
  productLine: string
  iterationId: string
  productDomain: string
  businessArea: string
  projectGroup: string
  appNumber: string
  handler: string
  /** 只看处理人是我；用 `toggleMine` 单独切换 */
  mine: boolean
}

/** 可被用户切换的字符串范围字段（mine 不在其中） */
export type ReleaseScopeField
  = | 'productLine'
    | 'iterationId'
    | 'productDomain'
    | 'businessArea'
    | 'projectGroup'
    | 'appNumber'
    | 'handler'

/** 按项目组反查到的上级范围 */
export interface LocatedProjectGroup {
  productDomain: string
  businessArea: string
  group: ReleaseScopeGroup
}

export function productLineOptionsOf(options: ReleaseScopeOptions | null): ScopeOptionItem[] {
  return (options?.product_lines ?? []).map(item => ({ value: item.value, label: item.label }))
}

export function iterationOptionsOf(options: ReleaseScopeOptions | null): ScopeOptionItem[] {
  return (options?.iterations ?? []).map(item => ({
    value: item.id,
    label: `${item.name}（${item.code}）`,
  }))
}

export function domainOptionsOf(options: ReleaseScopeOptions | null): ScopeOptionItem[] {
  return (options?.domains ?? []).map(item => ({ value: item.name, label: item.name }))
}

/**
 * 业务领域 / 项目组级联所依据的产品领域。
 *
 * 显式选择优先；未选择时，后端生效的默认领域（或选项树里唯一的领域）只有一个，
 * 就把它当作已选，避免「默认：集团财务」状态下业务领域下拉被禁用。
 * 默认领域有多个时无法确定级联来源，返回空串。
 */
export function cascadeDomainOf(
  options: ReleaseScopeOptions | null,
  productDomain: string,
  effectiveDomains: string[],
): string {
  if (productDomain)
    return productDomain
  const candidates = effectiveDomains.length
    ? effectiveDomains
    : (options?.domains ?? []).map(item => item.name)
  if (candidates.length !== 1)
    return ''
  const only = candidates[0] ?? ''
  return (options?.domains ?? []).some(item => item.name === only) ? only : ''
}

export function businessAreaOptionsOf(
  options: ReleaseScopeOptions | null,
  productDomain: string,
): ScopeOptionItem[] {
  const domain = options?.domains.find(item => item.name === productDomain)
  return (domain?.business_areas ?? []).map(item => ({ value: item.value, label: item.label }))
}

export function projectGroupOptionsOf(
  options: ReleaseScopeOptions | null,
  productDomain: string,
  businessArea: string,
): ScopeOptionItem[] {
  const domain = options?.domains.find(item => item.name === productDomain)
  const area = domain?.business_areas.find(item => item.value === businessArea)
  return (area?.project_groups ?? []).map(item => ({ value: item.code, label: item.name }))
}

/**
 * 项目组平铺下拉：优先用后端新增的 `project_groups`（带 id/code/name，全产品线），
 * 缺失时回退到领域树里去重后的项目组。
 */
export function projectGroupFilterOptionsOf(options: ReleaseScopeOptions | null): ScopeOptionItem[] {
  const direct = options?.project_groups ?? []
  if (direct.length) {
    const seen = new Set<string>()
    const result: ScopeOptionItem[] = []
    for (const group of direct) {
      const value = (group.code || group.id || '').trim()
      if (!value || seen.has(value))
        continue
      seen.add(value)
      const name = (group.name || value).trim()
      result.push({ value, label: name === value ? name : `${name}（${value}）` })
    }
    return result
  }
  const seen = new Set<string>()
  const result: ScopeOptionItem[] = []
  for (const domain of options?.domains ?? []) {
    for (const area of domain.business_areas) {
      for (const group of area.project_groups) {
        const value = group.code.trim()
        if (!value || seen.has(value))
          continue
        seen.add(value)
        const name = group.name.trim() || value
        result.push({ value, label: name === value ? name : `${name}（${value}）` })
      }
    }
  }
  return result
}

/** 缺省迭代：当前进行中，没有则首项 */
export function defaultIterationIdOf(options: ReleaseScopeOptions | null): string {
  return options?.current_id ?? options?.iterations[0]?.id ?? ''
}

/** 从两级树之外反查项目组所属的产品领域 / 业务领域 */
export function locateProjectGroup(
  options: ReleaseScopeOptions | null,
  code: string,
): LocatedProjectGroup | null {
  for (const domain of options?.domains ?? []) {
    for (const area of domain.business_areas) {
      const group = area.project_groups.find(item => item.code === code)
      if (group)
        return { productDomain: domain.name, businessArea: area.value, group }
    }
  }
  return null
}

/**
 * 切换上级后需要清空的下级字段。
 *
 * - 产品线：迭代重置为新产品线的 current_id，领域 / 业务领域 / 项目组 / 应用 / 处理人清空；
 * - 产品领域：业务领域 / 项目组 / 应用清空；
 * - 业务领域：项目组 / 应用清空；
 * - 项目组：应用清空；
 * - 迭代 / 应用 / 处理人：不改动其他字段。
 */
export function resetOnFieldChange(
  field: ReleaseScopeField,
  options: ReleaseScopeOptions | null,
): Partial<ReleaseScopeSelection> {
  if (field === 'productLine') {
    return {
      iterationId: defaultIterationIdOf(options),
      productDomain: '',
      businessArea: '',
      projectGroup: '',
      appNumber: '',
      handler: '',
    }
  }
  if (field === 'productDomain')
    return { businessArea: '', projectGroup: '', appNumber: '' }
  if (field === 'businessArea')
    return { projectGroup: '', appNumber: '' }
  if (field === 'projectGroup')
    return { appNumber: '' }
  return {}
}

/**
 * 校正来自路由 query 的选择：项目组先反查补齐上级，再校验领域 / 业务领域 / 项目组
 * 是否仍在选项树里，无效值清空；迭代无效或为空时回退 current_id。
 * `__none__`（未归属）没有选项项，但它是合法选择，不能清掉。
 */
export function normalizeScopeSelection(
  selection: ReleaseScopeSelection,
  options: ReleaseScopeOptions | null,
): ReleaseScopeSelection {
  let { iterationId, productDomain, businessArea, projectGroup } = selection

  const domains = options?.domains ?? []
  if (
    productDomain
    && productDomain !== SCOPE_NONE
    && !domains.some(item => item.name === productDomain)
  ) {
    productDomain = ''
    businessArea = ''
  }
  if (projectGroup && projectGroup !== SCOPE_NONE) {
    const located = locateProjectGroup(options, projectGroup)
    if (!located) {
      projectGroup = ''
    }
    else {
      if (!productDomain)
        productDomain = located.productDomain
      if (!businessArea)
        businessArea = located.businessArea
    }
  }
  if (
    businessArea
    && productDomain !== SCOPE_NONE
    && !businessAreaOptionsOf(options, productDomain).some(item => item.value === businessArea)
  ) {
    businessArea = ''
    projectGroup = ''
  }
  if (
    projectGroup
    && projectGroup !== SCOPE_NONE
    && !projectGroupOptionsOf(options, productDomain, businessArea).some(item => item.value === projectGroup)
  ) {
    projectGroup = ''
  }

  const iterationExists = (options?.iterations ?? []).some(item => item.id === iterationId)
  if (!iterationId || !iterationExists)
    iterationId = defaultIterationIdOf(options)

  return {
    productLine: selection.productLine,
    iterationId,
    productDomain,
    businessArea,
    projectGroup,
    appNumber: selection.appNumber,
    handler: selection.handler,
    mine: selection.mine,
  }
}

/** 范围 query（空值不下发） */
export function buildScopeQuery(selection: ReleaseScopeSelection): ReleaseScopeQuery {
  const query: ReleaseScopeQuery = {}
  if (selection.productLine)
    query.product_line = selection.productLine
  if (selection.iterationId)
    query.iteration_id = selection.iterationId
  if (selection.productDomain)
    query.product_domains = selection.productDomain
  if (selection.businessArea)
    query.business_area = selection.businessArea
  if (selection.projectGroup)
    query.project_group = selection.projectGroup
  if (selection.appNumber)
    query.app_number = selection.appNumber
  if (selection.handler)
    query.handler = selection.handler
  if (selection.mine)
    query.mine = true
  return query
}

/** 当前选择对应的左树范围（只含非空字段，用于树高亮；规则由页面自己管） */
export function structuralScopeOf(selection: ReleaseScopeSelection): ReleaseTreeScope {
  const scope: ReleaseTreeScope = {}
  if (selection.productDomain)
    scope.product_domain = selection.productDomain
  if (selection.businessArea)
    scope.business_area = selection.businessArea
  if (selection.projectGroup)
    scope.project_group = selection.projectGroup
  if (selection.appNumber)
    scope.app_number = selection.appNumber
  if (selection.handler)
    scope.handler = selection.handler
  return scope
}

/** 只需要产品线的页面（发版报告 / 白名单 / 发版检查）的 query */
export function buildProductLineQuery(productLine: string): ReleaseScopeQuery {
  const line = productLine.trim()
  return line ? { product_line: line } : {}
}

/**
 * 当前范围文字说明。
 *
 * 产品领域未显式选择时回显后端生效领域（coverage 的 `scope.product_domains`），
 * 即后端配置的默认领域，避免下拉空白时看不出实际过滤范围。
 */
export function scopeSummaryText(
  selection: ReleaseScopeSelection,
  options: ReleaseScopeOptions | null,
  effectiveDomains: string[],
  /** 选项树里查不到项目组时的显示名（来自左树节点） */
  groupLabel = '',
): string {
  const parts: string[] = []
  const line = productLineOptionsOf(options).find(item => item.value === selection.productLine)
  if (line)
    parts.push(`产品线：${line.label}`)

  const iteration = (options?.iterations ?? []).find(item => item.id === selection.iterationId)
  if (iteration)
    parts.push(`迭代：${iteration.name}（${iteration.code}）`)

  const domainText = selection.productDomain === SCOPE_NONE
    ? '未归属'
    : selection.productDomain
      || (effectiveDomains.length ? `${effectiveDomains.join('、')}（默认）` : '')
  if (domainText)
    parts.push(`产品领域：${domainText}`)

  if (selection.businessArea) {
    const area = (options?.domains ?? [])
      .flatMap(domain => domain.business_areas)
      .find(item => item.value === selection.businessArea)
    const label = area?.label ?? (selection.businessArea === SCOPE_NONE ? '未归属' : selection.businessArea)
    parts.push(`业务领域：${label}`)
  }

  if (selection.projectGroup) {
    const located = locateProjectGroup(options, selection.projectGroup)
    const name = selection.projectGroup === SCOPE_NONE
      ? '未归属'
      : (located?.group.name || groupLabel || selection.projectGroup)
    parts.push(`项目组：${name}`)
  }

  return parts.length ? parts.join(' · ') : '全部范围'
}
