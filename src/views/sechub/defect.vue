<script lang="ts" setup>
import type { DefectExportRow, LingjiDefaults } from './composables/lingjiExport'
import type { LingeeSubmitResult } from '@/api/lingeeApis'
import type { ColumnFilterState } from '@/hooks'
import type { DefectReport } from '@/types/api-agent'
import { Message, Modal } from '@arco-design/web-vue'
import { MdPreview } from 'md-editor-v3'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import * as XLSX from 'xlsx'
import { ApiSecDefect } from '@/api/apis'
import { ApiLingee } from '@/api/lingeeApis'
import { ApiSecApproval, ApiSecDisposition } from '@/api/sechubApis'
import ColumnFilterPanel from '@/components/common/ColumnFilterPanel.vue'
import { deleteAction, downloadText, emptyFilter, formatTime, getAction, hasPermission, isFilterActive, postAction, putAction, toServerFilters, useFilterPersistence, useGet, useTableAutoHeight, withTableDefaults } from '@/hooks'
import { useUserStore } from '@/stores'
import LingeeSubmitModal from '@/views/lingee/components/LingeeSubmitModal.vue'
import { defectReportFileName } from './composables/defectReportFile'
import { bugSourceLabel, lingjiSheet, validateLingjiDefaults } from './composables/lingjiExport'
import 'md-editor-v3/lib/style.css'

defineOptions({ name: 'Defect' })

const route = useRoute()
const userStore = useUserStore()
// 负责人写入的是展示名，优先用昵称（扫码登录用户的账号是 kd_<金蝶uid>）
const currentUser = computed(() => userStore.user.nickname || userStore.user.name || userStore.user.uid || 'admin')

const queryParams = ref<Record<string, any>>({ page_num: 1, page_size: 10, keyword: '', project_group_id: '', filters: undefined as string | undefined })
const { isFetching: isLoading, data: rawListData, execute: getList } = useGet<any>(ApiSecDefect.getList, queryParams, { immediate: true })
const dataList = computed(() => rawListData.value?.list || [])
const total = computed(() => rawListData.value?.total || 0)

// ── 列筛选（服务端）：文本主键列走后端 filters，避免只筛当前页 ──
const FILTERABLE_COLUMNS = ['defect_code', 'defect_title', 'module_path', 'assignee_names', 'discoverer_names'] as const
const columnFilters = ref<Record<string, ColumnFilterState>>(
  Object.fromEntries(FILTERABLE_COLUMNS.map(k => [k, emptyFilter('text')])),
)
function filterableOf(key: string) {
  return {
    slotName: `filter-${key}`,
    filteredValue: isFilterActive(columnFilters.value[key]) ? ['1'] : [],
    filter: () => true,
    hideButton: true,
  }
}
// 条件变化 → 复位到第 1 页并带上 filters 重新请求（前端筛只筛当前页，语义错误）
function onColumnFilterChange() {
  queryParams.value.filters = buildFilters()
  queryParams.value.page_num = 1
  getList()
}
useFilterPersistence('sechub-defect', { columnFilters })

// ── 来源筛选（defect_source eq）+ 导出 ──────────────────────
interface ServerFilter { field: string, op: string, value?: string }
const SOURCE_OPTIONS = [
  { label: '全部来源', value: '' },
  { label: '自动草稿（Agent/静态扫描）', value: 'auto' },
  { label: '接口自动化（Agent生成期）', value: 'api_agent_trial' },
  { label: '内部发现（API静态扫描）', value: 'custom_api_scan' },
  { label: '迭代回归', value: 'release_api' },
  { label: '配置检查', value: 'release_config' },
  { label: '安全扫描 Finding', value: 'security_finding' },
]
const sourceFilter = ref('')
function buildFilters(): string | undefined {
  const base = toServerFilters(columnFilters.value)
  const arr: ServerFilter[] = base ? JSON.parse(base) as ServerFilter[] : []
  if (sourceFilter.value === 'auto')
    arr.push({ field: 'defect_source', op: 'in', value: 'api_agent_trial,custom_api_scan' })
  else if (sourceFilter.value)
    arr.push({ field: 'defect_source', op: 'eq', value: sourceFilter.value })
  return arr.length ? JSON.stringify(arr) : undefined
}
// 中心缺陷清单默认展示全部来源；Agent / 迭代 / 配置检查各自可通过来源筛选
queryParams.value.filters = buildFilters()
function onSourceChange() {
  queryParams.value.filters = buildFilters()
  queryParams.value.page_num = 1
  getList()
}

