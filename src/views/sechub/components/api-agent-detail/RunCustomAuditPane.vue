<script setup lang="ts">
import type { AgentCandidate, AgentCustomAuditOverview } from '@/types/api-agent'
import { useRouter } from 'vue-router'
import { formatTime } from '@/hooks'
import { CUSTOM_AUDIT_HINT, customAuditStatusMeta } from '../apiAgentShared'

defineProps<{
  overview?: AgentCustomAuditOverview | null
  candidates: AgentCandidate[]
}>()

const router = useRouter()
function openReport(taskId: string) {
  void router.push({ name: 'custom-api-test', query: { task_id: taskId } })
}
</script>

<template>
  <div>
    <a-alert type="info" class="hint-alert">
      {{ CUSTOM_AUDIT_HINT }}
    </a-alert>
    <a-space wrap class="counts">
      <a-tag color="green">
        可用审计 {{ overview?.counts.usable ?? 0 }}
      </a-tag>
      <a-tag color="blue">
        补审中 {{ overview?.counts.pending ?? 0 }}
      </a-tag>
      <a-tag color="gray">
        未补审 {{ overview?.counts.none ?? 0 }}
      </a-tag>
    </a-space>

    <a-divider orientation="left">
      关联补审任务
    </a-divider>
    <a-table :data="overview?.tasks || []" :pagination="false" row-key="task_id" size="small">
      <template #columns>
        <a-table-column title="任务" data-index="name" ellipsis tooltip />
        <a-table-column title="状态" data-index="status" :width="100" />
        <a-table-column title="API 数" data-index="api_count" :width="80" />
        <a-table-column title="开始" :width="150">
          <template #cell="{ record }">
            {{ formatTime(record.started_at) }}
          </template>
        </a-table-column>
        <a-table-column title="结束" :width="150">
          <template #cell="{ record }">
            {{ formatTime(record.finished_at) }}
          </template>
        </a-table-column>
        <a-table-column title="失败原因" data-index="error_message" ellipsis tooltip />
        <a-table-column title="操作" :width="110">
          <template #cell="{ record }">
            <a-button size="mini" type="text" status="success" @click="openReport(record.task_id)">
              查看报告
              <template #icon>
                <icon-link />
              </template>
            </a-button>
          </template>
        </a-table-column>
      </template>
      <template #empty>
        <a-empty description="本派发未关联补审任务" />
      </template>
    </a-table>

    <a-divider orientation="left">
      候选 API
    </a-divider>
    <a-table :data="candidates" :pagination="false" row-key="api_path" size="small">
      <template #columns>
        <a-table-column title="API" data-index="api_path" ellipsis tooltip />
        <a-table-column title="方法" data-index="http_method" :width="80" />
        <a-table-column title="dev_mode" data-index="dev_mode" :width="90" />
        <a-table-column title="thirdapp" data-index="thirdapp_auth" :width="90" />
        <a-table-column title="应用" data-index="app_number" :width="100" />
        <a-table-column :width="110">
          <template #title>
            <a-tooltip :content="CUSTOM_AUDIT_HINT">
              <span>静态补审</span>
            </a-tooltip>
          </template>
          <template #cell="{ record }">
            <a-tooltip :content="record.custom_audit?.ai_summary || CUSTOM_AUDIT_HINT">
              <a-tag :color="customAuditStatusMeta(record.custom_audit_status).color">
                {{ customAuditStatusMeta(record.custom_audit_status).label }}
              </a-tag>
            </a-tooltip>
          </template>
        </a-table-column>
      </template>
    </a-table>
  </div>
</template>

<style scoped>
.hint-alert { margin-bottom: 12px; }
.counts { margin-bottom: 4px; }
</style>
