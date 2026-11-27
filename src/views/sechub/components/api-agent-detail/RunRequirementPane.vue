<script setup lang="ts">
import type { AgentDispatch, AgentRunContext } from '@/types/api-agent'

defineProps<{
  dispatch?: AgentDispatch
  contexts: AgentRunContext[]
  contextsMissing: string[]
}>()

function reviewMeta(s?: string | null) {
  switch (s) {
    case 'approved': return { label: '已确认', color: 'green' }
    case 'rejected': return { label: '已驳回', color: 'red' }
    default: return { label: '草稿', color: 'gray' }
  }
}
</script>

<template>
  <div>
    <a-alert type="info" class="hint-alert">
      「任务需求」是本轮派发时填写的目标说明；「API 背景需求」是平台为每个候选 API 记录的设计态上下文
      （业务说明、关联表单、强制字段），供 Agent 生成用例时理解业务。
    </a-alert>

    <a-divider orientation="left">
      任务需求
    </a-divider>
    <div v-if="dispatch?.requirement_text" class="requirement-text">
      {{ dispatch.requirement_text }}
    </div>
    <a-empty v-else description="本轮派发未填写任务需求" />

    <a-divider orientation="left">
      API 背景需求（{{ contexts.length }}）
    </a-divider>
    <a-alert v-if="contextsMissing.length" type="warning" class="missing-alert">
      有 {{ contextsMissing.length }} 个候选 API 尚未录入背景需求：{{ contextsMissing.slice(0, 5).join('、') }}{{ contextsMissing.length > 5 ? ' 等' : '' }}
    </a-alert>
    <a-table :data="contexts" :pagination="false" row-key="api_path" size="small" :scroll="{ y: 320 }">
      <template #columns>
        <a-table-column title="API" data-index="api_path" :width="240" ellipsis tooltip />
        <a-table-column title="业务说明" data-index="biz_summary" ellipsis tooltip />
        <a-table-column title="关联表单" data-index="related_forms" :width="180" ellipsis tooltip />
        <a-table-column title="评审" :width="90">
          <template #cell="{ record }">
            <a-tag :color="reviewMeta(record.review_status).color">
              {{ reviewMeta(record.review_status).label }}
            </a-tag>
          </template>
        </a-table-column>
        <a-table-column title="置信度" :width="80">
          <template #cell="{ record }">
            {{ record.confidence ?? '--' }}
          </template>
        </a-table-column>
      </template>
      <template #empty>
        <a-empty description="本轮候选 API 暂无背景需求" />
      </template>
    </a-table>
  </div>
</template>

<style scoped>
.hint-alert { margin-bottom: 12px; }
.missing-alert { margin-bottom: 8px; }
.requirement-text {
  white-space: pre-wrap;
  line-height: 1.7;
  padding: 12px 14px;
  background: var(--color-fill-1);
  border-radius: 4px;
}
</style>
