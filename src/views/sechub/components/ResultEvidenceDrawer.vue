<script setup lang="ts">
import type { AgentRunDefect } from '@/types/api-agent'
import { Message } from '@arco-design/web-vue'
import { MdPreview } from 'md-editor-v3'
import { computed, ref, watch } from 'vue'
import { ApiLingee } from '@/api/lingeeApis'
import { ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
import { formatTime, hasPermission } from '@/hooks'
import { getAction, postAction } from '@/hooks/util/useRequest'
import LingeeSubmitModal from '@/views/lingee/components/LingeeSubmitModal.vue'
import { resultVerdictMeta } from './apiAgentShared'
import 'md-editor-v3/lib/style.css'

interface ResultEvidence {
  result_id: string
  run_id: string
  case_code?: string | null
  case_title?: string | null
  api_path?: string | null
  http_method?: string | null
  test_type?: string | null
  test_role?: string | null
  exec_mode?: string | null
  assertion?: string | null
  sec_env_id?: string | null
  verdict?: string | null
  detail?: string | null
  actual_hint?: string | null
  http_status?: number | null
  elapsed_ms?: number | null
  response_body_preview?: string | null
  error_message?: string | null
  evidence?: unknown
  tested_at?: string | null
  review_verdict?: string | null
  review_comment?: string | null
  review_evidence?: unknown
  review_round?: number | null
}

/** 盲扫脚本自报的单个 payload 观测（evidence.script_evidence.groups 的一项） */
interface PayloadRow {
  /** 稳定行键：老脚本结果没有 payload_hash，用 group|payload|序号兜底，避免行键重复导致一点全展开 */
  _key: string
  group?: string
  payload?: string
  payload_hash?: string
  verdict?: string
  reason?: string
  waived?: boolean
  manual_conclusion?: string | null
  http_status?: number | null
  elapsed_ms?: number | null
  timeout?: boolean
  classify?: string
  errorCode?: string
  message?: string
  rows?: number | null
  response_excerpt?: string
  raw_excerpt?: string
}

const props = defineProps<{
  visible: boolean
  runId?: string | null
  resultId?: string | null
  /** 该用例绑定的执行脚本（Agent 用例页签传入；不传则不渲染脚本区块） */
  scriptPath?: string | null
  /** 用例编码：用于从 defects 里筛出关联缺陷 */
  caseCode?: string | null
  /** 本派发的缺陷列表（Agent 详情里由 ApiSecDefect.byRun 传入） */
  defects?: AgentRunDefect[] | null
}>()
const emit = defineEmits<{ 'update:visible': [boolean] }>()

const WAIVED_REASON = '人工已确认无风险，跳过（撤销结论后重新评估）'

const loading = ref(false)
const error = ref('')
const data = ref<ResultEvidence | null>(null)
const payloadRows = ref<PayloadRow[]>([])
const showAll = ref(true)
const showRaw = ref(false)
const marking = ref('')
const batchMarking = ref(false)
const selectedKeys = ref<string[]>([])

const evidenceText = computed(() => pretty(data.value?.evidence))

// ── 执行脚本（按用例绑定的 script_path 懒加载）──────────────
const scriptVisible = ref(false)
const scriptLoading = ref(false)
const scriptContent = ref('')
const scriptError = ref('')
const scriptName = computed(() => (props.scriptPath || '').split('/').pop() || '')

async function toggleScript() {
  scriptVisible.value = !scriptVisible.value
  if (!scriptVisible.value || scriptContent.value || !scriptName.value)
    return
  scriptLoading.value = true
  scriptError.value = ''
  try {
    const data = await getAction<{ content?: string }>(resolveStaticScanApi(ApiSecScan.scriptContent, { name: scriptName.value }))
    scriptContent.value = data?.content || ''
  }
  catch (e) {
    scriptError.value = e instanceof Error ? e.message : '读取脚本失败'
  }
  finally {
    scriptLoading.value = false
  }
}

// ── 关联缺陷（按 raw_json.case_code 匹配本用例）────────────
const caseDefects = computed<AgentRunDefect[]>(() => {
  const code = (props.caseCode || '').trim()
  if (!code)
    return []
  return (props.defects || []).filter((d) => {
    const raw = d.raw_json
    const rawCode = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).case_code : undefined
    return typeof rawCode === 'string' && rawCode.trim() === code
  })
})
const defectReportVisible = ref(false)
const defectReportTitle = ref('')
const defectReportMd = ref('')
const defectReportDefect = ref<AgentRunDefect | null>(null)
const defectReportId = ref('')
const lingeeModalRef = ref<InstanceType<typeof LingeeSubmitModal>>()
const canSubmitLingee = computed(() => hasPermission(ApiLingee.bugSubmit))

