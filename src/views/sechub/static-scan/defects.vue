<script setup lang="ts">
import type { AiAgentOption, AiCliAccountOption } from '@/api/aiApis'
import type { ColumnFilterState } from '@/hooks'
import type { BranchesControlResponse, IssueImportSummary, IssueTransitionSummary, ModuleWithRepository, RepositoryBranch, RepositoryCommit, RepositoryCommitListResponse, ScanIssueEventRow, ScanIssuePage, ScanIssueRow } from '@/types/static-scan'
import { Message, Modal } from '@arco-design/web-vue'
import { MdPreview } from 'md-editor-v3'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiAiAccount, ApiAiAgent } from '@/api/aiApis'
import { ErrorFlag } from '@/api/apis'
import { ApiSecApproval, ApiSecGovernance, ApiSecModuleRepository, ApiSecPrescan, ApiSecProjectGroup } from '@/api/sechubApis'
import { ApiSysUser } from '@/api/sysApis'
import ColumnFilterPanel from '@/components/common/ColumnFilterPanel.vue'
import { downloadText, emptyFilter, formatTime, getAction, isFilterActive, toServerFilters, useAutoHeight, useDicts, useDownload, useGet, usePost, useTableAutoHeight, useToken, withTableDefaults } from '@/hooks'
import { useUserStore } from '@/stores'
import CodePreviewDrawer from './components/CodePreviewDrawer.vue'
import IssueScopeTree from './components/IssueScopeTree.vue'
import IssueDetectionsPanel from './defects/IssueDetectionsPanel.vue'
import { canConfirmRepro, DEFAULT_EXCLUDE_STATUS, ISSUE_SOURCE_OPTIONS, issueSourceLabel, REPRO_STATUS_LABELS } from './defects/issueStates'
import { useConfirmRepro } from './defects/useConfirmRepro'
import 'md-editor-v3/lib/style.css'

// 组件名必须与路由 name（= sys_menu.path）一致，keep-alive :include 按它对上缓存
// （见 components/layout/app-main.vue 的注释）。lint 的 PascalCase 提示只是警告，
// 改名却会让页签缓存失效，所以此处保持 kebab-case。
// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'defects' })

// ===== 字典：不处理原因（static_scan_wont_fix_reason）=====
// 复用项目既有 useDicts hook（stores/modules/dicts.ts 按 dict_type 拉 sys_dict_data，带缓存）
const router = useRouter()
const route = useRoute()

// 「我负责的」开关（默认关）：打开后只看负责人是自己的缺陷。
// 负责人历史上存了两种写法 —— 认领记登录名（kd_xxx/admin），转交记展示名（陈钊波）——
// 所以过滤时两种标识都带上，否则「我负责的」会漏掉另一条链路认下的缺陷。
// 默认关的理由：项目组是围着整批缺陷做治理（标注计划完成时间、批量流转），
// 默认只看自己的会让人以为列表漏了数据。
const userStore = useUserStore()
const mineOnly = ref(false)
function mineAssigneeValue(): string {
  if (!mineOnly.value)
    return ''
  const names = [userStore.user.name, userStore.user.nickname].map(value => (value ?? '').trim()).filter(Boolean)
  return [...new Set(names)].join(',')
}
const wontFixReasonDicts = useDicts('static_scan_wont_fix_reason')
const wontFixReasonOptions = computed(() => {
  const items = wontFixReasonDicts.value.static_scan_wont_fix_reason ?? []
  return items.map(d => ({ label: d.label, value: d.value }))
})

// code -> label 快查映射，供表格列展示
const wontFixReasonLabelMap = computed(() => {
  const map: Record<string, string> = {}
  for (const opt of wontFixReasonOptions.value) {
    map[opt.value] = opt.label
  }
  return map
})

// ===== 项目组选项 =====
const { data: pgData } = useGet<any>(ApiSecProjectGroup.getAll, {}, { immediate: true })
const pgOptions = computed(() => (Array.isArray(pgData.value) ? pgData.value : []).map((g: any) => ({ label: g.name, value: g.id })))

// ===== 应用列表（筛选用）=====
const { data: repoList } = useGet<ModuleWithRepository[]>(ApiSecModuleRepository.listWithModule, {}, { immediate: true })
const repositories = computed(() => repoList.value ?? [])

// ===== 问题列表 =====
// 查询参数新增 wont_fix_reason_code 用于后端过滤（后端 list_issues 已支持该参数）
const queryParams = ref({
  page_num: 1,
  page_size: 20,
  project_group_id: '',
  repository_id: '',
  domain: '',
  status: '',
  // 治理状态三桶（与缺陷治理看板同口径）：in_progress / handled / wont_fix
  governance_status: '',
  // 不处理审批展示态：pending / rejected / approved / withdrawn
  nofix_approval_state: '',
  // `mine` = 只看当前账号审批范围内的待审批申请（「待我审批」开关）
  nofix_approval_scope: '',
  rule_version_id: '',
  scan_point_id: '',
  // 不处理原因代码过滤（Arco 表格 filterable 触发后写入此字段，传给后端）
  wont_fix_reason_code: '',
  // 风险等级过滤，逗号分隔多选（如 high,medium），由 riskLevels 同步而来
  risk_level: '',
  // DMP 缺陷编码过滤，模糊匹配；填 __none__ 可筛出还没提单的
  dmp_defect_code: '',
  // 缺陷编号过滤，模糊匹配（DEF-YYYYMMDD-NNNN）
  defect_code: '',
  // 来源过滤：scan=扫描检出 / import=Excel 导入
  source: '',
  // 业务领域 / 产品领域过滤（治理看板穿透写入；__unclassified__ = 未分类；左树点选走 treeScope 叠加）
  business_area: '',
  product_domain: '',
  // 「计划完成」过滤：__overdue__ / __due_soon__ / __none__（未标注）/ __planned__，只对处理中生效
  plan_finish: '',
  // 004/007a：merged（身份归并产物行）与 unstable（多次未复现）默认不进列表/左树/导出，
  // 后端按 exclude_status（逗号分隔）剔除。
  // 用户显式选状态时清掉（见 onStatusChange），否则筛「已合并/不稳定」永远是空。
  exclude_status: DEFAULT_EXCLUDE_STATUS,
  // 负责人过滤（「我负责的」开关；值=登录名,展示名，后端按并集匹配）
  assignee: mineAssigneeValue(),
  // 引入时间范围：下界含，上界半开（与候选明细同口径）
  introduced_from: '',
  introduced_to: '',
  // 表头列过滤序列化后的 JSON（字段白名单由后端校验）
  filters: '',
  // 表头排序：后端白名单只认 introduced_at / updated_at，空值=默认「更新时间倒序」
  sort_by: '',
  sort_order: '',
})

// Arco 的 multiple 要求数组，后端接受逗号分隔字符串，这里做转换
const riskLevels = ref<string[]>([])
const introducedRange = ref<string[]>([])

// 表头列过滤：文本用运算符（包含/等于…）、数字用大小比较、日期用区间。
// 列表是服务端分页，条件必须序列化给后端，前端筛只能筛当前页。
const columnFilters = ref<Record<string, ColumnFilterState>>({
  defect_code: emptyFilter('text'),
  title: emptyFilter('text'),
  category: emptyFilter('text'),
  assignee: emptyFilter('text'),
  file_path: emptyFilter('text'),
  hit_count: emptyFilter('number'),
  introduced_at: emptyFilter('date'),
  plan_finish_date: emptyFilter('date'),
  dmp_defect_code: emptyFilter('text'),
  updated_at: emptyFilter('date'),
})

// 状态多选：项目组常一次看「待修复 + 修复中 + 验证不通过」（即「处理中」），
// 单选来回切换太别扭；同样是数组 → 逗号分隔字符串发给后端
const issueStatuses = ref<string[]>([])

// 扫描结果详情「联查缺陷」跳过来时带 defect_code（编号平台内唯一，筛出来就一条）。
// 在 useGet 之前灌进去：列表首帧就是过滤后的，不会先闪一下全量再收窄。
const routeDefectCode = computed(() => (typeof route.query.defect_code === 'string' ? route.query.defect_code.trim() : ''))
if (routeDefectCode.value)
  queryParams.value.defect_code = routeDefectCode.value

// 缺陷治理看板穿透：把看板当前的筛选（治理状态 / 超期 / 领域 / 项目组 / 业务领域 /
// 产品领域 / 来源）带进来，列表首帧就是一致口径，不会先闪全量再收窄。
for (const key of ['governance_status', 'plan_finish', 'domain', 'project_group_id', 'business_area', 'product_domain', 'source'] as const) {
  const value = route.query[key]
  if (typeof value === 'string' && value.trim())
    queryParams.value[key] = value.trim()
}

/**
 * 左树点选的范围与查询栏条件分开保存：查询栏负责「过滤」，左树负责「下钻」。
 *
 * 两者会写同一批结构字段（项目组/应用/领域/扫描点/规则版本），合在一个对象里会互相覆盖：
 * 点树时清空查询条件；查询条件又会进入树自身的请求，把树收窄成只剩选中子树。
 * 因此树只吃 queryParams，列表吃「queryParams + treeScope」。
 */
const TREE_SCOPE_KEYS = ['project_group_id', 'repository_id', 'business_area', 'product_domain', 'domain', 'rule_version_id', 'scan_point_id'] as const
const treeScope = ref<Record<string, string>>({})
const listParams = computed(() => ({ ...queryParams.value, ...treeScope.value }))

const { isFetching: isLoading, data: rawListData, execute: getList } = useGet<ScanIssuePage>(ApiSecPrescan.issues, listParams, { immediate: true })
const dataList = computed(() => rawListData.value?.list ?? [])
const total = computed(() => rawListData.value?.total ?? 0)

/** 列过滤变化 → 同步 filters 参数、回第一页并重查 */
function onColumnFilterChange() {
  queryParams.value.filters = toServerFilters(columnFilters.value) ?? ''
  queryParams.value.page_num = 1
  void getList()
}

/** 生成列的 filterable 配置；filteredValue 非空让漏斗图标保持高亮 */
function filterableOf(key: string): { slotName: string, filteredValue: string[], filter: () => boolean, hideButton: boolean } {
  return {
    slotName: `filter-${key}`,
    filteredValue: isFilterActive(columnFilters.value[key]) ? ['1'] : [],
    filter: () => true,
    hideButton: true,
  }
}

function onIntroducedRangeChange(value: unknown) {
  const range = Array.isArray(value) ? value : []
  queryParams.value.introduced_from = typeof range[0] === 'string' ? range[0] : ''
  queryParams.value.introduced_to = typeof range[1] === 'string' ? range[1] : ''
  queryParams.value.page_num = 1
  void getList()
}

/** 表头点击排序 → 转成后端参数重新查询。
 *
 * 必须走后端：前端只有当页 20 条，在那上面排「最近引入」排出来的不是全量的。 */
function handleSorterChange(dataIndex: string, direction: string) {
  if (!direction) {
    queryParams.value.sort_by = ''
    queryParams.value.sort_order = ''
  }
  else {
    queryParams.value.sort_by = dataIndex
    queryParams.value.sort_order = direction === 'ascend' ? 'asc' : 'desc'
  }
  queryParams.value.page_num = 1
  void getList()
}

/** 「未关联」快捷筛选：再点一次取消，回到全部 */
function toggleDmpUnlinked() {
  queryParams.value.dmp_defect_code = queryParams.value.dmp_defect_code === '__none__' ? '' : '__none__'
  refresh()
}

function onRiskLevelChange() {
  queryParams.value.risk_level = riskLevels.value.join(',')
  queryParams.value.page_num = 1
  getList()
}

// ===== 导出 / 导入 / 模板 =====
const { downloadWithTip } = useDownload()

/** 当前筛选条件 → query string（导出与列表同一套条件，含左树下钻范围；分页字段不参与） */
function filterQueryString(): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(listParams.value)) {
    if (key === 'page_num' || key === 'page_size')
      continue
    if (value !== '' && value != null)
      params.set(key, String(value))
  }
  return params.toString()
}

function downloadImportTemplate() {
  void downloadWithTip(ApiSecPrescan.issuesTemplate, 'defect_import_template.xlsx', '模板下载失败')
}

const importVisible = ref(false)
const importLoading = ref(false)
/** 已存在则覆盖：按缺陷编号更新已有缺陷（默认关闭：重复编号报错跳过） */
const importOverwrite = ref(false)
const importResult = ref<IssueImportSummary | null>(null)

function openImport() {
  importResult.value = null
  importVisible.value = true
}

async function handleImportUpload(fileList: any[]) {
  const file = fileList?.[0]?.file
  if (!file)
    return
  importLoading.value = true
  importResult.value = null
  try {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('overwrite', String(importOverwrite.value))
    const { token } = useToken()
    const resp = await fetch(`/api${ApiSecPrescan.issuesImport}`, {
      method: 'POST',
      headers: { Authorization: token },
      body: formData,
    })
    const res = await resp.json()
    if (res.code === 200 || res.code === 0) {
      importResult.value = res.data
      Message.success(`导入完成：新增 ${res.data.inserted} 条${res.data.updated ? `，更新 ${res.data.updated} 条` : ''}`)
      refresh()
    }
    else {
      Message.error(res.msg || '导入失败')
    }
  }
  catch (e: any) {
    Message.error(`导入异常: ${e.message}`)
  }
  finally {
    importLoading.value = false
  }
}

// ===== 左树：维度树（规则分布 / 项目组 / 业务领域 / 产品领域，组件见 components/IssueScopeTree.vue）=====
const scopeTreeRef = ref<{ reload: () => void, clearSelection: () => void } | null>(null)

/**
 * 左树的筛选输入：查询栏的全部条件（含项目组/应用/领域等结构维度），去掉分页/排序。
 *
 * 树点选的范围存在 treeScope 里，不在这里回传 —— 否则「点节点 → 范围进入树请求 →
 * 树只剩该子集」，其它节点会消失。
 */
const scopeTreeFilters = computed(() => {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(queryParams.value)) {
    if (key === 'page_num' || key === 'page_size' || key === 'sort_by' || key === 'sort_order')
      continue
    out[key] = value
  }
  return out
})

/**
 * 左树点节点 → 只替换下钻范围（treeScope），不动查询栏条件。
 *
 * 每次点选重建整个范围（节点只来自当前维度，跨维度混用会出现
 * 「项目组A ∩ 业务领域B」这类空集）；点根节点「全部」得到空范围。
 */
function onScopeChange(scope: Record<string, string>) {
  const next: Record<string, string> = {}
  for (const key of TREE_SCOPE_KEYS) {
    const value = scope[key]
    if (value)
      next[key] = value
  }
  treeScope.value = next
  queryParams.value.page_num = 1
  void getList()
}

/** 查询栏的结构条件变了：旧的树选中范围可能已不在新树里，先清掉再查 */
function clearTreeScope() {
  treeScope.value = {}
  scopeTreeRef.value?.clearSelection()
}

function onStructureFilterChange() {
  clearTreeScope()
  queryParams.value.page_num = 1
  void getList()
  scopeTreeRef.value?.reload()
}

// ===== 左树宽度拖拽 =====
const leftPanelWidth = ref(230)
const isDragging = ref(false)
const PANEL_MIN = 160
const PANEL_MAX = 480

function onDragStart(e: MouseEvent) {
  isDragging.value = true
  const startX = e.clientX
  const startW = leftPanelWidth.value
  const onMove = (ev: MouseEvent) => {
    leftPanelWidth.value = Math.min(PANEL_MAX, Math.max(PANEL_MIN, startW + ev.clientX - startX))
  }
  const onUp = () => {
    isDragging.value = false
    document.removeEventListener('mousemove', onMove)
    document.removeEventListener('mouseup', onUp)
  }
  document.addEventListener('mousemove', onMove)
  document.addEventListener('mouseup', onUp)
}

async function fetchJson<T>(url: string): Promise<T | null> {
  const { data, execute } = useGet<T>(url, {}, { immediate: false })
  await execute()
  return data.value ?? null
}

function refresh() {
  queryParams.value.page_num = 1
  void getList()
  // 下拉变了但筛选字段不一定变（如改回来），显式让树重算一次；选中范围保留
  scopeTreeRef.value?.reload()
}

function onMineOnlyChange() {
  queryParams.value.assignee = mineAssigneeValue()
  refresh()
}

// 领域下拉变更：树跟随该条件重算；旧的树选中范围（规则/扫描点等）可能已不在新树里
function onDomainSelectChange() {
  clearTreeScope()
  queryParams.value.page_num = 1
  void getList()
  scopeTreeRef.value?.reload()
}

// 状态下拉变更（多选）：仅重载列表
function onStatusChange() {
  queryParams.value.status = issueStatuses.value.join(',')
  queryParams.value.page_num = 1
  // 显式选状态 = 就看这些状态：撤掉默认的排除（选「已合并/不稳定」才查得到）；清空回默认
  queryParams.value.exclude_status = issueStatuses.value.length > 0 ? '' : DEFAULT_EXCLUDE_STATUS
  // 治理状态是三桶粗筛，与细分状态互斥：选了细分状态就清掉治理状态，避免交集为空
  if (issueStatuses.value.length > 0)
    queryParams.value.governance_status = ''
  void getList()
}

/** 治理状态三桶（与治理看板同口径）：选了它就清空细分状态，避免两个筛选打架 */
function onGovernanceStatusChange() {
  if (queryParams.value.governance_status) {
    issueStatuses.value = []
    queryParams.value.status = ''
    queryParams.value.exclude_status = DEFAULT_EXCLUDE_STATUS
  }
  queryParams.value.page_num = 1
  void getList()
}

function onPageChange(page: number) {
  queryParams.value.page_num = page
  void getList()
}

function onPageSizeChange(size: number) {
  queryParams.value.page_size = size
  queryParams.value.page_num = 1
  void getList()
}

// ===== 不处理原因列过滤（后端过滤）=====
// Arco 表格 @filter-change 事件签名：(dataIndex: string, filteredValues: string[]) => any
// 只关心 wont_fix_reason_code 列的过滤值，取第一个选中值传给后端（后端支持单值过滤）
function onTableFilter(dataIndex: string, filteredValues: string[]) {
  if (dataIndex !== 'wont_fix_reason_code' && dataIndex !== 'nofix_approval_state')
    return
  // 取第一个选中值；未选时清空过滤
  const next = filteredValues.length > 0 ? (filteredValues[0] ?? '') : ''
  if (dataIndex === 'wont_fix_reason_code')
    queryParams.value.wont_fix_reason_code = next
  else
    queryParams.value.nofix_approval_state = next
  queryParams.value.page_num = 1
  void getList()
}

