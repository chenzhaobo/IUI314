<script setup lang="ts">
import type { LingeeSubmitResult } from '@/api/lingeeApis'
import type { AgentRunDefect, AgentRunDefectRelated, DefectReport } from '@/types/api-agent'
import { MdPreview } from 'md-editor-v3'
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ApiLingee } from '@/api/lingeeApis'
import { downloadText, hasPermission } from '@/hooks'
import LingeeSubmitModal from '@/views/lingee/components/LingeeSubmitModal.vue'
import DefectReportHistoryModal from './DefectReportHistoryModal.vue'
import { defectReportFileName } from '../../composables/defectReportFile'
import 'md-editor-v3/lib/style.css'

const props = defineProps<{
  defects: AgentRunDefect[]
  loading: boolean
  related?: AgentRunDefectRelated | null
  focusDefectId?: string
}>()
const emit = defineEmits<{
  reload: []
}>()

const router = useRouter()
const lingeeModalRef = ref<InstanceType<typeof LingeeSubmitModal>>()
const canSubmitLingee = computed(() => hasPermission(ApiLingee.bugSubmit))

function openLingeeSubmit(defect: AgentRunDefect, reportId?: string) {
  lingeeModalRef.value?.open({
    defectId: defect.id,
    reportId: reportId || undefined,
    code: defect.defect_code || undefined,
    title: defect.defect_title || undefined,
    appName: defect.app_name || undefined,
  })
}

function onLingeeSubmitted(_result: LingeeSubmitResult) {
  emit('reload')
}

const PRIORITY_META: Record<string, { label: string, color: string }> = {
  critical: { label: '严重', color: 'magenta' },
  urgent: { label: '紧急', color: 'red' },
  high: { label: '高', color: 'red' },
  medium: { label: '中', color: 'orange' },
  low: { label: '低', color: 'blue' },
}
const REPORT_STATUS_META: Record<string, { label: string, color: string }> = {
  pending: { label: '生成中', color: 'blue' },
  ai: { label: 'AI 草稿', color: 'arcoblue' },
  fallback: { label: '兜底模板', color: 'gray' },
  final: { label: 'AI 定稿', color: 'green' },
  superseded: { label: '已失效', color: 'red' },
}

function priorityMeta(s?: string | null) {
  return PRIORITY_META[s || ''] || { label: s || '--', color: 'gray' }
}
function reportStatusMeta(s?: string) {
  return REPORT_STATUS_META[s || ''] || { label: s || '--', color: 'gray' }
}

const DEFECT_STATUS_META: Record<string, { label: string, color: string }> = {
  open: { label: '待处理', color: 'arcoblue' },
  draft: { label: '草稿', color: 'gray' },
  submitted: { label: '已提交', color: 'arcoblue' },
  processing: { label: '处理中', color: 'blue' },
  fixed: { label: '已修复', color: 'green' },
  verified: { label: '已验证', color: 'green' },
  closed: { label: '已关闭', color: 'gray' },
  rejected: { label: '已驳回', color: 'gray' },
  deferred: { label: '已延期', color: 'orange' },
}
function defectStatusMeta(s?: string | null) {
  return DEFECT_STATUS_META[s || 'open'] || { label: s || '--', color: 'gray' }
}
const emptyDescription = computed(() => {
  const other = props.related?.other_defect_count || 0
  if (other > 0) {
    const path = props.related?.api_path || '该接口'
    return `本派发没有新建缺陷，但 ${path} 在其他派发/静态补审里已有 ${other} 条缺陷，见「缺陷追踪」`
  }
  return '本派发暂无自动创建的缺陷'
})

function openDefect(id: string) {
  void router.push({ name: 'defect', query: { defect_id: id } })
}

function defectCardId(id: string) {
  return `agent-defect-${id.replace(/[^\w-]/g, '-')}`
}

watch([() => props.defects, () => props.focusDefectId], async ([, focusId]) => {
  const id = focusId?.trim()
  if (!id || !props.defects.some(item => item.id === id))
    return
  await nextTick()
  document.getElementById(defectCardId(id))?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}, { immediate: true })

function orderedReports(defect: AgentRunDefect): DefectReport[] {
  return [...(defect.reports || [])].sort((a, b) =>
    Number(Boolean(b.is_final)) - Number(Boolean(a.is_final))
    || Number(Boolean(b.is_current)) - Number(Boolean(a.is_current))
    || (b.version ?? 1) - (a.version ?? 1)
    || String(b.created_at || '').localeCompare(String(a.created_at || '')))
}

const selectedByDefect = ref<Record<string, string>>({})

