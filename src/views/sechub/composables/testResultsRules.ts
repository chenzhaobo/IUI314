/**
 * 「API / 表单测试结果」的纯规则：状态映射、左树 → 查询参数、汇总卡、路由 query 解析。
 *
 * 不依赖 Vue / 请求，便于用 node:test 直接覆盖（见 __tests__/testResultsRules.spec.ts）。
 */
import type {
  ApiResultRow,
  ApiResultSummary,
  TestResultTreeScope,
} from '@/types/sechub-test-results'
import { TEST_TYPE_LABELS, VERDICT_OPTIONS, verdictColor } from '../components/apiTestShared'

/** 接口测试状态（与后端 sec_api_test_status.test_status 一致） */
export const TEST_STATUS_META: Record<string, { label: string, color: string }> = {
  untested: { label: '未测', color: 'gray' },
  testing: { label: '测试中', color: 'blue' },
  passed: { label: '通过', color: 'green' },
  failed: { label: '失败', color: 'red' },
}

export function testStatusMeta(status?: string | null): { label: string, color: string } {
  const key = (status || '').trim()
  if (!key)
    return TEST_STATUS_META.untested
  return TEST_STATUS_META[key] ?? { label: key, color: 'gray' }
}

/** 顶部五格汇总卡；`filter` 是点击后要应用的测试状态筛选（'' = 不筛） */
export type SummaryCardKey = 'total' | 'untested' | 'testing' | 'passed' | 'failed'
export type TestStatusFilter = '' | 'untested' | 'testing' | 'passed' | 'failed'

export interface SummaryCard {
  key: SummaryCardKey
  label: string
  value: number
  color: string
  filter: TestStatusFilter
}

const SUMMARY_CARD_META: Array<Omit<SummaryCard, 'value'>> = [
  { key: 'total', label: '接口总数', color: 'arcoblue', filter: '' },
  { key: 'untested', label: '未测', color: 'gray', filter: 'untested' },
  { key: 'testing', label: '测试中', color: 'blue', filter: 'testing' },
  { key: 'passed', label: '通过', color: 'green', filter: 'passed' },
  { key: 'failed', label: '失败', color: 'red', filter: 'failed' },
]

export function summaryCards(summary?: ApiResultSummary | null): SummaryCard[] {
  return SUMMARY_CARD_META.map(card => ({
    ...card,
    value: summary ? Number(summary[card.key] ?? 0) : 0,
  }))
}

/** 点汇总卡：总数 = 清空筛选；点已选中的状态 = 取消筛选 */
export function nextStatusFilter(current: TestStatusFilter, cardKey: SummaryCardKey | ''): TestStatusFilter {
  const meta = SUMMARY_CARD_META.find(card => card.key === cardKey)
  if (!meta || !meta.filter)
    return ''
  return current === meta.filter ? '' : meta.filter
}

/** 左树选中节点 → 后端查询参数（app 维度没有独立参数，按 keyword 兜住应用编码） */
export function scopeQuery(
  dimension: string,
  scope?: TestResultTreeScope | null,
): { project_group?: string, business_area?: string, product_domain?: string, keyword?: string } {
  const code = (scope?.code || '').trim()
  if (!scope || !code || scope.kind === 'all')
    return {}
  if (scope.kind === 'api')
    return { keyword: code }
  switch (dimension) {
    case 'project_group':
      return { project_group: code }
    case 'business_area':
      return { business_area: code }
    case 'product_domain':
      return { product_domain: code }
    default:
      return { keyword: code }
  }
}

/** 下拉的固定选项：与后端 normalize_test_type 的规范码一一对应（不重复列别名） */
const DEFAULT_TEST_TYPE_CODES = [
  'perm',
  'horizon',
  'idor',
  'anon',
  'base',
  'robust',
  'injection',
  'leak',
  'deserialization',
  'diag',
  'xss',
  'java_reflect',
]