function openDefectReport(defect: AgentRunDefect) {
  const latest = [...(defect.reports || [])].sort((a, b) =>
    Number(Boolean(b.is_final)) - Number(Boolean(a.is_final))
    || String(b.created_at || '').localeCompare(String(a.created_at || '')))[0]
  defectReportTitle.value = defect.defect_code || defect.id
  defectReportMd.value = latest?.report_md || ''
  defectReportDefect.value = defect
  defectReportId.value = latest?.id || ''
  defectReportVisible.value = true
}

function openLingeeSubmitFromReport() {
  const defect = defectReportDefect.value
  if (!defect)
    return
  lingeeModalRef.value?.open({
    defectId: defect.id,
    reportId: defectReportId.value || undefined,
    code: defect.defect_code || undefined,
    title: defect.defect_title || undefined,
    appName: defect.app_name || undefined,
  })
}

watch(() => props.resultId, () => {
  scriptVisible.value = false
  scriptContent.value = ''
  scriptError.value = ''
  defectReportVisible.value = false
})
const reviewText = computed(() => pretty(data.value?.review_evidence))
const hasEvidence = computed(() => !!evidenceText.value && evidenceText.value !== 'null' && evidenceText.value !== '{}')

/** 盲扫脚本的 payload 观测表；没有则回落到原始 JSON */
const scriptEvidence = computed(() => {
  const ev = data.value?.evidence as Record<string, unknown> | undefined
  return (ev?.script_evidence as Record<string, unknown> | undefined) ?? null
})
const targetParam = computed(() => String(scriptEvidence.value?.target_param ?? ''))
const baselineBody = computed(() => scriptEvidence.value?.baseline_body ?? null)
const hasPayloadTable = computed(() => payloadRows.value.length > 0)
const visibleRows = computed(() => {
  const rows = showAll.value ? [...payloadRows.value] : payloadRows.value.filter(row => row.verdict !== 'PASS')
  // 需关注的排前面，人工已确认的沉底；同档保持脚本原始顺序
  const rank = (row: PayloadRow) => (row.waived ? 2 : row.verdict === 'PASS' ? 1 : 0)
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => rank(a.row) - rank(b.row) || a.index - b.index)
    .map(item => item.row)
})
const waivedCount = computed(() => payloadRows.value.filter(row => row.waived).length)
const nonPassCount = computed(() => payloadRows.value.filter(row => row.verdict !== 'PASS').length)
/** 可标记的行：有指纹且尚未确认 */
const markableRows = computed(() => payloadRows.value.filter(row => row.payload_hash && !row.waived))
const selectedMarkable = computed(() => markableRows.value.filter(row => selectedKeys.value.includes(row._key)))

const rowSelection = computed(() => ({
  type: 'checkbox' as const,
  showCheckedAll: true,
  onlyCurrent: false,
  selectedRowKeys: selectedKeys.value,
}))

function pretty(v: unknown): string {
  if (v == null)
    return ''
  try {
    return JSON.stringify(v, null, 2)
  }
  catch {
    return String(v)
  }
}

