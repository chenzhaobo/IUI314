<script setup lang="ts">
import type { DimensionOptionItem, DimensionSelectOption } from './taskDimension'
import type { TaskRunRow } from './taskTrigger'
import type { AiAgentOption, AiCliAccountOption } from '@/api/aiApis'
import { Message, Modal } from '@arco-design/web-vue'
import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import { ApiAiAccount, ApiAiAgent } from '@/api/aiApis'
import { ApiPerfCompliance, ApiPerfReportTask } from '@/api/perfApis'
import { formatTime, postAction, useGet, usePost, useTableAutoHeight } from '@/hooks'
import { useAccountResolve } from '@/views/ai/composables/useAccountResolve'
import { mergeTargetDimensions, normalizeFormTags, tagsToTargetDimensions, targetDimensionsToTags, toDimensionSelectOptions } from './taskDimension'
import { attrRangeText, isSkippedResult, retryPlan } from './taskTrigger'
import TriggerTaskModal from './TriggerTaskModal.vue'

defineOptions({ name: 'ReportTaskManage' })

// ── 任务列表 ──────────────────────────────────
// 表格高度自适应：滚动条落在表格内、表头固定
const tableWrap = ref<HTMLElement>()
const { tableHeight } = useTableAutoHeight(tableWrap)

const keyword = ref('')
const filterDimType = ref<string>()
const queryParams = computed(() => ({ keyword: keyword.value || undefined, dimension_type: filterDimType.value || undefined }))
const { isFetching: loading, data: rawData, execute: fetchTasks } = useGet<any>(ApiPerfReportTask.list, queryParams, { immediate: true })
const taskList = computed(() => rawData.value || [])

// ── 新增/编辑弹框 ──────────────────────────────
const modalVisible = ref(false)
const isEdit = ref(false)
const saving = ref(false)
const editId = ref('')
// 保留 target_dimensions 里下拉标签不展示的高级字段（客户/版本）
const originalTargetDimensions = ref<unknown>(null)
// 归因阶段的 Agent 与模型。
//
// 原先后端写死 kiro-cli + gpt-5.6-terra（defect_analysis.rs / report_attribution.rs），
// 生产上 kiro 因网络受限调不通时无法切到 qoder，整条日报链路停在归因阶段。
// 用 options：getList 受 AI 管理菜单权限控制，没有该权限的用户会弹「无权访问」
const { data: agentData } = useGet<AiAgentOption[]>(ApiAiAgent.options, undefined, { immediate: true })
const agents = computed<AiAgentOption[]>(() => (Array.isArray(agentData.value) ? agentData.value : []))
const { data: accountData } = useGet<AiCliAccountOption[]>(ApiAiAccount.options, undefined, { immediate: true })
const accountOptions = computed<AiCliAccountOption[]>(() => (Array.isArray(accountData.value) ? accountData.value : []))
const { resolve: resolveAccount } = useAccountResolve()
const autoAccountCode = ref('')

const form = reactive<any>({
  task_name: '',
  task_type: 'pipeline',
  dimension_type: 'product_domain',
  dimension_value: undefined,
  product_line: '星瀚',
  threshold_ms: 3000,
  daily_limit_per_group: 100,
  group_top_pct: 80,
  group_max: 1000,
  sampling_strategy: 'cost',
  strata_min_per_stratum: 1,
  coverage_gate_mode: 'off',
  coverage_target_pct: 0,
  max_total_downloads: 0,
  // cron 取代了原来的「执行时间 + 执行周期」两个字段：那是同一个表达式的两半。
  cron_expr: '',
  yzj_chat_id: '',
  push_enabled: false,
  work_dir: '',
  agent_code: '',
  ai_account_code: '',
  model: '',
  enabled: true,
  attr_scope: 'pending',
  period_scope: 'last_month',
  // 指定表单（可选），保存时转成 target_dimensions
  target_forms: [] as string[],
  // 保留 run_time 只为兼容后端的旧字段，前端不再展示 —— 保存时按 cron 反推，
  // 免得旧记录的 run_time 被清空导致回退时无法调度。
  run_time: '02:00',
})

const availableAccountOptions = computed(() => {
  const agent = agents.value.find(item => item.agent_code === form.agent_code)
  if (!agent?.agent_type)
    return accountOptions.value
  return accountOptions.value.filter(account => account.cli_kind === agent.agent_type)
})

// ── 维度值选项（按维度类型级联，allow-create 保底手输） ──────────────────────
const dimValueOptions = ref<DimensionSelectOption[]>([])
const dimPayload = ref<Record<string, string | boolean>>({})
const { execute: fetchDimOptions } = useGet<DimensionOptionItem[]>(ApiPerfCompliance.dimensionOptions, dimPayload, {
  immediate: false,
  onSuccess(data: unknown) { dimValueOptions.value = toDimensionSelectOptions(data, String(dimPayload.value.level ?? '')) },
})
function loadDimValues() {
  const level = form.dimension_type
  // 产品领域/业务领域/项目组：不传父级 = 全量列出。
  // 项目组只列在本产品线下挂了启用应用的 —— 没挂应用的「产品组」选了也下载不到数据
  dimPayload.value = { level, product_domain: '', business_area: '', product_line: form.product_line || '星瀚', only_with_apps: level === 'project_group' }
  fetchDimOptions()
}
function onDimTypeChange() { form.dimension_value = undefined; loadDimValues() }

// 指定表单输入框里还没回车的文本。a-input-tag 失焦会清空它，这里接管后在失焦/保存时并入标签
const targetFormInput = ref('')
function commitTargetForms() {
  form.target_forms = normalizeFormTags(form.target_forms ?? [], targetFormInput.value)
  targetFormInput.value = ''
}

// 按类型决定显示哪些区块。
//
// 为什么按类型分：一个任务原来要填 23 个字段，其中大半和它实际做的事无关
// （只下载的任务也得填周报月报开关）。拆开后每种最多 9 个。
const needCollect = computed(() => form.task_type === 'pipeline' || form.task_type === 'collect')
const needAttribute = computed(() => form.task_type === 'pipeline' || form.task_type === 'attribute')
// 归因也要维度值：它按 dimension_type/value 查台账判新老问题
const needScope = computed(() => form.task_type !== '')

const typeHint = computed(() => ({
  pipeline: '一个任务做完下载、提取、归因。适合数据量小、当天就要结论的场景。',
  collect: '只下载与提取。Ops 日志只留 5~7 天，采集必须每天跑，所以通常单独建一个每天的采集任务。',
  attribute: '只做归因，会把所有已下载未归因的日期合并成一个区间一次分析完。攒几天比每天跑省一半报告量。',
  period: '按区间读问题台账与归因报告出报告，不依赖日报。',
}[form.task_type as string] || ''))