// ===== POST 通用封装（业务错误时 hook 已弹 Message，这里返回 null 表示失败）=====
async function postAction<T = unknown>(url: string, payload: Record<string, any>): Promise<T | null> {
  const request = usePost<T>(url, payload, { immediate: false })
  await request.execute()
  if (request.error.value || request.data.value === ErrorFlag)
    return null
  return request.data.value
}

// ===== 行选择（批量操作基础）=====
// 受控选择（v-model:selected-keys）：勾选态由 selectedIds 反推。非受控模式下
// 表格自管勾选态，clearSelection() 只清内部数据、勾选框不同步取消，会出现
// 「看着勾着、点操作却提示请先勾选」的错位。
const selectedIds = ref<string[]>([])
const selectedRows = computed(() => dataList.value.filter(r => selectedIds.value.includes(r.id)))
function clearSelection() {
  selectedIds.value = []
}

/** 批量入口用勾选行，详情入口传单行；两者共用同一套动作实现 */
function actionTargets(rows?: ScanIssueRow[]): ScanIssueRow[] {
  return rows?.length ? rows : selectedRows.value
}

/** 导出：勾选了就只导出勾选的（跨页累计）；没勾选按当前筛选导出全部 */
function exportIssues() {
  const qs = selectedIds.value.length
    ? new URLSearchParams({ ids: selectedIds.value.join(',') }).toString()
    : filterQueryString()
  void downloadWithTip(`${ApiSecPrescan.issuesExport}${qs ? `?${qs}` : ''}`, 'defects_export.xlsx', '导出失败')
}

// ===== 删除缺陷（仅 config.toml [system] super_user 配置的用户）=====
const canDeleteIssues = computed(() => userStore.user.isSuperUser)
const deleting = ref(false)

function confirmDeleteIssues(ids: string[], label: string) {
  if (!canDeleteIssues.value || deleting.value)
    return
  if (!ids.length) {
    Message.warning('请先勾选缺陷')
    return
  }
  Modal.warning({
    title: '确认删除缺陷？',
    content: `将永久删除${label}缺陷（共 ${ids.length} 条），并连带清理检出记录、流转事件、资产关系、白名单与审批关联。此操作不可恢复。`,
    okText: '确认删除',
    cancelText: '取消',
    okButtonProps: { status: 'danger' },
    onOk: async () => {
      deleting.value = true
      try {
        const resp = await postAction<{ deleted?: number, message?: string }>(ApiSecPrescan.issuesDelete, { ids })
        if (resp) {
          Message.success(resp.message || `已删除 ${resp.deleted ?? ids.length} 条缺陷`)
          clearSelection()
          await getList()
          scopeTreeRef.value?.reload()
        }
      }
      finally {
        deleting.value = false
      }
    },
  })
}

function deleteSelectedIssues() {
  confirmDeleteIssues(selectedIds.value, '所选')
}

// ===== 状态能力判断 =====
// 可申请不处理：状态允许，且当前没有待审批申请（驳回/撤回后可以重新申请）
function canWontFix(row: ScanIssueRow): boolean {
  const state = row.nofix_approval_state ?? 'none'
  return ['open', 'reopened', 'fixing', 'verification_failed', 'pending_repro', 'unstable'].includes(row.status) && state !== 'pending'
}
// 可发起复核的：**任意状态**都能验（内网批量导入的历史缺陷大多没走过人工流程，
// 却可能早已在代码里修掉了 —— 要求先手工标「已修复」再验证不现实）。
// 只有两点例外：失活（扫描未再发现，已自动关闭）没有复核对象；复核中不重复提交。
function canVerify(row: ScanIssueRow): boolean {
  // 004c：定位丢失（文件在、锚点消失）正需要复核；随代码移除（文件已删）无复核对象
  return row.coverage_state !== 'inactive' && row.coverage_state !== 'removed_with_code' && row.status !== 'verifying'
}

// ===== 缺陷处理：转交（选处理人；人从系统用户表来，与性能问题列表同口径）=====
const transferVisible = ref(false)
const transferLoading = ref(false)
const transferAssignee = ref('')
const transferRemark = ref('')
const transferProjectGroup = ref('')
const transferTargets = ref<ScanIssueRow[]>([])
/** 本次操作是否来自列表勾选（决定成功后是否清空勾选） */
const transferBatch = ref(true)

// 处理人下拉：取用户选项接口（/system/user/options），不从项目组成员取 ——
// 项目组成员表常常是空的（缺陷行上也没有项目组字段），下拉会没有数据；
// 直接选系统用户同时避免手输「张三/张三 /zhangsan」三种写法指向同一个人。
// **不能用 /system/user/list**：那是用户管理页的接口，受菜单权限控制，
// 扫描登录用户调它会被 403 拦下（「无权访问该功能（system/user/list）」），
// 选项接口只返回登录名+昵称、不受菜单权限约束（同 /ai/agent/options 先例）。
// 值取登录名：负责人要和「谁在操作」对得上（标记已修复只认当前处理人），
// 昵称会改、也可能重名，只用于展示。
const transferUsersLoading = ref(false)
const transferUserOptions = ref<{ value: string, label: string }[]>([])
let transferSearchTimer: ReturnType<typeof setTimeout> | undefined
async function searchTransferUsers(keyword = '') {
  if (transferSearchTimer)
    clearTimeout(transferSearchTimer)
  transferSearchTimer = setTimeout(async () => {
    transferUsersLoading.value = true
    try {
      const list = await getAction<any[]>(ApiSysUser.options, { keyword: keyword.trim() })
      transferUserOptions.value = (Array.isArray(list) ? list : []).map((u: any) => ({
        value: u.user_name,
        label: u.user_nickname ? `${u.user_nickname}（${u.user_name}）` : u.user_name,
      }))
    }
    finally {
      transferUsersLoading.value = false
    }
  }, 250)
}

function openTransferModal(rows?: ScanIssueRow[]) {
  const targets = actionTargets(rows)
  if (!targets.length) {
    Message.warning('请先勾选缺陷')
    return
  }
  transferTargets.value = targets
  transferBatch.value = !rows?.length
  transferAssignee.value = ''
  transferRemark.value = ''
  transferProjectGroup.value = targets[0]?.project_group_id || ''
  transferVisible.value = true
  void searchTransferUsers('')
}

async function submitTransfer() {
  const assignee = transferAssignee.value.trim()
  if (!assignee) {
    Message.warning('请选择处理人')
    return
  }
  transferLoading.value = true
  try {
    const res = await postAction<IssueTransitionSummary>(ApiSecPrescan.issueTransfer, {
      ids: transferTargets.value.map(row => row.id),
      assignee,
      remark: transferRemark.value.trim() || undefined,
      project_group_id: transferProjectGroup.value || undefined,
    })
    if (!res)
      return
    // 后端按行汇总（不处理/已修复等状态会被跳过并说明原因）
    Message.success(res.message)
    transferVisible.value = false
    refreshAfterAction(transferBatch.value)
  }
  finally {
    transferLoading.value = false
  }
}

// ===== 缺陷处理：处理下拉（修复中/已修复/已验证/重开/不处理）=====
// 与公有云性能-问题列表同形态：状态流转一个入口；「不处理」因为要填原因，走既有弹窗。
const PROCESS_ACTIONS = [
  { value: 'fixing', label: '修复中' },
  { value: 'fixed', label: '已修复' },
  { value: 'verified', label: '已验证' },
  { value: 'reopen', label: '重开' },
  { value: 'deferred', label: '暂缓处理' },
  { value: 'resume', label: '恢复处理' },
  { value: 'wont_fix', label: '申请不处理' },
]
const processLoading = ref(false)

function onProcessSelect(value: unknown, rows?: ScanIssueRow[]) {
  const target = String(value ?? '')
  if (!target)
    return
  if (target === 'wont_fix') {
    openWontFixModal(rows)
    return
  }
  // 暂缓原因必填，走弹窗而不是点完就提交
  if (target === 'deferred') {
    openDeferModal(rows)
    return
  }
  // 「已修复」要填修复说明（后端强制），走弹窗而不是点完就提交
  if (target === 'fixed') {
    openFixedModal(rows)
    return
  }
  void submitTransition(target, undefined, rows)
}

async function submitTransition(target: string, remark?: string, rows?: ScanIssueRow[], batch = !rows?.length): Promise<boolean> {
  const targets = actionTargets(rows)
  if (!targets.length) {
    Message.warning('请先勾选缺陷')
    return false
  }
  processLoading.value = true
  try {
    const res = await postAction<IssueTransitionSummary>(ApiSecPrescan.issueTransition, { ids: targets.map(row => row.id), target, remark })
    if (!res)
      return false
    // 状态不符 / 处理人不是自己的行由后端跳过并在 message 里说明
    Message.success(res.message)
    refreshAfterAction(batch)
    return true
  }
  finally {
    processLoading.value = false
  }
}

// ===== 标记已修复（说明必填；只有当前处理人能标）=====
const fixedVisible = ref(false)
const fixedRemark = ref('')
const fixedTargets = ref<ScanIssueRow[]>([])
const fixedBatch = ref(true)

function openFixedModal(rows?: ScanIssueRow[]) {
  const targets = actionTargets(rows)
  if (!targets.length) {
    Message.warning('请先勾选缺陷')
    return
  }
  fixedTargets.value = targets
  fixedBatch.value = !rows?.length
  fixedRemark.value = ''
  fixedVisible.value = true
}

async function submitFixed() {
  const remark = fixedRemark.value.trim()
  if (!remark) {
    Message.warning('请填写修复说明')
    return
  }
  if (await submitTransition('fixed', remark, fixedTargets.value, fixedBatch.value))
    fixedVisible.value = false
}

// ===== 暂缓处理（原因必填；状态仍归「处理中」）=====
const deferVisible = ref(false)
const deferReason = ref('')
const deferTargets = ref<ScanIssueRow[]>([])
const deferBatch = ref(true)

function openDeferModal(rows?: ScanIssueRow[]) {
  const targets = actionTargets(rows)
  if (!targets.length) {
    Message.warning('请先勾选缺陷')
    return
  }
  deferTargets.value = targets
  deferBatch.value = !rows?.length
  deferReason.value = ''
  deferVisible.value = true
}

async function submitDefer() {
  const reason = deferReason.value.trim()
  if (!reason) {
    Message.warning('请填写暂缓原因')
    return
  }
  if (await submitTransition('deferred', reason, deferTargets.value, deferBatch.value))
    deferVisible.value = false
}

// ===== 备注与原因（备注只追加流转事件，不改状态）=====
/** 审批弹窗没有缺陷列表行，只带备注弹窗需要的字段（id/状态/不处理原因） */
type IssueNotesTarget = Pick<ScanIssueRow, 'id' | 'status' | 'wont_fix_reason_code' | 'wont_fix_reason' | 'defer_reason'>
  & Partial<Pick<ScanIssueRow, 'coverage_state' | 'coverage_reason'>>
const notesVisible = ref(false)
const notesRow = ref<IssueNotesTarget | null>(null)
const notesAllEvents = ref<ScanIssueEventRow[]>([])
const notesList = ref<ScanIssueEventRow[]>([])
const notesLoading = ref(false)
const noteText = ref('')
const noteSubmitting = ref(false)
const notesStatusLabel = computed(() => notesRow.value ? issueStatusLabel(notesRow.value) : { label: '-', color: 'gray' })
/** 到达当前状态的那条流转（事件已按时间倒序，取最近一条） */
const notesStatusEvent = computed(() => {
  const status = notesRow.value?.status
  if (!status)
    return null
  return notesAllEvents.value.find(ev => ev.event_type !== 'note' && ev.to_status === status) ?? null
})

async function loadIssueNotes(row: IssueNotesTarget) {
  notesLoading.value = true
  notesAllEvents.value = []
  notesList.value = []
  try {
    const { data, execute } = useGet<ScanIssueEventRow[]>(ApiSecPrescan.issueEvents, { issue_id: row.id }, { immediate: false })
    await execute()
    notesAllEvents.value = data.value ?? []
    notesList.value = notesAllEvents.value.filter(ev => ev.event_type === 'note')
  }
  finally {
    notesLoading.value = false
  }
}

async function openNotesForIssue(row: IssueNotesTarget) {
  notesRow.value = row
  notesVisible.value = true
  noteText.value = ''
  await loadIssueNotes(row)
}

async function openIssueNotes(row: ScanIssueRow) {
  await openNotesForIssue(row)
}

async function submitNote() {
  const content = noteText.value.trim()
  const row = notesRow.value
  if (!content) {
    Message.warning('请填写备注内容')
    return
  }
  if (!row)
    return
  noteSubmitting.value = true
  try {
    const res = await postAction<string>(ApiSecPrescan.issueNote, { issue_id: row.id, note: content })
    if (res === null)
      return
    noteText.value = ''
    Message.success('备注已添加')
    await loadIssueNotes(row)
  }
  finally {
    noteSubmitting.value = false
  }
}

// ===== DMP 缺陷编码：批量回填 =====
// 一批缺陷常对应同一个 DMP 单，所以做成「勾选后填一个编码」而不是逐行编辑。
const dmpVisible = ref(false)
const dmpTargets = ref<ScanIssueRow[]>([])
const dmpCode = ref('')
const dmpLoading = ref(false)

function openDmpModal() {
  if (!selectedIds.value.length) {
    Message.warning('请先勾选缺陷')
    return
  }
  dmpTargets.value = [...selectedRows.value]
  // 已有编码且全都一样时预填，方便在原值上改；不一致就留空，避免误覆盖
  const codes = new Set(dmpTargets.value.map(r => r.dmp_defect_code || ''))
  dmpCode.value = codes.size === 1 ? [...codes][0] : ''
  dmpVisible.value = true
}

async function submitDmpCode() {
  dmpLoading.value = true
  try {
    const res = await postAction(ApiSecPrescan.issueDmpCode, {
      ids: dmpTargets.value.map(r => r.id),
      dmp_defect_code: dmpCode.value.trim(),
    })
    if (res !== null) {
      Message.success(dmpCode.value.trim() ? `已设置 DMP 编码（${dmpTargets.value.length} 条）` : `已清除 DMP 编码（${dmpTargets.value.length} 条）`)
      dmpVisible.value = false
      clearSelection()
      void getList()
    }
  }
  finally {
    dmpLoading.value = false
  }
}

// ===== 补偿匹配白名单 =====
const whitelistBusy = ref(false)

// ===== 计划处理完成时间：项目组标注（批量 + 单条）=====
// 纯日期、纯标注：不卡流转；空值提交即清除。逾期口径 —— 业务时区（+08）的
// 「今天」晚于计划日才算超期（计划日当天仍算「今天到期」，不算超期）。
const planFinishVisible = ref(false)
const planFinishTargets = ref<ScanIssueRow[]>([])
const planFinishDate = ref<string>('')
const planFinishLoading = ref(false)

