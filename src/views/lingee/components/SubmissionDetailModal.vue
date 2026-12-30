<script setup lang="ts">
import type { LingeeSubmissionRow } from '@/api/lingeeApis'
import { MdPreview } from 'md-editor-v3'
import { computed } from 'vue'
import { formatTime } from '@/hooks'
import 'md-editor-v3/lib/style.css'

const props = defineProps<{
  detail: LingeeSubmissionRow | null
}>()

const emit = defineEmits<{
  viewSource: [row: LingeeSubmissionRow]
}>()

const visible = defineModel<boolean>('visible', { default: false })

function statusMeta(status: string) {
  switch (status) {
    case 'success':
      return { label: '成功', color: 'green' }
    case 'failed':
      return { label: '失败', color: 'red' }
    case 'submitting':
    case 'pending':
      return { label: '提交中', color: 'blue' }
    default:
      return { label: status || '--', color: 'gray' }
  }
}

function prettyJson(value: unknown): string {
  if (value === null || value === undefined)
    return '--'
  try {
    return JSON.stringify(value, null, 2)
  }
  catch {
    return String(value)
  }
}

function personText(name: string, no: string): string {
  if (name && no && name !== no)
    return `${name}（${no}）`
  return name || no || '--'
}

function moduleText(row: LingeeSubmissionRow): string {
  if (row.module_name && row.module_id)
    return `${row.module_name}（ID ${row.module_id}）`
  return row.module_name || row.module_id || '--'
}

const editorId = computed(() => `lingee-submission-${props.detail?.id || 'empty'}`)
</script>

<template>
  <a-modal v-model:visible="visible" title="灵基提交详情" :width="920" :footer="false" unmount-on-close>
    <template v-if="detail">
      <div class="detail-toolbar">
        <a-tag :color="statusMeta(detail.status).color" size="small">
          {{ statusMeta(detail.status).label }}
        </a-tag>
        <a-tag :color="detail.origin_type === 'agent_run' ? 'arcoblue' : 'gray'" size="small">
          {{ detail.origin_type === 'agent_run' ? '来源：Agent 任务' : '来源：缺陷追踪' }}
        </a-tag>
        <div class="spacer" />
        <a-button size="small" type="outline" status="success" :disabled="!detail.source_available" @click="emit('viewSource', detail)">
          查看来源缺陷
        </a-button>
      </div>
      <a-descriptions :column="2" bordered size="small" class="m-b-12px">
        <a-descriptions-item label="缺陷编号">
          {{ detail.source_code || '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="灵基编码">
          <a-typography-text v-if="detail.dmp_number" copyable :copy-text="detail.dmp_number">
            {{ detail.dmp_number }}
          </a-typography-text>
          <span v-else>--</span>
        </a-descriptions-item>
        <a-descriptions-item label="缺陷标题" :span="2">
          {{ detail.title || '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="处理人">
          {{ personText(detail.assignee_name, detail.assignee_no) }}
        </a-descriptions-item>
        <a-descriptions-item label="创建人">
          {{ personText(detail.creator_name, detail.creator_no) }}
        </a-descriptions-item>
        <a-descriptions-item label="修改人">
          {{ personText(detail.modifier_name, detail.modifier_no) }}
        </a-descriptions-item>
        <a-descriptions-item label="迭代阶段">
          {{ detail.iteration_name || '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="环境">
          {{ detail.env_code || '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="灵基工作区">
          {{ detail.workspace_name || detail.workspace_id || '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="模块">
          {{ moduleText(detail) }}
        </a-descriptions-item>
        <a-descriptions-item label="操作人">
          {{ detail.operator_name || '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="尝试次数">
          {{ detail.attempts }}
        </a-descriptions-item>
        <a-descriptions-item label="创建时间">
          {{ detail.created_at ? formatTime(detail.created_at) : '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="完成时间">
          {{ detail.finished_at ? formatTime(detail.finished_at) : '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="错误信息" :span="2">
          {{ detail.error_message || '--' }}
        </a-descriptions-item>
      </a-descriptions>
      <a-tabs>
        <a-tab-pane key="content" title="缺陷内容">
          <div class="content-scroll">
            <MdPreview v-if="detail.content" :editor-id="editorId" :model-value="detail.content" />
            <a-empty v-else description="暂无缺陷内容" />
          </div>
        </a-tab-pane>
        <a-tab-pane key="request" title="请求体">
          <pre class="json-block">{{ prettyJson(detail.request_json) }}</pre>
        </a-tab-pane>
        <a-tab-pane key="response" title="响应体">
          <pre class="json-block">{{ prettyJson(detail.response_json) }}</pre>
        </a-tab-pane>
      </a-tabs>
    </template>
  </a-modal>
</template>

<style scoped>
.detail-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
}
.spacer {
  flex: 1;
}
.content-scroll {
  max-height: 420px;
  overflow: auto;
  padding-right: 4px;
}
.json-block {
  margin: 0;
  padding: 12px;
  max-height: 360px;
  overflow: auto;
  background: var(--color-fill-2);
  border-radius: 4px;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