const cronPlaceholder = computed(() => ({
  collect: '0 0 23 * * *（每天 23:00 取前一天）',
  attribute: '0 0 1 * * 2（每周一 01:00）',
  period: '0 0 12 1 * *（每月 1 日 12:00）',
}[form.task_type as string] || '0 0 2 * * *（每天 02:00）'))

// 模型选项跟随所选 Agent 的 supported_models_json：各 Agent 支持的模型不同
// （kiro-cli 19 个、qoder 系列 15 个），且随 CLI 升级变化，硬编码追不上。
const modelOptions = computed<string[]>(() => {
  const agent = agents.value.find(item => item.agent_code === form.agent_code)
  if (!agent?.supported_models_json)
    return []
  try {
    const parsed = JSON.parse(agent.supported_models_json)
    return Array.isArray(parsed) ? parsed.filter((v: unknown): v is string => typeof v === 'string' && v.length > 0) : []
  }
  catch {
    return []
  }
})

// 换 Agent 后原模型可能不在新清单里，留着会提交出后端拒绝的值
watch(() => form.agent_code, () => {
  if (form.model && !modelOptions.value.includes(form.model))
    form.model = ''
  if (autoAccountCode.value && form.ai_account_code === autoAccountCode.value) {
    form.ai_account_code = ''
    autoAccountCode.value = ''
  }
  void applyResolvedAccount()
})

function resolveAccountContext() {
  const context: Record<string, string> = {}
  if (form.product_line?.trim())
    context.product_line = form.product_line.trim()
  const value = String(form.dimension_value ?? '').trim()
  if (value) {
    if (form.dimension_type === 'product_domain')
      context.product_domain = value
    if (form.dimension_type === 'business_area')
      context.business_area = value
    if (form.dimension_type === 'project_group')
      context.project_group = value
  }
  return context
}

/** 任务未显式选账号时，用规则预选默认账号；用户可随时改。 */
async function applyResolvedAccount() {
  if (form.ai_account_code?.trim() || !form.agent_code?.trim())
    return
  const resolved = await resolveAccount({ agent_code: form.agent_code, ...resolveAccountContext() })
  if (!resolved)
    return
  if (!form.ai_account_code?.trim()) {
    form.ai_account_code = resolved.account_code || ''
    autoAccountCode.value = form.ai_account_code || ''
  }
  if (!form.model?.trim() && resolved.model)
    form.model = resolved.model
}

watch(() => [form.dimension_type, form.dimension_value], () => {
  if (autoAccountCode.value && form.ai_account_code === autoAccountCode.value) {
    form.ai_account_code = ''
    autoAccountCode.value = ''
  }
  if (!form.ai_account_code?.trim())
    void applyResolvedAccount()
})

function openAddModal() {
  isEdit.value = false; editId.value = ''
  Object.assign(form, {
    task_name: '',
    task_type: 'pipeline',
    dimension_type: 'product_domain',
    dimension_value: undefined,
    product_line: '星瀚',
    threshold_ms: 3000,
    daily_limit_per_group: 100,
    group_top_pct: 80,
    group_max: 1000,
    sampling_strategy: 'cost',
    strata_min_per_stratum: 1,
    coverage_gate_mode: 'off',
    coverage_target_pct: 0,
    max_total_downloads: 0,
    cron_expr: '',
    yzj_chat_id: '',
    push_enabled: false,
    work_dir: '',
    agent_code: '',
    ai_account_code: '',
    model: '',
    enabled: true,
    attr_scope: 'pending',
    period_scope: 'last_month',
    target_forms: [],
    run_time: '02:00',
  })
  originalTargetDimensions.value = null
  autoAccountCode.value = ''
  targetFormInput.value = ''
  loadDimValues()
  modalVisible.value = true
}

/// HH:MM → 6 段 cron。给迁移前建的老记录兜底。
function cronFromRunTime(t: string): string {
  const [h, m] = String(t).split(':')
  const hh = Number(h); const mm = Number(m)
  if (Number.isNaN(hh) || Number.isNaN(mm))
    return ''
  return `0 ${mm} ${hh} * * *`
}

function openEditModal(record: any) {
  isEdit.value = true; editId.value = record.id
  Object.assign(form, {
    task_name: record.task_name,
    // 老记录没有 task_type，按后端默认值兜底为全流程
    task_type: record.task_type || 'pipeline',
    dimension_type: record.dimension_type,
    dimension_value: record.dimension_value,
    product_line: record.product_line || '星瀚',
    threshold_ms: record.threshold_ms ?? 3000,
    daily_limit_per_group: record.daily_limit_per_group ?? 100,
    group_top_pct: record.group_top_pct ?? 80,
    group_max: record.group_max ?? 1000,
    sampling_strategy: record.sampling_strategy || 'cost',
    strata_min_per_stratum: record.strata_min_per_stratum ?? 1,
    coverage_gate_mode: record.coverage_gate_mode || 'off',
    coverage_target_pct: record.coverage_target_pct ?? 0,
    max_total_downloads: record.max_total_downloads ?? 0,
    // 老记录只有 run_time：迁移已把它转成 cron，这里再兜一层，
    // 免得迁移前建的记录打开编辑框看到空的执行时间
    cron_expr: record.cron_expr || (record.run_time ? cronFromRunTime(record.run_time) : ''),
    run_time: record.run_time || '02:00',
    yzj_chat_id: record.yzj_chat_id || '',
    push_enabled: record.push_enabled ?? false,
    work_dir: record.work_dir || '',
    agent_code: record.agent_code || '',
    ai_account_code: record.ai_account_code || '',
    model: record.model || '',
    enabled: !!record.enabled,
    attr_scope: record.attr_scope || 'pending',
    period_scope: record.period_scope || 'last_month',
    target_forms: targetDimensionsToTags(record.target_dimensions),
  })
  originalTargetDimensions.value = record.target_dimensions ?? null
  autoAccountCode.value = ''
  targetFormInput.value = ''
  loadDimValues()
  modalVisible.value = true
  if (!form.ai_account_code?.trim())
    void applyResolvedAccount()
}

const savePayload = ref<any>({})
const { execute: doSave } = usePost<any>(ApiPerfReportTask.save, savePayload, { immediate: false })

