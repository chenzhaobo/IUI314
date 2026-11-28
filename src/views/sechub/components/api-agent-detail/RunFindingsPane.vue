<script setup lang="ts">
import type { AgentCoverageGap, AgentFinding } from '@/types/api-agent'
import { formatTime } from '@/hooks'
import {
  FINDING_REVIEW_HINT,
  findingKindMeta,
  findingSeverityMeta,
  findingSourceMeta,
  findingStatusMeta,
  stageLabel,
} from '../apiAgentShared'

defineProps<{
  findings: AgentFinding[]
  coverageGaps: AgentCoverageGap[]
}>()
</script>

<template>
  <div>
    <a-alert type="info" class="hint-alert">
      {{ FINDING_REVIEW_HINT }}
    </a-alert>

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
.hint-alert { margin-bottom: 12px; }
.finding-detail { display: flex; flex-direction: column; gap: 8px; padding: 4px 8px; }
.detail-block { display: flex; gap: 8px; }
.detail-label { flex: 0 0 64px; font-size: 12px; color: var(--color-text-2); }
.detail-text { flex: 1; margin: 0; white-space: pre-line; line-height: 1.7; font-size: 13px; }
</style>