/** 导出行（同当前过滤、不分页上限 5000），每行附最新报告 md */
async function fetchExportRows(): Promise<DefectExportRow[]> {
  const data = await getAction<{ list?: DefectExportRow[] }>(ApiSecDefect.exportRows, {
    keyword: queryParams.value.keyword || undefined,
    project_group_id: queryParams.value.project_group_id || undefined,
    filters: buildFilters(),
  })
  return data?.list ?? []
}

function downloadSheet(sheet: string[][], filename: string) {
  const ws = XLSX.utils.aoa_to_sheet(sheet)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'defects')
  XLSX.writeFile(wb, filename)
}

/** 列表导出：当前列 + 最新报告 md */
async function exportList() {
  const rows = await fetchExportRows()
  if (!rows.length) {
    Message.warning('当前过滤下没有可导出的缺陷')
    return
  }
  const header = ['缺陷代码', '缺陷标题', '状态', '优先级', '项目组', '模块路径', '负责人', '发现人', '来源', '安全缺陷', '最新缺陷报告']
  const data = rows.map(r => [
    str(r.defect_code),
    str(r.defect_title),
    str(r.defect_status),
    str(r.priority),
    str(r.project_group_name),
    str(r.module_path),
    str(r.assignee_names),
    str(r.discoverer_names),
    bugSourceLabel(r.defect_source),
    str(r.is_security) === '1' ? '是' : '否',
    str(r.latest_report_md),
  ])
  downloadSheet([header, ...data], `缺陷列表_${Date.now()}.xlsx`)
  Message.success(`已导出 ${rows.length} 条`)
}
function str(v: unknown): string {
  return v === null || v === undefined ? '' : String(v)
}

// ── 灵基模板导出（必填默认值弹窗，localStorage 记忆）──────────
const LINGJI_DEFAULTS_KEY = 'defect_export.lingji_defaults'
const lingjiVisible = ref(false)
const lingjiExporting = ref(false)
const lingjiDefaults = ref<LingjiDefaults>({ tf_parentus: '', origin_workspace_id: '' })
function openLingjiExport() {
  try {
    const saved = localStorage.getItem(LINGJI_DEFAULTS_KEY)
    if (saved)
      lingjiDefaults.value = { tf_parentus: '', origin_workspace_id: '', ...JSON.parse(saved) as Partial<LingjiDefaults> }
  }
  catch { /* 忽略损坏的本地记忆 */ }
  lingjiVisible.value = true
}
async function confirmLingjiExport() {
  const err = validateLingjiDefaults(lingjiDefaults.value)
  if (err) {
    Message.warning(err)
    return
  }
  lingjiExporting.value = true
  try {
    const rows = await fetchExportRows()
    if (!rows.length) {
      Message.warning('当前过滤下没有可导出的缺陷')
      return
    }
    downloadSheet(lingjiSheet(rows, lingjiDefaults.value), `灵基导入模板_${Date.now()}.xlsx`)
    localStorage.setItem(LINGJI_DEFAULTS_KEY, JSON.stringify(lingjiDefaults.value))
    lingjiVisible.value = false
    Message.success(`已导出 ${rows.length} 条（灵基模板）`)
  }
  finally {
    lingjiExporting.value = false
  }
}

// ── 表格高度自适应（滚动条在表格内，表头固定）──
const tableWrap = ref<HTMLElement>()
const { tableHeight } = useTableAutoHeight(tableWrap)

// ── 新增/编辑 ──────────────────────────────────────
const modalVisible = ref(false)
const modalTitle = ref('')
const formData = ref<Record<string, any>>({})
const isEdit = ref(false)