function buildPayload(base: any) {
  return {
    task_name: base.task_name,
    task_type: base.task_type || 'pipeline',
    dimension_type: base.dimension_type,
    dimension_value: base.dimension_value,
    product_line: base.product_line,
    threshold_ms: base.threshold_ms,
    daily_limit_per_group: base.daily_limit_per_group,
    group_top_pct: base.group_top_pct,
    group_max: base.group_max,
    sampling_strategy: base.sampling_strategy || 'cost',
    strata_min_per_stratum: base.strata_min_per_stratum ?? 1,
    coverage_gate_mode: base.coverage_gate_mode || 'off',
    coverage_target_pct: base.coverage_target_pct ?? 0,
    max_total_downloads: base.max_total_downloads ?? 0,
    cron_expr: base.cron_expr || undefined,
    // run_time 仍传：后端列非空，且回退到旧版本时它还是调度依据。
    // 有 cron 时按 cron 反推，保持两者一致。
    run_time: runTimeFromCron(base.cron_expr) || base.run_time || '02:00',
    push_enabled: !!base.push_enabled,
    attr_scope: base.attr_scope || 'pending',
    period_scope: base.period_scope || 'last_month',
    yzj_chat_id: base.yzj_chat_id || undefined,
    work_dir: base.work_dir || undefined,
    agent_code: base.agent_code || undefined,
    ai_account_code: base.ai_account_code || undefined,
    model: base.model || undefined,
    enabled: base.enabled,
    // 后端更新时整列覆盖：不传就会把已配的指定表单清空（启用开关切换也走这里）
    target_dimensions: Array.isArray(base.target_forms)
      ? mergeTargetDimensions(tagsToTargetDimensions(base.target_forms), originalTargetDimensions.value)
      : (base.target_dimensions ?? null),
  }
}