/** 测试类型下拉：常量表打底 + 列表里出现过的类型（label 以后端为准） */
export function testTypeOptions(rows: ApiResultRow[]): Array<{ value: string, label: string }> {
  const seen = new Map<string, string>()
  for (const row of rows) {
    for (const item of row.by_type) {
      const code = (item.test_type || '').trim()
      if (code)
        seen.set(code, item.label || TEST_TYPE_LABELS[code] || code)
    }
  }
  const defaults = DEFAULT_TEST_TYPE_CODES.map(value => ({
    value,
    label: seen.get(value) ?? TEST_TYPE_LABELS[value] ?? value,
  }))
  const extras = [...seen.entries()]
    .filter(([value]) => !DEFAULT_TEST_TYPE_CODES.includes(value))
    .map(([value, label]) => ({ value, label }))
  return [...defaults, ...extras]
}

/** 判定下拉（PASS/FAIL/…），与结果表 verdict 同域 */
export const RESULT_VERDICT_OPTIONS = VERDICT_OPTIONS

export { verdictColor }

/** 路由 query 取值：支持 string / string[] / null */
function queryText(value: unknown): string {
  if (Array.isArray(value))
    return queryText(value[0])
  return typeof value === 'string' ? value.trim() : ''
}

export interface ApiDetailSeed {
  apiPath: string
  httpMethod: string
  envId: string
}

/** 从路由 query 解析「直接打开某接口详情」的种子（E09 穿透） */
export function apiDetailSeed(query: Record<string, unknown>): ApiDetailSeed | null {
  const apiPath = queryText(query.api_path)
  if (!apiPath)
    return null
  return {
    apiPath,
    httpMethod: queryText(query.http_method).toUpperCase(),
    envId: queryText(query.env_id),
  }
}

/** tab=query：接受执行记录 / 自定义扫描，其余落到默认「按接口」 */
export function tabFromQuery(query: Record<string, unknown>): 'apis' | 'runs' | 'custom' {
  const tab = queryText(query.tab)
  return tab === 'runs' || tab === 'custom' ? tab : 'apis'
}

/** 从路由 query 解析要直接打开的表单编码 */
export function formNumberFromQuery(query: Record<string, unknown>): string | null {
  const formNumber = queryText(query.form_number)
  return formNumber || null
}

/** 表单用例类型（种子数据：sec_sec_case.case_type；含 F4 表单URL直达） */
export const CASE_TYPE_OPTIONS = [
  { label: '表单权限', value: 'form_perm' },
  { label: '表单注入', value: 'form_inject' },
  { label: '表单URL直达', value: 'form_url' },
  { label: '静态权限检查', value: 'meta_perm_check' },
  { label: '静态日志检查', value: 'meta_log_check' },
  { label: '静态匿名访问', value: 'meta_anon_check' },
]

/** 归属左树维度下拉（EntityMetaTree / ApiInventoryTree 同域） */
export const TREE_DIMENSION_OPTIONS = [
  { value: 'app', label: '按应用' },
  { value: 'project_group', label: '按项目组' },
  { value: 'business_area', label: '按业务领域' },
  { value: 'product_domain', label: '按产品领域' },
]

export function caseTypeLabel(code?: string | null): string {
  if (!code)
    return '--'
  return CASE_TYPE_OPTIONS.find(option => option.value === code)?.label || code
}

/** 未关闭缺陷 → 发版缺陷页（按编号检索） */
export function defectLink(defectCode: string): string {
  return `/sechub/release/release-defects?keyword=${encodeURIComponent(defectCode)}`
}

// ── 矩阵 / 跨页下钻的范围种子 ─────────────────────────────

/** 下钻范围种子（snake_case 路由 query → 列表查询参数；与发版范围路由键一致） */
export interface ResultsScopeSeeds {
  product_line: string
  iteration_id: string
  project_group: string
  business_area: string
  product_domain: string
  app_number: string
  form_number: string
  unclassified: boolean
}