function handleAdd() {
  isEdit.value = false
  modalTitle.value = '新增缺陷'
  formData.value = { defect_code: '', defect_title: '', defect_status: 'open', is_security: '1', priority: 'medium' }
  modalVisible.value = true
}
function handleEdit(record: any) {
  isEdit.value = true
  modalTitle.value = '编辑缺陷'
  formData.value = { ...record }
  modalVisible.value = true
}
async function handleSubmit() {
  if (!formData.value.defect_title) {
    Message.warning('请填写缺陷标题')
    return
  }
  if (isEdit.value) {
    const res = await putAction(ApiSecDefect.edit, formData.value)
    if (!res)
      return
    Message.success('编辑成功')
  }
  else {
    const res = await postAction(ApiSecDefect.add, formData.value)
    if (!res)
      return
    Message.success('新增成功')
  }
  modalVisible.value = false
  getList()
}

// ── 从 Finding 创建 ────────────────────────────────
const fromFindingVisible = ref(false)
const findingId = ref('')
async function handleFromFinding() {
  if (!findingId.value) {
    Message.warning('请输入Finding ID')
    return
  }
  const res = await postAction(ApiSecDefect.fromFinding, { finding_id: findingId.value })
  if (!res)
    return
  Message.success('从Finding创建缺陷成功')
  fromFindingVisible.value = false
  findingId.value = ''
  getList()
}

// ── 删除 ──────────────────────────────────────────
async function handleDelete(record: any) {
  const res = await deleteAction(ApiSecDefect.delete, { ids: [record.id] })
  if (!res)
    return
  Message.success('删除成功')
  getList()
}

// ── 详情（五要素 + 每轮 AI 缺陷报告）────────────────────────
const detailVisible = ref(false)
const detailLoading = ref(false)
const detailData = ref<Record<string, any>>({})
const detailReports = ref<DefectReport[]>([])
const reportsLoading = ref(false)
const selectedReportId = ref('')
const currentReport = computed(() =>
  detailReports.value.find(r => r.id === selectedReportId.value) ?? detailReports.value[0] ?? null,
)
const reportOptions = computed(() => detailReports.value.map((r) => {
  const version = `v${r.version ?? 1}`
  const state = r.is_final ? '已定稿' : r.is_current ? '当前草稿' : '历史快照'
  return { label: `${state} · ${version} · ${r.round_label || r.round_key}`, value: r.id }
}))
const detailContentTab = ref('content')
const detailPriority = computed(() => {
  const value = String(detailData.value.priority || detailData.value.raw_json?.priority || detailData.value.raw_json?.severity || '').trim()
  const labels: Record<string, string> = { critical: '严重', urgent: '紧急', high: '高', medium: '中', low: '低' }
  return value ? (labels[value.toLowerCase()] || value) : '--'
})
const detailModulePath = computed(() => {
  const value = String(detailData.value.module_path || detailData.value.raw_json?.api_path || '').trim()
  return value || '--'
})
const detailStatus = computed(() => defectStatusMeta(detailData.value.defect_status))
const defectContentMd = computed(() => {
  const data = detailData.value || {}
  const text = (key: string) => typeof data[key] === 'string' ? data[key].trim() : ''
  const description = text('description')
  const extras = ['description_repro', 'description_expect', 'description_actual', 'description_root_cause', 'description_suggestion']
    .map(text)
    .filter(Boolean)
  if (description && !extras.length)
    return description
  const sections: string[] = []
  const add = (label: string, value: string) => {
    if (value)
      sections.push(`## ${label}\n\n${value}`)
  }
  add('缺陷描述', description)
  add('复现步骤', text('description_repro'))
  add('预期结果', text('description_expect'))
  add('实际结果', text('description_actual'))
  add('根因分析', text('description_root_cause'))
  add('修复建议', text('description_suggestion'))
  if (!sections.length && data.raw_json && typeof data.raw_json === 'object') {
    const evidence = (data.raw_json as Record<string, unknown>).evidence
    if (evidence) {
      try {
        return `\`\`\`json\n${JSON.stringify(evidence, null, 2)}\n\`\`\``
      }
      catch {
        return ''
      }
    }
  }
  return sections.join('\n\n')
})