/** 业务时区（+08）的今天，YYYY-MM-DD —— 计划日是业务日期，不能用浏览器时区算 */
function businessToday(): string {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

/** 计划完成的提示与着色：超期红、3 天内橙、其余中性灰 */
function planFinishHint(row: ScanIssueRow): { text: string, cls: string } {
  const plan = (row.plan_finish_date ?? '').trim()
  if (!plan)
    return { text: '', cls: '' }
  const planMs = Date.parse(`${plan}T00:00:00Z`)
  const todayMs = Date.parse(`${businessToday()}T00:00:00Z`)
  if (Number.isNaN(planMs) || Number.isNaN(todayMs))
    return { text: '', cls: '' }
  const days = Math.round((planMs - todayMs) / 86400000)
  if (days < 0)
    return { text: `超期 ${-days} 天`, cls: 'plan-overdue' }
  if (days <= 3)
    return { text: `剩 ${days} 天`, cls: 'plan-soon' }
  return { text: `剩 ${days} 天`, cls: 'plan-far' }
}

/** 批量入口：工具栏按钮（需先勾选） */
function openPlanFinishModal() {
  if (!selectedIds.value.length) {
    Message.warning('请先勾选缺陷')
    return
  }
  planFinishTargets.value = [...selectedRows.value]
  // 已有日期且全都一样时预填，方便在原值上改；不一致就留空，避免误覆盖
  const dates = new Set(planFinishTargets.value.map(r => (r.plan_finish_date ?? '').trim()))
  planFinishDate.value = dates.size === 1 ? [...dates][0] : ''
  planFinishVisible.value = true
}

/** 单条入口：点「计划完成」列的单元格 */
function openPlanFinishModalFor(row: ScanIssueRow) {
  planFinishTargets.value = [row]
  planFinishDate.value = (row.plan_finish_date ?? '').trim()
  planFinishVisible.value = true
}

async function submitPlanFinish() {
  planFinishLoading.value = true
  try {
    const res = await postAction(ApiSecPrescan.issuePlanFinish, {
      ids: planFinishTargets.value.map(r => r.id),
      plan_finish_date: planFinishDate.value || '',
    })
    if (res !== null) {
      Message.success(planFinishDate.value
        ? `已设置计划完成时间（${planFinishTargets.value.length} 条）`
        : `已清除计划完成时间（${planFinishTargets.value.length} 条）`)
      planFinishVisible.value = false
      if (planFinishTargets.value.length > 1)
        clearSelection()
      void getList()
    }
  }
  finally {
    planFinishLoading.value = false
  }
}

/**
 * 状态悬浮里的「查看复核报告」：点开时才拉这条缺陷的流转，取那一轮的事件。
 * 列表行只带 last_verify_event_id / has_report（报告正文可能上万字，塞进列表会把
 * 每页都拖重），拿到事件后复用「流转记录」里的同一个报告弹窗。
 */
async function openVerifyReport(row: ScanIssueRow) {
  const events = await getAction<ScanIssueEventRow[]>(ApiSecPrescan.issueEvents, { issue_id: row.id })
  if (!events?.length) {
    Message.warning('没有找到复核记录')
    return
  }
  const target = events.find(ev => ev.id === row.last_verify_event_id) ?? events.find(ev => !!ev.detail_report)
  if (!target?.detail_report) {
    Message.warning('这一轮复核没有留下报告')
    return
  }
  viewEventReport(target)
}

/**
 * 把命中白名单的待处理缺陷批量标记为不处理。
 *
 * 白名单的来源就是本页「标记不处理」时勾选的「同步白名单」——
 * 那会往 sec_static_waiver 写一条带指纹的豁免记录。这个按钮拿那些指纹
 * 回头匹配 open/reopened 的缺陷，把漏标的补上。
 *
 * 当前是精确指纹匹配。指纹（规则+文件+方法名，不含行号）本身就是平台判定
 * "同一问题"的口径，同指纹即同问题；"不同指纹但语义同一问题"才需要 AI，
 * 那部分留作后续增强。
 */
async function compensateWhitelist() {
  whitelistBusy.value = true
  try {
    const resp = await postAction<{ message?: string }>(
      ApiSecPrescan.compensateWhitelist,
      // 限定当前筛选的仓库，避免一次扫全库
      { repository_id: listParams.value.repository_id || undefined },
    )
    if (resp) {
      Message.success(resp.message || '匹配完成')
      refresh()
    }
  }
  finally {
    whitelistBusy.value = false
  }
}

/**
 * 跳到该缺陷对应的扫描结果详情，并定位到具体批次。
 *
 * 带上 run_id 精确到批次；同时带 repository_id 让结果页能正确加载轮次列表。
 * 缺陷是跨轮次归并的实体，用 last_run_id（最近一次命中的轮次）——
 * first_run_id 是首次检出，代码早就变了，跳过去看到的行号可能对不上。
 */
async function viewInResults(row: ScanIssueRow) {
  // sec_scan_issue 没有 run_id 字段（它是跨轮次归并的实体），所以要让后端
  // 按「规则 + 文件 + 方法名」反查候选、再定位到 run。
  const loc = await fetchJson<{ run_id: string, repository_id: string, ai_model?: string, ai_mode?: string, candidate_id?: string }>(
    `${ApiSecPrescan.issueRun}?issue_id=${encodeURIComponent(row.id)}`,
  )
  if (!loc?.run_id) {
    Message.warning('没找到这条缺陷对应的扫描轮次（候选数据可能已被清理）')
    return
  }
  router.push({
    path: '/static-scan/scan/results',
    query: {
      run_id: loc.run_id,
      repository_id: loc.repository_id,
      // 带上命中的候选 id：结果页直接过滤到那一条，不用人工再从整批里筛
      ...(loc.candidate_id ? { candidate_id: loc.candidate_id } : {}),
      // 带上模型与模式，结果页的轮次选择器才能精确匹配到那一批
      ...(loc.ai_model ? { ai_model: loc.ai_model } : {}),
      ...(loc.ai_mode ? { ai_mode: loc.ai_mode } : {}),
    },
  })
}

// ===== 缺陷处理：批量标记不处理（open/reopened → wont_fix，可同步白名单）=====
const wontFixVisible = ref(false)
const wontFixTargets = ref<ScanIssueRow[]>([])
const wontFixBatch = ref(true)
// reason_code 新增必填字段，reason 文本保持原有必填规则
const wontFixForm = ref<{
  reason: string
  impact_note: string
  sync_whitelist: boolean
  expires_at: string
  reason_code: string
}>({ reason: '', impact_note: '', sync_whitelist: false, expires_at: '', reason_code: '' })
const wontFixLoading = ref(false)

function openWontFixModal(rows?: ScanIssueRow[]) {
  const candidates = actionTargets(rows)
  if (!candidates.length) {
    Message.warning('请先勾选缺陷')
    return
  }
  const eligible = candidates.filter(r => canWontFix(r))
  if (!eligible.length) {
    Message.warning('所选缺陷中没有可申请不处理的（仅「待修复/修复中/验证不通过/待复现/不稳定」且无待审批申请的可操作）')
    return
  }
  wontFixTargets.value = eligible
  wontFixBatch.value = !rows?.length
  wontFixForm.value = { reason: '', impact_note: '', sync_whitelist: false, expires_at: '', reason_code: '' }
  wontFixVisible.value = true
}

async function submitWontFix() {
  // reason_code 为必选（统计与过滤的依据）
  if (!wontFixForm.value.reason_code) {
    Message.warning('请选择不处理原因分类')
    return
  }
  if (!wontFixForm.value.reason.trim()) {
    Message.warning('请填写不处理原因')
    return
  }
  wontFixLoading.value = true
  try {
    let ok = 0
    let approverMissing = 0
    for (const row of wontFixTargets.value) {
      const res = await postAction<{ approvers_configured?: boolean }>(ApiSecPrescan.issueWontFix, {
        issue_id: row.id,
        reason: wontFixForm.value.reason,
        impact_note: wontFixForm.value.impact_note,
        sync_whitelist: wontFixForm.value.sync_whitelist,
        expires_at: wontFixForm.value.expires_at || null,
        reason_code: wontFixForm.value.reason_code,
      })
      if (res !== null) {
        ok++
        if (res.approvers_configured === false)
          approverMissing++
      }
    }
    Message.success(`已提交不处理申请 ${ok}/${wontFixTargets.value.length} 条，等待领域架构师或总监审批`)
    if (approverMissing > 0) {
      Message.warning(`${approverMissing} 条所在产品领域未配置领域架构师且无总监，申请会保持待审批，请联系管理员配置审批人`)
    }
    wontFixVisible.value = false
    refreshAfterAction(wontFixBatch.value)
  }
  finally {
    wontFixLoading.value = false
  }
}

// ===== 不处理审批记录（多次申请/驳回/撤回全部展示）=====
const approvalHistoryVisible = ref(false)
const approvalHistoryLoading = ref(false)
const approvalHistoryRows = ref<any[]>([])
const approvalHistoryTitle = ref('')

async function withdrawApproval(row: ScanIssueRow) {
  if (!row.nofix_approval_id) {
    Message.warning('没有可撤回的申请')
    return
  }
  const res = await postAction(ApiSecApproval.issueWithdraw, { id: row.nofix_approval_id, comment: '申请人撤回' })
  if (res === null)
    return
  Message.success('已撤回不处理申请，缺陷保持待修复')
  void getList()
}

// ===== 疑似重复缺陷 =====
const similarVisible = ref(false)
const similarLoading = ref(false)
const similarRows = ref<any[]>([])
const similarTitle = ref('')

async function openSimilar(row: ScanIssueRow) {
  similarTitle.value = row.title
  similarRows.value = []
  similarVisible.value = true
  similarLoading.value = true
  try {
    const rows = await getAction<any[]>(ApiSecPrescan.issueSimilar, { issue_id: row.id })
    if (rows === null) {
      Message.error('查询疑似重复缺陷失败')
      return
    }
    similarRows.value = Array.isArray(rows) ? rows : []
    if (!similarRows.value.length)
      Message.info('未发现相似度较高的其他缺陷')
  }
  finally {
    similarLoading.value = false
  }
}

async function openApprovalHistory(row: ScanIssueRow) {
  approvalHistoryTitle.value = row.title
  approvalHistoryRows.value = []
  approvalHistoryVisible.value = true
  approvalHistoryLoading.value = true
  try {
    const rows = await getAction<any[]>(ApiSecApproval.issueHistory, { issue_id: row.id })
    if (rows === null) {
      Message.error('加载审批记录失败')
      return
    }
    approvalHistoryRows.value = Array.isArray(rows) ? rows : []
  }
  finally {
    approvalHistoryLoading.value = false
  }
}

const nofixStateLabels: Record<string, { label: string, color: string }> = {
  none: { label: '-', color: 'gray' },
  pending: { label: '待审批', color: 'gold' },
  approved: { label: '已通过', color: 'green' },
  rejected: { label: '审批驳回', color: 'red' },
  withdrawn: { label: '已撤回', color: 'gray' },
}
const nofixStateFilters = [
  { text: '待审批', value: 'pending' },
  { text: '审批驳回', value: 'rejected' },
  { text: '已通过', value: 'approved' },
  { text: '已撤回', value: 'withdrawn' },
  // 「空」= 没有当前审批态（从未申请 / 最新一条不构成展示态），后端按 __none__ 处理
  { text: '为空（无审批）', value: '__none__' },
]

function nofixStateLabel(state?: string | null) {
  return nofixStateLabels[state ?? 'none'] ?? nofixStateLabels.none
}

// ===== 不处理审批（领域架构师/总监）：详情 + 逐条同意/驳回 =====
const { data: capData } = useGet<any>(ApiSecGovernance.me, {}, { immediate: true })
const canApproveNofix = computed(() => Boolean(capData.value?.can_approve_issue_nofix))
const reviewVisible = ref(false)
const reviewLoading = ref(false)
const reviewSubmitting = ref(false)
const reviewRow = ref<any>(null)
const reviewComment = ref('')
/** 「上一条 / 下一条」的待办队列：筛选条件与「同意并下一条」完全一致 */
const approvalQueue = ref<any[]>([])
const approvalQueueLoading = ref(false)
const approvalQueueIndex = computed(() => (reviewRow.value ? approvalQueue.value.findIndex(item => item.id === reviewRow.value.id) : -1))
const approvalHasPrev = computed(() => approvalQueueIndex.value > 0)
const approvalHasNext = computed(() => approvalQueueIndex.value >= 0 && approvalQueueIndex.value < approvalQueue.value.length - 1)

async function loadApprovalQueue() {
  if (!canApproveNofix.value)
    return
  approvalQueueLoading.value = true
  try {
    const res = await getAction<any>(ApiSecApproval.issueList, {
      ...currentApprovalFilters(),
      page_num: 1,
      page_size: 200,
    })
    if (res === null) {
      approvalQueue.value = []
      return
    }
    approvalQueue.value = Array.isArray(res.list) ? res.list : []
  }
  finally {
    approvalQueueLoading.value = false
  }
}

/** 按当前筛选 + 审批权限的待办队列移动；不动审批状态 */
async function stepApproval(delta: -1 | 1) {
  if (!reviewRow.value || reviewLoading.value)
    return
  if (!approvalQueue.value.length)
    await loadApprovalQueue()
  let index = approvalQueue.value.findIndex(item => item.id === reviewRow.value?.id)
  if (index < 0) {
    await loadApprovalQueue()
    index = approvalQueue.value.findIndex(item => item.id === reviewRow.value?.id)
  }
  if (index < 0) {
    Message.info('当前审批不在当前筛选的待办队列中')
    return
  }
  const target = approvalQueue.value[index + delta]
  if (!target)
    return
  await openApprovalById(target.id, false)
}

function viewApprovalCode() {
  if (!reviewRow.value)
    return
  viewCode({
    id: reviewRow.value.issue_id,
    title: reviewRow.value.issue_title,
    last_seen_commit: reviewRow.value.last_seen_commit,
    first_seen_commit: reviewRow.value.first_seen_commit,
  })
}

async function openApprovalNotes() {
  const row = reviewRow.value
  if (!row)
    return
  await openNotesForIssue({
    id: row.issue_id,
    status: row.issue_status || row.issue_status_before || 'open',
    wont_fix_reason_code: row.reason_code ?? null,
    wont_fix_reason: row.reason ?? null,
    defer_reason: null,
  })
}

async function openApprovalById(id: string, refreshQueue = true) {
  reviewLoading.value = true
  reviewVisible.value = true
  reviewRow.value = null
  reviewComment.value = ''
  try {
    const row = await getAction<any>(ApiSecApproval.issueGetById, { id })
    if (row === null) {
      Message.error('加载审批详情失败')
      reviewVisible.value = false
      return
    }
    reviewRow.value = row
    if (refreshQueue)
      void loadApprovalQueue()
  }
  finally {
    reviewLoading.value = false
  }
}

/** 审批「下一条」同时受两层约束：当前查询条件 + 当前审批人的权限范围。 */
function currentApprovalFilters(): Record<string, string> {
  const q = queryParams.value
  const filters: Record<string, string> = { scope: 'mine', status: 'pending' }
  if (q.project_group_id)
    filters.project_group_id = q.project_group_id
  if (q.product_domain)
    filters.product_domain = q.product_domain
  if (q.business_area)
    filters.business_area = q.business_area
  if (q.repository_id)
    filters.repository_id = q.repository_id
  return filters
}

/** 按当前过滤条件 + 审批权限查一条待办；issueId 有值时限定该缺陷。 */
async function findScopedApproval(issueId?: string): Promise<{ ok: boolean, row: any | null }> {
  const params: Record<string, string | number> = { ...currentApprovalFilters(), page_num: 1, page_size: 1 }
  if (issueId)
    params.issue_id = issueId
  const res = await getAction<any>(ApiSecApproval.issueList, params)
  if (res === null) {
    Message.error('加载待审批列表失败，请稍后重试')
    return { ok: false, row: null }
  }
  return { ok: true, row: res.list?.[0] ?? null }
}

async function openApprovalForRow(row: ScanIssueRow) {
  const found = await findScopedApproval(row?.id)
  if (!found.ok)
    return
  if (!found.row) {
    Message.info('当前筛选条件下没有你负责的待审批申请')
    return
  }
  await openApprovalById(found.row.id)
}

async function onApprovalClick() {
  if (!canApproveNofix.value) {
    Message.warning('当前账号没有不处理审批权限')
    return
  }
  if (selectedIds.value.length > 1) {
    Message.warning('审批不支持批量，请只勾选一条缺陷')
    return
  }
  if (selectedIds.value.length === 1) {
    const row = selectedRows.value[0]
    // 即使列表显示 pending，也要用「当前筛选 + 审批权限」重新确认，
    // 避免打开不在当前项目组/领域范围内的审批。
    const found = await findScopedApproval(row?.id)
    if (!found.ok)
      return
    if (found.row) {
      await openApprovalById(found.row.id)
      return
    }
    await openNextApproval()
    return
  }
  await openNextApproval()
}

async function openNextApproval() {
  if (!canApproveNofix.value) {
    Message.warning('当前账号没有不处理审批权限')
    return
  }
  // 下一条只取「当前筛选 + 当前审批人权限」范围内的待办；
  // 不再回退到未做权限过滤的全量待审批。
  const found = await findScopedApproval()
  if (!found.ok)
    return
  if (!found.row) {
    Message.info('当前筛选条件下没有你负责的待审批申请')
    return
  }
  await openApprovalById(found.row.id)
}

async function submitApproval(decision: 'approved' | 'rejected', next: boolean) {
  if (!reviewRow.value)
    return
  if (!reviewComment.value.trim()) {
    Message.warning('审批意见必填')
    return
  }
  reviewSubmitting.value = true
  try {
    const res = await postAction(ApiSecApproval.issueDecide, {
      id: reviewRow.value.id,
      decision,
      comment: reviewComment.value.trim() || null,
    })
    if (res === null)
      return
    Message.success(decision === 'approved' ? '已通过，不处理申请生效' : '已驳回，缺陷保持待修复')
    reviewVisible.value = false
    reviewRow.value = null
    approvalQueue.value = []
    // 审批后该行会因「待审批」筛选从列表消失；受控选择不会自动剔除失效 key，
    // 等列表刷新完再清空，避免残留的选中项把下一次审批误判成批量。
    await getList()
    clearSelection()
    if (next)
      await openNextApproval()
  }
  finally {
    reviewSubmitting.value = false
  }
}

// ===== 缺陷处理：重新验证（重新拉取最新代码后由所选 AI 复核判定）=====
//
// 为什么要能指定分支/commit：开发协作场景下，1 号在 sit 扫出的缺陷，3 号开发把
// 修复提在了 patch 分支上，他过来自验证时必须能指定那个分支；分支默认选该缺陷
// 对应的分支（留空时后端按「来源 run 分支 → 仓库默认分支」解析）。
//
// 流程：提交 → 后台异步执行（立即返回，不阻塞页面）：拉最新代码 → 规则定向
// 扫描（证据）→ 所选 Agent/模型复核判定 → 回写状态与流转事件。
// **不会创建扫描运行**；执行失败会写 verify_error 流转，刷新列表/流转即可看到原因。
const batchVerifyLoading = ref(false)
const verifyVisible = ref(false)
const verifyTargets = ref<ScanIssueRow[]>([])
const verifyBatch = ref(true)
const verifyForm = ref({ branch: '', commit_sha: '', agent_code: '', account_code: '', model: '' })

// 分支/commit 下拉（复用扫描看板同一组接口）
const verifyBranches = ref<RepositoryBranch[]>([])
const verifyBranchLoading = ref(false)
const verifyCommits = ref<RepositoryCommit[]>([])
const verifyCommitLoading = ref(false)
let verifyCommitSeq = 0

// Agent/模型下拉（模型候选随所选 Agent 的 supported_models_json 带出，与重扫弹窗同款）
const verifyAgents = ref<AiAgentOption[]>([])
const verifyAgentsLoading = ref(false)
let verifyAgentsRequested = false
const verifyAccounts = ref<AiCliAccountOption[]>([])
let verifyAccountsRequested = false
const verifySelectedAgent = computed<AiAgentOption | null>(() => verifyAgents.value.find(a => a.agent_code === verifyForm.value.agent_code) ?? null)
const verifyAccountOptions = computed(() => {
  const kind = verifySelectedAgent.value?.agent_type?.trim().toLowerCase()
  return verifyAccounts.value
    .filter(account => account.status === 'active')
    .filter(account => !kind || account.cli_kind.trim().toLowerCase() === kind)
    .map(account => ({
      value: account.account_code,
      label: `${account.account_name || account.account_code}（${account.account_code} · ${account.cli_kind}）`,
    }))
})
const verifyModelOptions = computed(() => {
  const raw = verifySelectedAgent.value?.supported_models_json
  if (!raw)
    return []
  try {
    return (JSON.parse(raw) as string[])
      .map(item => String(item ?? '').trim())
      .filter(model => model && model !== 'auto')
  }
  catch {
    return []
  }
})
const verifyModelPlaceholder = computed(() => {
  const preset = verifySelectedAgent.value?.default_model?.trim()
  return preset && preset !== 'auto' ? `默认（${preset}）` : '默认（Agent 自选 / auto）'
})

/** 目标缺陷对应的仓库（多仓库时提示分批；分支/commit 选项取第一个目标仓库） */
const verifyRepo = computed(() =>
  repositories.value.find(r => r.repository_id === verifyTargets.value[0]?.repository_id) ?? null,
)

async function ensureVerifyAgents() {
  if (verifyAgentsRequested || verifyAgents.value.length)
    return
  verifyAgentsRequested = true
  verifyAgentsLoading.value = true
  try {
    // 用 options：/ai/agent/list 挂在 AI 管理中心菜单权限下，扫描用户调用会 403
    // （2026-11-10 反馈：重新验证弹窗选不了 Agent）。
    const res = await getAction<AiAgentOption[]>(ApiAiAgent.options)
    verifyAgents.value = Array.isArray(res) ? res : []
  }
  catch {
    verifyAgents.value = []
  }
  finally {
    verifyAgentsLoading.value = false
  }
  if (!verifyAccountsRequested && verifyAccounts.value.length === 0) {
    verifyAccountsRequested = true
    try {
      const res = await getAction<AiCliAccountOption[]>(ApiAiAccount.options)
      verifyAccounts.value = Array.isArray(res) ? res : []
    }
    catch {
      verifyAccounts.value = []
    }
  }
}

/** commit 下拉标签：短 sha + 本地时区时间 + 标题（与扫描看板的基准 commit 下拉同款） */
function formatVerifyCommitLabel(commit: RepositoryCommit): string {
  const time = formatTime(commit.commit_time, { placeholder: '' })
  return time ? `${commit.short_sha} ${time} ${commit.subject}` : `${commit.short_sha} ${commit.subject}`
}

function defaultVerifyAgentCode(): string {
  const scanAgent = verifyAgents.value.find(a => a.agent_code === 'qoder-cli-scan')
  return scanAgent?.agent_code ?? verifyAgents.value[0]?.agent_code ?? ''
}

async function loadVerifyBranches() {
  const repo = verifyRepo.value
  if (!repo)
    return
  verifyBranchLoading.value = true
  try {
    const { data, execute } = useGet<BranchesControlResponse>(
      ApiSecModuleRepository.branches,
      { module_id: repo.module_id, relation_id: repo.relation_id, refresh: false },
      { immediate: false },
    )
    await execute()
    verifyBranches.value = data.value?.result === 'cached' ? data.value.data.branches : []
  }
  catch {
    verifyBranches.value = []
  }
  finally {
    verifyBranchLoading.value = false
  }
}

async function loadVerifyCommits(branch: string) {
  const repo = verifyRepo.value
  const seq = ++verifyCommitSeq
  if (!repo || !branch) {
    verifyCommits.value = []
    return
  }
  verifyCommitLoading.value = true
  try {
    // refresh=true：先 fetch mirror 再读——刚推上去的提交不刷新就选不到，
    // 而「验证刚提交的修复」正是这个弹窗的主要用法
    const { data, execute } = useGet<RepositoryCommitListResponse>(
      ApiSecPrescan.commits,
      { module_id: repo.module_id, relation_id: repo.relation_id, branch, limit: 30, refresh: true },
      { immediate: false },
    )
    await execute()
    if (seq !== verifyCommitSeq)
      return
    verifyCommits.value = data.value?.list ?? []
  }
  catch {
    if (seq === verifyCommitSeq)
      verifyCommits.value = []
  }
  finally {
    if (seq === verifyCommitSeq)
      verifyCommitLoading.value = false
  }
}

/** select 允许自由输入：提交前统一 trim */
function normalizeVerifyInput(value: string | undefined): string {
  return (value ?? '').trim()
}

function onVerifyBranchChange(value: unknown) {
  // 换分支后原 commit 不再有意义，清掉并按新分支加载候选
  verifyForm.value.commit_sha = ''
  verifyForm.value.branch = normalizeVerifyInput(value as string)
  void loadVerifyCommits(verifyForm.value.branch)
}

function onVerifyAgentChange() {
  // 换 Agent 后模型/账号候选变了，清掉旧值回到默认
  verifyForm.value.model = ''
  if (verifyForm.value.account_code && !verifyAccountOptions.value.some(option => option.value === verifyForm.value.account_code))
    verifyForm.value.account_code = ''
}

function openVerifyDialog(rows?: ScanIssueRow[]) {
  const candidates = actionTargets(rows)
  if (!candidates.length) {
    Message.warning('请先勾选缺陷')
    return
  }
  const eligible = candidates.filter(canVerify)
  if (!eligible.length) {
    Message.warning('所选缺陷中没有可重新验证的（失活已自动关闭的不再复核；复核中的请等结果）')
    return
  }
  verifyTargets.value = eligible
  verifyBatch.value = !rows?.length
  // 分支默认选「该缺陷对应的分支」：所选缺陷分支一致就用它；不一致/为空留空由后端解析
  const branches = [...new Set(eligible.map(r => (r.branch ?? '').trim()).filter(Boolean))]
  verifyForm.value = {
    branch: branches.length === 1 ? branches[0] : '',
    commit_sha: '',
    agent_code: '',
    account_code: '',
    model: '',
  }
  verifyCommits.value = []
  verifyVisible.value = true
  void ensureVerifyAgents().then(() => {
    if (!verifyForm.value.agent_code)
      verifyForm.value.agent_code = defaultVerifyAgentCode()
  })
  void loadVerifyBranches()
  if (verifyForm.value.branch)
    void loadVerifyCommits(verifyForm.value.branch)
}

/** 目标缺陷涉及的仓库（多仓库时提示用户分批，避免一个分支名套到不同仓库上） */
const verifyRepoNames = computed(() => {
  const ids = new Set(verifyTargets.value.map(r => r.repository_id))
  return (repoList.value ?? [])
    .filter(r => ids.has(r.repository_id))
    .map(r => r.repository_name)
})

async function batchVerify() {
  const eligible = verifyTargets.value
  batchVerifyLoading.value = true
  try {
    const branch = normalizeVerifyInput(verifyForm.value.branch)
    const commit = normalizeVerifyInput(verifyForm.value.commit_sha)
    let submitted = 0
    let failed = 0
    for (const row of eligible) {
      const payload: Record<string, any> = { issue_id: row.id }
      if (branch)
        payload.branch = branch
      if (commit)
        payload.commit_sha = commit
      if (verifyForm.value.agent_code)
        payload.agent_code = verifyForm.value.agent_code
      if (verifyForm.value.account_code)
        payload.account_code = verifyForm.value.account_code
      if (verifyForm.value.model)
        payload.model = verifyForm.value.model
      const result = await postAction<{ accepted?: boolean }>(ApiSecPrescan.issueVerify, payload)
      if (result !== null)
        submitted++
      else
        failed++
    }
    const failNote = failed > 0 ? `，${failed} 条未提交（状态不符或复核中，原因见上方提示）` : ''
    Message.success(`已提交 ${submitted} 条复核（后台执行，完成后刷新列表查看结果；流转记录有详情）${failNote}`)
    verifyVisible.value = false
    // 立即刷新一次：列表上会显示「AI 复核中」，复核完成后状态与结果回写
    refreshAfterAction(verifyBatch.value)
  }
  finally {
    batchVerifyLoading.value = false
  }
}

// ===== 流转记录（状态变更历史）=====
const eventsVisible = ref(false)
const eventsRow = ref<ScanIssueRow | null>(null)
const eventsList = ref<ScanIssueEventRow[]>([])
const eventsLoading = ref(false)

async function viewEvents(row: ScanIssueRow) {
  eventsRow.value = row
  eventsVisible.value = true
  eventsLoading.value = true
  eventsList.value = []
  try {
    const { data, execute } = useGet<ScanIssueEventRow[]>(ApiSecPrescan.issueEvents, { issue_id: row.id }, { immediate: false })
    await execute()
    eventsList.value = data.value ?? []
  }
  finally {
    eventsLoading.value = false
  }
}

// 复核报告：随流转事件留档，点开看那一轮 AI 复核的完整报告（多轮可对比；
// 与缺陷行「报告」的检出报告是两份东西，互不顶替）
const eventReportVisible = ref(false)
const eventReportRow = ref<ScanIssueEventRow | null>(null)
function viewEventReport(event: ScanIssueEventRow) {
  eventReportRow.value = event
  eventReportVisible.value = true
}

// 事件类型标签：key 与后端写入的 event_type 逐字一致
// （后端首检写 'created' 而非 'create'；重新检出写 'reopened' / 'status_change'）
const eventTypeLabels: Record<string, { label: string, color: string }> = {
  created: { label: '创建', color: 'blue' },
  claim: { label: '认领', color: 'blue' },
  fixed: { label: '标记修复', color: 'green' },
  verified: { label: '重新验证', color: 'purple' },
  reopened: { label: '重新打开', color: 'orangered' },
  status_change: { label: '状态更新', color: 'blue' },
  wont_fix: { label: '不处理', color: 'gray' },
  imported: { label: '导入更新', color: 'arcoblue' },
  verdict_rejected: { label: '判定撤销关系', color: 'gray' },
  finding_absent: { label: '扫描未再发现', color: 'gray' },
  file_deleted: { label: '文件删除失活', color: 'gray' },
  verify_error: { label: '复核执行失败', color: 'orange' },
  no_fix_requested: { label: '申请不处理', color: 'gold' },
  no_fix_approved: { label: '不处理审批通过', color: 'green' },
  no_fix_rejected: { label: '不处理审批驳回', color: 'red' },
  no_fix_withdrawn: { label: '撤回不处理申请', color: 'gray' },
  deferred: { label: '暂缓处理', color: 'gold' },
  resumed: { label: '恢复处理', color: 'blue' },
  note: { label: '备注', color: 'arcoblue' },
}

// ===== 流转事件的结构化上下文（meta_json）=====
/** 与后端 verify_meta_json / assignee_meta_json 的字段一一对应（缺省字段为 null） */
interface VerifyEventMeta {
  /** 复核方式（ai_verify / rule_verify）；人工流转事件没有该字段 */
  kind?: string | null
  branch?: string | null
  commit_sha?: string | null
  commit_short_sha?: string | null
  commit_subject?: string | null
  commit_author?: string | null
  commit_time?: string | null
  /** 本次复核实际拉取的仓库地址（仓库改地址后可回溯） */
  git_url?: string | null
  agent_code?: string | null
  model?: string | null
  verdict?: string | null
  rationale?: string | null
  execution_id?: string | null
  /** 处理人变化（转交 / 认领 / 无主缺陷标已修复时的顺带认领） */
  from_assignee?: string | null
  to_assignee?: string | null
  /** 不处理事件（wont_fix / no_fix_requested）的结构化原因 */
  approval_id?: string | null
  reason_code?: string | null
  reason?: string | null
  impact_note?: string | null
  /** 审批事件（no_fix_approved / no_fix_rejected）与主状态事件共用的审批信息 */
  approver_name?: string | null
  approver_role?: string | null
  decision_comment?: string | null
  approval_comment?: string | null
}

/** 处理人变化文案：「A → B」，认领（原来没人负责）显示「（无） → B」 */
function assigneeChangeText(meta: VerifyEventMeta | null): string {
  if (!meta)
    return ''
  const from = (meta.from_assignee ?? '').trim()
  const to = (meta.to_assignee ?? '').trim()
  if (!from && !to)
    return ''
  return `${from || '（无）'} → ${to || '（无）'}`
}

/** 解析 meta_json；老事件没有该字段、内容损坏时返回 null（模板退回 reason 文案） */
function parseEventMeta(event: ScanIssueEventRow): VerifyEventMeta | null {
  if (!event.meta_json)
    return null
  try {
    const parsed = JSON.parse(event.meta_json) as VerifyEventMeta
    return parsed && typeof parsed === 'object' ? parsed : null
  }
  catch {
    return null
  }
}

/** 流转列表 + 解析好的 meta：一次 JSON.parse，模板直接读 */
const eventsView = computed(() => eventsList.value.map(ev => ({ ...ev, meta: parseEventMeta(ev) })))

/** 不处理相关事件：新事件优先按 meta 结构化渲染，老事件退回文案 */
function isNoFixEvent(event: ScanIssueEventRow): boolean {
  return event.event_type === 'wont_fix' || event.event_type === 'no_fix_requested'
}

/** 审批决定事件：单独展示审批人/角色/审批意见 */
function isApprovalDecisionEvent(event: ScanIssueEventRow): boolean {
  return event.event_type === 'no_fix_approved' || event.event_type === 'no_fix_rejected'
}

function approverRoleLabel(role?: string | null): string {
  if (role === 'director')
    return '总监'
  if (role === 'domain_architect')
    return '领域架构师'
  return role ?? ''
}

/** 老事件文案兜底：原因代码换中文、丢掉「影响说明：」空段 */
function formatEventReason(event: ScanIssueEventRow): string {
  let text = event.reason ?? ''
  if (!text)
    return ''
  text = text.replace(/原因(?:代码|分类)：([\w-]+)/g, (raw, code: string) => {
    const label = wontFixReasonLabelMap.value[code]
    return label ? `原因分类：${label}` : raw
  })
  return text.replace(/，影响说明：[ \t]*(?=，|$)/g, '')
}

/** 事件标签：带 meta 的复核事件显示复核方式，其余沿用事件类型表 */
function eventLabel(event: ScanIssueEventRow & { meta: VerifyEventMeta | null }): { label: string, color: string } {
  if (event.meta?.kind === 'ai_verify')
    return { label: 'AI 复核', color: 'purple' }
  if (event.meta?.kind === 'rule_verify')
    return { label: '规则复核', color: 'purple' }
  return eventTypeLabels[event.event_type] ?? { label: event.event_type, color: 'gray' }
}

/** 结构化字段前缀：AI 复核事件带「AI」，规则复核不带 */
function metaPrefix(meta: VerifyEventMeta | null): string {
  return meta?.kind === 'ai_verify' ? 'AI 复核' : '复核'
}

/** 操作人展示名：老事件与自动动作存的是 system，别把英文串直接抛给用户 */
function operatorLabel(operator?: string | null): string {
  const value = (operator ?? '').trim()
  if (!value)
    return '—'
  if (value === 'system')
    return '系统'
  if (value === 'api-token')
    return 'API 令牌'
  return value
}

/** AI 复核结论标签：四态判定 → 中文（与后端 classify_verify_verdict 口径一致） */
const verifyVerdictLabels: Record<string, { label: string, color: string }> = {
  confirmed: { label: '问题仍存在', color: 'orange' },
  fixed: { label: '验证通过（问题已修复）', color: 'green' },
  // 误报归「不处理·误报」：计入误报率，和「已修复」不是一回事（旧事件里叫 rejected）
  false_positive: { label: '判定误报（不处理）', color: 'gray' },
  rejected: { label: '验证通过（问题已修复）', color: 'green' },
  review_needed: { label: '无法明确判定', color: 'gray' },
}

// ===== 查看报告（MdPreview 抽屉）=====
const reportVisible = ref(false)
const reportRow = ref<ScanIssueRow | null>(null)
/** 报告弹窗的页签：主报告 / 检出记录（每次打开回到主报告） */
const reportTab = ref<string | number>('main')
function viewReport(row: ScanIssueRow) {
  reportRow.value = row
  reportTab.value = 'main'
  reportVisible.value = true
}

// ===== 代码预览（最新 commit / 检出时 commit）=====
/** 审批弹窗只有 issue_id / issue_title，检出 commit 允许缺省（只影响「检出时」切换） */
type CodePreviewTarget = Pick<ScanIssueRow, 'id' | 'title'> & Partial<Pick<ScanIssueRow, 'last_seen_commit' | 'first_seen_commit'>>
const codeVisible = ref(false)
const codeRow = ref<CodePreviewTarget | null>(null)
function viewCode(row: CodePreviewTarget) {
  codeRow.value = row
  codeVisible.value = true
}

/**
 * 动作完成后的统一收尾：批量才清空勾选；列表刷新后同步详情弹窗里的行，
 * 避免报告还显示旧状态（行已不存在则关闭详情）。
 */
function refreshAfterAction(batch: boolean) {
  if (batch)
    clearSelection()
  void getList().then(() => {
    const current = reportRow.value
    if (!current)
      return
    const next = dataList.value.find(row => row.id === current.id)
    if (next)
      reportRow.value = next
    else
      reportVisible.value = false
  })
}

/** 报告详情标题栏的三个单行动作：复用列表同一套弹窗/流转逻辑 */
function openReportTransfer() {
  if (reportRow.value)
    openTransferModal([reportRow.value])
}

function onReportProcessSelect(value: unknown) {
  if (reportRow.value)
    onProcessSelect(value, [reportRow.value])
}

function openReportVerify() {
  if (reportRow.value)
    openVerifyDialog([reportRow.value])
}

// 007a「确认复现」：成功后重拉列表（该行升级为待修复）
const { confirmRepro } = useConfirmRepro(() => void getList())
/** 操作列「更多」下拉的分发（默认只露「报告 + 更多」） */
function onOpsSelect(value: unknown, row: ScanIssueRow) {
  if (value === 'batch')
    void viewInResults(row)
  else if (value === 'events')
    void viewEvents(row)
  else if (value === 'notes' || value === 'addNote')
    void openIssueNotes(row)
  else if (value === 'confirmRepro')
    confirmRepro(row)
  else if (value === 'approvalHistory')
    void openApprovalHistory(row)
  else if (value === 'similar')
    void openSimilar(row)
  else if (value === 'withdrawApproval')
    void withdrawApproval(row)
  else if (value === 'approve')
    void openApprovalForRow(row)
  else if (value === 'delete')
    confirmDeleteIssues([row.id], '该')
}

// 下载 AI 生成的原始 md 报告。
// 内容已随问题列表返回（ai_detail_report），直接本地存盘，不再向后端多要一次。
// 文件名取问题标题，便于在一堆下载里对上是哪条缺陷。
function downloadReport() {
  const row = reportRow.value
  if (!row?.ai_detail_report) {
    Message.warning('该缺陷暂无详细报告')
    return
  }
  downloadText(row.ai_detail_report, `${row.title ?? 'AI报告'}.md`)
}

/** 报告标题栏的「备注与原因」入口：查看备注历史 + 不处理/暂缓原因，并可直接补备注 */
function openReportNotes() {
  if (reportRow.value)
    void openIssueNotes(reportRow.value)
}

// ===== 标签映射 =====
const domainLabels: Record<string, { label: string, color: string }> = {
  security: { label: '安全', color: 'red' },
  performance: { label: '性能', color: 'blue' },
}
const riskLabels: Record<string, { label: string, color: string }> = {
  high: { label: '高', color: 'red' },
  medium: { label: '中', color: 'orange' },
  low: { label: '低', color: 'blue' },
  info: { label: '提示', color: 'gray' },
}
const statusLabels: Record<string, { label: string, color: string }> = {
  // open 与 reopened 对外都是一个状态：待修复（是否"重新打开"是内部流转细节，
  // 在流转记录里看动作即可，状态列不区分）
  open: { label: '待修复', color: 'red' },
  reopened: { label: '待修复', color: 'red' },
  fixing: { label: '修复中', color: 'blue' },
  fixed: { label: '已修复', color: 'green' },
  verified: { label: '已验证', color: 'green' },
  wont_fix: { label: '不处理', color: 'gray' },
  /** 暂缓处理：仍属于「处理中」，原因在状态列悬浮展示 */
  deferred: { label: '已暂缓', color: 'gold' },
  verification_failed: { label: '验证不通过', color: 'orange' },
  /** 提交后的后台 AI 复核窗口期（完成后按判定回写） */
  verifying: { label: 'AI 复核中', color: 'arcoblue' },
  /** 004：身份归并的产物行（已并入 merged_into_issue_id 指向的主行），默认不进列表 */
  merged: { label: '已合并', color: 'gray' },
  /** 004：白名单免检（候选侧写 `ai_status='waived'`；缺陷行上出现该状态时同样显示「已豁免」） */
  waived: { label: '已豁免', color: 'gray' },
  /** 007a：pending_repro（仅 AI 发现、待复现）/ unstable（多次未复现，默认不进列表） */
  ...REPRO_STATUS_LABELS,
}

const coverageReasonLabels: Record<string, { label: string, color: string }> = {
  verdict_rejected: { label: '判定撤销', color: 'gray' },
  finding_absent: { label: '扫描未再发现', color: 'gray' },
  file_deleted: { label: '文件已删除', color: 'gray' },
  /** 004c：文件还在、锚点消失（进复核，不据此关闭） */
  location_lost: { label: '定位丢失', color: 'gray' },
  /** 004c：文件已随代码移除（不置已修复） */
  removed_with_code: { label: '随代码移除', color: 'gray' },
}

/** AI 直接判过（复核前没人把它标成「已修复」）—— 与走完人工流程的「已验证」区分开 */
function isAiDirectVerified(row: ScanIssueRow): boolean {
  if (row.status !== 'verified')
    return false
  const from = (row.last_verify_from_status ?? '').trim()
  return from !== '' && from !== 'fixed'
}

/** 状态列悬浮：最近一次复核摘要（含提交人）；AI 直判的额外说明复核前状态 */
function statusTooltip(row: ScanIssueRow): string {
  const submitter = row.last_verify_operator ? ` · 提交人：${operatorLabel(row.last_verify_operator)}` : ''
  const base = `最近复核（${formatTime(row.last_verify_at)}${submitter}）\n${row.last_verify_reason || ''}`
  if (!isAiDirectVerified(row))
    return base
  const fromLabel = statusLabels[`${row.last_verify_from_status}`]?.label ?? row.last_verify_from_status
  return `${base}\n\nAI 直判：复核前状态为「${fromLabel}」，未经人工标记「已修复」`
}

function issueStatusLabel(row: Pick<ScanIssueRow, 'status'> & Partial<Pick<ScanIssueRow, 'coverage_state' | 'coverage_reason'>>): { label: string, color: string } {
  // 004c：新覆盖状态本身即语义（状态列保留原处置状态，这里以覆盖状态提示为准）
  if (row.coverage_state === 'location_lost' || row.coverage_state === 'removed_with_code')
    return coverageReasonLabels[row.coverage_state] ?? { label: row.coverage_state, color: 'gray' }
  if (row.coverage_state === 'inactive' && row.coverage_reason)
    return coverageReasonLabels[row.coverage_reason] ?? { label: '扫描范围失活', color: 'gray' }
  return statusLabels[row.status] ?? { label: row.status, color: 'gray' }
}
// 不处理原因列的 Arco filterable 配置，选项来自字典（wontFixReasonOptions 异步加载）
// 使用 computed 以便字典加载完成后自动更新过滤选项
const wontFixReasonFilters = computed(() => [
  // 空/非空是跨字典的通用条件，排在具体原因之前
  { text: '为空', value: '__none__' },
  { text: '不为空', value: '__not_none__' },
  ...wontFixReasonOptions.value.map(opt => ({ text: opt.label, value: opt.value })),
])

const columns = computed(() => withTableDefaults([
  { title: '缺陷编号', dataIndex: 'defect_code', slotName: 'defectCode', width: 210, ellipsis: true, tooltip: true, filterable: filterableOf('defect_code') },
  { title: '缺陷标题', dataIndex: 'title', width: 240, filterable: filterableOf('title') },
  { title: '来源', dataIndex: 'source', slotName: 'source', width: 80 },
  { title: '领域', dataIndex: 'domain', slotName: 'domain', width: 70, ellipsis: true, tooltip: true },
  { title: '项目组', dataIndex: 'project_group_name', width: 130, ellipsis: true, tooltip: true },
  { title: '分类', dataIndex: 'category', width: 100, filterable: filterableOf('category') },
  { title: '风险', dataIndex: 'risk_level', slotName: 'risk', width: 65, ellipsis: true, tooltip: true },
  // 宽度要容下「状态标签 + AI直判徽标」（90 时徽标会被 ellipsis 截掉，看不到）
  { title: '状态', dataIndex: 'status', slotName: 'status', width: 128, ellipsis: true, tooltip: true },
  {
    title: '审批状态',
    dataIndex: 'nofix_approval_state',
    slotName: 'nofixApproval',
    width: 100,
    filterable: { filters: nofixStateFilters, multiple: false, filter: (): boolean => true },
  },
  { title: '负责人', dataIndex: 'assignee', width: 90, filterable: filterableOf('assignee') },
  // 计划完成：点单元格可单条改；表头排序按后端白名单的 plan_finish_date（最早到期在前）
  { title: '计划完成', dataIndex: 'plan_finish_date', slotName: 'planFinish', width: 124, sortable: { sortDirections: ['ascend', 'descend'] }, filterable: filterableOf('plan_finish_date') },
  { title: '文件', dataIndex: 'file_path', slotName: 'filePath', width: 200, filterable: filterableOf('file_path') },
  { title: '命中', dataIndex: 'hit_count', slotName: 'hitCount', width: 70, filterable: filterableOf('hit_count') },
  { title: '引入时间', dataIndex: 'introduced_at', slotName: 'introducedAt', width: 140, ellipsis: true, tooltip: true, sortable: { sortDirections: ['descend', 'ascend'] }, filterable: filterableOf('introduced_at') },
  { title: 'DMP 编码', dataIndex: 'dmp_defect_code', slotName: 'dmpCode', width: 130, ellipsis: true, tooltip: true, filterable: filterableOf('dmp_defect_code') },
  { title: '更新时间', dataIndex: 'updated_at', slotName: 'updatedAt', width: 190, sortable: { sortDirections: ['descend', 'ascend'] }, filterable: filterableOf('updated_at') },
  // 不处理原因列：宽度 130，支持后端过滤，选项来自字典
  // filter 走后端（@filter-change → queryParams.wont_fix_reason_code），本地 filter 函数
  // 固定返回 true，不做客户端行筛选，仅作为 Arco 的必填字段占位。
  {
    title: '不处理原因',
    dataIndex: 'wont_fix_reason_code',
    slotName: 'wontFixReason',
    width: 130,
    ellipsis: true,
    tooltip: true,
    filterable: {
      filters: wontFixReasonFilters.value,
      multiple: false,
      // Arco TableFilterable.filter 为必填字段；本页走后端过滤，此处返回 true 不做本地筛选
      filter: (): boolean => true,
    },
  },
  { title: '操作', slotName: 'ops', width: 170, fixed: 'right' as const },
]))

// keep-alive 页面：再次带着 query 跳进来时 onMounted 不会再跑，用 watch 兜住
// （结果页「联查缺陷」→ 换一条候选再跳，路由变化必须重新过滤）
watch(routeDefectCode, (code) => {
  queryParams.value.defect_code = code
  queryParams.value.page_num = 1
  void getList()
})

// ===== 表格高度自适应（滚动条出现在表格内，表头固定）=====
// 布局行实测定高：左右两栏由它派生高度
const layoutRow = ref<HTMLElement>()
const { height: layoutRowH } = useAutoHeight(layoutRow)

const tableWrap = ref<HTMLElement>()
// 从视口反推（不用 fillParent）：fillParent 会在首帧量到"还没被约束住的容器高度"，
// 表格高度被写成近 10 万像素、整页撑高、分页条被顶出视口（实测踩到）。
// 视口模式自带分页条与表头的实测扣减，高度天然有上界，翻页条始终在视口内。
const { tableHeight } = useTableAutoHeight(tableWrap)

// 这些 a-form 只用来做纵向布局，不做校验，但 arco 的 model 是必填 prop。
// 用一个模块级常量而不是在模板里写 :model="{}"，避免每次渲染都新建对象。
const layoutOnlyModel = {}

/**
 * 安全格式化时间字符串，解析失败时回退原值，不抛异常。
 * 支持 ISO8601 及 "YYYY-MM-DD HH:mm:ss" 格式。
 */
/**
 * 取 commit sha 的短 8 位，字段缺失时返回占位符。
 */
function shortSha(sha: string | null | undefined): string {
  if (!sha || !sha.trim())
    return '-'
  return sha.trim().slice(0, 8)
}
</script>

<template>
  <div style="display: flex; flex-direction: column; min-height: 0">
    <div class="static-scan-defects">
      <!-- 筛选 -->
      <a-card :bordered="false" class="m-b-12px">
        <a-space wrap>
          <a-select v-model="queryParams.project_group_id" allow-search allow-clear placeholder="项目组" style="width: 200px" @change="onStructureFilterChange">
            <!-- 未分组：仓库维度上没有归属项目组（模块没挂项目组 / 未绑定模块），
                 与治理看板「未分组」行同一口径 —— 用于排查那些数据的来源 -->
            <a-option value="__none__">
              未分组
            </a-option>
            <a-option v-for="pg in pgOptions" :key="pg.value" :value="pg.value">
              {{ pg.label }}
            </a-option>
          </a-select>
          <a-select v-model="queryParams.nofix_approval_state" allow-clear placeholder="审批状态" style="width: 130px" @change="refresh">
            <a-option value="pending">
              待审批
            </a-option>
            <a-option value="rejected">
              审批驳回
            </a-option>
            <a-option value="approved">
              已通过
            </a-option>
            <a-option value="withdrawn">
              已撤回
            </a-option>
          </a-select>
          <a-select v-model="queryParams.repository_id" allow-search allow-clear placeholder="应用" style="width: 280px" @change="onStructureFilterChange">
            <a-option v-for="repo in repositories" :key="repo.repository_id" :value="repo.repository_id">
              {{ repo.module_name }}（{{ repo.repository_name }}）
            </a-option>
          </a-select>
          <a-select v-model="queryParams.domain" allow-clear placeholder="领域" style="width: 120px" @change="onDomainSelectChange">
            <a-option value="security">
              安全
            </a-option>
            <a-option value="performance">
              性能
            </a-option>
          </a-select>
          <!-- 治理状态三桶：与缺陷治理看板同口径（处理中含验证不通过/AI 复核中；
               已处理只算覆盖仍有效的 fixed/verified） -->
          <a-select
            v-model="queryParams.governance_status"
            allow-clear
            placeholder="治理状态"
            style="width: 130px"
            @change="onGovernanceStatusChange"
          >
            <a-option value="handled">
              已处理
            </a-option>
            <a-option value="in_progress">
              处理中
            </a-option>
            <a-option value="wont_fix">
              不处理
            </a-option>
          </a-select>
          <!-- 状态多选：项目组常一次看「待修复 + 修复中 + 验证不通过」（即「处理中」） -->
          <a-select
            v-model="issueStatuses"
            multiple
            allow-clear
            :max-tag-count="2"
            placeholder="状态"
            style="width: 210px"
            @change="onStatusChange"
          >
            <!-- 待修复 = open + reopened（后端 __pending_fix__ 哨兵）：状态列两者同名，
                 筛选项也合并成一个，避免出现两个一模一样的选项 -->
            <a-option value="__pending_fix__">
              待修复
            </a-option>
            <a-option value="fixing">
              修复中
            </a-option>
            <!-- AI 复核窗口期的行也会出现在列表里（状态列显示「AI 复核中」），必须可筛 -->
            <a-option value="verifying">
              AI 复核中
            </a-option>
            <a-option value="fixed">
              已修复
            </a-option>
            <a-option value="verified">
              已验证
            </a-option>
            <a-option value="__ai_direct__">
              AI 直判
            </a-option>
            <a-option value="wont_fix">
              不处理
            </a-option>
            <a-option value="verification_failed">
              验证不通过
            </a-option>
            <a-option value="deferred">
              已暂缓
            </a-option>
            <!-- 004：身份归并的产物行（已并入主行），默认列表不含；选中即显式查它们 -->
            <a-option value="merged">
              已合并
            </a-option>
            <!-- 007a：仅 AI 发现待复现 / 多次未复现（后者默认列表不含） -->
            <a-option v-for="(item, value) in REPRO_STATUS_LABELS" :key="value" :value="value">
              {{ item.label }}
            </a-option>
          </a-select>
          <!-- 风险等级多选：诉求是"优先处理高等级"，通常要 high 与 medium 一起看；
                 单选每次只能看一档、反复切换很别扭，所以做成 multiple -->
          <a-select
            v-model="riskLevels"
            multiple
            allow-clear
            :max-tag-count="2"
            placeholder="风险等级"
            style="width: 190px"
            @change="onRiskLevelChange"
          >
            <a-option value="high">
              高
            </a-option>
            <a-option value="medium">
              中
            </a-option>
            <a-option value="low">
              低
            </a-option>
          </a-select>
          <!-- DMP 编码过滤：模糊匹配（只记得单号一段也能找到）；
                 「未关联」是催办场景的主要用法 —— 找出确认了但还没提单的 -->
          <a-input-group>
            <a-input
              v-model="queryParams.dmp_defect_code"
              placeholder="DMP 编码"
              allow-clear
              style="width: 150px"
              @press-enter="refresh"
              @clear="refresh"
            />
            <a-tooltip content="只看还没关联 DMP 单的缺陷" mini>
              <a-button
                :type="queryParams.dmp_defect_code === '__none__' ? 'primary' : 'outline'"
                @click="toggleDmpUnlinked"
              >
                未关联
              </a-button>
            </a-tooltip>
          </a-input-group>
          <a-input
            v-model="queryParams.defect_code"
            placeholder="缺陷编号"
            allow-clear
            style="width: 150px"
            @press-enter="refresh"
            @clear="refresh"
          />
          <a-range-picker
            v-model="introducedRange"
            style="width: 250px"
            value-format="YYYY-MM-DD"
            @change="onIntroducedRangeChange"
          />
          <a-select v-model="queryParams.source" allow-clear placeholder="来源" style="width: 110px" @change="refresh">
            <a-option v-for="opt in ISSUE_SOURCE_OPTIONS" :key="opt.value" :value="opt.value">
              {{ opt.label }}
            </a-option>
          </a-select>
          <!-- 计划完成：四个选项都只筛「处理中」的缺陷（已处理/不处理不该被催），
               伪值口径与后端 PLAN_FILTER_* 一致 -->
          <a-select v-model="queryParams.plan_finish" allow-clear placeholder="计划完成" style="width: 130px" @change="refresh">
            <a-option value="__overdue__">
              已超期
            </a-option>
            <a-option value="__due_soon__">
              3 天内到期
            </a-option>
            <a-option value="__none__">
              未标注
            </a-option>
            <a-option value="__planned__">
              已标注
            </a-option>
          </a-select>
          <a-button type="outline" @click="refresh">
            刷新
          </a-button>
        </a-space>
      </a-card>

      <!-- 左树右表（可拖拽分栏） -->
      <!--
        布局行必须有**确定高度**。原来只写 `flex: 1`，但它的父级
        `.static-scan-defects` 不是 flex 容器 —— `flex: 1` 无效，整行高度由内容决定，
        于是左树越展开页面越长（还会因祖先的 overflow 长出横向滚动条），
        右表又各自从视口反推高度，两边加起来超出视口。
        给这一行实测的确定高度后，左右两栏才有共同基准，各自内部滚动。
      -->
      <div ref="layoutRow" class="split-layout" :class="{ dragging: isDragging }" :style="{ height: `${layoutRowH}px` }">
        <!-- 左树：可切换维度（规则分布 / 项目组 / 业务领域 / 产品领域） -->
        <div class="split-left" :style="{ width: `${leftPanelWidth}px` }">
          <IssueScopeTree ref="scopeTreeRef" :filters="scopeTreeFilters" @change="onScopeChange" />
        </div>

        <!-- 拖拽手柄 -->
        <div class="split-handle" @mousedown="onDragStart" />

        <!-- 右表：缺陷列表 -->
        <div class="split-right">
          <a-card :bordered="false" class="split-card fill-body">
            <!-- 工具栏即卡片标题行：不再单独占一行，也不再显示「缺陷列表」标题文字 -->
            <template #title>
              <div class="defect-toolbar">
                <a-space>
                  <!-- 转交：选项目组 → 从该组成员里选处理人（与性能问题列表同形态） -->
                  <a-button type="primary" :disabled="!selectedIds.length" @click="openTransferModal()">
                    转交
                  </a-button>
                  <!-- 处理：状态流转统一入口（不处理需填原因，走弹窗） -->
                  <a-dropdown :disabled="!selectedIds.length" @select="(value: unknown) => onProcessSelect(value)">
                    <a-button type="primary" :disabled="!selectedIds.length" :loading="processLoading">
                      处理
                      <template #icon>
                        <icon-down />
                      </template>
                    </a-button>
                    <template #content>
                      <a-doption v-for="action in PROCESS_ACTIONS" :key="action.value" :value="action.value">
                        {{ action.label }}
                      </a-doption>
                    </template>
                  </a-dropdown>
                  <a-tooltip :content="canApproveNofix ? '逐条审批自己负责的不处理申请' : '当前账号没有不处理审批权限（需在项目组成员里配置领域架构师/总监）'" mini>
                    <a-button type="outline" status="warning" :disabled="!canApproveNofix" @click="onApprovalClick">
                      审批
                    </a-button>
                  </a-tooltip>
                  <a-button status="warning" :disabled="!selectedIds.length" :loading="batchVerifyLoading" @click="openVerifyDialog()">
                    重新验证
                  </a-button>
                  <a-tooltip content="把所选缺陷关联到 DMP 单号，可批量填同一个" mini>
                    <a-button type="outline" @click="openDmpModal">
                      DMP 编码
                    </a-button>
                  </a-tooltip>
                  <a-tooltip content="项目组标注所选缺陷的计划处理完成时间（留空即清除）" mini>
                    <a-button type="outline" :disabled="!selectedIds.length" @click="openPlanFinishModal">
                      计划完成
                    </a-button>
                  </a-tooltip>
                  <a-tooltip :content="selectedIds.length ? `只导出勾选的 ${selectedIds.length} 条` : '导出当前筛选下全部缺陷'" mini>
                    <a-button type="outline" status="success" @click="exportIssues">
                      导出
                    </a-button>
                  </a-tooltip>
                  <a-button status="success" @click="openImport">
                    导入
                  </a-button>
                  <a-button type="outline" @click="downloadImportTemplate">
                    下载模板
                  </a-button>
                  <!-- 补偿匹配白名单：拿白名单里的指纹回头匹配待处理缺陷，把漏标的补上。
                 白名单来源是「标记不处理」时勾选的「同步白名单」 -->
                  <a-tooltip content="用白名单里的指纹匹配待处理缺陷，命中的自动标记不处理" mini>
                    <a-button type="outline" status="warning" :loading="whitelistBusy" @click="compensateWhitelist">
                      补偿匹配白名单
                    </a-button>
                  </a-tooltip>
                  <!-- 删除：仅 config.toml [system] super_user 配置的用户可见/可用 -->
                  <a-button
                    v-if="canDeleteIssues"
                    status="danger"
                    :disabled="!selectedIds.length"
                    :loading="deleting"
                    @click="deleteSelectedIssues"
                  >
                    删除
                  </a-button>
                  <span v-if="selectedIds.length" class="selected-hint">已选 {{ selectedIds.length }} 条</span>
                </a-space>
                <!-- 最右：只看我负责的（默认开）。负责人是认领/转交记下的名字 -->
                <a-tooltip content="只显示负责人是自己的缺陷（认领与转交记下的名字都算）" mini>
                  <span class="mine-switch">
                    <a-switch v-model="mineOnly" size="small" @change="onMineOnlyChange" />
                    <span class="mine-switch-label">我负责的</span>
                  </span>
                </a-tooltip>
              </div>
            </template>
            <!-- 吃掉右栏剩余高度；配合实测高度让表格体正好等于这块空间 -->
            <div ref="tableWrap" class="table-fill">
              <a-table
                v-model:selected-keys="selectedIds"
                :loading="isLoading"
                :data="dataList"
                :columns="columns"
                :pagination="{
                  total,
                  current: queryParams.page_num,
                  pageSize: queryParams.page_size,
                  showTotal: true,
                  showPageSize: true,
                  pageSizeOptions: [10, 20, 50, 100, 200, 1000],
                }"
                row-key="id"
                size="small"
                column-resizable
                :row-selection="{ type: 'checkbox', showCheckedAll: true }"
                :scroll="{ minWidth: 1480, y: tableHeight }"
                @sorter-change="handleSorterChange"
                @page-change="onPageChange"
                @page-size-change="onPageSizeChange"
                @filter-change="onTableFilter"
              >
                <template #filter-defect_code>
                  <ColumnFilterPanel v-model="columnFilters.defect_code" @change="onColumnFilterChange" />
                </template>
                <template #filter-title>
                  <ColumnFilterPanel v-model="columnFilters.title" @change="onColumnFilterChange" />
                </template>
                <template #filter-category>
                  <ColumnFilterPanel v-model="columnFilters.category" @change="onColumnFilterChange" />
                </template>
                <template #filter-assignee>
                  <ColumnFilterPanel v-model="columnFilters.assignee" @change="onColumnFilterChange" />
                </template>
                <template #filter-file_path>
                  <ColumnFilterPanel v-model="columnFilters.file_path" @change="onColumnFilterChange" />
                </template>
                <template #filter-hit_count>
                  <ColumnFilterPanel v-model="columnFilters.hit_count" @change="onColumnFilterChange" />
                </template>
                <template #filter-introduced_at>
                  <ColumnFilterPanel v-model="columnFilters.introduced_at" @change="onColumnFilterChange" />
                </template>
                <template #filter-plan_finish_date>
                  <ColumnFilterPanel v-model="columnFilters.plan_finish_date" @change="onColumnFilterChange" />
                </template>
                <template #filter-dmp_defect_code>
                  <ColumnFilterPanel v-model="columnFilters.dmp_defect_code" @change="onColumnFilterChange" />
                </template>
                <template #filter-updated_at>
                  <ColumnFilterPanel v-model="columnFilters.updated_at" @change="onColumnFilterChange" />
                </template>
                <template #defectCode="{ record }">
                  <!-- 编号+复制按钮必须同一行：不设 nowrap 时按钮会把编号挤到第二行 -->
                  <a-typography-text v-if="record.defect_code" copyable :copy-text="record.defect_code" class="cell-nowrap" style="font-size: 12px">
                    {{ record.defect_code }}
                  </a-typography-text>
                  <span v-else class="text-muted">-</span>
                </template>
                <template #source="{ record }">
                  <a-tag :color="issueSourceLabel(record.source).color" size="small">
                    {{ issueSourceLabel(record.source).label }}
                  </a-tag>
                </template>
                <!-- 文件列即代码入口：路径 + 行号整块可点，比在操作列再塞一个按钮更顺手 -->
                <template #filePath="{ record }">
                  <a-tooltip content="查看代码（默认最新提交，可切到检出时）" mini>
                    <span class="code-link" @click.stop="viewCode(record)">
                      {{ record.file_path }}<span v-if="record.start_line" class="code-link-line">:{{ record.start_line }}</span>
                    </span>
                  </a-tooltip>
                </template>
                <template #domain="{ record }">
                  <a-tag :color="domainLabels[record.domain]?.color ?? 'gray'" size="small">
                    {{ domainLabels[record.domain]?.label ?? record.domain }}
                  </a-tag>
                </template>
                <template #dmpCode="{ record }">
                  <a-typography-text v-if="record.dmp_defect_code" copyable :copy-text="record.dmp_defect_code">
                    {{ record.dmp_defect_code }}
                  </a-typography-text>
                  <span v-else class="dmp-empty">未关联</span>
                </template>
                <template #risk="{ record }">
                  <a-tag v-if="record.risk_level" :color="riskLabels[record.risk_level]?.color ?? 'gray'" size="small">
                    {{ riskLabels[record.risk_level]?.label ?? record.risk_level }}
                  </a-tag>
                  <span v-else class="text-muted">-</span>
                </template>
                <template #status="{ record }">
                  <!-- 已暂缓：悬浮直接展示暂缓原因（原因必填，状态标签后面无需再点详情） -->
                  <a-tooltip
                    v-if="record.status === 'deferred' && record.defer_reason"
                    position="top"
                    mini
                    :content-style="{ maxWidth: '460px' }"
                  >
                    <template #content>
                      <div class="status-tip">
                        暂缓原因：{{ record.defer_reason }}
                      </div>
                    </template>
                    <span class="status-cell">
                      <a-tag :color="issueStatusLabel(record).color" size="small">
                        {{ issueStatusLabel(record).label }}
                      </a-tag>
                    </span>
                  </a-tooltip>
                  <!-- 有复核记录时悬浮展示最近一次复核结果（时间 + 结论与依据）+ 直接打开那一轮报告；
                       AI 直判（复核前未人工标记「已修复」）额外标一枚小徽标，便于和人工流程区分 -->
                  <a-tooltip
                    v-else-if="record.last_verify_at"
                    position="top"
                    mini
                    :content-style="{ maxWidth: '460px' }"
                  >
                    <template #content>
                      <div class="status-tip">
                        {{ statusTooltip(record) }}
                      </div>
                      <div v-if="record.last_verify_has_report" class="tip-report-link" @click="openVerifyReport(record)">
                        查看复核报告 →
                      </div>
                    </template>
                    <span class="status-cell">
                      <a-tag :color="issueStatusLabel(record).color" size="small">
                        {{ issueStatusLabel(record).label }}
                      </a-tag>
                      <span v-if="isAiDirectVerified(record)" class="ai-direct-badge">AI直判</span>
                    </span>
                  </a-tooltip>
                  <span v-else class="status-cell">
                    <a-tag :color="issueStatusLabel(record).color" size="small">
                      {{ issueStatusLabel(record).label }}
                    </a-tag>
                    <span v-if="isAiDirectVerified(record)" class="ai-direct-badge">AI直判</span>
                  </span>
                </template>
                <template #nofixApproval="{ record }">
                  <a-tag
                    v-if="record.nofix_approval_state && record.nofix_approval_state !== 'none'"
                    :color="nofixStateLabel(record.nofix_approval_state).color"
                    size="small"
                  >
                    {{ nofixStateLabel(record.nofix_approval_state).label }}
                  </a-tag>
                  <span v-else class="text-muted">-</span>
                </template>
                <template #planFinish="{ record }">
                  <!-- 计划完成时间：点单元格可单条改；着色口径见 planFinishHint -->
                  <span
                    v-if="!record.plan_finish_date"
                    class="plan-empty"
                    title="未标注计划完成时间（点击设置）"
                    @click.stop="openPlanFinishModalFor(record)"
                  >未标注</span>
                  <span
                    v-else
                    class="plan-cell"
                    :title="`计划完成：${record.plan_finish_date}（点击修改）`"
                    @click.stop="openPlanFinishModalFor(record)"
                  >
                    {{ record.plan_finish_date }}
                    <span v-if="planFinishHint(record).text" :class="planFinishHint(record).cls">{{ planFinishHint(record).text }}</span>
                  </span>
                </template>
                <template #introducedAt="{ record }">
                  <!-- 引入时间列：为空时显示 -，悬浮展示完整 commit / 作者 / 时间 -->
                  <a-tooltip
                    :content="record.introduced_commit || record.introduced_author || record.introduced_at
                      ? `Commit：${record.introduced_commit || '-'}\n引入者：${record.introduced_author || '-'}\n时间：${formatTime(record.introduced_at)}`
                      : '非 git 仓库或该行未被版本控制，无法定位引入时间'"
                    position="top"
                    mini
                  >
                    <span>{{ formatTime(record.introduced_at) }}</span>
                  </a-tooltip>
                </template>
                <template #hitCount="{ record }">
                  <!-- 命中 = 该缺陷累计被检出的次数（首次为 1，重扫再次命中同一指纹 +1），
                       用来判断问题是否反复出现；最近一次命中时间看「更新时间」 -->
                  <a-tooltip content="累计被检出的次数：首次检出为 1，之后每次扫描再次命中同一问题 +1；最近一次命中时间见「更新时间」" position="top" mini>
                    <span class="cell-nowrap">{{ record.hit_count }}</span>
                  </a-tooltip>
                </template>
                <template #updatedAt="{ record }">
                  <!-- 更新时间：后端给 RFC3339，formatTime 按用户设置的时区渲染；
                       时间中间的空白是折行点，必须 nowrap 才不会断成两行 -->
                  <span class="cell-nowrap">{{ formatTime(record.updated_at) }}</span>
                </template>
                <!-- 不处理原因列：展示字典 label，为空显示占位符，null 不渲染 -->
                <template #wontFixReason="{ record }">
                  <span v-if="record.wont_fix_reason_code">
                    {{ wontFixReasonLabelMap[record.wont_fix_reason_code] ?? record.wont_fix_reason_code }}
                  </span>
                  <span v-else class="text-muted">-</span>
                </template>
                <template #ops="{ record }">
                  <a-space :size="4">
                    <a-button type="text" size="small" :disabled="!record.ai_detail_report" @click="viewReport(record)">
                      报告
                    </a-button>
                    <a-button type="text" size="small" @click="viewCode(record)">
                      代码
                    </a-button>
                    <!-- 其余动作收进「更多」，避免操作列过宽、也少一眼三个按钮的噪音 -->
                    <a-dropdown trigger="click" @select="(value: unknown) => onOpsSelect(value, record)">
                      <a-button type="text" size="small">
                        更多
                        <template #icon>
                          <icon-down />
                        </template>
                      </a-button>
                      <template #content>
                        <a-doption value="batch">
                          查看批次
                        </a-doption>
                        <a-doption value="events">
                          流转
                        </a-doption>
                        <a-doption value="notes">
                          备注与原因
                        </a-doption>
                        <a-doption value="addNote">
                          添加备注
                        </a-doption>
                        <a-doption value="similar">
                          疑似重复
                        </a-doption>
                        <a-doption
                          v-if="record.nofix_approval_state && record.nofix_approval_state !== 'none'"
                          value="approvalHistory"
                        >
                          审批记录
                        </a-doption>
                        <a-doption v-if="record.nofix_approval_state === 'pending' && canApproveNofix" value="approve">
                          审批
                        </a-doption>
                        <a-doption v-if="record.nofix_approval_state === 'pending'" value="withdrawApproval">
                          撤回申请
                        </a-doption>
                        <a-doption v-if="canConfirmRepro(record)" value="confirmRepro">
                          确认复现
                        </a-doption>
                        <a-doption v-if="canDeleteIssues" value="delete">
                          删除
                        </a-doption>
                      </template>
                    </a-dropdown>
                  </a-space>
                </template>
              </a-table>
            </div>
          </a-card>
        </div>
      </div>

      <!-- 标记已修复弹窗（批量） -->
      <!-- DMP 缺陷编码：留空提交即清除关联 -->
      <a-modal
        v-model:visible="dmpVisible"
        :title="`设置 DMP 缺陷编码（${dmpTargets.length} 条）`"
        :ok-loading="dmpLoading"
        @ok="submitDmpCode"
      >
        <a-form :model="{ dmpCode }" layout="vertical">
          <a-form-item label="DMP 缺陷编码">
            <a-input v-model="dmpCode" placeholder="如 DMP-2026-0001，留空则清除关联" allow-clear />
          </a-form-item>
          <a-alert v-if="!dmpCode.trim()" type="warning">
            留空提交会清除所选 {{ dmpTargets.length }} 条缺陷的 DMP 编码
          </a-alert>
        </a-form>
      </a-modal>

      <!-- 计划处理完成时间：留空提交即清除（项目组标注，纯日期，不卡流转） -->
      <a-modal
        v-model:visible="planFinishVisible"
        :title="`设置计划处理完成时间（${planFinishTargets.length} 条）`"
        :ok-loading="planFinishLoading"
        @ok="submitPlanFinish"
      >
        <a-form :model="{ planFinishDate }" layout="vertical">
          <a-form-item label="计划处理完成时间">
            <a-date-picker v-model="planFinishDate" value-format="YYYY-MM-DD" style="width: 100%" placeholder="选择日期（精确到日）" allow-clear />
          </a-form-item>
          <a-alert v-if="!planFinishDate" type="warning">
            未选日期提交会清除所选 {{ planFinishTargets.length }} 条缺陷的计划完成时间
          </a-alert>
        </a-form>
      </a-modal>

      <!-- 疑似重复缺陷：同仓库同文件/方法/指纹 + 文本相似 -->
      <a-modal v-model:visible="similarVisible" :title="`疑似重复 · ${similarTitle}`" width="860px" :footer="false">
        <a-table :data="similarRows" :loading="similarLoading" :pagination="false" row-key="id" size="small">
          <template #columns>
            <a-table-column title="缺陷编号" data-index="defect_code" :width="180" ellipsis tooltip />
            <a-table-column title="标题" data-index="title" ellipsis tooltip />
            <a-table-column title="状态" data-index="status" :width="90" />
            <a-table-column title="文件" data-index="file_path" :width="200" ellipsis tooltip />
            <a-table-column title="行" data-index="start_line" :width="60" />
            <a-table-column title="相似度" :width="90">
              <template #cell="{ record }">
                <a-tag :color="record.score >= 0.8 ? 'red' : record.score >= 0.65 ? 'orange' : 'gray'" size="small">
                  {{ Math.round(record.score * 100) }}%
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="依据" :width="240" ellipsis tooltip>
              <template #cell="{ record }">
                {{ (record.reasons || []).join('；') }}
              </template>
            </a-table-column>
          </template>
        </a-table>
      </a-modal>

      <!-- 不处理审批：展示完整理由，可逐条同意/驳回并自动带出下一条 -->
      <a-modal
        v-model:visible="reviewVisible"
        fullscreen
        :footer="false"
        :body-style="{ padding: '12px', flex: '1 1 auto', minHeight: 0, overflow: 'hidden' }"
      >
        <template #title>
          <div class="report-modal-head">
            <span class="report-modal-title">审批不处理申请</span>
            <a-space :size="8" class="report-modal-actions">
              <a-button size="small" :disabled="!reviewRow" @click="openApprovalNotes">
                备注与原因
              </a-button>
              <a-button size="small" type="primary" status="success" :disabled="!reviewRow" @click="viewApprovalCode">
                <template #icon>
                  <icon-code />
                </template>
                查看代码
              </a-button>
              <a-button-group size="small">
                <a-button :disabled="!reviewRow || reviewLoading || approvalQueueLoading || !approvalHasPrev" @click="stepApproval(-1)">
                  ‹ 上一条
                </a-button>
                <a-button :disabled="!reviewRow || reviewLoading || approvalQueueLoading || !approvalHasNext" @click="stepApproval(1)">
                  下一条 ›
                </a-button>
              </a-button-group>
            </a-space>
          </div>
        </template>
        <div v-if="reviewLoading" style="padding: 24px">
          加载中…
        </div>
        <template v-if="reviewRow">
          <div style="display: flex; gap: 16px; align-items: stretch; height: 100%; min-height: 0">
            <div style="flex: 1 1 56%; min-width: 0; height: 100%; overflow-y: auto; overflow-x: hidden; border-right: 1px solid var(--color-border-2); padding-right: 12px">
              <div style="font-weight: 600; margin-bottom: 8px; position: sticky; top: 0; background: var(--color-bg-2); z-index: 1">
                缺陷报告（可滚动）
              </div>
              <MdPreview v-if="reviewRow.ai_detail_report" :model-value="reviewRow.ai_detail_report" />
              <a-empty v-else description="该缺陷没有 AI 报告" />
            </div>
            <div style="flex: 1 1 44%; min-width: 0; height: 100%; overflow-y: auto; overflow-x: hidden; display: flex; flex-direction: column">
              <a-descriptions :column="2" size="small" bordered>
                <a-descriptions-item label="缺陷编号">
                  {{ reviewRow.defect_code || '-' }}
                </a-descriptions-item>
                <a-descriptions-item label="项目组">
                  {{ reviewRow.project_group_name || '-' }}
                </a-descriptions-item>
                <a-descriptions-item label="缺陷标题" :span="2">
                  {{ reviewRow.issue_title }}
                </a-descriptions-item>
                <a-descriptions-item label="产品领域">
                  {{ reviewRow.product_domain || '-' }}
                </a-descriptions-item>
                <a-descriptions-item label="申请人">
                  {{ reviewRow.requester_name }}
                </a-descriptions-item>
                <a-descriptions-item label="申请时间">
                  {{ formatTime(reviewRow.created_at) }}
                </a-descriptions-item>
                <a-descriptions-item label="当前状态">
                  {{ reviewRow.issue_status }}
                </a-descriptions-item>
              </a-descriptions>
              <a-divider style="margin: 12px 0" />
              <div class="approval-reason-block">
                <div><b>原因分类：</b>{{ reviewRow.reason_code ? (wontFixReasonLabelMap[reviewRow.reason_code] ?? reviewRow.reason_code) : '未指定' }}</div>
                <div class="nofix-long-text">
                  <b>不处理原因：</b>{{ reviewRow.reason }}
                </div>
                <div v-if="reviewRow.impact_note" class="nofix-long-text">
                  <b>影响说明：</b>{{ reviewRow.impact_note }}
                </div>
                <div v-if="reviewRow.evidence" class="nofix-long-text">
                  <b>补充证据：</b>{{ reviewRow.evidence }}
                </div>
              </div>
              <a-form-item label="审批意见（必填）" style="margin-top: 12px">
                <a-textarea v-model="reviewComment" :auto-size="{ minRows: 4, maxRows: 10 }" :max-length="500" show-word-limit />
              </a-form-item>
              <div style="display: flex; gap: 8px; justify-content: flex-end; margin-top: 4px">
                <a-button @click="reviewVisible = false">
                  关闭
                </a-button>
                <a-button status="danger" :loading="reviewSubmitting" @click="submitApproval('rejected', false)">
                  驳回
                </a-button>
                <a-button status="danger" type="outline" :loading="reviewSubmitting" @click="submitApproval('rejected', true)">
                  驳回并下一条
                </a-button>
                <a-button type="primary" :loading="reviewSubmitting" @click="submitApproval('approved', false)">
                  同意
                </a-button>
                <a-button type="primary" status="success" :loading="reviewSubmitting" @click="submitApproval('approved', true)">
                  同意并下一条
                </a-button>
              </div>
            </div>
          </div>
        </template>
      </a-modal>

      <!-- 转交弹窗：处理人从系统用户里选（缺陷本身没有项目组字段，不在此改归属） -->
      <a-modal v-model:visible="transferVisible" title="转交缺陷" :width="520" :footer="false" unmount-on-close>
        <a-form layout="vertical" :model="layoutOnlyModel">
          <a-alert type="info" class="m-b-12px">
            将把 {{ transferTargets.length }} 条缺陷转交给指定处理人（「待修复」会同时进入修复中）
          </a-alert>
          <a-form-item label="处理人" required>
            <!-- 手输请填登录名：「标记已修复」按登录名判定是不是本人 -->
            <a-select v-model="transferAssignee" allow-search allow-create :filter-option="false" :loading="transferUsersLoading" placeholder="输入姓名/登录名搜索" @search="searchTransferUsers">
              <a-option v-for="u in transferUserOptions" :key="u.value" :value="u.value">
                {{ u.label }}
              </a-option>
            </a-select>
          </a-form-item>
          <a-form-item label="项目组">
            <a-select v-model="transferProjectGroup" allow-search allow-clear placeholder="默认按工程归属；特殊工程可指定其他项目组">
              <a-option v-for="g in pgOptions" :key="g.value" :value="g.value">
                {{ g.label }}
              </a-option>
            </a-select>
            <div class="text-muted" style="margin-top: 4px; font-size: 12px">
              只改缺陷归属，不改工程；重新验证仍按原仓库拉代码。
            </div>
          </a-form-item>
          <a-form-item label="说明（可选）">
            <a-input v-model="transferRemark" placeholder="写入流转记录" allow-clear />
          </a-form-item>
        </a-form>
        <div style="display: flex; justify-content: flex-end; gap: 8px">
          <a-button @click="transferVisible = false">
            取消
          </a-button>
          <a-button type="primary" :loading="transferLoading" @click="submitTransfer">
            确认转交
          </a-button>
        </div>
      </a-modal>

      <!-- 标记已修复弹窗（批量）：说明必填，只有当前处理人的行会被改，别人的行由后端跳过 -->
      <a-modal
        v-model:visible="fixedVisible"
        :title="`标记已修复（${fixedTargets.length} 条）`"
        width="560px"
        :ok-loading="processLoading"
        @ok="submitFixed"
        @cancel="fixedVisible = false"
      >
        <a-form layout="vertical" :model="layoutOnlyModel">
          <a-alert type="info" class="m-b-12px">
            修复说明会写进每条缺陷的流转记录 —— 「怎么修的」是复核与复盘的依据。
            <br>
            只有<b>当前处理人</b>能标记：处理人是别人的行会被跳过（请先转交），
            没人负责的行则把标记人认作处理人。
          </a-alert>
          <a-form-item label="修复说明" required>
            <a-textarea
              v-model="fixedRemark"
              placeholder="改了什么、在哪个分支/提交（复核会拉最新代码核对）"
              :max-length="500"
              show-word-limit
              :auto-size="{ minRows: 3 }"
            />
          </a-form-item>
        </a-form>
      </a-modal>

      <!-- 标记不处理弹窗（批量） -->
      <a-modal v-model:visible="wontFixVisible" :title="`申请不处理（${wontFixTargets.length} 条）`" width="560px" :ok-loading="wontFixLoading" @ok="submitWontFix" @cancel="wontFixVisible = false">
        <a-form layout="vertical" :model="layoutOnlyModel">
          <a-alert type="warning" class="m-b-12px">
            将对 {{ wontFixTargets.length }} 条缺陷提交不处理申请：缺陷状态在审批通过前保持不变，需领域架构师或总监审批；驳回后可修改证据重新申请
          </a-alert>
          <!-- 不处理原因分类（必选，后续统计与过滤的依据） -->
          <a-form-item label="原因分类" required>
            <a-select
              v-model="wontFixForm.reason_code"
              placeholder="请选择原因分类（必选）"
              allow-clear
            >
              <a-option
                v-for="opt in wontFixReasonOptions"
                :key="opt.value"
                :value="opt.value"
              >
                {{ opt.label }}
              </a-option>
            </a-select>
          </a-form-item>
          <a-form-item label="不处理原因" required>
            <a-textarea v-model="wontFixForm.reason" placeholder="如：测试环境专用配置，生产不启用" :max-length="2000" show-word-limit :auto-size="{ minRows: 3 }" />
          </a-form-item>
          <a-form-item label="影响说明">
            <a-textarea v-model="wontFixForm.impact_note" placeholder="说明该问题不处理的影响范围" :max-length="1000" show-word-limit :auto-size="{ minRows: 2 }" />
          </a-form-item>
          <a-form-item label="同步白名单">
            <a-checkbox v-model="wontFixForm.sync_whitelist">
              同时创建白名单条目（后续扫描该 fingerprint 不再计入）
            </a-checkbox>
          </a-form-item>
          <a-form-item v-if="wontFixForm.sync_whitelist" label="白名单过期时间（空=永久）">
            <a-date-picker v-model="wontFixForm.expires_at" value-format="YYYY-MM-DD" style="width: 100%" />
          </a-form-item>
        </a-form>
      </a-modal>

      <!-- 不处理审批记录（申请/驳回/撤回/通过全部周期） -->
      <a-modal
        v-model:visible="approvalHistoryVisible"
        :title="`审批记录 · ${approvalHistoryTitle}`"
        width="820px"
        :footer="false"
      >
        <a-table
          :data="approvalHistoryRows"
          :loading="approvalHistoryLoading"
          :pagination="false"
          row-key="id"
          size="small"
        >
          <template #columns>
            <a-table-column title="申请时间" :width="150">
              <template #cell="{ record }">
                {{ formatTime(record.created_at) }}
              </template>
            </a-table-column>
            <a-table-column title="状态" :width="90">
              <template #cell="{ record }">
                <a-tag :color="nofixStateLabel(record.status).color" size="small">
                  {{ nofixStateLabel(record.status).label }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="申请人" :width="100">
              <template #cell="{ record }">
                {{ record.requester_name }}
              </template>
            </a-table-column>
            <a-table-column title="原因" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.reason }}
              </template>
            </a-table-column>
            <a-table-column title="审批人" :width="140">
              <template #cell="{ record }">
                <span v-if="record.approver_name">
                  {{ record.approver_name }}
                  <span class="text-muted">（{{ record.approver_role === 'director' ? '总监' : '领域架构师' }}）</span>
                </span>
                <span v-else class="text-muted">-</span>
              </template>
            </a-table-column>
            <a-table-column title="审批意见" ellipsis tooltip>
              <template #cell="{ record }">
                <span v-if="record.decision_comment">{{ record.decision_comment }}</span>
                <span v-else class="text-muted">-</span>
              </template>
            </a-table-column>
            <a-table-column title="审批时间" :width="150">
              <template #cell="{ record }">
                <span v-if="record.decided_at">{{ formatTime(record.decided_at) }}</span>
                <span v-else class="text-muted">-</span>
              </template>
            </a-table-column>
          </template>
        </a-table>
      </a-modal>

      <!-- 流转记录抽屉 -->
      <a-drawer
        :visible="eventsVisible"
        :width="520"
        :title="`流转记录 · ${eventsRow?.title ?? ''}`"
        :footer="false"
        @cancel="eventsVisible = false"
      >
        <a-spin :loading="eventsLoading" style="width: 100%">
          <a-timeline v-if="eventsList.length">
            <a-timeline-item v-for="ev in eventsView" :key="ev.id" :label="formatTime(ev.created_at)">
              <div class="event-item">
                <a-tag :color="eventLabel(ev).color" size="small">
                  {{ eventLabel(ev).label }}
                </a-tag>
                <span v-if="ev.from_status || ev.to_status" class="event-transition">
                  {{ statusLabels[ev.from_status ?? '']?.label ?? ev.from_status ?? '—' }}
                  →
                  {{ statusLabels[ev.to_status ?? '']?.label ?? ev.to_status ?? '—' }}
                </span>
              </div>
              <!-- 处理人变化（转交 / 认领）：谁经手的缺陷一目了然 -->
              <div v-if="assigneeChangeText(ev.meta)" class="event-meta-row event-assignee-row">
                <span class="event-meta-label">处理人</span>
                <span class="event-meta-value">{{ assigneeChangeText(ev.meta) }}</span>
              </div>
              <!-- 结构化上下文（复核事件）：分支 / commit / 时间 / 提交人 + 标题 + 结论 / 详情，
                   比一整行长文案好读；人工流转事件没有 kind，退回下面的 reason 文案 -->
              <template v-if="ev.meta?.kind">
                <div class="event-meta">
                  <div v-if="ev.meta.branch || ev.meta.commit_sha" class="event-meta-row">
                    <span class="event-meta-label">提交</span>
                    <span class="event-meta-value">
                      <span v-if="ev.meta.branch" class="event-branch">{{ ev.meta.branch }}</span>
                      <a-tooltip v-if="ev.meta.commit_sha" :content="ev.meta.commit_sha" mini>
                        <span class="event-sha">{{ ev.meta.commit_short_sha || shortSha(ev.meta.commit_sha) }}</span>
                      </a-tooltip>
                      <span v-if="ev.meta.commit_time" class="event-meta-sub">{{ formatTime(ev.meta.commit_time) }}</span>
                      <span v-if="ev.meta.commit_author" class="event-meta-sub">{{ ev.meta.commit_author }}</span>
                    </span>
                  </div>
                  <div v-if="ev.meta.git_url" class="event-meta-row">
                    <span class="event-meta-label">仓库</span>
                    <span class="event-meta-value" :title="ev.meta.git_url">{{ ev.meta.git_url }}</span>
                  </div>
                  <div v-if="ev.meta.commit_subject" class="event-commit-subject" :title="ev.meta.commit_subject">
                    {{ ev.meta.commit_subject }}
                  </div>
                  <div v-if="ev.meta.verdict" class="event-meta-row">
                    <span class="event-meta-label">{{ metaPrefix(ev.meta) }}结论</span>
                    <span class="event-meta-value">
                      <a-tag :color="verifyVerdictLabels[ev.meta.verdict]?.color ?? 'gray'" size="small">
                        {{ verifyVerdictLabels[ev.meta.verdict]?.label ?? ev.meta.verdict }}
                      </a-tag>
                      <span v-if="ev.meta.model" class="event-meta-sub">{{ ev.meta.model }}</span>
                    </span>
                  </div>
                  <div v-if="ev.meta.rationale" class="event-meta-row">
                    <span class="event-meta-label">{{ metaPrefix(ev.meta) }}详情</span>
                    <span class="event-meta-value event-meta-text">{{ ev.meta.rationale }}</span>
                  </div>
                </div>
              </template>
              <template v-else-if="isApprovalDecisionEvent(ev) && ev.meta">
                <div class="event-meta">
                  <div v-if="ev.meta.approver_name" class="event-meta-row">
                    <span class="event-meta-label">审批人</span>
                    <span class="event-meta-value">
                      {{ ev.meta.approver_name }}
                      <span v-if="ev.meta.approver_role" class="event-meta-sub">（{{ approverRoleLabel(ev.meta.approver_role) }}）</span>
                    </span>
                  </div>
                  <div v-if="ev.meta.decision_comment" class="event-meta-row">
                    <span class="event-meta-label">审批意见</span>
                    <span class="event-meta-value event-meta-text">{{ ev.meta.decision_comment }}</span>
                  </div>
                </div>
              </template>
              <template v-else-if="isNoFixEvent(ev) && ev.meta?.reason">
                <div class="event-meta">
                  <div v-if="ev.meta.reason_code" class="event-meta-row">
                    <span class="event-meta-label">原因分类</span>
                    <span class="event-meta-value">{{ wontFixReasonLabelMap[ev.meta.reason_code] ?? ev.meta.reason_code }}</span>
                  </div>
                  <div class="event-meta-row">
                    <span class="event-meta-label">不处理原因</span>
                    <span class="event-meta-value event-meta-text">{{ ev.meta.reason }}</span>
                  </div>
                  <div v-if="ev.meta.impact_note" class="event-meta-row">
                    <span class="event-meta-label">影响说明</span>
                    <span class="event-meta-value event-meta-text">{{ ev.meta.impact_note }}</span>
                  </div>
                  <div v-if="ev.meta.approval_comment" class="event-meta-row">
                    <span class="event-meta-label">审批意见</span>
                    <span class="event-meta-value event-meta-text">{{ ev.meta.approval_comment }}</span>
                  </div>
                </div>
              </template>
              <div v-else-if="ev.reason" class="event-reason">
                {{ formatEventReason(ev) }}
              </div>
              <div v-if="ev.detail_report" class="event-report-link">
                <a-button type="text" size="mini" @click="viewEventReport(ev)">
                  查看{{ metaPrefix(ev.meta) }}报告
                </a-button>
              </div>
              <div v-if="ev.commit_sha && !ev.meta" class="event-commit">
                commit: {{ shortSha(ev.commit_sha) }}
              </div>
              <!-- 操作人：人工动作记登录名，扫描/复核流水线记 system（显示为「系统」）；
                   历史事件没有该字段，不显示这一行 -->
              <div v-if="ev.operator" class="event-operator">
                操作人：{{ operatorLabel(ev.operator) }}
              </div>
            </a-timeline-item>
          </a-timeline>
          <a-empty v-else description="暂无流转记录" />
        </a-spin>
      </a-drawer>

      <!-- 复核报告弹窗：即该轮 AI 复核写的完整报告（随流转事件留档） -->
      <a-modal
        :visible="eventReportVisible"
        width="75%"
        :title="`复核报告 · ${eventReportRow ? formatTime(eventReportRow.created_at) : ''}`"
        :footer="false"
        :body-style="{ maxHeight: '76vh', overflowY: 'auto' }"
        unmount-on-close
        @cancel="eventReportVisible = false"
      >
        <MdPreview v-if="eventReportRow?.detail_report" :model-value="eventReportRow.detail_report" />
        <a-empty v-else description="该事件没有附带报告" />
      </a-modal>

      <!-- 查看报告弹窗（富文本渲染 Markdown，宽幅+可滚动，避免抽屉显示不全） -->
      <a-modal
        :visible="reportVisible"
        width="85%"
        :title="reportRow?.title ?? 'AI 详细报告'"
        :footer="false"
        :body-style="{ maxHeight: '78vh', overflowY: 'auto' }"
        unmount-on-close
        @cancel="reportVisible = false"
      >
        <!-- 标题栏固定在弹窗顶部：备注入口与下载不随报告正文滚动 -->
        <template #title>
          <div class="report-modal-head">
            <span class="report-modal-title">{{ reportRow?.title ?? 'AI 详细报告' }}</span>
            <a-space :size="8" class="report-modal-actions">
              <a-button size="small" type="primary" @click="openReportTransfer">
                转交
              </a-button>
              <a-dropdown trigger="click" :disabled="!reportRow" @select="onReportProcessSelect">
                <a-button size="small" type="primary" :loading="processLoading">
                  处理
                  <template #icon>
                    <icon-down />
                  </template>
                </a-button>
                <template #content>
                  <a-doption v-for="action in PROCESS_ACTIONS" :key="action.value" :value="action.value">
                    {{ action.label }}
                  </a-doption>
                </template>
              </a-dropdown>
              <a-button size="small" status="warning" :disabled="!reportRow || !canVerify(reportRow)" :loading="batchVerifyLoading" @click="openReportVerify">
                重新验证
              </a-button>
              <a-button size="small" type="primary" @click="openReportNotes">
                备注与原因
              </a-button>
              <!-- 看报告时最常追问「这段代码现在长什么样」，入口就放在标题栏；
                   用绿色实心 + 代码图标与其它蓝色动作区分开，避免一排按钮里找不到 -->
              <a-button size="small" type="primary" status="success" :disabled="!reportRow" @click="reportRow && viewCode(reportRow)">
                <template #icon>
                  <icon-code />
                </template>
                查看代码
              </a-button>
              <a-button size="small" type="outline" status="success" :disabled="!reportRow?.ai_detail_report" @click="downloadReport">
                <template #icon>
                  <icon-download />
                </template>
                下载 md
              </a-button>
            </a-space>
          </div>
        </template>
        <a-descriptions :column="3" bordered size="small" class="m-b-12px">
          <a-descriptions-item label="领域">
            {{ domainLabels[reportRow?.domain ?? '']?.label ?? reportRow?.domain }}
          </a-descriptions-item>
          <a-descriptions-item label="风险">
            {{ reportRow?.risk_level ?? '-' }}
          </a-descriptions-item>
          <a-descriptions-item label="状态">
            {{ statusLabels[reportRow?.status ?? '']?.label ?? reportRow?.status }}
          </a-descriptions-item>
          <a-descriptions-item label="文件" :span="3">
            {{ reportRow?.file_path }}{{ reportRow?.start_line ? `:${reportRow.start_line}` : '' }}
          </a-descriptions-item>
          <a-descriptions-item label="引入时间">
            {{ formatTime(reportRow?.introduced_at) }}
          </a-descriptions-item>
          <a-descriptions-item label="引入者">
            {{ reportRow?.introduced_author || '-' }}
          </a-descriptions-item>
          <a-descriptions-item label="引入 Commit">
            <a-tooltip v-if="reportRow?.introduced_commit" :content="reportRow.introduced_commit" mini>
              <span style="font-family: monospace">{{ shortSha(reportRow.introduced_commit) }}</span>
            </a-tooltip>
            <span v-else>-</span>
          </a-descriptions-item>
        </a-descriptions>
        <!-- 契约 A：主报告 = 代表检出的报告；「检出记录」列出该缺陷历次全部检出，可切换查看各自报告 -->
        <a-tabs v-model:active-key="reportTab" lazy-load>
          <a-tab-pane key="main" title="主报告">
            <MdPreview v-if="reportRow?.ai_detail_report" :model-value="reportRow.ai_detail_report" />
            <a-empty v-else description="暂无详细报告" />
          </a-tab-pane>
          <a-tab-pane key="detections" title="检出记录">
            <IssueDetectionsPanel v-if="reportRow" :issue-id="reportRow.id" />
          </a-tab-pane>
        </a-tabs>
      </a-modal>

      <!-- 代码预览：默认最新 commit，可切到缺陷检出时的 commit -->
      <CodePreviewDrawer
        v-model:visible="codeVisible"
        :issue-id="codeRow?.id ?? ''"
        :title="codeRow?.title"
        :detection-commit="codeRow?.last_seen_commit ?? codeRow?.first_seen_commit"
      />
    </div>
    <!-- 暂缓处理弹窗（批量；原因必填，状态仍归「处理中」） -->
    <a-modal
      v-model:visible="deferVisible"
      :title="`暂缓处理（${deferTargets.length} 条）`"
      :ok-loading="processLoading"
      @ok="submitDefer"
    >
      <a-form :model="{ deferReason }" layout="vertical">
        <a-form-item label="暂缓原因" required>
          <a-textarea
            v-model="deferReason"
            placeholder="说明为什么暂时不修，例如：等待上游组件修复、排入下个版本、需要业务确认复现路径"
            :auto-size="{ minRows: 3, maxRows: 6 }"
            allow-clear
          />
        </a-form-item>
      </a-form>
      <a-alert type="info">
        暂缓后状态显示「已暂缓」，仍计入「处理中」；在「处理」下拉里选「恢复处理」可回到待修复。
      </a-alert>
    </a-modal>

    <!-- 备注与原因：备注历史 + 不处理/暂缓原因，可直接补备注 -->
    <a-modal
      v-model:visible="notesVisible"
      title="备注与原因"
      :footer="false"
      width="600px"
    >
      <template v-if="notesRow">
        <a-descriptions :column="1" bordered size="small">
          <a-descriptions-item label="当前状态">
            <a-tag :color="notesStatusLabel.color" size="small">
              {{ notesStatusLabel.label }}
            </a-tag>
            <div v-if="notesStatusEvent" class="notes-meta">
              {{ formatTime(notesStatusEvent.created_at) }} · {{ operatorLabel(notesStatusEvent.operator) }}
            </div>
          </a-descriptions-item>
          <a-descriptions-item v-if="notesRow.wont_fix_reason_code || notesRow.wont_fix_reason" label="不处理原因">
            <div v-if="notesRow.wont_fix_reason_code">
              {{ wontFixReasonLabelMap[notesRow.wont_fix_reason_code] ?? notesRow.wont_fix_reason_code }}
            </div>
            <div v-if="notesRow.wont_fix_reason">
              {{ notesRow.wont_fix_reason }}
            </div>
          </a-descriptions-item>
          <a-descriptions-item v-if="notesRow.defer_reason" label="暂缓原因">
            {{ notesRow.defer_reason }}
          </a-descriptions-item>
        </a-descriptions>
      </template>
      <div class="notes-title">
        备注记录
      </div>
      <a-spin :loading="notesLoading" style="width: 100%">
        <a-empty v-if="!notesList.length" description="暂无备注" />
        <a-timeline v-else>
          <a-timeline-item v-for="item in notesList" :key="item.id" :label="formatTime(item.created_at)">
            <div class="note-content">
              {{ item.reason }}
            </div>
            <div class="event-operator">
              操作人：{{ operatorLabel(item.operator) }}
            </div>
          </a-timeline-item>
        </a-timeline>
      </a-spin>
      <div class="notes-title">
        添加备注
      </div>
      <a-textarea
        v-model="noteText"
        placeholder="补充说明：沟通结论、暂缓原因、临时绕行方案等；会记录到流转历史"
        :auto-size="{ minRows: 3, maxRows: 6 }"
      />
      <div class="notes-actions">
        <a-button type="primary" size="small" :loading="noteSubmitting" @click="submitNote">
          添加备注
        </a-button>
      </div>
    </a-modal>

    <!-- 重新验证弹窗：选分支/commit/Agent/模型，提交后由后台 AI 复核 -->
    <a-modal
      v-model:visible="verifyVisible"
      title="重新验证缺陷"
      :ok-loading="batchVerifyLoading"
      @ok="batchVerify"
      @cancel="verifyVisible = false"
    >
      <a-alert type="info" class="m-b-12px">
        将对 <b>{{ verifyTargets.length }}</b> 条缺陷提交<b>后台复核</b>：重新拉取所选分支的最新代码，
        由所选 Agent/模型阅读代码判定问题是否仍存在（仍存在→状态置「验证不通过」；确认已修复→状态置「已验证」）。
        <b>不创建扫描运行记录</b>；提交后立即返回，完成后刷新列表查看结果（流转记录有详情）。
        <template v-if="verifyRepoNames.length > 1">
          <br>⚠️ 所选缺陷跨 {{ verifyRepoNames.length }} 个仓库（{{ verifyRepoNames.join('、') }}），
          同一个分支名会套用到全部仓库，建议按仓库分批验证。
        </template>
      </a-alert>
      <a-form :model="verifyForm" layout="vertical">
        <!-- 仓库地址是仓库身份的一部分：这里只读展示，避免单次复核把缺陷验到
             另一个仓库上（会破坏缺陷归属、权限、凭据与基线口径）。 -->
        <a-form-item v-if="verifyRepoNames.length <= 1" label="代码仓库">
          <a-input :model-value="verifyRepo?.git_url || ''" readonly />
          <template #extra>
            地址属于仓库配置，单次复核不可修改；换地址请到「代码仓库」页修改并重新验证，
            该改动会影响这个仓库的所有扫描与复核。
          </template>
        </a-form-item>
        <a-form-item label="分支">
          <a-select
            v-model="verifyForm.branch"
            :loading="verifyBranchLoading"
            placeholder="默认 = 该缺陷来源分支（没有则用仓库默认分支）"
            allow-search
            allow-create
            allow-clear
            @change="onVerifyBranchChange"
          >
            <a-option v-for="b in verifyBranches" :key="b.name" :value="b.name">
              {{ b.name }}{{ b.is_default ? '（默认）' : '' }}
            </a-option>
          </a-select>
          <template #extra>
            开发把修复提在别的分支（如 patch 分支）时，在这里选那个分支；也可直接输入列表外的分支名。
          </template>
        </a-form-item>
        <a-form-item label="Commit">
          <a-select
            v-model="verifyForm.commit_sha"
            :loading="verifyCommitLoading"
            :disabled="!verifyForm.branch"
            placeholder="留空 = 该分支最新 HEAD（常用）"
            allow-search
            allow-create
            allow-clear
          >
            <a-option v-for="c in verifyCommits" :key="c.sha" :value="c.sha">
              {{ formatVerifyCommitLabel(c) }}
            </a-option>
          </a-select>
          <template #extra>
            留空即取最新提交；也可直接粘贴 commit SHA。实际验证的 commit 会记进流转记录。
          </template>
        </a-form-item>
        <a-form-item label="执行 Agent">
          <a-select v-model="verifyForm.agent_code" :loading="verifyAgentsLoading" placeholder="选择执行复核的 Agent" @change="onVerifyAgentChange">
            <a-option v-for="agent in verifyAgents" :key="agent.agent_code" :value="agent.agent_code">
              {{ agent.agent_name || agent.agent_code }}
            </a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="CLI 账号">
          <a-select v-model="verifyForm.account_code" placeholder="留空：仓库默认 / 规则匹配 / Agent 默认" allow-clear allow-search>
            <a-option v-for="acc in verifyAccountOptions" :key="acc.value" :value="acc.value">
              {{ acc.label }}
            </a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="模型">
          <a-select v-model="verifyForm.model" :placeholder="verifyModelPlaceholder" allow-clear>
            <a-option v-for="m in verifyModelOptions" :key="m" :value="m">
              {{ m }}
            </a-option>
          </a-select>
        </a-form-item>
        <a-alert type="warning">
          拉取远端失败或 AI 执行失败时，会在流转记录里留一条「复核执行失败」说明，
          不会用本地陈旧代码或旧结论充数。
        </a-alert>
      </a-form>
    </a-modal>

    <!-- 导入弹窗：按模板上传 .xlsx，逐行校验；重复编号默认报错跳过，可开覆盖 -->
    <a-modal v-model:visible="importVisible" title="导入缺陷" :width="640" :footer="false" unmount-on-close>
      <a-alert type="info" class="m-b-12px">
        按「下载模板」的格式填写：<b>应用编码 / 领域 / 缺陷标题</b> 为必填（应用按<b>编码</b>匹配，不按名称）；
        缺陷编号留空自动生成，填写则原样入库（仅限 32 字符内）、重复报错；状态可填中文名（打开/修复中/已修复 等）；
        <b>规则编码</b>选填（填规则键，如 FULL-SQL-INJECTION-001，绑定该规则当前版本用于复核）。
      </a-alert>
      <a-checkbox v-model="importOverwrite" class="m-b-12px">
        已存在则覆盖（按缺陷编号更新已有缺陷；不开则重复编号报错跳过）
      </a-checkbox>
      <a-upload
        draggable
        accept=".xlsx,.xls"
        :auto-upload="false"
        :limit="1"
        @change="handleImportUpload"
      />
      <div v-if="importLoading" class="m-t-12px">
        <a-spin tip="导入中..." />
      </div>
      <div v-if="importResult" class="m-t-12px">
        <a-alert :type="importResult.errors?.length ? 'warning' : 'success'">
          <template #title>
            导入结果
          </template>
          <div>
            有效 {{ importResult.total }} 行，新增 {{ importResult.inserted }}，更新 {{ importResult.updated }}，跳过 {{ importResult.skipped }}
          </div>
          <div v-if="importResult.errors?.length" class="m-t-8px">
            <div v-for="(err, idx) in importResult.errors" :key="idx" class="import-error">
              {{ err }}
            </div>
          </div>
        </a-alert>
      </div>
      <div class="m-t-12px">
        <a-button type="text" size="small" @click="downloadImportTemplate">
          下载导入模板
        </a-button>
      </div>
    </a-modal>
  </div>