function verdictColor(verdict?: string | null): string {
  if (verdict === 'PASS')
    return 'green'
  if (verdict === 'FAIL')
    return 'red'
  if (verdict === 'REVIEW')
    return 'orange'
  if (verdict === 'BLOCKED')
    return 'gray'
  return 'arcoblue'
}

async function load() {
  const runId = props.runId?.trim()
  const resultId = props.resultId?.trim()
  if (!runId || !resultId)
    return
  loading.value = true
  error.value = ''
  data.value = null
  payloadRows.value = []
  selectedKeys.value = []
  try {
    data.value = await getAction<ResultEvidence>(resolveStaticScanApi(ApiSecScan.runResultDetail, { id: runId, result_id: resultId }))
    const groups = (data.value?.evidence as Record<string, unknown> | undefined)?.script_evidence as Record<string, unknown> | undefined
    const rows = groups?.groups
    payloadRows.value = Array.isArray(rows)
      ? (rows as PayloadRow[]).map((row, index) => ({
          ...row,
          _key: row.payload_hash || `${row.group ?? ''}|${row.payload ?? ''}|${index}`,
        }))
      : []
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : '读取执行证据失败'
  }
  finally {
    loading.value = false
  }
}

watch(() => props.visible, (v) => {
  if (v) {
    showAll.value = true
    showRaw.value = false
    void load()
  }
})

function markLocal(row: PayloadRow) {
  const target = payloadRows.value.find(item => item._key === row._key)
  if (target) {
    target.waived = true
    target.verdict = 'PASS'
    target.reason = WAIVED_REASON
  }
  selectedKeys.value = selectedKeys.value.filter(key => key !== row._key)
}

/** 提交人工结论：confirmed_safe 的 payload 后续自动化复跑直接跳过，不再要人确认 */
async function submitWaivers(rows: PayloadRow[]) {
  const secEnvId = data.value?.sec_env_id
  const apiPath = data.value?.api_path
  if (!secEnvId || !apiPath || !targetParam.value) {
    Message.warning('缺少环境/API/参数，无法标记')
    return false
  }
  const items = rows.filter(row => row.payload_hash).map(row => ({
    payload_hash: row.payload_hash,
    payload_preview: row.payload ?? null,
    payload_group: row.group ?? null,
    conclusion: 'confirmed_safe',
    reason: row.reason ?? null,
  }))
  if (!items.length) {
    Message.warning('选中的行缺少 payload 指纹（老脚本结果），重新执行一次盲扫后再标记')
    return false
  }
  await postAction(ApiSecScan.blindScanWaivers, {
    sec_env_id: secEnvId,
    api_path: apiPath,
    target_param: targetParam.value,
    items,
  })
  rows.forEach(markLocal)
  return true
}

async function markSafe(row: PayloadRow) {
  if (!row.payload_hash) {
    Message.warning('该行缺少 payload 指纹（老脚本结果），重新执行一次盲扫后再标记')
    return
  }
  marking.value = row._key
  try {
    if (await submitWaivers([row]))
      Message.success('已标记为无风险，后续复跑将跳过该 payload')
  }
  catch (e) {
    Message.error(e instanceof Error ? e.message : '标记失败')
  }
  finally {
    marking.value = ''
  }
}

async function markSelectedSafe() {
  if (!selectedMarkable.value.length)
    return
  batchMarking.value = true
  try {
    const count = selectedMarkable.value.length
    if (await submitWaivers(selectedMarkable.value))
      Message.success(`已批量标记 ${count} 条为无风险，后续复跑将跳过`)
  }
  catch (e) {
    Message.error(e instanceof Error ? e.message : '批量标记失败')
  }
  finally {
    batchMarking.value = false
  }
}

function onSelectionChange(keys: (string | number)[]) {
  selectedKeys.value = keys.map(String)
}

function close() {
  emit('update:visible', false)
}
</script>

