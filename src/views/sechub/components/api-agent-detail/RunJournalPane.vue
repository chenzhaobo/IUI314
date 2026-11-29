<script setup lang="ts">
import type { AgentJournalItem } from '@/types/api-agent'
import { computed } from 'vue'
import { formatTime } from '@/hooks'
import { durationText, stageLabel } from '../apiAgentShared'

const props = defineProps<{
  journal: AgentJournalItem[]
}>()

/** 每次日志相对上一条的空档；历史日志没有 span 时，靠它看“等了多久”。 */
const rows = computed(() => props.journal.map((item, index) => {
  const previous = props.journal[index - 1]
  const gapSecs = previous?.created_at && item.created_at
    ? (new Date(item.created_at).getTime() - new Date(previous.created_at).getTime()) / 1000
    : null
  return { ...item, gap_secs: gapSecs }
}))
</script>

<template>
  <a-table :data="rows" :pagination="false" row-key="id" size="small" :scroll="{ y: 420, x: 1300 }">
    <template #columns>
      <a-table-column title="发生时间" :width="150">
        <template #cell="{ record }">
          {{ formatTime(record.created_at) }}
        </template>
      </a-table-column>
      <a-table-column title="开始" :width="150">
        <template #cell="{ record }">
          {{ record.started_at ? formatTime(record.started_at) : '--' }}
        </template>
      </a-table-column>
      <a-table-column title="结束" :width="150">
        <template #cell="{ record }">
          {{ record.finished_at ? formatTime(record.finished_at) : '--' }}
        </template>
      </a-table-column>
      <a-table-column title="耗时" :width="100">
        <template #cell="{ record }">
          {{ record.duration_ms !== null && record.duration_ms !== undefined ? durationText(record.duration_ms / 1000) : '--' }}
        </template>
      </a-table-column>
      <a-table-column title="距上条" :width="90">
        <template #cell="{ record }">
          {{ durationText(record.gap_secs) }}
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