export function emptyScopeSeeds(): ResultsScopeSeeds {
  return {
    product_line: '',
    iteration_id: '',
    project_group: '',
    business_area: '',
    product_domain: '',
    app_number: '',
    form_number: '',
    unclassified: false,
  }
}

export function scopeSeedsFromQuery(query: Record<string, unknown>): ResultsScopeSeeds {
  const unclassified = queryText(query.unclassified)
  return {
    product_line: queryText(query.product_line),
    iteration_id: queryText(query.iteration_id),
    project_group: queryText(query.project_group),
    business_area: queryText(query.business_area),
    product_domain: queryText(query.product_domain),
    app_number: queryText(query.app_number),
    form_number: queryText(query.form_number),
    unclassified: unclassified === 'true' || unclassified === '1',
  }
}

export type ScopeSeedKey = keyof ResultsScopeSeeds

export interface ScopeSeedTag {
  key: ScopeSeedKey
  label: string
}

const SEED_STRING_KEYS = ['product_line', 'project_group', 'business_area', 'product_domain', 'app_number', 'form_number'] as const
type SeedStringKey = typeof SEED_STRING_KEYS[number]

const SEED_LABEL_PREFIXES: Record<SeedStringKey, string> = {
  product_line: '产品线',
  project_group: '项目组',
  business_area: '业务领域',
  product_domain: '产品领域',
  app_number: '应用',
  form_number: '表单',
}

/** 范围 tag 文案（迭代窗口不暴露 id，未分类单独成 tag） */
export function scopeSeedTags(seeds: ResultsScopeSeeds): ScopeSeedTag[] {
  const tags: ScopeSeedTag[] = []
  for (const key of SEED_STRING_KEYS) {
    if (seeds[key])
      tags.push({ key, label: `${SEED_LABEL_PREFIXES[key]}：${seeds[key]}` })
  }
  if (seeds.iteration_id)
    tags.push({ key: 'iteration_id', label: '迭代窗口' })
  if (seeds.unclassified)
    tags.push({ key: 'unclassified', label: '未分类表单' })
  return tags
}

/** 种子 → 查询参数（空值省略）；与左树参数合并时由调用方决定覆盖顺序 */
export interface ResultsScopeParams {
  product_line?: string
  iteration_id?: string
  project_group?: string
  business_area?: string
  product_domain?: string
  app_number?: string
  form_number?: string
  unclassified?: boolean
}

export function seedQueryParams(seeds: ResultsScopeSeeds): ResultsScopeParams {
  const params: ResultsScopeParams = {}
  for (const key of SEED_STRING_KEYS) {
    if (seeds[key])
      params[key] = seeds[key]
  }
  if (seeds.iteration_id)
    params.iteration_id = seeds.iteration_id
  if (seeds.unclassified)
    params.unclassified = true
  return params
}

/** 与左树 / 后端一致的「未分类」哨兵 */
export const UNCLASSIFIED_FILTER = '__unclassified__'

/**
 * EntityMetaTree 选中 → 表单列表范围参数（form-overview 同款语义）：
 * group 按维度键（app 维度归 app_number）；「未分类」组 → unclassified=true；
 * app → app_number；menu → form_number；应用下「未归类」叶子退化为按应用过滤。
 */
export function formTreeScopeParams(
  dimension: string,
  scope?: { kind: string, code: string } | null,
): ResultsScopeParams {
  const code = (scope?.code || '').trim()
  if (!scope || !code || scope.kind === 'all')
    return {}
  if (scope.kind === 'app')
    return { app_number: code }
  if (scope.kind === 'menu')
    return { form_number: code }
  if (scope.kind === 'unclassified')
    return { app_number: code }
  if (scope.kind === 'group') {
    if (code === UNCLASSIFIED_FILTER)
      return { unclassified: true }
    switch (dimension) {
      case 'project_group':
        return { project_group: code }
      case 'business_area':
        return { business_area: code }
      case 'product_domain':
        return { product_domain: code }
      default:
        return { app_number: code }
    }
  }
  return {}
}
