import type { LocationQueryRaw } from 'vue-router'
import type { ReleaseScopeField, ReleaseScopeSelection } from './releaseScopeRules'
/**
 * 发版范围筛选状态：产品线 / 迭代 / 产品领域 / 业务领域 / 项目组 / 应用 / 处理人 + 联动。
 *
 * 范围是各发版页面的公共前置条件：`toQuery()` 产出接口 query，`version` 在用户
 * 改动范围后自增，页面据此回到第 1 页重新取数。选项全部来自
 * `GET /sechub/release/scope-options`，组件不自行请求。
 */
import type { ExecutionRound, ReleaseScopeOptions, ReleaseScopeQuery, ReleaseTreeLabels, ReleaseTreeScope } from '@/types/sechub-release'

import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { fetchExecutionRounds } from '../services/releaseDashboardService'
import { fetchScopeOptions } from '../services/releaseScopeService'
import { emptyScopeSelection, mergeSelection, selectionFromRoute } from './releaseScopeRoute'
import {
  buildScopeQuery,
  businessAreaOptionsOf,
  cascadeDomainOf,
  defaultIterationIdOf,
  domainOptionsOf,
  iterationOptionsOf,
  locateProjectGroup,
  normalizeScopeSelection,
  productLineOptionsOf,
  projectGroupOptionsOf,
  resetOnFieldChange,
  scopeSummaryText,
  structuralScopeOf,
} from './releaseScopeRules'

function labelFor(entry: [string, string] | undefined, code: string): string {
  return entry && code && entry[0] === code ? entry[1] : ''
}

function labelEntry(code: string | undefined, label: string | undefined): [string, string] | undefined {
  return code && label ? [code, label] : undefined
}

const SCOPE_QUERY_KEYS = ['product_line', 'iteration_id', 'round_id', 'product_domains', 'business_area', 'project_group', 'app_number', 'handler', 'mine']

// 发版域共享范围：产品线/迭代/轮次/领域/项目组跨页面保持。
const sharedLoading = ref(false)
const sharedOptions = ref<ReleaseScopeOptions | null>(null)
const sharedProductLine = ref('')
const sharedIterationId = ref('')
const sharedProductDomain = ref('')
const sharedBusinessArea = ref('')
const sharedProjectGroup = ref('')
const sharedRoundId = ref('')
const sharedRounds = ref<ExecutionRound[]>([])
const sharedRoundLoading = ref(false)
const sharedVersion = ref(0)
const sharedEffectiveDomains = ref<string[]>([])
const sharedTreeLabels = ref<{ projectGroup?: [string, string], appNumber?: [string, string] }>({})
let sharedScopeInitialized = false
let sharedRouter: ReturnType<typeof useRouter> | null = null
let sharedWatcherStarted = false

function hasScopeQuery(query: Record<string, unknown>): boolean {
  return SCOPE_QUERY_KEYS.some((key) => {
    const value = query[key]
    return typeof value === 'string' && value.trim() !== ''
  })
}

function scopeQueryOf(selection: ReleaseScopeSelection, roundId: string): ReleaseScopeQuery {
  const query = buildScopeQuery(selection)
  if (roundId)
    query.round_id = roundId
  return query
}