</template>

<style scoped>
.static-scan-defects { padding: 0; display: flex; flex-direction: column; min-height: 0; flex: 1; }
.selected-hint { color: var(--color-text-2); font-size: 13px; }
/* 工具栏：按钮靠左、开关靠右（卡片标题行宽度有限，用 space-between 撑开） */
.defect-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.mine-switch { display: flex; align-items: center; gap: 6px; flex-shrink: 0; cursor: pointer; }
.mine-switch-label { font-size: 13px; color: var(--color-text-2); white-space: nowrap; }
.text-muted { color: var(--color-text-4); }
/* 文件列：整块是代码预览入口，行号用次级色，悬停给下划线提示可点 */
.code-link { display: block; overflow: hidden; cursor: pointer; text-overflow: ellipsis; white-space: nowrap; }
.code-link:hover { color: rgb(var(--primary-6)); text-decoration: underline; }
/* 行号常驻蓝色：与「文件」同一入口，但让「看这里」的定位点更显眼 */
.code-link-line { color: rgb(var(--primary-6)); font-variant-numeric: tabular-nums; }
/* flex-basis 必须是 auto：`flex: 1` 是 `1 1 0%`，basis 0% 会让上面实测的 `height`
   被 flex 布局无视 —— 行高退回内容驱动，左树一展开（性能+安全）就把整条高度链顶高，
   内容区出现滚动条。basis auto 时行的基准尺寸就是那个实测 height，grow 只在
   父级还有余量时才有意义，而父级高度是内容驱动的（余量恒为 0），行高因此稳定。 */
