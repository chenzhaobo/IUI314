<script setup lang="ts">
import type { AgentAudit } from '@/types/api-agent'
import { MdPreview } from 'md-editor-v3'
import { computed } from 'vue'
import { splitSummaryParagraphs } from '@/views/sechub/composables/auditSummary'
import 'md-editor-v3/lib/style.css'

const props = defineProps<{
  audit?: AgentAudit | null
  reportMd?: string | null
  runId: string
}>()
const emit = defineEmits<{
  downloadAudit: []
  downloadReport: []
}>()

const paragraphs = computed(() => splitSummaryParagraphs(props.audit?.summary))
</script>

<template>
  <div>
    <div class="section-head">
      <a-divider orientation="left" class="head-divider">
        最终审计
      </a-divider>
      <a-button size="small" type="outline" status="success" :disabled="!audit?.report_md" @click="emit('downloadAudit')">
        <template #icon>
          <icon-download />
        </template>
        下载审计 md
      </a-button>
    </div>
    <a-descriptions v-if="audit" :column="3" size="small" bordered>
      <a-descriptions-item label="轮次">
        {{ audit.round }}
      </a-descriptions-item>
      <a-descriptions-item label="结论">
        <a-tag :color="audit.verdict === 'passed' ? 'green' : 'red'">
          {{ audit.verdict }}
        </a-tag>
      </a-descriptions-item>
      <a-descriptions-item label="审计人">
        {{ audit.agent || '--' }}
      </a-descriptions-item>
    </a-descriptions>
    <a-empty v-else description="尚未产生最终审计" />
    <div v-if="paragraphs.length" class="summary">
      <p v-for="(para, i) in paragraphs" :key="i" class="summary-para">
        {{ para }}
      </p>
    </div>
    <MdPreview
      v-if="audit?.report_md"
      :editor-id="`agent-audit-report-${runId}`"
      :model-value="audit.report_md"
    />

    <div class="section-head">
      <a-divider orientation="left" class="head-divider">
        任务报告
      </a-divider>
      <a-button size="small" type="outline" status="success" :disabled="!reportMd" @click="emit('downloadReport')">
        <template #icon>
          <icon-download />
        </template>
        下载报告 md
      </a-button>
    </div>
    <MdPreview
      v-if="reportMd"
      :editor-id="`agent-run-report-${runId}`"
      :model-value="reportMd"
    />
    <a-empty v-else description="尚未提交报告" />
  </div>
</template>

<style scoped>
.section-head { display: flex; align-items: center; gap: 12px; }
.head-divider { flex: 1; min-width: 0; margin: 12px 0; }
.summary { margin: 8px 0 12px; }
.summary-para { margin: 0 0 8px; white-space: pre-line; line-height: 1.7; }
</style>
