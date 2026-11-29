<script setup lang="ts">
import type { AgentSessionSpan, AgentTimings } from '@/types/api-agent'
import { computed } from 'vue'
import { formatTime } from '@/hooks'
import { durationText, sessionModuleLabel, statusMeta } from '../apiAgentShared'

/**
 * 工作日志顶部「耗时概览」：先回答 4 小时花在哪，再看逐条日志。
 * 数据来自后端 pipeline.sessions（含排队被取消的会话）与 pipeline.timings（按日志时间聚合）。
 */
const props = defineProps<{
  timings?: AgentTimings | null
  sessions?: AgentSessionSpan[]
}>()

type SessionRow = AgentSessionSpan & { row_key: string }

const sessions = computed<SessionRow[]>(() =>
  (props.sessions || []).map((item, index) => ({ ...item, row_key: `${item.module}-${index}` })),
)

function waitOf(module: string) {
  return sessions.value.filter(item => item.module === module).reduce((sum, item) => sum + (item.queue_wait_secs || 0), 0)
}
function runOf(module: string) {
  return sessions.value.filter(item => item.module === module).reduce((sum, item) => sum + (item.run_secs || 0), 0)
}

const cards = computed(() => [
  { label: '总耗时', value: durationText(props.timings?.total_secs), hint: '派发 → 结束/当前' },
  { label: '主会话执行', value: durationText(runOf('api_test_agent')), hint: 'qoder-cli 主会话' },
  { label: '用例评审', value: `${durationText(waitOf('api_test_review'))} / ${durationText(runOf('api_test_review'))}`, hint: '排队 / 执行' },
  { label: '结果复核', value: `${durationText(waitOf('api_test_result_review'))} / ${durationText(runOf('api_test_result_review'))}`, hint: '排队 / 执行' },
  { label: '最终审计', value: `${durationText(waitOf('api_test_audit'))} / ${durationText(runOf('api_test_audit'))}`, hint: '排队 / 执行' },
])

const SESSION_STATUS_COLORS: Record<string, string> = {
  succeeded: 'green',
  failed: 'red',
  timeout: 'orangered',
  cancelled: 'gray',
  running: 'blue',
  pending: 'gray',
  cleared: 'gray',
}

function sessionColor(status?: string | null) {
  return SESSION_STATUS_COLORS[status || ''] || statusMeta(status || '').color
}
</script>

<template>
  <div class="timing-panel">
    <a-row :gutter="8">
      <a-col v-for="card in cards" :key="card.label" :span="4">
        <div class="timing-card">
          <div class="timing-label">
            {{ card.label }}
          </div>
          <div class="timing-value">
            {{ card.value }}
          </div>
          <div class="timing-hint">
            {{ card.hint }}
          </div>
        </div>
      </a-col>
    </a-row>

    <template v-if="sessions.length">
      <a-divider orientation="left" class="timing-divider">
        AI 会话（排队 / 执行）
      </a-divider>
      <a-table :data="sessions" :pagination="false" row-key="row_key" size="mini" :scroll="{ x: 980 }">
        <template #columns>
          <a-table-column title="会话" :width="110">
            <template #cell="{ record }">
              {{ sessionModuleLabel(record.module) }}
            </template>
          </a-table-column>
          <a-table-column title="状态" :width="90">
            <template #cell="{ record }">
              <a-tag :color="sessionColor(record.status)" size="small">
                {{ record.status }}
              </a-tag>
            </template>
          </a-table-column>
          <a-table-column title="入队" :width="160">
            <template #cell="{ record }">
              {{ formatTime(record.enqueued_at) }}
            </template>
          </a-table-column>
          <a-table-column title="开始" :width="160">
            <template #cell="{ record }">
              {{ formatTime(record.started_at) }}
            </template>
          </a-table-column>
          <a-table-column title="结束" :width="160">
            <template #cell="{ record }">
              {{ formatTime(record.finished_at) }}
            </template>
          </a-table-column>
          <a-table-column title="排队" :width="90">
            <template #cell="{ record }">
              {{ durationText(record.queue_wait_secs) }}
            </template>
          </a-table-column>
          <a-table-column title="执行" :width="90">
            <template #cell="{ record }">
              {{ durationText(record.run_secs) }}
            </template>
          </a-table-column>
          <a-table-column title="备注" ellipsis tooltip>
            <template #cell="{ record }">
              {{ record.error || '--' }}
            </template>
          </a-table-column>
        </template>
      </a-table>
    </template>

    <template v-if="timings?.stages?.length">
      <a-divider orientation="left" class="timing-divider">
        阶段耗时（按工作日志时间聚合）
      </a-divider>
      <a-table :data="timings.stages" :pagination="false" row-key="stage" size="mini">
        <template #columns>
          <a-table-column title="阶段" :width="140">
            <template #cell="{ record }">
              {{ record.label }}
            </template>
          </a-table-column>
          <a-table-column title="开始" :width="170">
            <template #cell="{ record }">
              {{ formatTime(record.started_at) }}
            </template>
          </a-table-column>
          <a-table-column title="结束" :width="170">
            <template #cell="{ record }">
              {{ formatTime(record.finished_at) }}
            </template>
          </a-table-column>
          <a-table-column title="耗时" :width="100">
            <template #cell="{ record }">
              {{ durationText(record.secs) }}
            </template>
          </a-table-column>
          <a-table-column title="事件数" data-index="events" :width="80" />
          <a-table-column title="最后状态" data-index="status" :width="100" />
        </template>
      </a-table>
    </template>
  </div>
</template>

<style scoped>
.timing-panel { margin-bottom: 12px; }
.timing-card { border: 1px solid var(--color-border-2); border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; }
.timing-label { color: var(--color-text-3); font-size: 12px; }
.timing-value { font-size: 18px; font-weight: 600; margin-top: 2px; }
.timing-hint { color: var(--color-text-3); font-size: 12px; margin-top: 2px; }
.timing-divider { margin: 8px 0; }
</style>