export function useReleaseScope() {
  const route = useRoute()
  const router = useRouter()
  if (!sharedRouter)
    sharedRouter = router
  const loading = sharedLoading
  const options = sharedOptions
  const productLine = sharedProductLine
  const iterationId = sharedIterationId
  const productDomain = sharedProductDomain
  const businessArea = sharedBusinessArea
  const projectGroup = sharedProjectGroup
  const roundId = sharedRoundId
  const rounds = sharedRounds
  const roundLoading = sharedRoundLoading
  const appNumber = ref('')
  const handler = ref('')
  const mine = ref(false)
  /** 用户改动范围后自增 */
  const version = sharedVersion
  /** 后端实际生效的产品领域（coverage 回传），未选领域时用于回显默认值 */
  const effectiveDomains = sharedEffectiveDomains

  const selection = computed<ReleaseScopeSelection>(() => ({
    productLine: productLine.value,
    iterationId: iterationId.value,
    productDomain: productDomain.value,
    businessArea: businessArea.value,
    projectGroup: projectGroup.value,
    appNumber: appNumber.value,
    handler: handler.value,
    mine: mine.value,
  }))
  const envError = computed(() => options.value?.env_error ?? '')
  const productLineOptions = computed(() => productLineOptionsOf(options.value))
  const iterationOptions = computed(() => iterationOptionsOf(options.value))
  const domainOptions = computed(() => domainOptionsOf(options.value))
  const cascadeDomain = computed(() => cascadeDomainOf(options.value, productDomain.value, effectiveDomains.value))
  const businessAreaOptions = computed(() => businessAreaOptionsOf(options.value, cascadeDomain.value))
  const projectGroupOptions = computed(() => projectGroupOptionsOf(options.value, cascadeDomain.value, businessArea.value))
  /** 左树点选时记下的显示名（编码 → 名称）；当前值换掉后自然失效 */
  const treeLabels = sharedTreeLabels
  const projectGroupLabel = computed(() => labelFor(treeLabels.value.projectGroup, projectGroup.value))
  const appLabel = computed(() => labelFor(treeLabels.value.appNumber, appNumber.value))
  const summaryText = computed(() => scopeSummaryText(selection.value, options.value, effectiveDomains.value, projectGroupLabel.value))
  /** 左树高亮：当前选择对应的范围（规则由页面自己管） */
  const structuralScope = computed<ReleaseTreeScope>(() => structuralScopeOf(selection.value))

  function setField(field: ReleaseScopeField, value: string) {
    if (field === 'iterationId')
      iterationId.value = value
    else if (field === 'productDomain')
      productDomain.value = value
    else if (field === 'businessArea')
      businessArea.value = value
    else if (field === 'projectGroup')
      projectGroup.value = value
    else if (field === 'appNumber')
      appNumber.value = value
    else if (field === 'handler')
      handler.value = value
  }

  function applyReset(reset: Partial<ReleaseScopeSelection>) {
    if (reset.iterationId !== undefined)
      iterationId.value = reset.iterationId
    if (reset.productDomain !== undefined)
      productDomain.value = reset.productDomain
    if (reset.businessArea !== undefined)
      businessArea.value = reset.businessArea
    if (reset.projectGroup !== undefined)
      projectGroup.value = reset.projectGroup
    if (reset.appNumber !== undefined)
      appNumber.value = reset.appNumber
    if (reset.handler !== undefined)
      handler.value = reset.handler
    if (reset.mine !== undefined)
      mine.value = reset.mine
  }

  function assignSelection(next: ReleaseScopeSelection) {
    productLine.value = next.productLine
    applyReset(next)
  }

  async function loadOptions(requested: string): Promise<ReleaseScopeOptions | null> {
    loading.value = true
    try {
      const result = await fetchScopeOptions(requested || undefined)
      if (!result)
        return null
      options.value = result
      productLine.value = result.product_line
      return result
    }
    finally {
      loading.value = false
    }
  }

  /** 路由预填的迭代 / 领域 / 业务领域 / 项目组必须仍在选项树里，否则回退默认 */
  function normalizeSelection(result: ReleaseScopeOptions) {
    applyReset(normalizeScopeSelection(selection.value, result))
  }

  function applyRouteSelection() {
    assignSelection(mergeSelection(emptyScopeSelection(), selectionFromRoute(route.query)))
  }

  function applyInitial(initial?: Partial<ReleaseScopeSelection>) {
    if (!initial)
      return
    assignSelection(mergeSelection(selection.value, initial))
  }

  /** 读路由 query 预填 → 拉选项 → 校正缺省值（产品线 is_default / 迭代 current_id） */
  async function init(initial?: Partial<ReleaseScopeSelection>) {
    if (hasScopeQuery(route.query as Record<string, unknown>) || !sharedScopeInitialized) {
      applyRouteSelection()
      const routeRound = typeof route.query.round_id === 'string' ? route.query.round_id.trim() : ''
      if (routeRound)
        roundId.value = routeRound
      sharedScopeInitialized = true
    }
    applyInitial(initial)
    startPersistWatcher()
    const result = await loadOptions(productLine.value)
    if (result)
      normalizeSelection(result)
    await loadRounds()
  }

  /**
   * URL 为主：范围变化后写回 query，刷新/复制链接可复现。
   *
   * 刻意不走 `router.replace`：app-main 用 `route.fullPath` 做组件 key，任何 query 变化都会销毁重建
   * 页面实例，把用户刚设的筛选、勾选、分页、左树状态全部清掉（接口覆盖页实测：设完产品领域后
   * 页面整页重建、条件被 init 清空）。这里只静默改地址栏，路由不变、组件不重建。
   */
  function startPersistWatcher() {
    if (sharedWatcherStarted || !sharedRouter)
      return
    sharedWatcherStarted = true
    watch(
      () => [productLine.value, iterationId.value, productDomain.value, businessArea.value, projectGroup.value, roundId.value, appNumber.value, handler.value, mine.value],
      () => {
        if (!sharedScopeInitialized || !sharedRouter)
          return
        const query: LocationQueryRaw = { ...route.query }
        for (const key of SCOPE_QUERY_KEYS)
          delete query[key]
        Object.assign(query, scopeQueryOf(selection.value, roundId.value))
        // vue-router 5 的 popstate 用地址栏算目标位置，state 只用来算方向，原样保留即可
        window.history.replaceState(window.history.state, '', sharedRouter.resolve({ path: route.path, query }).href)
      },
    )
  }

  /** 切换下拉：联动清空下级；产品线需要重新拉选项 */
  async function handleChange(field: ReleaseScopeField, value: string) {
    if (field === 'productLine') {
      if (!value || value === productLine.value)
        return
      const previous = selection.value
      productLine.value = value
      applyReset({
        iterationId: '',
        productDomain: '',
        businessArea: '',
        projectGroup: '',
        appNumber: '',
        handler: '',
      })
      const result = await loadOptions(value)
      if (!result) {
        productLine.value = previous.productLine
        applyReset(previous)
        return
      }
      iterationId.value = defaultIterationIdOf(result)
      roundId.value = ''
      await loadRounds()
      version.value += 1
      return
    }
    // 在默认领域下选业务领域：把默认领域落成显式选择，保证 query 与级联校验一致
    if (field === 'businessArea' && value && !productDomain.value)
      productDomain.value = cascadeDomain.value
    setField(field, value)
    applyReset(resetOnFieldChange(field, options.value))
    if (field === 'iterationId') {
      roundId.value = ''
      await loadRounds()
    }
    version.value += 1
  }

  /** 项目组统计表点选：反查并补齐上级领域；再次点击同一组取消 */
  function selectProjectGroup(code: string) {
    if (projectGroup.value === code) {
      projectGroup.value = ''
      version.value += 1
      return
    }
    const located = locateProjectGroup(options.value, code)
    if (!located)
      return
    productDomain.value = located.productDomain
    businessArea.value = located.businessArea
    projectGroup.value = code
    version.value += 1
  }

  /** 「只看我的」开关：独立于字符串字段 */
  function toggleMine(value: boolean) {
    mine.value = value
    version.value += 1
  }

  /** 左树点选：节点 scope 写回范围；scope 未包含的字段清空；不处理 rule_code */
  function applyTreeScope(scope: ReleaseTreeScope) {
    productDomain.value = scope.product_domain ?? ''
    businessArea.value = scope.business_area ?? ''
    projectGroup.value = scope.project_group ?? ''
    appNumber.value = scope.app_number ?? ''
    handler.value = scope.handler ?? ''
    const labels: ReleaseTreeLabels = scope.labels ?? {}
    treeLabels.value = {
      projectGroup: labelEntry(scope.project_group, labels.project_group),
      appNumber: labelEntry(scope.app_number, labels.app_number),
    }
    version.value += 1
  }

  function syncEffectiveDomains(domains: string[]) {
    effectiveDomains.value = [...new Set(domains.filter(Boolean))]
  }

  async function loadRounds() {
    const envId = options.value?.env_id || ''
    if (!envId || !iterationId.value) {
      rounds.value = []
      roundId.value = ''
      return
    }
    roundLoading.value = true
    try {
      const result = await fetchExecutionRounds({ env_id: envId, iteration_id: iterationId.value, page_size: 50, include_iteration: true })
      rounds.value = result?.list ?? []
      // 默认不指定轮次：后端取各迭代任务最新轮并集；用户可显式选择某一轮
      if (!rounds.value.some(row => row.round_id === roundId.value))
        roundId.value = ''
    }
    finally {
      roundLoading.value = false
    }
  }

  function setRound(value: string) {
    if (roundId.value === value)
      return
    roundId.value = value
    version.value += 1
  }

  function toQuery(): ReleaseScopeQuery {
    const query = buildScopeQuery(selection.value)
    if (roundId.value)
      query.round_id = roundId.value
    return query
  }

  return {
    loading,
    options,
    productLine,
    iterationId,
    productDomain,
    businessArea,
    projectGroup,
    appNumber,
    handler,
    mine,
    roundId,
    rounds,
    roundLoading,
    version,
    effectiveDomains,
    selection,
    structuralScope,
    projectGroupLabel,
    appLabel,
    envError,
    productLineOptions,
    iterationOptions,
    domainOptions,
    businessAreaOptions,
    projectGroupOptions,
    summaryText,
    init,
    handleChange,
    toggleMine,
    applyTreeScope,
    selectProjectGroup,
    syncEffectiveDomains,
    loadRounds,
    setRound,
    toQuery,
  }
}