.split-layout { display: flex; gap: 0; align-items: stretch; flex: 1 1 auto; min-height: 0; }
.split-layout.dragging { user-select: none; cursor: col-resize; }
.split-left { flex-shrink: 0; overflow: hidden; }
/* 卡片撑满栏高但**自己不滚**；滚不滚由下面的修饰类决定 */
.split-card { display: flex; flex-direction: column; height: 100%; min-height: 0; }

/* 右侧卡片：内容区做纵向 flex，让表格容器吃掉剩余高度，滚动落在表格体内部 */
.fill-body :deep(.arco-card-body) {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}
.table-fill { flex: 1; min-height: 0; }
.split-handle {
  width: 6px; flex-shrink: 0; cursor: col-resize; border-radius: 3px; margin: 0 3px;
  background: transparent; transition: background 0.2s;
}
.split-handle:hover, .split-layout.dragging .split-handle { background: rgb(var(--primary-6)); }
.split-right { flex: 1; min-width: 0; min-height: 0; }
.event-item { display: flex; align-items: center; gap: 8px; }
.event-transition { font-size: 13px; color: var(--color-text-2); }
.event-reason {
  margin-top: 4px;
  font-size: 12px;
  color: var(--color-text-3);
  /* 备注可能很长或包含无空格长串：保留换行并强制折行，避免撑出抽屉 */
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
}

