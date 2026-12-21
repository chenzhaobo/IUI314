<script setup lang="ts">
import type { AgentCoverageGap, AgentFinding } from '@/types/api-agent'
import { Message } from '@arco-design/web-vue'
import { ref } from 'vue'
import { ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
import { formatTime, postAction } from '@/hooks'
import {
  FINDING_REVIEW_HINT,
  findingKindMeta,
  findingSeverityMeta,
  findingSourceMeta,
  findingStatusMeta,
  stageLabel,
} from '../apiAgentShared'

const props = defineProps<{
  findings: AgentFinding[]
  coverageGaps: AgentCoverageGap[]
  runId: string
}>()
const emit = defineEmits<{ changed: [] }>()

/** 人工处理 finding：已处理 / 误报，必须写说明（留痕，并让门禁的 open_findings 收敛） */
const handleVisible = ref(false)
const handleFindingId = ref('')
const handleStatus = ref<'resolved' | 'rejected'>('resolved')
const handleNote = ref('')
const handleSubmitting = ref(false)

function openHandle(record: AgentFinding, status: 'resolved' | 'rejected') {
  handleFindingId.value = record.id
  handleStatus.value = status
  handleNote.value = ''
  handleVisible.value = true
}

async function submitHandle() {
  const note = handleNote.value.trim()
  if (note.length < 5) {
    Message.warning('处理说明至少 5 个字')
    return
  }
  handleSubmitting.value = true
  const res = await postAction(
    resolveStaticScanApi(ApiSecScan.apiAgentFindingStatus, { run_id: props.runId, finding_id: handleFindingId.value }),
    { status: handleStatus.value, note },
  )
  handleSubmitting.value = false
  if (res === null)
    return
  Message.success(handleStatus.value === 'resolved' ? '已标记为已处理' : '已标记为误报')
  handleVisible.value = false
  emit('changed')
}
</script>

<template>
  <div>
    <div class="pane-hint">
      <icon-info-circle />
      <a-tooltip :content="FINDING_REVIEW_HINT" mini>
        <span>AI 用例评审 / 最终审计提出的整改项与覆盖缺口；待处理项会阻塞门禁，可人工标记已处理或误报。</span>
      </a-tooltip>
    </div>

    <a-divider orientation="left">
      评审 Findings
    </a-divider>
    <a-table :data="findings" :pagination="false" row-key="id" size="small" :expandable="{ width: 36 }" :scroll="{ y: 360 }">
      <template #columns>
        <a-table-column title="类型" :width="120">
          <template #cell="{ record }">
            <a-tooltip :content="findingKindMeta(record.kind).hint">
              <a-tag :color="findingKindMeta(record.kind).color">
                {{ findingKindMeta(record.kind).label }}
              </a-tag>
            </a-tooltip>
          </template>
        </a-table-column>
        <a-table-column title="级别" :width="80">
          <template #cell="{ record }">
            <a-tag :color="findingSeverityMeta(record.severity).color">
              {{ findingSeverityMeta(record.severity).label }}
            </a-tag>
          </template>
        </a-table-column>
        <a-table-column title="状态" :width="90">
          <template #cell="{ record }">
            <a-tooltip :content="findingStatusMeta(record.status).hint || '状态含义'">
              <a-tag :color="findingStatusMeta(record.status).color">
                {{ findingStatusMeta(record.status).label }}
              </a-tag>
            </a-tooltip>
          </template>
        </a-table-column>
        <a-table-column title="来源" :width="100">
          <template #cell="{ record }">
            <a-tag :color="findingSourceMeta(record.source).color">
              {{ findingSourceMeta(record.source).label }}
            </a-tag>
          </template>
        </a-table-column>
        <a-table-column title="来源阶段" :width="100">
          <template #cell="{ record }">
            {{ stageLabel(record.origin_stage) }}
          </template>
        </a-table-column>
        <a-table-column title="API" data-index="api_path" ellipsis tooltip />
        <a-table-column title="标题" data-index="title" ellipsis tooltip />
        <a-table-column title="处理轮次" :width="90">
          <template #cell="{ record }">
            {{ record.resolved_round ? `第 ${record.resolved_round} 轮` : '-' }}
          </template>
        </a-table-column>
        <a-table-column title="处理说明" :width="200" ellipsis tooltip>
          <template #cell="{ record }">
            {{ record.resolution || '-' }}
          </template>
        </a-table-column>
        <a-table-column title="处理时间" :width="150">
          <template #cell="{ record }">
            {{ formatTime(record.resolved_at) }}
          </template>
        </a-table-column>
        <a-table-column title="人工处理" :width="150">
          <template #cell="{ record }">
            <a-space v-if="record.status === 'open'" :size="4">
              <a-button size="mini" type="outline" status="success" @click="openHandle(record, 'resolved')">
                已处理
              </a-button>
              <a-button size="mini" type="outline" status="warning" @click="openHandle(record, 'rejected')">
                误报
              </a-button>
            </a-space>
            <span v-else>-</span>
          </template>
        </a-table-column>
      </template>
      <template #expand-row="{ record }">
        <div class="finding-detail">
          <div class="detail-block">
            <span class="detail-label">详细描述</span>
            <p class="detail-text">
              {{ record.detail || '无' }}
            </p>
          </div>
          <div class="detail-block">
            <span class="detail-label">修复建议</span>
            <p class="detail-text">
              {{ record.suggestion || '无' }}
            </p>
          </div>
          <div class="detail-block">
            <span class="detail-label">处理说明</span>
            <p class="detail-text">
              {{ record.resolution || '无' }}
            </p>
          </div>
        </div>
      </template>
      <template #empty>
        <a-empty description="没有评审 finding" />
      </template>
    </a-table>

    <a-modal
      v-model:visible="handleVisible"
      :title="handleStatus === 'resolved' ? '标记为已处理' : '标记为误报'"
      :ok-loading="handleSubmitting"
      ok-text="提交"
      @ok="submitHandle"
    >
      <a-textarea v-model="handleNote" :auto-size="{ minRows: 3, maxRows: 6 }" placeholder="处理说明（必填，至少 5 个字）：怎么处理的 / 为什么是误报" />
    </a-modal>

    <a-divider orientation="left">
      覆盖缺口
    </a-divider>
    <a-table :data="coverageGaps" :pagination="false" size="small" :scroll="{ y: 300 }">
      <template #columns>
        <a-table-column title="API" data-index="api_path" ellipsis tooltip />
        <a-table-column title="风险" data-index="risk" :width="150" />
        <a-table-column title="级别" :width="80">
          <template #cell="{ record }">
            <a-tag :color="findingSeverityMeta(record.level).color">
              {{ findingSeverityMeta(record.level).label }}
            </a-tag>
          </template>
        </a-table-column>
        <a-table-column title="期望用例" :width="200">
          <template #cell="{ record }">
            {{ (record.expected_tests || []).join(' / ') }}
          </template>
        </a-table-column>
        <a-table-column title="原因" data-index="reason" ellipsis tooltip />
      </template>
      <template #empty>
        <a-empty description="没有覆盖缺口" />
      </template>
    </a-table>
  </div>
</template>

<style scoped>
.pane-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
  color: var(--color-text-3);
  font-size: 12px;
}
.finding-detail { display: flex; flex-direction: column; gap: 8px; padding: 4px 8px; }
.detail-block { display: flex; gap: 8px; }
.detail-label { flex: 0 0 64px; font-size: 12px; color: var(--color-text-2); }
.detail-text { flex: 1; margin: 0; white-space: pre-line; line-height: 1.7; font-size: 13px; }
</style>
