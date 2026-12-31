<script setup lang="ts">
import type { AgentChecklistDefectView, DefectReport } from '@/types/api-agent'
import { MdPreview } from 'md-editor-v3'
import { computed, ref, watch } from 'vue'
import { ApiLingee } from '@/api/lingeeApis'
import { ApiSecDefect } from '@/api/sechubApis'
import { downloadText, getAction, hasPermission } from '@/hooks'
import LingeeSubmitModal from '@/views/lingee/components/LingeeSubmitModal.vue'
import { defectReportFileName } from '../../composables/defectReportFile'
import 'md-editor-v3/lib/style.css'

const props = defineProps<{
  defect: AgentChecklistDefectView | null
}>()

const emit = defineEmits<{ submitted: [] }>()
const visible = defineModel<boolean>('visible', { default: false })
const lingeeModalRef = ref<InstanceType<typeof LingeeSubmitModal>>()
const canSubmitLingee = computed(() => hasPermission(ApiLingee.bugSubmit))

const loading = ref(false)
const reports = ref<DefectReport[]>([])
const selectedReportId = ref('')

const orderedReports = computed(() => [...reports.value].sort((a, b) =>
  Number(Boolean(b.is_final)) - Number(Boolean(a.is_final))
  || Number(Boolean(b.is_current)) - Number(Boolean(a.is_current))
  || (b.version ?? 1) - (a.version ?? 1)
  || String(b.created_at || '').localeCompare(String(a.created_at || ''))))
const currentReport = computed(() =>
  orderedReports.value.find(r => r.id === selectedReportId.value) || orderedReports.value[0] || null)
const reportOptions = computed(() => orderedReports.value.map((r) => {
  const version = `v${r.version ?? 1}`
  const state = r.status === 'superseded' ? '已失效' : r.is_final ? '定稿报告' : r.is_current ? '当前草稿' : '历史快照'
  return { label: `${state} · ${version}`, value: r.id }
}))

function openLingeeSubmit() {
  if (!props.defect)
    return
  lingeeModalRef.value?.open({
    defectId: props.defect.id,
    reportId: currentReport.value?.id,
    code: props.defect.defect_code || undefined,
    title: props.defect.defect_title || undefined,
    appName: props.defect.app_name || undefined,
  })
}

async function load() {
  if (!props.defect) {
    reports.value = []
    return
  }
  loading.value = true
  reports.value = []
  selectedReportId.value = ''
  try {
    const data = await getAction<{ reports?: DefectReport[] }>(ApiSecDefect.reports, { defect_id: props.defect.id })
    reports.value = data?.reports ?? []
    selectedReportId.value = orderedReports.value.find(r => r.is_final)?.id
      || orderedReports.value[0]?.id
      || ''
  }
  finally {
    loading.value = false
  }
}

watch([visible, () => props.defect], ([open]) => {
  if (open)
    void load()
}, { immediate: true })

function download() {
  const report = currentReport.value
  if (!report?.report_md || !props.defect)
    return
  downloadText(report.report_md, defectReportFileName({
    defect_code: props.defect.defect_code,
    app_name: props.defect.app_name,
    defect_title: props.defect.defect_title,
    round_label: report.round_label,
    round_key: report.round_key,
  }))
}
</script>

<template>
  <div>
    <a-modal
      v-model:visible="visible"
      :width="900"
      :footer="false"
      :title="`缺陷报告 · ${defect?.defect_code || ''} ${defect?.defect_title || ''}`"
      unmount-on-close
    >
      <a-spin :loading="loading" style="display: block">
        <template v-if="orderedReports.length">
          <div class="report-toolbar">
            <a-select v-model="selectedReportId" size="small" style="width: 260px" :options="reportOptions" />
            <a-tag v-if="currentReport?.status === 'superseded'" color="red">
              已失效
            </a-tag>
            <a-tag v-else-if="currentReport?.is_final" color="green">
              已定稿
            </a-tag>
            <a-tag v-else-if="currentReport?.is_current" color="arcoblue">
              当前草稿
            </a-tag>
            <a-tag v-else color="gray">
              历史快照
            </a-tag>
            <div class="spacer" />
            <a-button v-if="canSubmitLingee" size="small" type="outline" status="success" @click="openLingeeSubmit">
              提交灵基
            </a-button>
            <a-button size="small" type="outline" status="success" :disabled="!currentReport?.report_md" @click="download">
              下载 md
            </a-button>
          </div>
          <MdPreview
            v-if="currentReport?.report_md"
            :editor-id="`checklist-defect-${currentReport.id}`"
            :model-value="currentReport.report_md"
          />
          <a-empty v-else description="报告生成中或暂无内容" />
        </template>
        <a-empty v-else description="该缺陷暂无报告" />
      </a-spin>
    </a-modal>
    <LingeeSubmitModal ref="lingeeModalRef" @submitted="emit('submitted')" />
  </div>
</template>

<style scoped>
.report-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.spacer {
  flex: 1;
}
</style>
