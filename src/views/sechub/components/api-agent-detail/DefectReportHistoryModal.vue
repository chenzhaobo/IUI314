<script setup lang="ts">
/**
 * 缺陷报告历史：按版本列出定稿/草稿快照，支持查看原文与「与上一版对比」。
 * 对比仅在此处渲染修订痕迹（新增下划线、删除删除线），不改写报告正文。
 */
import type { DefectReport } from '@/types/api-agent'
import { MdPreview } from 'md-editor-v3'
import { computed, ref, watch } from 'vue'
import { diffReportLines } from '../../composables/reportDiff'
import 'md-editor-v3/lib/style.css'

const props = defineProps<{
  defectCode?: string | null
  defectTitle?: string | null
  reports: DefectReport[]
}>()
const visible = defineModel<boolean>('visible', { default: false })

function versionOf(report: DefectReport) {
  return report.version ?? 1
}

const orderedReports = computed(() => [...props.reports].sort((a, b) =>
  versionOf(b) - versionOf(a)
  || String(b.created_at || '').localeCompare(String(a.created_at || ''))))

const selectedId = ref('')
watch([visible, orderedReports], ([open, list]) => {
  if (!open)
    return
  if (!list.some(item => item.id === selectedId.value))
    selectedId.value = list[0]?.id || ''
}, { immediate: true })

const selected = computed(() =>
  orderedReports.value.find(item => item.id === selectedId.value) || orderedReports.value[0] || null)

const previous = computed(() => {
  const list = orderedReports.value
  const index = list.findIndex(item => item.id === selected.value?.id)
  return index >= 0 ? (list[index + 1] || null) : null
})

const compare = ref(false)
watch(selected, () => {
  if (!previous.value)
    compare.value = false
})

const diffLines = computed(() => {
  if (!compare.value || !selected.value)
    return []
  return diffReportLines(previous.value?.report_md, selected.value.report_md)
})

function versionLabel(report: DefectReport) {
  const version = `v${versionOf(report)}`
  if (report.status === 'superseded')
    return `${version} · 已失效`
  if (report.is_final)
    return `${version} · 定稿`
  if (report.is_current)
    return `${version} · 当前草稿`
  return `${version} · 历史快照`
}

function statusText(report: DefectReport) {
  if (report.status === 'superseded')
    return '已失效'
  if (report.is_final)
    return '已定稿'
  if (report.status === 'pending')
    return '生成中'
  if (report.status === 'fallback')
    return '兜底草稿'
  if (report.is_current)
    return '当前草稿'
  return '历史快照'
}
</script>

<template>
  <a-modal
    v-model:visible="visible"
    :width="960"
    :footer="false"
    :title="`报告历史 · ${defectCode || ''} ${defectTitle || ''}`"
    unmount-on-close
  >
    <template v-if="orderedReports.length">
      <div class="history-toolbar">
        <a-select v-model="selectedId" size="small" style="width: 300px">
          <a-option v-for="report in orderedReports" :key="report.id" :value="report.id">
            {{ versionLabel(report) }}
          </a-option>
        </a-select>
        <a-tag v-if="selected?.status === 'superseded'" color="red" size="small">
          已失效
        </a-tag>
        <a-tag v-else-if="selected?.is_final" color="green" size="small">
          已定稿
        </a-tag>
        <a-tag v-else-if="selected?.is_current" color="arcoblue" size="small">
          {{ statusText(selected) }}
        </a-tag>
        <a-tag v-else color="gray" size="small">
          历史快照
        </a-tag>
        <a-switch v-model="compare" size="small" :disabled="!previous">
          <template #checked>
            与上一版对比
          </template>
          <template #unchecked>
            与上一版对比
          </template>
        </a-switch>
        <span v-if="previous" class="history-hint">
          对比基准：v{{ versionOf(previous) }}
        </span>
      </div>
      <div class="history-body">
        <template v-if="compare && selected">
          <div v-if="previous" class="diff-scroll">
            <div
              v-for="(line, index) in diffLines"
              :key="`${index}-${line.kind}`"
              class="diff-line"
              :class="line.kind"
            >
              <span class="diff-mark">{{ line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' ' }}</span>
              <span class="diff-text">{{ line.text || ' ' }}</span>
            </div>
          </div>
          <a-empty v-else description="没有上一版快照可对比" />
        </template>
        <MdPreview
          v-else-if="selected?.report_md"
          :editor-id="`defect-history-${selected.id}`"
          :model-value="selected.report_md"
        />
        <a-empty v-else description="暂无报告内容" />
      </div>
    </template>
    <a-empty v-else description="该缺陷暂无报告历史" />
  </a-modal>
</template>

<style scoped>
.history-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.history-hint {
  color: var(--color-text-3);
  font-size: 12px;
}
.history-body {
  max-height: 68vh;
  overflow: auto;
  padding-right: 4px;
}
.diff-scroll {
  border: 1px solid var(--color-border-2);
  border-radius: 4px;
  padding: 8px 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.diff-line {
  display: flex;
  gap: 6px;
}
.diff-mark {
  flex: 0 0 12px;
  color: var(--color-text-3);
  user-select: none;
}
.diff-line.add .diff-text {
  text-decoration: underline;
  background: rgba(var(--green-6), 0.12);
  color: rgb(var(--green-6));
}
.diff-line.del .diff-text {
  text-decoration: line-through;
  background: rgba(var(--red-6), 0.10);
  color: rgb(var(--red-6));
}
</style>