/* 时间线内容列允许收缩，长文本才能在抽屉宽度内折行 */
:deep(.arco-timeline-item-content) {
  min-width: 0;
}
.event-report-link { margin-top: 2px; }
.event-commit { margin-top: 2px; font-size: 12px; color: var(--color-text-4); font-family: monospace; }
.event-operator { margin-top: 2px; font-size: 12px; color: var(--color-text-4); }
.event-assignee-row { margin-top: 4px; }
/* 复核事件的结构化上下文：左侧定宽标签列，右侧值自动换行 */
.event-meta { margin-top: 4px; display: flex; flex-direction: column; gap: 3px; }
.event-meta-row { display: flex; align-items: flex-start; gap: 6px; font-size: 12px; color: var(--color-text-2); }
.event-meta-label { flex-shrink: 0; width: 68px; color: var(--color-text-3); }
.event-meta-value { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; }
.event-meta-sub { color: var(--color-text-3); }
.event-meta-text { color: var(--color-text-2); }
.event-branch { font-family: monospace; color: var(--color-text-2); }
.event-sha { font-family: monospace; }
/* 提交标题与标签列对齐（68px 标签 + 6px gap），过长省略号截断，完整值看 title */
.event-commit-subject {
  margin-left: 74px;
  font-size: 12px;
  color: var(--color-text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 报告弹窗标题栏：标题左、操作右，固定不随正文滚动 */
.report-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  width: 100%;
}

.report-modal-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 给右上角关闭按钮留位，避免两个操作按钮与它重叠 */
.report-modal-actions {
  margin-right: 36px;
}

/* 备注与原因弹窗 */
.notes-title {
  margin: 14px 0 8px;
  font-weight: 600;
}

.notes-meta {
  margin-top: 4px;
  color: var(--color-text-3);
  font-size: 12px;
}

.notes-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}