<template>
  <a-drawer :visible="visible" :width="1080" title="执行结果证据" unmount-on-close @cancel="close">
    <template #footer>
      <a-button @click="close">
        关闭
      </a-button>
    </template>
    <a-spin :loading="loading" style="display: block">
      <a-alert v-if="error" type="error">
        {{ error }}
      </a-alert>
      <template v-else-if="data">
        <a-descriptions :column="3" bordered size="small">
          <a-descriptions-item label="用例" :span="2">
            {{ data.case_code || data.result_id }}<span v-if="data.case_title"> · {{ data.case_title }}</span>
          </a-descriptions-item>
          <a-descriptions-item label="判定">
            <a-tag :color="resultVerdictMeta(data.verdict ?? undefined).color">
              {{ resultVerdictMeta(data.verdict ?? undefined).label }}
            </a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="接口" :span="2">
            {{ data.http_method || '' }} {{ data.api_path || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="类型">
            {{ data.test_type || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="角色">
            {{ data.test_role || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="执行方式">
            {{ data.exec_mode || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="HTTP">
            {{ data.http_status ?? '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="耗时(ms)">
            {{ data.elapsed_ms ?? '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="执行时间">
            {{ formatTime(data.tested_at) }}
          </a-descriptions-item>
          <a-descriptions-item label="断言" :span="3">
            {{ data.assertion || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="实际/提示" :span="3">
            {{ data.actual_hint || data.detail || '--' }}
          </a-descriptions-item>
        </a-descriptions>

        <a-alert v-if="data.error_message" type="error" class="block">
          {{ data.error_message }}
        </a-alert>

        <template v-if="scriptPath && scriptName">
          <a-divider orientation="left">
            执行脚本
          </a-divider>
          <div class="toolbar">
            <a-link @click="toggleScript">
              {{ scriptVisible ? '收起脚本源码' : '查看脚本源码' }}
            </a-link>
            <span class="muted">{{ scriptName }}</span>
          </div>
          <a-spin :loading="scriptLoading" style="display: block">
            <a-alert v-if="scriptError" type="error" class="block">
              {{ scriptError }}
            </a-alert>
            <pre v-else-if="scriptVisible && scriptContent" class="script-block">{{ scriptContent }}</pre>
          </a-spin>
        </template>

        <template v-if="caseDefects.length">
          <a-divider orientation="left">
            关联缺陷（{{ caseDefects.length }}）
          </a-divider>
          <a-table :data="caseDefects" :pagination="false" row-key="id" size="small" class="block">
            <template #columns>
              <a-table-column title="缺陷编号" :width="170">
                <template #cell="{ record }">
                  {{ record.defect_code || record.id }}
                </template>
              </a-table-column>
              <a-table-column title="标题" data-index="defect_title" ellipsis tooltip />
              <a-table-column title="状态" :width="90">
                <template #cell="{ record }">
                  {{ record.status || '--' }}
                </template>
              </a-table-column>
              <a-table-column title="报告" :width="100">
                <template #cell="{ record }">
                  <a-link @click="openDefectReport(record)">
                    查看报告
                  </a-link>
                </template>
              </a-table-column>
            </template>
          </a-table>
        </template>

        <!-- 盲扫：payload 逐条观测表 -->
        <template v-if="hasPayloadTable">
          <a-divider orientation="left">
            payload 逐条判定（共 {{ payloadRows.length }} 条，需关注 {{ nonPassCount }} 条）
          </a-divider>
          <div class="toolbar">
            <a-tag color="arcoblue">
              参数 {{ targetParam || '--' }}
            </a-tag>
            <a-tag :color="nonPassCount ? 'orange' : 'green'">
              需关注 {{ nonPassCount }}
            </a-tag>
            <a-tag v-if="waivedCount" color="gray">
              已确认 {{ waivedCount }}
            </a-tag>
            <a-radio-group v-model="showAll" type="button" size="small">
              <a-radio :value="true">
                全部
              </a-radio>
              <a-radio :value="false">
                只看需关注
              </a-radio>
            </a-radio-group>
            <a-link @click="showRaw = !showRaw">
              {{ showRaw ? '收起原始 JSON' : '查看原始 JSON' }}
            </a-link>
            <a-popconfirm
              v-if="selectedMarkable.length"
              :content="`确认选中的 ${selectedMarkable.length} 条 payload 无风险？后续自动化复跑将直接跳过，不再需要人工确认。`"
              @ok="markSelectedSafe"
            >
              <a-button type="primary" size="small" :loading="batchMarking">
                批量标记无风险（{{ selectedMarkable.length }}）
              </a-button>
            </a-popconfirm>
            <a-popconfirm
              v-else-if="markableRows.length"
              content="确认全部 payload 无风险？后续自动化复跑将直接跳过。"
              @ok="markSelectedSafe"
            >
              <a-button size="small" :loading="batchMarking" @click="selectedKeys = markableRows.map(row => row._key)">
                全选可标记（{{ markableRows.length }}）
              </a-button>
            </a-popconfirm>
          </div>
          <a-alert v-if="!showAll" type="warning" class="block">
            当前只显示需关注的 {{ visibleRows.length }} 条，另有 {{ payloadRows.length - visibleRows.length }} 条 PASS 已隐藏。
          </a-alert>
          <a-alert v-if="baselineBody" type="info" class="block">
            基线请求体：<code>{{ JSON.stringify(baselineBody) }}</code>
          </a-alert>
          <a-table
            :data="visibleRows"
            :pagination="{ pageSize: 12 }"
            :expandable="{ width: 36 }"
            :row-selection="rowSelection"
            row-key="_key"
            size="small"
            class="block"
            @selection-change="onSelectionChange"
          >
            <template #columns>
              <a-table-column title="分组" data-index="group" :width="110" />
              <a-table-column title="payload" :width="200" ellipsis tooltip>
                <template #cell="{ record }">
                  <code>{{ record.payload }}</code>
                </template>
              </a-table-column>
              <a-table-column title="判定" :width="90">
                <template #cell="{ record }">
                  <a-tag :color="verdictColor(record.verdict)" size="small">
                    {{ record.verdict || '--' }}
                  </a-tag>
                </template>
              </a-table-column>
              <a-table-column title="HTTP" :width="70">
                <template #cell="{ record }">
                  {{ record.http_status ?? (record.timeout ? '超时' : '--') }}
                </template>
              </a-table-column>
              <a-table-column title="耗时" :width="80">
                <template #cell="{ record }">
                  {{ record.elapsed_ms != null ? `${record.elapsed_ms}ms` : '--' }}
                </template>
              </a-table-column>
              <a-table-column title="行数" :width="70">
                <template #cell="{ record }">
                  {{ record.rows ?? '--' }}
                </template>
              </a-table-column>
              <a-table-column title="原因" ellipsis tooltip>
                <template #cell="{ record }">
                  {{ record.reason || '--' }}
                </template>
              </a-table-column>
              <a-table-column title="操作" :width="110" fixed="right">
                <template #cell="{ record }">
                  <a-tag v-if="record.waived" color="gray" size="small">
                    已确认
                  </a-tag>
                  <a-popconfirm
                    v-else
                    content="确认该 payload 无风险？后续自动化复跑将直接跳过，不再需要人工确认。"
                    @ok="markSafe(record)"
                  >
                    <a-link :loading="marking === record._key">
                      标记无风险
                    </a-link>
                  </a-popconfirm>
                </template>
              </a-table-column>
            </template>
            <template #expand-row="{ record }">
              <div class="detail">
                <div v-if="record.errorCode || record.message">
                  <b>错误码/消息：</b>{{ record.errorCode || '--' }} · {{ record.message || '--' }}
                </div>
                <div v-if="record.response_excerpt">
                  <b>响应摘要：</b>
                  <pre class="code">{{ record.response_excerpt }}</pre>
                </div>
                <div v-if="record.raw_excerpt">
                  <b>原始响应：</b>
                  <pre class="code">{{ record.raw_excerpt }}</pre>
                </div>
              </div>
            </template>
            <template #empty>
              <a-empty :description="showAll ? '该结果无 payload 观测' : '没有需要关注的 payload'" />
            </template>
          </a-table>
        </template>

        <template v-else>
          <a-divider orientation="left">
            响应内容
          </a-divider>
          <pre class="code">{{ data.response_body_preview || '（无响应预览）' }}</pre>
        </template>

        <a-divider v-if="hasPayloadTable && showRaw" orientation="left">
          原始证据 JSON
        </a-divider>
        <a-divider v-else-if="!hasPayloadTable" orientation="left">
          执行证据
        </a-divider>
        <template v-if="!hasPayloadTable || showRaw">
          <a-alert v-if="!hasPayloadTable" type="info" class="block">
            脚本用例的证据来自脚本 stdout/stderr 与脚本自报 evidence；编排用例为结构化请求/响应。下方为原始证据 JSON。
          </a-alert>
          <pre v-if="hasEvidence" class="code">{{ evidenceText }}</pre>
          <a-empty v-else description="该结果无额外证据 JSON（可查看上方响应内容）" />
        </template>

        <template v-if="data.review_verdict">
          <a-divider orientation="left">
            复核
          </a-divider>
          <a-descriptions :column="2" bordered size="small">
            <a-descriptions-item label="复核结论">
              <a-tag :color="resultVerdictMeta(data.review_verdict ?? undefined).color">
                {{ resultVerdictMeta(data.review_verdict ?? undefined).label }}
              </a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="复核轮次">
              R{{ data.review_round ?? 0 }}
            </a-descriptions-item>
            <a-descriptions-item label="复核意见" :span="2">
              {{ data.review_comment || '--' }}
            </a-descriptions-item>
          </a-descriptions>
          <pre v-if="reviewText && reviewText !== '{}'" class="code">{{ reviewText }}</pre>
        </template>
      </template>
      <a-empty v-else-if="!loading" description="没有执行证据" />
    </a-spin>

    <a-modal v-model:visible="defectReportVisible" :width="900" :footer="false" :title="`缺陷报告 · ${defectReportTitle}`" unmount-on-close>
      <div v-if="defectReportDefect" class="defect-report-actions">
        <a-tag v-if="defectReportDefect.lingee_number" color="green" size="small">
          灵基 {{ defectReportDefect.lingee_number }}
        </a-tag>
        <a-button v-else-if="canSubmitLingee" size="small" type="primary" @click="openLingeeSubmitFromReport">
          提交灵基
        </a-button>
      </div>
      <div v-if="defectReportMd" class="defect-report">
        <MdPreview :editor-id="`evidence-defect-${defectReportTitle}`" :model-value="defectReportMd" />
      </div>
      <a-empty v-else description="该缺陷暂无报告" />
    </a-modal>
    <LingeeSubmitModal ref="lingeeModalRef" />
  </a-drawer>
</template>

<style scoped>
.block { margin-top: 8px; }
.toolbar {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  overflow-x: auto;
  white-space: nowrap;
}
.detail { padding: 4px 0 8px; font-size: 12px; }
.code {
  max-height: 320px;
  overflow: auto;
  margin: 0 0 8px;
  padding: 12px;
  background: var(--color-fill-2);
  border-radius: 4px;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}
.script-block {
  max-height: 420px;
  overflow: auto;
  margin: 0;
  padding: 10px;
  border-radius: 4px;
  background: var(--color-fill-2);
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
}
.defect-report-actions {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 8px;
}
.defect-report {
  max-height: 70vh;
  overflow-y: auto;
  overflow-x: hidden;
}
.muted { color: var(--color-text-3); font-size: 12px; }
</style>
