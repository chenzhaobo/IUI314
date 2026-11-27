<script setup lang="ts">
import type { AgentJournalItem } from '@/types/api-agent'
import { formatTime } from '@/hooks'
import { stageLabel } from '../apiAgentShared'

defineProps<{
  journal: AgentJournalItem[]
}>()
</script>

<template>
  <a-table :data="journal" :pagination="false" row-key="id" size="small" :scroll="{ y: 420 }">
    <template #columns>
      <a-table-column title="时间" :width="150">
        <template #cell="{ record }">
          {{ formatTime(record.created_at) }}
        </template>
      </a-table-column>
      <a-table-column title="阶段" :width="110">
        <template #cell="{ record }">
          {{ stageLabel(record.stage) }}
        </template>
      </a-table-column>
      <a-table-column title="来源" data-index="source" :width="90" />
      <a-table-column title="事件" data-index="event" :width="150" ellipsis tooltip />
      <a-table-column title="摘要" data-index="summary" ellipsis tooltip />
    </template>
    <template #empty>
      <a-empty description="暂无工作日志" />
    </template>
  </a-table>
</template>
