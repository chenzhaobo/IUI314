<script setup lang="ts">
import type { AgentAudit } from '@/types/api-agent'
import { MdPreview } from 'md-editor-v3'
import { computed, ref, watch } from 'vue'
import { downloadText } from '@/hooks'
import { splitSummaryParagraphs } from '@/views/sechub/composables/auditSummary'
import { auditVerdictMeta } from '../apiAgentShared'
import 'md-editor-v3/lib/style.css'

const props = defineProps<{
  latestAudit?: AgentAudit | null
  auditHistory: AgentAudit[]
  reportMd?: string | null
  runId: string
  fetchAuditMd: (auditId: string) => Promise<AgentAudit | null>
}>()

const selectedAuditId = ref<string | undefined>(props.latestAudit?.id)
const currentMd = ref<string | null | undefined>(props.latestAudit?.report_md)
const mdLoading = ref(false)

// 详情刷新（轮询/手动）后，若仍停在最新轮则同步最新 md。
watch(() => props.latestAudit, (a) => {
  if (!selectedAuditId.value || selectedAuditId.value === a?.id) {
    selectedAuditId.value = a?.id
    currentMd.value = a?.report_md
  }
})

const auditOptions = computed(() =>
  props.auditHistory.map(a => ({ value: a.id, label: `R${a.round} · ${auditVerdictMeta(a.verdict).label}` })),
)
const currentAudit = computed<AgentAudit | undefined>(
  () => props.auditHistory.find(a => a.id === selectedAuditId.value) || props.latestAudit || undefined,
)
const paragraphs = computed(() => splitSummaryParagraphs(currentAudit.value?.summary))

async function onRoundChange(id: unknown) {
  const auditId = typeof id === 'string' ? id : ''
  selectedAuditId.value = auditId || undefined
  if (!auditId) {
    currentMd.value = props.latestAudit?.report_md
    return
  }
  if (auditId === props.latestAudit?.id) {
    currentMd.value = props.latestAudit?.report_md
    return
  }
  mdLoading.value = true
  try {
    const a = await props.fetchAuditMd(auditId)
    currentMd.value = a?.report_md
  }
  finally {
    mdLoading.value = false
  }
}

function downloadAudit() {
  if (!currentMd.value)
    return
  downloadText(currentMd.value, `${props.runId}-审计报告-R${currentAudit.value?.round ?? 1}.md`)
}
function downloadReport() {
  if (!props.reportMd)
    return
  downloadText(props.reportMd, `${props.runId}-执行报告.md`)
}
</script>

<template>
  <div>
    <div class="section-head">
      <a-divider orientation="left" class="head-divider">
        审计报告（按轮次）
      </a-divider>
      <span class="round-label">按轮次</span>
      <a-select
        :model-value="selectedAuditId"
        :options="auditOptions"
        placeholder="最新一轮"
        size="small"
        class="round-select"
        style="width: 140px; flex-shrink: 0"
        allow-clear
        @change="onRoundChange"
      />
      <a-button size="small" type="outline" status="success" :disabled="!currentMd" @click="downloadAudit">
        <template #icon>
          <icon-download />
        </template>
        下载审计 md
      </a-button>
    </div>
    <a-descriptions v-if="currentAudit" :column="3" size="small" bordered>
      <a-descriptions-item label="轮次">
        {{ currentAudit.round }}
      </a-descriptions-item>
      <a-descriptions-item label="结论">
        <a-tag :color="auditVerdictMeta(currentAudit.verdict).color">
          {{ auditVerdictMeta(currentAudit.verdict).label }}
        </a-tag>
      </a-descriptions-item>
      <a-descriptions-item label="审计人">
        {{ currentAudit.agent || '--' }}
      </a-descriptions-item>
    </a-descriptions>
    <a-empty v-else description="尚未产生最终审计" />
    <div v-if="paragraphs.length" class="summary">
      <p v-for="(para, i) in paragraphs" :key="i" class="summary-para">
        {{ para }}
      </p>
    </div>
    <a-spin :loading="mdLoading" style="display: block">
      <MdPreview
        v-if="currentMd"
        :editor-id="`agent-audit-report-${runId}`"
        :model-value="currentMd"
      />
      <a-empty v-else-if="!mdLoading" description="该轮次暂无审计 md" />
    </a-spin>

    <a-collapse :default-active-key="[]" class="exec-collapse">
      <a-collapse-item key="exec" header="执行报告（任务全程，多轮混合）">
        <div class="section-head">
          <span class="exec-hint">主 Agent 全程执行报告，混合多轮；按轮次的独立结论见上方审计报告。</span>
          <a-button size="small" type="outline" status="success" :disabled="!reportMd" @click="downloadReport">
            <template #icon>
              <icon-download />
            </template>
            下载执行报告 md
          </a-button>
        </div>
        <MdPreview
          v-if="reportMd"
          :editor-id="`agent-run-report-${runId}`"
          :model-value="reportMd"
        />
        <a-empty v-else description="尚未提交报告" />
      </a-collapse-item>
    </a-collapse>
  </div>
</template>

<style scoped>
.section-head { display: flex; align-items: center; gap: 12px; }
.head-divider { flex: 1; min-width: 0; margin: 12px 0; }
.round-label { flex-shrink: 0; font-size: 12px; color: var(--color-text-3); }
.round-select { width: 140px; flex-shrink: 0; }
.summary { margin: 8px 0 12px; }
.summary-para { margin: 0 0 8px; white-space: pre-line; line-height: 1.7; }
.exec-collapse { margin-top: 16px; }
.exec-hint { flex: 1; min-width: 0; font-size: 12px; color: var(--color-text-3); }
</style>
