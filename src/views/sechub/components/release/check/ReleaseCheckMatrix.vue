<script setup lang="ts">
/**
 * 发版检查页顶部「API / 表单测试矩阵」区块：复用质量看板的 GroupMatrixTable。
 * 加载 / 空态 / 重试自理；点项目组名交页面跳质量看板按组筛选。
 */
import type { ReleaseGroupRow } from '@/types/sechub-release'

import GroupMatrixTable from '../dashboard/GroupMatrixTable.vue'

defineProps<{
  groups: ReleaseGroupRow[]
  loading: boolean
  productLine: string
  iterationId: string
}>()

const emit = defineEmits<{
  (e: 'selectGroup', code: string): void
  (e: 'retry'): void
}>()
</script>

<template>
  <div class="check-matrix">
    <div class="matrix-head">
      <span class="section-title">API / 表单测试矩阵</span>
      <span class="hint">点数字下钻对应测试结果页；点项目组名去质量看板按组筛选。</span>
    </div>
    <a-spin :loading="loading" style="width: 100%">
      <GroupMatrixTable
        v-if="groups.length"
        :iteration-id="iterationId"
        :product-line="productLine"
        :rows="groups"
        @select-group="emit('selectGroup', $event)"
      />
      <a-empty v-else description="暂无矩阵数据">
        <a-button size="small" @click="emit('retry')">
          重试
        </a-button>
      </a-empty>
    </a-spin>
  </div>
</template>

<style scoped>
.matrix-head {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 8px;
}
.section-title {
  color: var(--color-text-1);
  font-size: 14px;
  font-weight: 600;
}
.hint {
  color: var(--color-text-3);
  font-size: 12px;
}
</style>
