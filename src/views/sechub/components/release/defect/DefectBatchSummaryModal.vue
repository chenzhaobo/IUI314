<script setup lang="ts">
/**
 * 批量 / 单行动作结果汇总弹窗：成功数 + 失败项（缺陷编号或 id、原因）。
 */
import type { DefectBatchSummary } from '../../../composables/defectDraftRules'

defineProps<{
  summary: DefectBatchSummary | null
  title?: string
}>()

const visible = defineModel<boolean>('visible', { default: false })

const failurePagination = { showPageSize: false, showTotal: false }
</script>

<template>
  <a-modal
    v-model:visible="visible"
    :footer="false"
    :title="title || '操作结果'"
    :width="640"
    unmount-on-close
  >
    <template v-if="summary">
      <a-alert
        :show-icon="false"
        :type="summary.failed ? 'warning' : 'success'"
        style="margin-bottom: 12px"
      >
        共 {{ summary.total }} 条：成功 {{ summary.success }} 条，失败 {{ summary.failed }} 条
      </a-alert>
      <a-table
        v-if="summary.failures.length"
        :data="summary.failures"
        :pagination="failurePagination"
        :scroll="{ maxHeight: 320 }"
        row-key="id"
        size="small"
      >
        <template #columns>
          <a-table-column title="缺陷编号 / ID" :width="200" ellipsis tooltip>
            <template #cell="{ record }">
              {{ record.defectCode }}
            </template>
          </a-table-column>
          <a-table-column title="失败原因" ellipsis tooltip>
            <template #cell="{ record }">
              {{ record.message }}
            </template>
          </a-table-column>
        </template>
      </a-table>
    </template>
    <div class="modal-footer">
      <a-button @click="visible = false">
        关闭
      </a-button>
    </div>
  </a-modal>
</template>

<style scoped>
.modal-footer {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}
</style>
