<script setup lang="ts">
import type { AgentRunDefect, DefectReport } from '@/types/api-agent'
import { MdPreview } from 'md-editor-v3'
import { useRouter } from 'vue-router'
import { downloadText } from '@/hooks'
import 'md-editor-v3/lib/style.css'

defineProps<{
  defects: AgentRunDefect[]
  loading: boolean
}>()
const emit = defineEmits<{
  reload: []
}>()

const router = useRouter()

const PRIORITY_META: Record<string, { label: string, color: string }> = {
  critical: { label: '严重', color: 'magenta' },
  urgent: { label: '紧急', color: 'red' },
  high: { label: '高', color: 'red' },
  medium: { label: '中', color: 'orange' },
  low: { label: '低', color: 'blue' },
}
const REPORT_STATUS_META: Record<string, { label: string, color: string }> = {
  pending: { label: '生成中', color: 'blue' },
  ai: { label: 'AI 报告', color: 'green' },
  fallback: { label: '兜底模板', color: 'gray' },
}

function priorityMeta(s?: string | null) {
  return PRIORITY_META[s || ''] || { label: s || '--', color: 'gray' }
}
function reportStatusMeta(s?: string) {
  return REPORT_STATUS_META[s || ''] || { label: s || '--', color: 'gray' }
}
function openDefect(id: string) {
  void router.push({ name: 'defect', query: { defect_id: id } })
}
function downloadReport(defect: AgentRunDefect, report: DefectReport) {
  if (!report.report_md)
    return
  const base = defect.defect_code || defect.id
  downloadText(report.report_md, `${base}-缺陷报告-${report.round_label || report.round_key}.md`)
}
</script>

<template>
  <div>
    <a-alert type="info" class="hint-alert">
      这里展示本派发复核确认（true_positive）后自动创建的缺陷，及其每轮 AI 缺陷报告。
      一个缺陷对应一份报告、每轮都有；缺陷本体与同步在「缺陷追踪」管理，此处是按轮次查看入口。
    </a-alert>
    <div class="toolbar">
      <a-button size="small" type="outline" :loading="loading" @click="emit('reload')">
        <template #icon>
          <icon-refresh />
        </template>
        刷新
      </a-button>
    </div>
    <a-spin :loading="loading" style="display: block">
      <a-empty v-if="!defects.length && !loading" description="本派发暂无自动创建的缺陷" />
      <div v-for="defect in defects" :key="defect.id" class="defect-card">
        <div class="defect-head">
          <span class="defect-code">{{ defect.defect_code || defect.id.slice(-8) }}</span>
          <span class="defect-title">{{ defect.defect_title || '--' }}</span>
          <a-tag :color="priorityMeta(defect.priority).color">
            {{ priorityMeta(defect.priority).label }}
          </a-tag>
          <a-tag color="arcoblue">
            {{ defect.status || 'open' }}
          </a-tag>
          <a-button size="mini" type="text" status="success" @click="openDefect(defect.id)">
            缺陷追踪
            <template #icon>
              <icon-link />
            </template>
          </a-button>
        </div>
        <div v-for="report in defect.reports" :key="report.id" class="report-block">
          <div class="report-head">
            <a-tag color="purple">
              {{ report.round_label || report.round_key }}
            </a-tag>
            <a-tag :color="reportStatusMeta(report.status).color">
              {{ reportStatusMeta(report.status).label }}
            </a-tag>
            <a-button
              size="mini"
              type="outline"
              status="success"
              :disabled="!report.report_md"
              @click="downloadReport(defect, report)"
            >
              <template #icon>
                <icon-download />
              </template>
              下载
            </a-button>
          </div>
          <MdPreview
            v-if="report.report_md"
            :editor-id="`defect-report-${report.id}`"
            :model-value="report.report_md"
          />
          <a-spin v-else-if="report.status === 'pending'" :loading="true" class="pending-spin" tip="AI 报告生成中…" />
          <a-empty v-else description="暂无报告内容" />
        </div>
        <a-empty v-if="!defect.reports.length" description="该缺陷暂无轮次报告" />
      </div>
    </a-spin>
  </div>
</template>

<style scoped>
.hint-alert { margin-bottom: 12px; }
.toolbar { display: flex; justify-content: flex-end; margin-bottom: 8px; }
.defect-card { border: 1px solid var(--color-border-2); border-radius: 6px; padding: 12px; margin-bottom: 12px; }
.defect-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
.defect-code { font-weight: 600; font-family: monospace; }
.defect-title { flex: 1; min-width: 0; font-weight: 500; }
.report-block { border-top: 1px dashed var(--color-border-2); padding-top: 8px; margin-top: 8px; }
.report-head { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.pending-spin { display: block; padding: 24px 0; text-align: center; }
</style>