function defectStatusMeta(status?: string) {
  switch (String(status || '').trim()) {
    case 'open':
      return { label: '待处理', color: 'arcoblue' }
    case 'draft':
      return { label: '草稿', color: 'gray' }
    case 'submitted':
      return { label: '已提交', color: 'arcoblue' }
    case 'processing':
      return { label: '处理中', color: 'blue' }
    case 'fixed':
      return { label: '已修复', color: 'green' }
    case 'verified':
      return { label: '已验证', color: 'green' }
    case 'closed':
      return { label: '已关闭', color: 'gray' }
    case 'rejected':
      return { label: '已驳回', color: 'gray' }
    case 'deferred':
      return { label: '已延期', color: 'orange' }
    case 'wont_fix':
      return { label: '不处理', color: 'gray' }
    default:
      return { label: String(status || '--'), color: 'gray' }
  }
}

function downloadCurrentReport() {
  if (!currentReport.value?.report_md)
    return
  downloadText(currentReport.value.report_md, defectReportFileName({
    defect_code: detailData.value.defect_code,
    app_name: detailData.value.app_name,
    defect_title: detailData.value.defect_title,
    round_label: currentReport.value.round_label,
    round_key: currentReport.value.round_key,
  }))
}

async function loadReports(defectId: string) {
  reportsLoading.value = true
  try {
    const data = await getAction<{ reports?: DefectReport[] }>(ApiSecDefect.reports, { defect_id: defectId })
    detailReports.value = data?.reports ?? []
    selectedReportId.value = detailReports.value.find(r => r.is_final)?.id ?? detailReports.value[0]?.id ?? ''
    detailContentTab.value = selectedReportId.value ? 'report' : 'content'
  }
  finally {
    reportsLoading.value = false
  }
}

// ── 缺陷验证（复测）：强制刷新源码反编译与静态补审后重跑 ──
function canVerifyDefect(record: any): boolean {
  const source = String(record?.defect_source || '').trim()
  return ['api_agent_trial', 'custom_api_scan'].includes(source) && Boolean(record?.module_path || record?.raw_json?.api_path)
}

async function verifyDefect(record: any) {
  Modal.confirm({
    title: '验证缺陷',
    content: `将强制刷新该接口关联应用的源码反编译与静态补审，复用现有用例重新执行，并在仍复现时生成新一轮缺陷报告。接口：${record.module_path || record.raw_json?.api_path || ''}。确认继续？`,
    okText: '开始验证',
    cancelText: '取消',
    onOk: async () => {
      const res = await postAction<{ defect_code?: string, api_path?: string, verification?: { run_id?: string, message?: string } }>(ApiSecDefect.verify, { defect_id: record.id })
      if (!res)
        return
      const runId = res?.verification?.run_id
      Message.success(runId ? `已创建缺陷验证任务（run_id=${runId}），可在「Agent 任务」查看进度` : (res?.verification?.message || '已创建缺陷验证任务'))
    },
  })
}

async function handleDetail(record: any) {
  detailVisible.value = true
  detailLoading.value = true
  detailData.value = { ...record }
  detailReports.value = []
  selectedReportId.value = ''
  detailContentTab.value = 'content'
  const detail = await getAction<any>(ApiSecDefect.getById, { id: record.id })
  if (detail && typeof detail === 'object')
    detailData.value = detail
  detailLoading.value = false
  void loadReports(String(record.id))
}

// 深链：从 Agent 详情「缺陷报告」页签跳转 ?defect_id=xxx 直接打开详情
onMounted(async () => {
  const id = typeof route.query.defect_id === 'string' ? route.query.defect_id.trim() : ''
  if (!id)
    return
  const detail = await getAction<any>(ApiSecDefect.getById, { id })
  if (detail && typeof detail === 'object')
    void handleDetail(detail)
})

// ── 认领 ──────────────────────────────────────────
async function handleClaim(record: any) {
  const payload = { ...record, assignee_names: currentUser.value, defect_status: 'processing' }
  const res = await putAction(ApiSecDefect.edit, payload)
  if (!res)
    return
  Message.success(`已认领，负责人：${currentUser.value}`)
  getList()
}