function defaultReportId(defect: AgentRunDefect) {
  const reports = orderedReports(defect)
  if (defect.linked_report_id && reports.some(r => r.id === defect.linked_report_id))
    return defect.linked_report_id
  return reports.find(r => r.is_final)?.id || reports[0]?.id || ''
}

watch(() => props.defects, (defects) => {
  const next: Record<string, string> = {}
  for (const defect of defects || []) {
    const reports = orderedReports(defect)
    const current = selectedByDefect.value[defect.id]
    next[defect.id] = reports.some(r => r.id === current) ? current : defaultReportId(defect)
  }
  selectedByDefect.value = next
}, { immediate: true, deep: true })

function selectedReportId(defect: AgentRunDefect) {
  return selectedByDefect.value[defect.id] || orderedReports(defect)[0]?.id || ''
}

function onSelectReport(defectId: string, reportId: string | number | undefined) {
  selectedByDefect.value = { ...selectedByDefect.value, [defectId]: String(reportId || '') }
}

function selectedReport(defect: AgentRunDefect): DefectReport | null {
  const reports = orderedReports(defect)
  return reports.find(r => r.id === selectedReportId(defect)) || reports[0] || null
}

function reportOptionLabel(report: DefectReport) {
  const version = `v${report.version ?? 1}`
  if (report.status === 'superseded')
    return `已失效 · ${version}`
  if (report.is_final)
    return `定稿报告 · ${version}`
  if (report.is_current)
    return `当前草稿 · ${version}`
  return `历史快照 · ${version}`
}

function selectedReportMd(defect: AgentRunDefect) {
  return selectedReport(defect)?.report_md || ''
}

function selectedRoundLabel(defect: AgentRunDefect) {
  const report = selectedReport(defect)
  return report?.round_label || report?.round_key || '--'
}

function selectedReportStatus(defect: AgentRunDefect) {
  return selectedReport(defect)?.status || ''
}

function selectedIsFinal(defect: AgentRunDefect) {
  return Boolean(selectedReport(defect)?.is_final)
}

function selectedIsCurrent(defect: AgentRunDefect) {
  return Boolean(selectedReport(defect)?.is_current)
}

function selectedIsSuperseded(defect: AgentRunDefect) {
  return selectedReport(defect)?.status === 'superseded'
}

function selectedHasUpdate(defect: AgentRunDefect) {
  return Boolean(defect.has_update) && selectedReportId(defect) === (defect.linked_report_id || '')
}

function changeKindMeta(defect: AgentRunDefect) {
  switch (defect.change_kind || '') {
    case 'unchanged':
      return { label: '本轮复核无变化', color: 'gray' }
    case 'created':
      return { label: '本任务新建', color: 'green' }
    case 'updated':
      return { label: '本任务已更新', color: 'arcoblue' }
    case 'follow_up':
      return { label: '后续更新缺陷', color: 'arcoblue' }
    default:
      return null
  }
}

function selectLatestFinal(defect: AgentRunDefect) {
  if (defect.latest_final_report_id)
    onSelectReport(defect.id, defect.latest_final_report_id)
}

const historyVisible = ref(false)
const historyDefect = ref<AgentRunDefect | null>(null)

function openHistory(defect: AgentRunDefect) {
  historyDefect.value = defect
  historyVisible.value = true
}

function downloadSelectedReport(defect: AgentRunDefect) {
  const report = selectedReport(defect)
  if (!report?.report_md)
    return
  downloadText(report.report_md, defectReportFileName({
    defect_code: defect.defect_code,
    app_name: defect.app_name,
    defect_title: defect.defect_title,
    round_label: report.round_label,
    round_key: report.round_key,
  }))
}
</script>