.note-content {
  white-space: pre-wrap;
  word-break: break-word;
}

.dmp-empty {
  color: var(--color-text-4);
  font-size: 12px;
}

/* 状态 + AI 直判徽标同一行：徽标小一号、弱化配色，别抢状态本身的注意力 */
.status-cell {
  display: inline-flex;
  gap: 4px;
  align-items: center;
}

.ai-direct-badge {
  padding: 0 4px;
  color: var(--color-text-3);
  font-size: 11px;
  line-height: 16px;
  background: var(--color-fill-2);
  border-radius: 3px;
}

.import-error {
  font-size: 12px;
  color: rgb(var(--orange-6));
}

/* 槽位列不受 withTableDefaults 的 ellipsis 兜底约束，长内容会折行；这几列要求单行显示 */
.cell-nowrap {
  white-space: nowrap;
}

/* 计划完成时间：未标注压暗但可点；超期红、3 天内橙、其余中性灰 */
.plan-empty { color: var(--color-text-3); font-size: 12px; cursor: pointer; }
.plan-cell { cursor: pointer; }
.plan-overdue { color: rgb(var(--red-6)); font-weight: 600; }
.plan-soon { color: rgb(var(--orange-6)); }
.plan-far { color: var(--color-text-3); }

/* 状态悬浮：摘要按换行渲染（statusTooltip 用 \n 分行）；复核报告入口在深色气泡上用白字下划线 */
.status-tip { white-space: pre-line; }
.tip-report-link { margin-top: 6px; color: #fff; font-weight: 600; text-decoration: underline; cursor: pointer; }

/* 2000 字不处理原因：必须换行，不能把右栏撑穿到左栏 */
.nofix-long-text {
  white-space: pre-wrap;
  word-break: break-word;
  overflow-wrap: anywhere;
  max-height: 28vh;
  overflow-y: auto;
  overflow-x: hidden;
  margin-top: 4px;
}
</style>