/// 6 段 cron 的「秒 分 时」反推成 HH:MM，供后端旧字段使用。
/// 取不出时返回空串，由调用方兜底。
function runTimeFromCron(expr?: string): string {
  const parts = String(expr || '').trim().split(/\s+/)
  if (parts.length < 3)
    return ''
  const mm = Number(parts[1]); const hh = Number(parts[2])
  if (Number.isNaN(hh) || Number.isNaN(mm))
    return ''
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

async function handleSave() {
  if (!form.task_name) { Message.warning('请输入任务名称'); return }
  if (!form.dimension_value) { Message.warning('请选择或输入维度值'); return }
  // collect 只有 download/extract，period 只读台账；两者都不执行归因，不要求 Agent。
  if (needAttribute.value && !form.agent_code) { Message.warning('请选择归因 Agent'); return }
  // 采集与归因拆成两个任务时，靠**同一个工作目录**衔接（归因按 work_dir 找已下载日期）。
  // 留空会按任务名各自兜底成不同目录，归因任务就永远找不到采集产物。
  if (form.task_type !== 'period' && !String(form.work_dir || '').trim()) {
    Message.warning('请填写工作目录：同一范围的采集任务与归因任务必须填同一个目录，且不要与其他范围的任务共用')
    return
  }
  commitTargetForms()
  saving.value = true
  try {
    savePayload.value = { id: editId.value || undefined, ...buildPayload(form) }
    await doSave()
    Message.success(isEdit.value ? '编辑成功' : '新增成功')
    modalVisible.value = false; fetchTasks()
  }
  finally { saving.value = false }
}

// ── 启用开关（内联切换即保存） ──────────────────────────────

async function toggleEnabled(record: any, enabled: boolean) {
  savePayload.value = { id: record.id, ...buildPayload({ ...record, yzj_chat_id: record.yzj_chat_id || '', work_dir: record.work_dir || '', enabled }) }
  await doSave()
  Message.success(enabled ? '已启用' : '已停用')
  fetchTasks()
}

// ── 删除 ──────────────────────────────────
const delPayload = ref<any>({})
const { execute: doDelete } = usePost<any>(ApiPerfReportTask.delete, delPayload, { immediate: false })
async function handleDelete(record: any) {
  delPayload.value = { id: record.id }
  await doDelete()
  Message.success('删除成功'); fetchTasks()
}

// ── 手动触发（弹窗见 TriggerTaskModal） ──────────────────────────────
const triggerVisible = ref(false)
// 非空表示只触发这一个任务（行内入口）；为空表示触发全部启用任务（顶部入口）
const triggerTarget = ref<any>(null)
function openTriggerFor(record: any) {
  triggerTarget.value = record
  triggerVisible.value = true
}
function openTriggerAll() {
  triggerTarget.value = null
  triggerVisible.value = true
}

// ── 运行记录 ──────────────────────────────────
const drawerVisible = ref(false)
const currentTask = ref<any>(null)
const runList = ref<any[]>([])
const runLoading = ref(false)
const runPayload = ref<any>({})
const { execute: fetchRuns } = useGet<any>(ApiPerfReportTask.runs, runPayload, {
  immediate: false,
  onSuccess(data: any) { runList.value = data || [] },
})
function openRuns(record: any) {
  currentTask.value = record; drawerVisible.value = true; runLoading.value = true
  runPayload.value = { task_id: record.id }
  fetchRuns().finally(() => { runLoading.value = false })
}

// 抽屉打开且存在 running 记录时每 5 秒自动刷新

const cancelPayload = ref<any>({})
const { execute: doCancelRun } = usePost<any>(ApiPerfReportTask.cancel, cancelPayload, { immediate: false })
async function cancelRun(record: any) {
  cancelPayload.value = { task_id: record.task_id, run_date: record.run_date, stage: record.stage }
  await doCancelRun()
  Message.success('已提交取消请求，将在当前网络请求或处理项完成后停止')
  fetchRuns()
}

// 失败 / 中断的阶段原地重试：按这一行原来的范围直接重跑，不再让人选日期。
// 归因行带上原区间起点（见 retryPlan），否则只跑末天、其余日期的维度会被整批作废。
function retryRun(record: TaskRunRow) {
  const { payload, description } = retryPlan(record)
  Modal.confirm({
    title: '重试该阶段',
    content: description,
    okText: '重试',
    onBeforeOk: async () => {
      const result = await postAction<string>(ApiPerfReportTask.trigger, payload)
      if (result === null)
        return false
      const text = String(result || '已触发')
      if (isSkippedResult(text))
        Message.warning({ content: text, duration: 8000 })
      else
        Message.success({ content: text, duration: 5000 })
      fetchRuns()
      return true
    },
  })
}
let runTimer: ReturnType<typeof setInterval> | null = null
function stopRunTimer() { if (runTimer) { clearInterval(runTimer); runTimer = null } }
watch([drawerVisible, runList], ([visible, list]) => {
  stopRunTimer()
  if (visible && list.some((r: any) => r.status === 'running')) {
    runTimer = setInterval(() => { fetchRuns() }, 5000)
  }
}, { deep: true })
onUnmounted(stopRunTimer)

// ── 格式化辅助 ──────────────────────────────────
function taskTypeText(t: string) {
  return {
    pipeline: '全流程',
    collect: '仅采集',
    attribute: '仅归因',
    period: '周期报告',
  }[t] || t || '全流程'
}
function taskTypeColor(t: string) {
  return {
    pipeline: 'arcoblue',
    collect: 'cyan',
    attribute: 'orange',
    period: 'purple',
  }[t] || 'gray'
}

/// 范围列：归因显示归因范围，周期报告显示区间，采集类不适用。
function scopeSummary(r: any) {
  if (r.task_type === 'attribute')
    return r.attr_scope === 'single_day' ? '指定日期' : '全部未归因'
  if (r.task_type === 'period') {
    return ({
      last_week: '上一周',
      last_2weeks: '上两周',
      this_week: '本周至今',
      last_month: '上一月',
      this_month: '本月至今',
    }[r.period_scope as string] || r.period_scope || '上一月')
  }
  return '—'
}

const dimTypeText = (t: string) => ({ product_domain: '产品领域', business_area: '业务领域', project_group: '项目组' }[t] || t)
const dimTypeColor = (t: string) => ({ product_domain: 'arcoblue', business_area: 'green', project_group: 'orange' }[t] || 'gray')
// ── 维度归因进度 ──────────────────────────────
// 归因是逐维度处理的长任务（一个「应用+表单+操作」一轮 AI），阶段行只有总体进度，
// 看不出卡在哪个表单、复用率如何。这里下钻到维度账本。
const dimVisible = ref(false)
const dimLoading = ref(false)
const dimRunDate = ref('')
const dimList = ref<any[]>([])
const dimSummary = ref<any>({
  total: 0,
  pending: 0,
  running: 0,
  done: 0,
  failed: 0,
  remaining: 0,
  defect_total: 0,
  new_defect_total: 0,
  recurring_total: 0,
  reuse_rate: 0,
})

// useGet 返回的是 UseFetchReturn（**不是 Promise**），必须在顶层创建、
// 用 execute() 触发。原来写成 `await useGet(...)` 在函数内部调用：
// 既不会发请求（url 里的 query 是打开抽屉时才有的响应式值），
// await 一个非 Promise 也让 loading 无从收尾 —— 表现为抽屉一直转圈、
// 网络面板里看不到任何请求。
const dimPayloadReq = ref<any>({})
const { execute: fetchDimProgress } = useGet<any>(ApiPerfReportTask.dimensionProgress, dimPayloadReq, {
  immediate: false,
  onSuccess(data: any) {
    const payload: any = data || {}
    dimSummary.value = { ...dimSummary.value, ...payload }
    dimList.value = payload.list ?? []
  },
})

function openDimensions(record: any) {
  dimRunDate.value = String(record.run_date || '').slice(0, 10)
  // 运行记录行里任务 id 字段是 task_id；任务列表行里是 id，两处都可能传进来
  dimPayloadReq.value = {
    task_id: record.task_id || record.id,
    run_date: dimRunDate.value,
  }
  dimList.value = []
  dimVisible.value = true
  dimLoading.value = true
  fetchDimProgress().finally(() => { dimLoading.value = false })
}

// 维度进度要自动刷新。
//
// 归因是整条链路最长的阶段：实测一个维度平均 400 秒、一天 77 个维度要跑 8 小时。
// 抽屉原来只在打开时拉一次，之后再不发请求 —— 盯着看半小时数字都不变，
// 分不清是卡死还是在推进（运行记录抽屉早就有 5 秒轮询，这里漏了）。
// 只在「还有维度没做完」时轮询，做完就停，避免空转。
let dimTimer: ReturnType<typeof setInterval> | null = null
function stopDimTimer() { if (dimTimer) { clearInterval(dimTimer); dimTimer = null } }
watch([dimVisible, dimSummary], ([visible, summary]: any[]) => {
  stopDimTimer()
  const busy = Number(summary?.remaining ?? 0) > 0 || Number(summary?.running ?? 0) > 0
  if (visible && busy) {
    dimTimer = setInterval(() => { fetchDimProgress() }, 5000)
  }
}, { deep: true })
onUnmounted(stopDimTimer)

function dimStatusText(s: string) {
  return { pending: '待处理', running: '处理中', done: '已完成', failed: '失败', skipped: '跳过',
    // 分桶口径变化后遗留的旧维度会被作废，不再派发也不计入进度
    obsolete: '已作废' }[s] || s
}

function dimStatusColor(s: string) {
  return { pending: 'gray', running: 'arcoblue', done: 'green', failed: 'red', skipped: 'orange', obsolete: 'gray' }[s] || 'gray'
}

// classify_hash 已从流水线移除（旧架构的正则机械分类，产物无人读取），
// 但历史运行记录里还有这个阶段名，映射必须保留，否则旧记录显示成裸英文。
const stageText = (s: string) => ({ preflight: '预检', download: '下载', extract: '结构提取', classify_hash: '问题分类（已废弃）', defect_attribution: '缺陷归因', report: '日报台账', push: '推送' }[s] || s)
const runStatusText = (s: string) => ({ running: '运行中', success: '成功', failed: '失败', skipped: '跳过', cancelled: '已取消', interrupted: '待恢复' }[s] || s || '-')
const runStatusColor = (s: string) => ({ running: 'blue', success: 'green', failed: 'red', skipped: 'gray', cancelled: 'orange', interrupted: 'orangered' }[s] || 'gray')
function fmtDuration(seconds?: number) {
  const value = Math.max(0, Number(seconds || 0))
  if (value < 60)
    return `${value}s`
  if (value < 3600)
    return `${Math.ceil(value / 60)}m`
  return `${Math.floor(value / 3600)}h${Math.ceil((value % 3600) / 60)}m`
}
</script>

<template>
  <div class="page-container">
    <a-card title="周期任务" :bordered="false">
      <template #extra>
        <a-space>
          <a-input v-model="keyword" placeholder="任务名称" allow-clear style="width: 180px" @change="() => fetchTasks()" />
          <a-select v-model="filterDimType" placeholder="维度类型" allow-clear style="width: 140px" @change="() => fetchTasks()">
            <a-option value="product_domain">
              产品领域
            </a-option>
            <a-option value="business_area">
              业务领域
            </a-option>
            <a-option value="project_group">
              项目组
            </a-option>
          </a-select>
          <a-button type="primary" @click="openAddModal">
            新增任务
          </a-button>
        </a-space>
      </template>

      <!--
        「手动触发」原来在表格**下方**，表格一长就要滚到底才看得见，而它是常用动作。
        移到表格上方并与说明文字同一行：按钮紧邻解释它作用的文字，也不占额外一行。
      -->
      <div class="trigger-bar">
        <a-button status="success" @click="openTriggerAll()">
          <template #icon>
            <icon-thunderbolt />
          </template>
          手动触发
        </a-button>
        <span class="trigger-tip">
          对全部<b>启用</b>任务执行一次（按数据日期逐阶段断点续跑）；每日定时由调度按「执行时间」自动触发。
        </span>
      </div>

      <!-- 原生 div 挂 ref：组件 ref 拿到的是实例、没有 getBoundingClientRect -->
      <div ref="tableWrap">
        <data-table :data="taskList" :loading="loading" :pagination="false" row-key="id" :scroll="{ y: tableHeight }">
          <template #columns>
            <a-table-column data-index="task_name" title="任务名称" :width="180">
              <template #cell="{ record }">
                <span>{{ record.task_name }}</span>
                <a-tag v-if="!record.enabled" color="gray" size="small" style="margin-left: 6px">
                  停用
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column data-index="task_type" title="类型" :width="100">
              <template #cell="{ record }">
                <a-tag :color="taskTypeColor(record.task_type)" size="small">
                  {{ taskTypeText(record.task_type) }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column data-index="dimension_type" title="维度" :width="170">
              <template #cell="{ record }">
                <a-tag :color="dimTypeColor(record.dimension_type)" size="small">
                  {{ dimTypeText(record.dimension_type) }}
                </a-tag>
                <span style="margin-left: 4px">{{ record.dimension_value }}</span>
              </template>
            </a-table-column>
            <a-table-column data-index="product_line" title="产品线" :width="80">
              <template #cell="{ record }">
                <a-tag :color="record.product_line === '星空' ? 'purple' : 'blue'" size="small">
                  {{ record.product_line || '星瀚' }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column data-index="threshold_ms" title="量控" :width="200">
              <template #cell="{ record }">
                <a-tooltip :content="`超${record.threshold_ms || 3000}ms · 每组合≤${record.daily_limit_per_group || 100}条/天 · 覆盖超量${record.group_top_pct || 80}% · ≤${record.group_max || 200}组合`">
                  <span>{{ record.threshold_ms || 3000 }}ms / {{ record.daily_limit_per_group || 100 }}条 / {{ record.group_top_pct || 80 }}% / {{ record.group_max || 200 }}组</span>
                </a-tooltip>
              </template>
            </a-table-column>
            <a-table-column data-index="cron_expr" title="执行时间" :width="150" ellipsis tooltip>
              <template #cell="{ record }">
                <span v-if="record.cron_expr">{{ record.cron_expr }}</span>
                <a-tag v-else color="gray" size="small">
                  仅手动
                </a-tag>
              </template>
            </a-table-column>
            <!-- 单行 + 省略 + 悬浮提示。原来用 a-space 排两个标签再跟时间，
               150px 宽放不下就换行，把 06:00 挤成竖排 —— 表格列宽有限，
               信息密度高的内容一律走「一行摘要 + tooltip 全文」。 -->
            <!-- 范围列的含义随类型变：归因看归因范围，周期报告看报告区间 -->
            <a-table-column title="范围" :width="130" ellipsis tooltip>
              <template #cell="{ record }">
                <span>{{ scopeSummary(record) }}</span>
              </template>
            </a-table-column>
            <a-table-column data-index="push_enabled" title="推送" :width="70">
              <template #cell="{ record }">
                <a-tag :color="record.push_enabled ? 'green' : 'gray'" size="small">
                  {{ record.push_enabled ? '开' : '关' }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="工作目录" data-index="work_dir" ellipsis tooltip :width="180" />
            <a-table-column data-index="last_run_date" title="最近运行" :width="150">
              <template #cell="{ record }">
                <template v-if="record.last_run_date">
                  <a-tag :color="runStatusColor(record.last_run_status)" size="small">
                    {{ runStatusText(record.last_run_status) }}
                  </a-tag>
                  <span style="margin-left: 4px; color: #666">{{ record.last_run_date }}</span>
                </template>
                <span v-else style="color: #999">未运行</span>
              </template>
            </a-table-column>
            <a-table-column data-index="enabled" title="启用" :width="70">
              <template #cell="{ record }">
                <a-switch :model-value="!!record.enabled" size="small" @change="(v: boolean | string | number) => toggleEnabled(record, !!v)" />
              </template>
            </a-table-column>
            <a-table-column title="操作" :width="240" fixed="right">
              <template #cell="{ record }">
                <a-space>
                  <!-- 行内触发只跑这一个任务，**不判断是否启用**：
                     停用只影响定时调度，人工点某一行就是明确要补跑它。 -->
                  <a-link @click="openTriggerFor(record)">
                    触发
                  </a-link>
                  <a-link @click="openEditModal(record)">
                    编辑
                  </a-link>
                  <a-link @click="openRuns(record)">
                    记录
                  </a-link>
                  <a-popconfirm content="确认删除该任务？" @ok="handleDelete(record)">
                    <a-link status="danger">
                      删除
                    </a-link>
                  </a-popconfirm>
                </a-space>
              </template>
            </a-table-column>
          </template>
        </data-table>
      </div>
    </a-card>

    <!-- 新增/编辑弹框 -->
    <!--
      弹窗原来 640px 宽、内容不限高：表单项一多就把弹窗顶得比视口还高，
      确定/取消被推到视口外，必须滚动整个页面才点得到。
      加宽到 860px（表单是两列标签+控件，窄了标签换行），并给内容区一个
      基于视口的最大高度 + 自身滚动 —— 这样按钮始终留在视口内。
      弹窗是视口锚定的，这里用 100vh 是正确的（护栏也按此放行）。
    -->
    <a-modal
      v-model:visible="modalVisible"
      :title="isEdit ? '编辑任务' : '新增任务'"
      :width="860"
      :body-style="{ maxHeight: 'calc(100vh - 220px)', overflowY: 'auto' }"
      :ok-loading="saving"
      @ok="handleSave"
    >
      <a-form :model="form" layout="vertical">
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="任务名称" required>
              <a-input v-model="form.task_name" placeholder="如: 集团财务-每日采集" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="任务类型" required>
              <a-select v-model="form.task_type">
                <a-option value="pipeline">
                  全流程（下载 → 提取 → 归因）
                </a-option>
                <a-option value="collect">
                  仅采集（下载 + 提取）
                </a-option>
                <a-option value="attribute">
                  仅归因
                </a-option>
                <a-option value="period">
                  周期报告
                </a-option>
              </a-select>
              <template #extra>
                <span>{{ typeHint }}</span>
              </template>
            </a-form-item>
          </a-col>
        </a-row>

        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="执行时间（cron）">
              <a-input v-model="form.cron_expr" :placeholder="cronPlaceholder" allow-clear />
              <template #extra>
                <span>
                  6 段（秒 分 时 日 月 周），按业务时区；周字段 1=周日、2=周一 … 7=周六。常用：
                  <a-link @click="form.cron_expr = '0 0 23 * * *'">每天 23:00</a-link>
                  <a-link @click="form.cron_expr = '0 0 1 * * 2'">每周一 01:00</a-link>
                  <a-link @click="form.cron_expr = '0 0 1 * * 1'">每周日 01:00</a-link>
                  <a-link @click="form.cron_expr = '0 0 3 1 * *'">每月 1 日 03:00</a-link>
                  <a-link @click="form.cron_expr = '0 0 12 1 * *'">每月 1 日 12:00</a-link>
                  。<b>留空表示仅手动触发。</b>
                </span>
              </template>
            </a-form-item>
          </a-col>
          <a-col :span="6">
            <a-form-item label="启用">
              <a-switch v-model="form.enabled" />
              <span class="hint">停用后定时与手动触发都跳过</span>
            </a-form-item>
          </a-col>
          <a-col :span="6">
            <a-form-item label="完成后推送">
              <a-switch v-model="form.push_enabled" />
              <span class="hint">成功与失败都推</span>
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item v-if="form.push_enabled" label="云之家群机器人">
          <a-input v-model="form.yzj_chat_id" placeholder="机器人 token 或完整 sendMsgUrl" allow-clear />
          <template #extra>
            <span>推送内容按任务类型自动组装：采集报下载与解析数量，归因报区间与问题数，周期报告报问题数与报告名。</span>
          </template>
        </a-form-item>

        <!-- 分析范围：采集与周期报告都要（决定取哪些数据 / 读哪个范围的台账） -->
        <template v-if="needScope">
          <a-divider orientation="left" style="margin: 8px 0">
            分析范围
          </a-divider>
          <a-row :gutter="16">
            <a-col :span="8">
              <a-form-item label="维度类型" required>
                <a-select v-model="form.dimension_type" @change="onDimTypeChange">
                  <a-option value="product_domain">
                    产品域
                  </a-option>
                  <a-option value="project_group">
                    项目组
                  </a-option>
                </a-select>
              </a-form-item>
            </a-col>
            <a-col :span="8">
              <a-form-item label="维度值" required>
                <a-select v-model="form.dimension_value" allow-create allow-search :placeholder="form.dimension_type === 'project_group' ? '选择项目组（存编码，如 PM114）' : '如: 集团财务'">
                  <a-option v-for="v in dimValueOptions" :key="v.value" :value="v.value" :label="v.label" />
                </a-select>
                <template v-if="form.dimension_type === 'project_group'" #extra>
                  <span>按项目组编码匹配应用（只列出挂了应用的项目组）。与产品域任务各自独立：台账按「维度类型 + 值」分开记，范围重叠时同一问题会各记一条。</span>
                </template>
              </a-form-item>
            </a-col>
            <a-col :span="8">
              <a-form-item label="产品线">
                <a-select v-model="form.product_line" @change="loadDimValues">
                  <a-option value="星瀚">
                    星瀚
                  </a-option>
                  <a-option value="星空">
                    星空
                  </a-option>
                </a-select>
              </a-form-item>
            </a-col>
          </a-row>
        </template>

        <!-- 取数口径：只有会下载的类型需要 -->
        <template v-if="needCollect">
          <a-divider orientation="left" style="margin: 8px 0">
            取数口径
          </a-divider>
          <a-row :gutter="16">
            <a-col :span="6">
              <a-form-item label="超阈值(ms)">
                <a-input-number v-model="form.threshold_ms" :min="500" :step="500" style="width: 100%" />
              </a-form-item>
            </a-col>
            <a-col :span="6">
              <a-form-item label="每维度每天上限">
                <a-input-number v-model="form.daily_limit_per_group" :min="1" :max="500" style="width: 100%" />
              </a-form-item>
            </a-col>
            <a-col :span="6">
              <a-form-item label="覆盖超量(%)">
                <a-input-number v-model="form.group_top_pct" :min="1" :max="100" style="width: 100%" />
              </a-form-item>
            </a-col>
            <a-col :span="6">
              <a-form-item label="维度数上限">
                <a-input-number v-model="form.group_max" :min="1" :max="5000" style="width: 100%" />
              </a-form-item>
            </a-col>
          </a-row>
          <a-row :gutter="16">
            <a-col :span="8">
              <a-form-item label="选样策略">
                <a-select v-model="form.sampling_strategy">
                  <a-option value="cost">按耗时（旧口径）</a-option>
                  <a-option value="stratified">客户/版本分层</a-option>
                  <a-option value="weighted">加权分层（大客户优先）</a-option>
                </a-select>
                <template #extra><span>分层保底覆盖客户×版本；加权分层在保底后把剩余预算向高慢量客户倾斜。</span></template>
              </a-form-item>
            </a-col>
            <a-col :span="8">
              <a-form-item label="每层最少样本">
                <a-input-number v-model="form.strata_min_per_stratum" :min="1" :max="20" :disabled="form.sampling_strategy === 'cost'" style="width: 100%" />
              </a-form-item>
            </a-col>
            <a-col :span="8">
              <a-form-item label="覆盖率门禁">
                <a-select v-model="form.coverage_gate_mode" :disabled="form.sampling_strategy === 'cost'">
                  <a-option value="off">关闭</a-option>
                  <a-option value="warn">告警</a-option>
                  <a-option value="enforce">阻断</a-option>
                </a-select>
                <template #extra><span>阻断时，存在 0 样本的可分析客户/版本层会拒绝出完整日报和 push。</span></template>
              </a-form-item>
            </a-col>
          </a-row>
          <a-row :gutter="16">
            <a-col :span="8">
              <a-form-item label="目标覆盖率(%)">
                <a-input-number v-model="form.coverage_target_pct" :min="0" :max="100" :disabled="form.sampling_strategy === 'cost'" style="width: 100%" />
                <template #extra><span>0=按单组上限；目标只在单组上限内生效，不会突破。</span></template>
              </a-form-item>
            </a-col>
            <a-col :span="8">
              <a-form-item label="任务总下载上限">
                <a-input-number v-model="form.max_total_downloads" :min="0" :max="1000000" :disabled="form.sampling_strategy === 'cost'" style="width: 100%" />
                <template #extra><span>0=不限制；只做上限压缩，不会增加下载量。</span></template>
              </a-form-item>
            </a-col>
          </a-row>
          <a-form-item label="指定表单（可选）">
            <a-input-tag
              v-model="form.target_forms"
              v-model:input-value="targetFormInput"
              :retain-input-value="{ blur: true }"
              allow-clear
              unique-value
              placeholder="输入表单标识，如 cas_paybill；多个用逗号或顿号分隔；限定按钮写 cas_paybill/提交"
              @change="commitTargetForms"
              @blur="commitTargetForms"
            />
            <template #extra>
              <span>留空 = 在维度范围内按覆盖率挑。填了就只在这些表单里挑（不写按钮 = 该表单全部按钮；按钮名与达标率看板一致），<b>仍按上面的「覆盖超量」截断</b>：80% 只取慢请求最多的几个「表单 + 操作」，要每个操作都下载请调到 100%（每个组合最多下「每维度每天上限」条，下载是串行的，组合多会很慢）。</span>
            </template>
          </a-form-item>
        </template>

        <!-- 归因：只有会归因的类型需要 -->
        <template v-if="needAttribute">
          <a-divider orientation="left" style="margin: 8px 0">
            归因
          </a-divider>
          <a-form-item v-if="form.task_type === 'attribute'" label="归因范围">
            <a-radio-group v-model="form.attr_scope">
              <a-radio value="pending">
                全部未归因
              </a-radio>
              <a-radio value="single_day">
                指定日期
              </a-radio>
            </a-radio-group>
            <template #extra>
              <span>
                <b>全部未归因</b>：把所有已下载但还没归因的日期合并成一个区间一次分析完。
                攒几天比每天跑省一半报告量 —— 实测 31 个维度 7 天数据合并后需 176 份报告，
                逐天各跑要 384 份，因为同一个问题一周内反复出现只报一次。
                <b>指定日期</b>用于补跑某一天。
              </span>
            </template>
          </a-form-item>
          <a-row :gutter="16">
            <a-col :span="12">
              <a-form-item label="归因 Agent" required>
                <a-select v-model="form.agent_code" allow-clear placeholder="请选择 Agent">
                  <a-option v-for="a in agents" :key="a.agent_code" :value="a.agent_code">
                    {{ a.agent_name || a.agent_code }}
                  </a-option>
                </a-select>
                <template #extra>
                  <span>必须显式选择；留空的任务不会执行归因，也不会隐式回退到 kiro。</span>
                </template>
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="归因模型">
                <a-select v-model="form.model" allow-clear allow-create placeholder="默认按 Agent 配置">
                  <a-option v-for="m in modelOptions" :key="m" :value="m">
                    {{ m }}
                  </a-option>
                </a-select>
              </a-form-item>
            </a-col>
          </a-row>
          <a-form-item label="CLI 账号">
            <a-select v-model="form.ai_account_code" allow-clear allow-search placeholder="留空：规则默认 > Agent 默认 > 全局默认 > ~/.qoder">
              <a-option v-for="a in availableAccountOptions" :key="a.account_code" :value="a.account_code">
                {{ a.account_name || a.account_code }}（{{ a.account_code }} · {{ a.status }}）
              </a-option>
            </a-select>
            <template #extra>
              <span>归因与周期报告共用该账号；定时链路没有用户身份，账号必须配在任务上。</span>
            </template>
          </a-form-item>
        </template>

        <!-- 周期报告 -->
        <template v-if="form.task_type === 'period'">
          <a-divider orientation="left" style="margin: 8px 0">
            报告区间
          </a-divider>
          <a-form-item label="覆盖范围">
            <a-select v-model="form.period_scope" style="width: 200px">
              <a-option value="last_week">
                上一周
              </a-option>
              <a-option value="last_2weeks">
                上两周
              </a-option>
              <a-option value="this_week">
                本周至今
              </a-option>
              <a-option value="last_month">
                上一月
              </a-option>
              <a-option value="this_month">
                本月至今
              </a-option>
            </a-select>
            <template #extra>
              <span>
                按区间直接读<b>问题台账</b>与区间内的<b>归因报告</b>出报告，不依赖日报。
                「上一周 / 上一月」是闭合区间，数字不会每天变；「本周 / 本月至今」用于临时查看。
              </span>
            </template>
          </a-form-item>
        </template>

        <a-form-item label="工作目录">
          <a-input v-model="form.work_dir" placeholder="如 /data/nfs/app/report-work/group-finance" />
          <template #extra>
            <span>技能目录隔离红线。归因要按日期目录读日志，所有类型都必须配。<b>同一范围的「采集」与「归因」任务填同一个目录</b>（归因靠它找到已下载的日期）；不同范围用不同目录，例如 /data/nfs/app/report-work/cashier。</span>
          </template>
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 手动触发弹框 -->
    <TriggerTaskModal v-model:visible="triggerVisible" :task="triggerTarget" @triggered="fetchTasks()" />

    <!-- 运行记录抽屉 -->
    <!-- 宽度用视口百分比而不是固定 px：运行记录有 10 列（含产物/错误这种长文本），
         1080px 下错误信息只能截断成一小段，排查时还得逐行点开看。 -->
    <a-drawer v-model:visible="drawerVisible" :title="`运行记录: ${currentTask?.task_name || ''}`" width="90%" :footer="false">
      <!-- 分页：一个任务跑一段时间就有几十上百条阶段记录（每天 5 个阶段，
             重跑还会累计），不分页要一直滚，也看不出总共多少条 -->
      <data-table
        :data="runList"
        :loading="runLoading"
        :pagination="{ pageSize: 20, showTotal: true, showPageSize: true }"
        size="small"
        row-key="id"
      >
        <template #columns>
          <a-table-column title="数据日期" data-index="run_date" :width="100" />
          <!-- 归因一轮会合并多天：只看数据日期会误以为只分析了一天 -->
          <a-table-column title="归因区间" :width="200" ellipsis tooltip>
            <template #cell="{ record }">
              {{ attrRangeText(record) || '—' }}
            </template>
          </a-table-column>
          <a-table-column data-index="stage" title="阶段" :width="120">
            <template #cell="{ record }">
              <a-tag size="small">
                {{ stageText(record.stage) }}
              </a-tag>
            </template>
          </a-table-column>
          <a-table-column data-index="status" title="状态" :width="82">
            <template #cell="{ record }">
              <a-tag :color="runStatusColor(record.status)" size="small">
                {{ runStatusText(record.status) }}
              </a-tag>
            </template>
          </a-table-column>
          <a-table-column data-index="progress" title="进度 / ETA" :width="190">
            <template #cell="{ record }">
              <a-progress :percent="Math.max(0, Math.min(1, (record.progress || 0) / 100))" size="small" />
              <div class="run-progress-detail">
                {{ record.done_items || 0 }}/{{ record.total_items || 0 }}
                <span v-if="record.failed_items"> · 失败 {{ record.failed_items }}</span>
                <span v-if="record.eta_seconds != null"> · ETA {{ fmtDuration(record.eta_seconds) }}</span>
              </div>
            </template>
          </a-table-column>
          <a-table-column data-index="heartbeat_at" title="心跳" :width="145">
            <template #cell="{ record }">
              {{ formatTime(record.heartbeat_at) }}
            </template>
          </a-table-column>
          <!-- ellipsis 只截断不提示，长错误会被挡住看不到真正原因（生产实测：
               「日期目录不存在: /data/app/report-work/...」这类路径全被吃掉）。
               配 tooltip 让悬停展开；再加原生 title 兜底，
               避免 tooltip 在某些容器里被 overflow 裁掉时完全看不到。 -->
          <a-table-column data-index="error_message" title="产物/错误" ellipsis tooltip>
            <template #cell="{ record }">
              <span
                v-if="record.error_message"
                style="color: #f53f3f; cursor: help"
                :title="record.error_message"
              >{{ record.error_message }}</span>
              <span
                v-else-if="record.artifact_path"
                style="color: #666"
                :title="record.artifact_path"
              >{{ record.artifact_path }}</span>
              <span v-else>-</span>
            </template>
          </a-table-column>
          <!-- 阶段记录按 (任务,日期,阶段) 原地更新：重跑不会新增行，只有次数会加。
               不显示次数的话，重跑过和没重跑过的记录长得一模一样。 -->
          <a-table-column data-index="attempt" title="次数" :width="64" align="center">
            <template #cell="{ record }">
              <a-tag v-if="(record.attempt || 1) > 1" color="orange" size="small">
                第 {{ record.attempt }} 次
              </a-tag>
              <span v-else>1</span>
            </template>
          </a-table-column>
          <a-table-column data-index="started_at" title="本次开始" :width="140">
            <template #cell="{ record }">
              {{ formatTime(record.started_at) }}
            </template>
          </a-table-column>
          <a-table-column data-index="finished_at" title="本次结束" :width="140">
            <template #cell="{ record }">
              {{ formatTime(record.finished_at) }}
            </template>
          </a-table-column>
          <a-table-column data-index="created_at" title="首次创建" :width="140">
            <template #cell="{ record }">
              {{ formatTime(record.created_at) }}
            </template>
          </a-table-column>
          <a-table-column title="操作" :width="130" fixed="right">
            <template #cell="{ record }">
              <a-space>
                <!-- 失败 / 中断的行原地重试：预填该任务、该数据日期、该阶段，确认后发起 -->
                <a-link
                  v-if="record.status === 'failed' || record.status === 'interrupted'"
                  @click="retryRun(record)"
                >
                  重试
                </a-link>
                <!-- 归因是逐维度处理的长任务，阶段行只能看到总体进度；
                     维度明细才能看出卡在哪个表单、复用率多少 -->
                <a-link v-if="record.stage === 'defect_attribution'" @click="openDimensions(record)">
                  维度进度
                </a-link>
                <a-popconfirm v-if="record.status === 'running'" content="在当前安全边界取消该阶段？已完成原子产物会保留。" @ok="cancelRun(record)">
                  <a-link status="danger">
                    取消
                  </a-link>
                </a-popconfirm>
              </a-space>
            </template>
          </a-table-column>
        </template>
      </data-table>
    </a-drawer>

    <!-- 维度级归因进度：分析单位是「应用+表单+操作」，一个维度一轮 AI 处理 -->
    <a-drawer v-model:visible="dimVisible" :title="`维度归因进度: ${dimRunDate}`" width="90%" :footer="false">
      <a-spin :loading="dimLoading" style="display: block">
        <a-alert v-if="dimSummary.remaining > 0" type="warning" style="margin-bottom: 12px">
          还有 {{ dimSummary.remaining }} 个维度未处理（共 {{ dimSummary.total }} 个）。
          <strong>日报会等到全部处理完才生成</strong> —— 否则出的是只统计了一半的报告。
        </a-alert>
        <a-alert v-else-if="dimSummary.total > 0" type="success" style="margin-bottom: 12px">
          全部 {{ dimSummary.total }} 个维度已处理完毕，日报可生成。
        </a-alert>

        <a-descriptions :column="4" size="small" bordered style="margin-bottom: 12px">
          <a-descriptions-item label="维度总数">
            {{ dimSummary.total }}
          </a-descriptions-item>
          <a-descriptions-item label="已完成">
            {{ dimSummary.done }}
          </a-descriptions-item>
          <a-descriptions-item label="处理中">
            {{ dimSummary.running }}
          </a-descriptions-item>
          <a-descriptions-item label="待处理">
            {{ dimSummary.pending }}
          </a-descriptions-item>
          <a-descriptions-item label="失败">
            {{ dimSummary.failed }}
          </a-descriptions-item>
          <a-descriptions-item label="根因总数">
            {{ dimSummary.defect_total }}
          </a-descriptions-item>
          <a-descriptions-item label="新增 / 复现">
            {{ dimSummary.new_defect_total }} / {{ dimSummary.recurring_total }}
          </a-descriptions-item>
          <!-- 复用率是判断「归因还要不要继续优化」的直接依据：
               越高说明每天真正要查源码的越少 -->
          <a-descriptions-item label="台账复用率">
            {{ dimSummary.reuse_rate }}%
          </a-descriptions-item>
        </a-descriptions>

        <data-table :data="dimList" :pagination="{ pageSize: 20, showTotal: true }" size="small" row-key="bucket">
          <template #columns>
            <a-table-column title="表单" data-index="form_id" :width="170" ellipsis tooltip />
            <a-table-column title="操作" data-index="operation" :width="90" ellipsis tooltip />
            <a-table-column title="慢请求" data-index="slow_count" :width="80" :sortable="{ sortDirections: ['descend'] }" />
            <a-table-column title="日志数" data-index="trace_count" :width="80" />
            <a-table-column data-index="status" title="状态" :width="90">
              <template #cell="{ record }">
                <a-tag :color="dimStatusColor(record.status)" size="small">
                  {{ dimStatusText(record.status) }}
                </a-tag>
              </template>
            </a-table-column>
            <!-- 线索是正则给 AI 的参考，不是产出目标：同一条 trace 里的慢 SQL、异常、
                 循环往往是同一个根因的不同表现，所以根因数通常远小于线索数 -->
            <a-table-column data-index="candidate_hint" title="线索 → 根因" :width="120">
              <template #cell="{ record }">
                {{ record.candidate_hint }} → <strong>{{ record.defect_count }}</strong>
              </template>
            </a-table-column>
            <a-table-column data-index="new_defect_count" title="新增 / 复现" :width="100">
              <template #cell="{ record }">
                {{ record.new_defect_count }} / {{ record.recurring_count }}
              </template>
            </a-table-column>
            <a-table-column title="尝试" data-index="attempt" :width="60" />
            <a-table-column data-index="error_message" title="错误" ellipsis tooltip>
              <template #cell="{ record }">
                <span v-if="record.error_message" style="color: #f53f3f" :title="record.error_message">
                  {{ record.error_message }}
                </span>
                <span v-else>-</span>
              </template>
            </a-table-column>
          </template>
        </data-table>
      </a-spin>
    </a-drawer>
  </div>
</template>

<style scoped>
/* 表单项下方的说明文字。开关类配置光看标签看不出默认行为，
   所以把「默认断点续跑、重复触发会静默跳过」写在旁边。 */
.hint {
  display: block;
  margin-top: 4px;
  color: var(--color-text-3);
  font-size: 12px;
  line-height: 1.6;
}

/* 手动触发按钮与说明同行；说明文字占剩余宽度并可换行 */
.trigger-bar {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 12px;
}
.trigger-tip {
  flex: 1;
  min-width: 0;
  color: var(--color-text-3);
  font-size: 12px;
}

.page-container {
  padding: 16px;
}
.run-progress-detail {
  margin-top: 2px;
  color: #86909c;
  font-size: 11px;
  white-space: nowrap;
}
</style>