<template>
  <div>
    <div class="pane-hint">
      <icon-info-circle />
      <span>本任务关联的缺陷及报告版本：无变化沿用原定稿，有更新时生成新定稿并标记旧版已失效；历史版本可在「报告历史」对比。缺陷本体与同步在「缺陷追踪」管理。</span>
    </div>
    <div class="toolbar">
      <a-button size="small" type="outline" :loading="loading" @click="emit('reload')">
        <template #icon>
          <icon-refresh />
        </template>
        刷新
      </a-button>
    </div>
    <a-spin :loading="loading" style="display: block">
      <a-empty v-if="!defects.length && !loading" :description="emptyDescription" />
      <div
        v-for="defect in defects"
        :id="defectCardId(defect.id)"
        :key="defect.id"
        class="defect-card"
        :class="{ 'defect-card-focus': focusDefectId === defect.id }"
      >
        <div class="defect-head">
          <span class="defect-code">{{ defect.defect_code || defect.id.slice(-8) }}</span>
          <span class="defect-title">{{ defect.defect_title || '--' }}</span>
          <a-tag :color="priorityMeta(defect.priority).color">
            {{ priorityMeta(defect.priority).label }}
          </a-tag>
          <a-tag :color="defectStatusMeta(defect.defect_status || defect.status).color">
            {{ defectStatusMeta(defect.defect_status || defect.status).label }}
          </a-tag>
          <a-tag v-if="changeKindMeta(defect)" :color="changeKindMeta(defect)!.color" size="small">
            {{ changeKindMeta(defect)!.label }}
          </a-tag>
          <a-button size="mini" type="text" status="success" @click="openDefect(defect.id)">
            缺陷追踪
            <template #icon>
              <icon-link />
            </template>
          </a-button>
          <a-tag v-if="defect.lingee_number" color="green" size="small">
            灵基 {{ defect.lingee_number }}
          </a-tag>
          <a-button
            v-else-if="canSubmitLingee"
            size="mini"
            type="outline"
            status="success"
            @click="openLingeeSubmit(defect, selectedReportId(defect))"
          >
            提交灵基
          </a-button>
        </div>
        <template v-if="defect.reports.length">
          <div class="report-head">
            <a-select
              v-if="defect.reports.length > 1"
              :model-value="selectedReportId(defect)"
              size="small"
              style="width: 240px"
              @change="(v: unknown) => onSelectReport(defect.id, v as string | number)"
            >
              <a-option v-for="report in orderedReports(defect)" :key="report.id" :value="report.id">
                {{ reportOptionLabel(report) }}
              </a-option>
            </a-select>
            <a-tag color="purple">
              {{ selectedRoundLabel(defect) }}
            </a-tag>
            <a-tag v-if="selectedIsSuperseded(defect)" color="red">
              已失效
            </a-tag>
            <a-tag v-else-if="selectedIsFinal(defect)" color="green">
              已定稿
            </a-tag>
            <a-tag v-else-if="selectedIsCurrent(defect)" color="arcoblue">
              当前草稿
            </a-tag>
            <a-tag v-else color="gray">
              历史快照
            </a-tag>
            <a-tag :color="reportStatusMeta(selectedReportStatus(defect)).color">
              {{ reportStatusMeta(selectedReportStatus(defect)).label }}
            </a-tag>
            <template v-if="selectedHasUpdate(defect)">
              <a-tag color="orange" size="small">
                有更新 · 当前定稿 v{{ defect.latest_final_version ?? '' }}
              </a-tag>
              <a-link @click="selectLatestFinal(defect)">
                查看最新
              </a-link>
            </template>
            <div class="spacer" />
            <a-button size="mini" type="outline" @click="openHistory(defect)">
              报告历史
            </a-button>
            <a-button
              size="mini"
              type="outline"
              status="success"
              :disabled="!selectedReportMd(defect)"
              @click="downloadSelectedReport(defect)"
            >
              <template #icon>
                <icon-download />
              </template>
              下载 md
            </a-button>
          </div>
          <MdPreview
            v-if="selectedReportMd(defect)"
            :editor-id="`defect-report-${selectedReportId(defect)}`"
            :model-value="selectedReportMd(defect)"
          />
          <a-spin v-else-if="selectedReportStatus(defect) === 'pending'" :loading="true" class="pending-spin" tip="AI 报告生成中…" />
          <a-empty v-else description="暂无报告内容" />
        </template>
        <a-empty v-else description="该缺陷暂无报告" />
      </div>
    </a-spin>
    <LingeeSubmitModal ref="lingeeModalRef" @submitted="onLingeeSubmitted" />
    <DefectReportHistoryModal
      v-model:visible="historyVisible"
      :defect-code="historyDefect?.defect_code"
      :defect-title="historyDefect?.defect_title"
      :reports="historyDefect?.reports || []"
    />
  </div>
</template>

<style scoped>
.pane-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
  color: var(--color-text-3);
  font-size: 12px;
}
.toolbar { display: flex; justify-content: flex-end; margin-bottom: 8px; }
.defect-card { border: 1px solid var(--color-border-2); border-radius: 6px; padding: 12px; margin-bottom: 12px; }
.defect-card-focus { border-color: rgb(var(--green-6)); box-shadow: 0 0 0 2px rgba(var(--green-6), 0.12); }
.defect-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
.defect-code { font-weight: 600; font-family: monospace; }
.defect-title { flex: 1; min-width: 0; font-weight: 500; }
.report-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 6px; }
.spacer { flex: 1; }
.pending-spin { display: block; padding: 24px 0; text-align: center; }
</style>
