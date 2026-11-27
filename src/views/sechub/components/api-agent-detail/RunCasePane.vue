<script setup lang="ts">
import type { TableData } from '@arco-design/web-vue'
import type { AgentCase, CaseDetailRow } from '@/types/api-agent'
import { ref } from 'vue'
import ApiCaseDetailDrawer from '../ApiCaseDetailDrawer.vue'

defineProps<{ cases: AgentCase[] }>()

const detailVisible = ref(false)
const selected = ref<CaseDetailRow | null>(null)

function open(record: TableData) {
  selected.value = record as unknown as CaseDetailRow
  detailVisible.value = true
}

function reviewMeta(status?: string | null) {
  switch (status) {
    case 'approved': return { label: '已通过', color: 'green' }
    case 'rejected': return { label: '已驳回', color: 'red' }
    default: return { label: '待评审', color: 'gray' }
  }
}
</script>

<template>
  <div>
    <a-alert type="info" class="hint-alert">
      本页签是本轮 Agent 生成/回写的用例（含脚本绑定与测试点）。点击任意行可查看用例详情与脚本内容。
    </a-alert>
    <a-table :data="cases" :pagination="false" row-key="id" size="small" :scroll="{ y: 400 }" class="case-table" @row-click="open">
      <template #columns>
        <a-table-column title="用例" :width="170" ellipsis tooltip>
          <template #cell="{ record }">
            {{ record.case_code || record.id?.slice(-8) }}
          </template>
        </a-table-column>
        <a-table-column title="标题" data-index="title" ellipsis tooltip />
        <a-table-column title="接口" data-index="api_path" :width="200" ellipsis tooltip />
        <a-table-column title="类型" data-index="test_type" :width="110" />
        <a-table-column title="角色" data-index="test_role" :width="80" />
        <a-table-column title="测试点" data-index="test_point" :width="260" ellipsis tooltip />
        <a-table-column title="脚本" data-index="script_path" :width="180" ellipsis tooltip />
        <a-table-column title="评审" :width="90">
          <template #cell="{ record }">
            <a-tag :color="reviewMeta(record.review_status).color">
              {{ reviewMeta(record.review_status).label }}
            </a-tag>
          </template>
        </a-table-column>
      </template>
      <template #empty>
        <a-empty description="本轮暂无用例" />
      </template>
    </a-table>
    <ApiCaseDetailDrawer v-model:visible="detailVisible" :row="selected" />
  </div>
</template>

<style scoped>
.hint-alert { margin-bottom: 12px; }
.case-table { cursor: pointer; }
</style>
