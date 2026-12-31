<script setup lang="ts">
/**
 * 缺陷草稿详情「AI 缺陷报告」Tab：按轮次展示 AI 生成的缺陷报告。
 */
import type { DefectReport } from '@/types/api-agent'
import { MdPreview } from 'md-editor-v3'
import { computed, ref, watch } from 'vue'

import 'md-editor-v3/lib/style.css'

const props = defineProps<{
  reports: DefectReport[]
  loading?: boolean
}>()

function versionOf(report: DefectReport) {
  return report.version ?? 1
}

const orderedReports = computed(() => [...props.reports].sort((a, b) =>
  Number(Boolean(b.is_current)) - Number(Boolean(a.is_current))
  || Number(Boolean(b.is_final)) - Number(Boolean(a.is_final))
  || versionOf(b) - versionOf(a)
  || String(b.created_at || '').localeCompare(String(a.created_at || ''))))

function reportState(report: DefectReport) {
  if (report.status === 'superseded')
    return '已失效'
  if (report.is_final)
    return '已定稿'
  if (report.is_current)
    return '当前草稿'
  return '历史快照'
}

const reportOptions = computed(() => orderedReports.value.map(report => {
  const version = `v${versionOf(report)}`
  return {
    label: `${reportState(report)} · ${version} · ${report.round_label || report.round_key}`,
    value: report.id,
  }
}))

const selectedReportId = ref('')

watch(orderedReports, (list) => {
  if (!list.length) {
    selectedReportId.value = ''
    return
  }
  if (!list.some(item => item.id === selectedReportId.value))
    selectedReportId.value = list[0].id
}, { immediate: true })

const currentReport = computed(() =>
  orderedReports.value.find(item => item.id === selectedReportId.value) || orderedReports.value[0] || null)
</script>

<template>
  <div class="report-tab">
    <a-spin :loading="Boolean(loading)" style="display: block">
      <template v-if="currentReport">
        <div class="report-toolbar">
          <a-select
            v-if="orderedReports.length > 1"
            v-model="selectedReportId"
            size="small"
            style="width: 260px"
            :options="reportOptions"
          />
          <a-tag v-if="currentReport.status === 'superseded'" color="red" size="small">
            已失效
          </a-tag>
          <a-tag v-else-if="currentReport.is_final" color="green" size="small">
            已定稿
          </a-tag>
          <a-tag v-else-if="currentReport.is_current" color="arcoblue" size="small">
            当前草稿
          </a-tag>
          <a-tag v-else color="gray" size="small">
            历史快照
          </a-tag>
          <a-tag v-if="currentReport.status === 'pending'" color="blue" size="small">
            报告生成中…
          </a-tag>
          <a-tag v-else-if="currentReport.status === 'fallback'" color="orange" size="small">
            兜底模板（AI 未就绪）
          </a-tag>
        </div>
        <div class="report-scroll">
          <template v-if="currentReport.report_md">
            <MdPreview :editor-id="`release-defect-report-${currentReport.id}`" :model-value="currentReport.report_md" />
          </template>
          <a-spin v-else-if="currentReport.status === 'pending'" :loading="true" tip="AI 报告生成中…" />
          <a-empty v-else description="报告内容为空" />
        </div>
      </template>
      <a-empty v-else description="该缺陷暂无 AI 缺陷报告（手工/历史缺陷未生成报告）" />
    </a-spin>
  </div>
</template>

<style scoped>
.report-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.report-scroll {
  max-height: 680px;
  overflow: auto;
  padding-right: 4px;
}
</style>