// ── 标记不处理（三类型+原因）→ 创建处置+审批 ─────────────
const nofixVisible = ref(false)
const nofixLoading = ref(false)
const nofixTarget = ref<any>(null)
const nofixForm = ref({ type: 'false_positive', reason: '' })
const nofixTypeOptions = [
  { label: '误报（false_positive）', value: 'false_positive' },
  { label: '现有最优方案（best_practice）', value: 'best_practice' },
  { label: '是问题但没必要改（not_necessary）', value: 'not_necessary' },
]
function openNofix(record: any) {
  nofixTarget.value = record
  nofixForm.value = { type: 'false_positive', reason: '' }
  nofixVisible.value = true
}
async function submitNofix() {
  const record = nofixTarget.value
  if (!record)
    return
  if (!nofixForm.value.reason) {
    Message.warning('请填写不处理原因')
    return
  }
  if (!record.finding_id) {
    Message.error('该缺陷无关联 Finding，无法发起不处理审批')
    return
  }
  nofixLoading.value = true
  try {
    const dispositionId = await postAction<string>(ApiSecDisposition.add, {
      finding_id: record.finding_id,
      kind: 'no_fix_requested',
      reason_code: nofixForm.value.type,
      reason: nofixForm.value.reason,
      assignee_id: record.assignee_names || currentUser.value,
    })
    if (!dispositionId)
      return
    const approval = await postAction(ApiSecApproval.create, {
      finding_id: record.finding_id,
      disposition_id: dispositionId,
      risk_level: record.priority || 'medium',
      evidence: nofixForm.value.reason,
    })
    if (!approval)
      return
    const updated = await putAction(ApiSecDefect.edit, { ...record, defect_status: 'wont_fix' })
    if (!updated)
      return
    Message.success('已标记不处理并发起审批，等待架构师审批')
    nofixVisible.value = false
    getList()
  }
  finally {
    nofixLoading.value = false
  }
}

// ── 提交灵基（DMP）──────────────────────────────────
const lingeeModalRef = ref<InstanceType<typeof LingeeSubmitModal>>()
const canSubmitLingee = computed(() => hasPermission(ApiLingee.bugSubmit))

interface LingeeSubmitTarget {
  defectId: string
  reportId?: string
  code?: string
  title?: string
  appName?: string
}

function openLingeeSubmit(target: LingeeSubmitTarget) {
  lingeeModalRef.value?.open(target)
}

function submitDetailLingee() {
  openLingeeSubmit({
    defectId: String(detailData.value.id || ''),
    reportId: currentReport.value?.id,
    code: detailData.value.defect_code,
    title: detailData.value.defect_title,
    appName: detailData.value.app_name,
  })
}

function onLingeeSubmitted(result: LingeeSubmitResult) {
  if (detailVisible.value && result.dmp_number) {
    detailData.value = {
      ...detailData.value,
      lingee_number: result.dmp_number,
      lingee_issue_id: result.dmp_issue_id,
    }
  }
  getList()
}

const columns = computed(() => withTableDefaults([
  { title: '缺陷代码', dataIndex: 'defect_code', width: 120, filterable: filterableOf('defect_code') },
  { title: '缺陷标题', dataIndex: 'defect_title', width: 200, filterable: filterableOf('defect_title') },
  { title: '灵基编码', dataIndex: 'lingee_number', width: 140, slotName: 'lingee_number' },
  { title: '状态', dataIndex: 'defect_status', width: 80 },
  { title: '优先级', dataIndex: 'priority', width: 80 },
  { title: '项目组', dataIndex: 'project_group_name', width: 120 },
  { title: '模块路径', dataIndex: 'module_path', width: 160, filterable: filterableOf('module_path') },
  { title: '负责人', dataIndex: 'assignee_names', width: 100, filterable: filterableOf('assignee_names') },
  { title: '发现人', dataIndex: 'discoverer_names', width: 100, filterable: filterableOf('discoverer_names') },
  { title: '来源', dataIndex: 'defect_source', width: 130, slotName: 'source' },
  { title: '迭代', dataIndex: 'iteration_id', width: 120 },
  { title: '轮次', dataIndex: 'round_id', width: 120 },
  { title: '安全缺陷', dataIndex: 'is_security', width: 80 },
  { title: '操作', slotName: 'operations', width: 300, fixed: 'right' as const },
]))
</script>

