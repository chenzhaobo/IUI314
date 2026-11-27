<script setup lang="ts">
import type { AgentCoverageGap, AgentFinding } from '@/types/api-agent'

defineProps<{
  findings: AgentFinding[]
  coverageGaps: AgentCoverageGap[]
}>()
</script>

<template>
  <div>
    <a-divider orientation="left">
      评审 Findings
    </a-divider>
    <a-table :data="findings" :pagination="false" row-key="id" size="small">
      <template #columns>
        <a-table-column title="类型" data-index="kind" :width="120" />
        <a-table-column title="级别" data-index="severity" :width="80" />
        <a-table-column title="状态" data-index="status" :width="90" />
        <a-table-column title="API" data-index="api_path" ellipsis tooltip />
        <a-table-column title="标题" data-index="title" ellipsis tooltip />
        <a-table-column title="建议" data-index="suggestion" ellipsis tooltip />
      </template>
      <template #empty>
        <a-empty description="没有评审 finding" />
      </template>
    </a-table>

    <a-divider orientation="left">
      覆盖缺口
    </a-divider>
    <a-table :data="coverageGaps" :pagination="false" size="small">
      <template #columns>
        <a-table-column title="API" data-index="api_path" ellipsis tooltip />
        <a-table-column title="风险" data-index="risk" :width="150" />
        <a-table-column title="级别" data-index="level" :width="80" />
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