<template>
  <div>
    <a-card :bordered="false" class="m-b-8px">
      <a-row :gutter="16">
        <a-col :span="5">
          <a-input v-model="queryParams.keyword" placeholder="搜索缺陷代码/标题" allow-clear @press-enter="() => { queryParams.page_num = 1; getList() }" />
        </a-col>
        <a-col :span="4">
          <a-input v-model="queryParams.project_group_id" placeholder="项目组ID" allow-clear @press-enter="() => { queryParams.page_num = 1; getList() }" />
        </a-col>
        <a-col :span="4">
          <a-select v-model="sourceFilter" placeholder="来源" @change="onSourceChange">
            <a-option v-for="o in SOURCE_OPTIONS" :key="o.value" :value="o.value">
              {{ o.label }}
            </a-option>
          </a-select>
        </a-col>
        <a-col :span="11">
          <a-space wrap>
            <a-button type="primary" @click="() => { queryParams.page_num = 1; getList() }">
              搜索
            </a-button>
            <a-button type="primary" status="success" @click="handleAdd">
              新增缺陷
            </a-button>
            <a-button @click="fromFindingVisible = true">
              从Finding创建
            </a-button>
            <a-dropdown trigger="click" @select="(v: unknown) => String(v) === 'lingji' ? openLingjiExport() : exportList()">
              <a-button>导出<icon-down /></a-button>
              <template #content>
                <a-doption value="list">
                  列表导出
                </a-doption>
                <a-doption value="lingji">
                  灵基导入模板导出
                </a-doption>
              </template>
            </a-dropdown>
          </a-space>
        </a-col>
      </a-row>
    </a-card>
    <div ref="tableWrap">
      <a-card :bordered="false">
        <a-table column-resizable :loading="isLoading" :data="dataList" :columns="columns" :pagination="{ total, current: queryParams.page_num, pageSize: queryParams.page_size, showTotal: true }" row-key="id" :scroll="{ y: tableHeight }" @page-change="(p: number) => { queryParams.page_num = p; getList() }">
          <template v-for="key in FILTERABLE_COLUMNS" #[`filter-${key}`] :key="key">
            <ColumnFilterPanel v-model="columnFilters[key]" @change="onColumnFilterChange" />
          </template>
          <template #source="{ record }">
            <a-tag v-if="record.defect_source" color="arcoblue" size="small">
              {{ bugSourceLabel(record.defect_source) }}
            </a-tag>
            <span v-else>--</span>
          </template>
          <template #lingee_number="{ record }">
            <a-typography-text v-if="record.lingee_number" copyable :copy-text="record.lingee_number">
              {{ record.lingee_number }}
            </a-typography-text>
            <span v-else>--</span>
          </template>
          <template #operations="{ record }">
            <a-space>
              <a-button type="text" size="small" @click="handleDetail(record)">
                详情
              </a-button>
              <a-button v-if="canSubmitLingee && !record.lingee_number" type="text" size="small" status="success" @click="openLingeeSubmit({ defectId: record.id, code: record.defect_code, title: record.defect_title, appName: record.app_name })">
                提交灵基
              </a-button>
              <a-button v-if="canVerifyDefect(record)" type="text" size="small" status="success" @click="verifyDefect(record)">
                验证
              </a-button>
              <a-button v-if="!record.assignee_names" type="text" size="small" status="success" @click="handleClaim(record)">
                认领
              </a-button>
              <a-button type="text" size="small" status="warning" @click="openNofix(record)">
                不处理
              </a-button>
              <a-button type="text" size="small" @click="handleEdit(record)">
                编辑
              </a-button>
              <a-popconfirm content="确认删除？" @ok="handleDelete(record)">
                <a-button type="text" size="small" status="danger">
                  删除
                </a-button>
              </a-popconfirm>
            </a-space>
          </template>
        </a-table>
      </a-card>
    </div>
    <!-- 新增/编辑弹窗 -->
    <a-modal v-model:visible="modalVisible" :title="modalTitle" :width="640" @ok="handleSubmit">
      <a-form :model="formData" layout="vertical">
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="缺陷代码">
              <a-input v-model="formData.defect_code" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="缺陷状态">
              <a-select v-model="formData.defect_status">
                <a-option value="open">
                  打开
                </a-option><a-option value="processing">
                  处理中
                </a-option><a-option value="fixed">
                  已修复
                </a-option><a-option value="verified">
                  已验证
                </a-option><a-option value="wont_fix">
                  不处理
                </a-option><a-option value="closed">
                  已关闭
                </a-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item label="缺陷标题" required>
              <a-input v-model="formData.defect_title" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="优先级">
              <a-select v-model="formData.priority">
                <a-option value="critical">
                  严重
                </a-option><a-option value="high">
                  高
                </a-option><a-option value="medium">
                  中
                </a-option><a-option value="low">
                  低
                </a-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="安全缺陷">
              <a-select v-model="formData.is_security">
                <a-option value="1">
                  是
                </a-option><a-option value="0">
                  否
                </a-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="项目组ID">
              <a-input v-model="formData.project_group_id" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="发布窗口ID">
              <a-input v-model="formData.release_window_id" />
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item label="模块路径">
              <a-input v-model="formData.module_path" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="负责人">
              <a-input v-model="formData.assignee_names" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="发现人">
              <a-input v-model="formData.discoverer_names" />
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item label="描述">
              <a-textarea v-model="formData.description" :auto-size="{ minRows: 2, maxRows: 4 }" />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
    </a-modal>
    <!-- 从Finding创建弹窗 -->
    <a-modal v-model:visible="fromFindingVisible" title="从Finding创建缺陷" @ok="handleFromFinding">
      <a-form :model="{ findingId }" layout="vertical">
        <a-form-item label="Finding ID" required>
          <a-input v-model="findingId" placeholder="请输入已确认的Finding ID" />
        </a-form-item>
      </a-form>
    </a-modal>
    <!-- 缺陷详情弹窗 -->
    <a-modal v-model:visible="detailVisible" title="缺陷详情" :width="920" :footer="false">
      <a-spin :loading="detailLoading" style="width:100%">
        <div class="detail-toolbar">
          <a-tag :color="detailStatus.color" size="small">
            {{ detailStatus.label }}
          </a-tag>
          <a-tag v-if="detailPriority !== '--'" color="orange" size="small">
            优先级：{{ detailPriority }}
          </a-tag>
          <a-tag v-if="detailData.lingee_number" color="green" size="small">
            灵基：{{ detailData.lingee_number }}
          </a-tag>
          <div class="spacer" />
          <a-select
            v-if="detailReports.length"
            v-model="selectedReportId"
            size="small"
            style="width:220px"
            placeholder="选择轮次"
            :options="reportOptions"
          />
          <a-button size="small" type="outline" status="success" :disabled="!currentReport?.report_md" @click="downloadCurrentReport">
            下载 md
          </a-button>
          <a-button v-if="canVerifyDefect(detailData)" size="small" type="primary" @click="verifyDefect(detailData)">
            验证缺陷
          </a-button>
          <a-button v-if="canSubmitLingee && !detailData.lingee_number" size="small" type="outline" status="success" @click="submitDetailLingee">
            提交灵基
          </a-button>
        </div>
        <a-descriptions :column="2" bordered size="small" class="m-b-12px">
          <a-descriptions-item label="缺陷代码">
            {{ detailData.defect_code || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="优先级">
            {{ detailPriority }}
          </a-descriptions-item>
          <a-descriptions-item label="负责人">
            {{ detailData.assignee_names || '未认领' }}
          </a-descriptions-item>
          <a-descriptions-item label="发现人">
            {{ detailData.discoverer_names || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="项目组">
            {{ detailData.project_group_name || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="迭代阶段">
            {{ detailData.iteration_phase || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="模块路径" :span="2">
            {{ detailModulePath }}
          </a-descriptions-item>
          <a-descriptions-item label="来源">
            {{ bugSourceLabel(detailData.defect_source) || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="应用">
            {{ detailData.app_name || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="云平台">
            {{ detailData.cloud_name || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="创建时间">
            {{ detailData.created_at ? formatTime(detailData.created_at) : '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="缺陷标题" :span="2">
            {{ detailData.defect_title || '--' }}
          </a-descriptions-item>
        </a-descriptions>
        <a-tabs v-if="detailReports.length || reportsLoading" v-model:active-key="detailContentTab">
          <a-tab-pane key="report" title="AI 缺陷报告">
            <div class="defect-content-scroll">
              <a-spin :loading="reportsLoading" style="display:block">
                <template v-if="currentReport?.report_md">
                  <a-tag v-if="currentReport.status === 'pending'" color="blue" class="m-b-8px">
                    报告生成中…
                  </a-tag>
                  <a-tag v-else-if="currentReport.status === 'fallback'" color="orange" class="m-b-8px">
                    兜底模板（AI 未就绪）
                  </a-tag>
                  <MdPreview :editor-id="`defect-report-${currentReport.id}`" :model-value="currentReport.report_md" />
                </template>
                <a-spin v-else-if="currentReport?.status === 'pending'" :loading="true" tip="AI 报告生成中…" />
                <a-empty v-else description="报告内容为空" />
              </a-spin>
            </div>
          </a-tab-pane>
          <a-tab-pane key="content" title="缺陷内容">
            <div class="defect-content-scroll">
              <MdPreview v-if="defectContentMd" :editor-id="`defect-content-${detailData.id || 'current'}`" :model-value="defectContentMd" />
              <a-empty v-else description="暂无缺陷内容" />
            </div>
          </a-tab-pane>
        </a-tabs>
        <template v-else>
          <a-alert type="info" class="m-b-8px">
            该缺陷暂无 AI 缺陷报告（手工/历史缺陷未生成报告），以下展示缺陷内容。
          </a-alert>
          <div class="defect-content-scroll">
            <MdPreview v-if="defectContentMd" :editor-id="`defect-content-${detailData.id || 'current'}`" :model-value="defectContentMd" />
            <a-empty v-else description="暂无缺陷内容" />
          </div>
        </template>
      </a-spin>
    </a-modal>
    <!-- 标记不处理弹窗 -->
    <a-modal v-model:visible="nofixVisible" title="标记不处理" :ok-loading="nofixLoading" @ok="submitNofix">
      <a-alert type="warning" class="m-b-12px">
        提交后将创建「不处理申请」并自动发起架构师审批，审批同意后问题将加入白名单。
      </a-alert>
      <a-form :model="nofixForm" layout="vertical">
        <a-form-item label="不处理类型" required>
          <a-select v-model="nofixForm.type" :options="nofixTypeOptions" />
        </a-form-item>
        <a-form-item label="原因说明" required>
          <a-textarea v-model="nofixForm.reason" :auto-size="{ minRows: 3, maxRows: 6 }" placeholder="请详细说明不处理的理由（将作为审批依据）" />
        </a-form-item>
      </a-form>
    </a-modal>
    <!-- 灵基导入模板导出：必填默认值（localStorage 记忆） -->
    <a-modal v-model:visible="lingjiVisible" title="灵基导入模板导出" :ok-loading="lingjiExporting" ok-text="导出" @ok="confirmLingjiExport">
      <a-alert type="info" class="m-b-12px">
        按灵基 23 列两行表头模板导出当前过滤下的缺陷（含最新 AI 缺陷报告）。以下两项为灵基必填列，留空无法导出；填写后本地记忆。
      </a-alert>
      <a-form :model="lingjiDefaults" layout="vertical">
        <a-form-item label="父用户故事（tf_parentus）" required>
          <a-input v-model="lingjiDefaults.tf_parentus" placeholder="灵基父用户故事标识" allow-clear />
        </a-form-item>
        <a-form-item label="源工作区ID（origin_workspace_id）" required>
          <a-input v-model="lingjiDefaults.origin_workspace_id" placeholder="灵基目标工作区ID" allow-clear />
        </a-form-item>
      </a-form>
    </a-modal>
    <LingeeSubmitModal ref="lingeeModalRef" @submitted="onLingeeSubmitted" />
  </div>
</template>

<style scoped>
.detail-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
.spacer { flex: 1; }
.defect-content-scroll { max-height: 420px; overflow: auto; padding-right: 4px; }
</style>
