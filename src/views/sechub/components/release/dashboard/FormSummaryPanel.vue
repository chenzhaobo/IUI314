<script setup lang="ts">
/**
 * 表单维度合计卡（看板 form_summary）：宇宙 / 覆盖 / 执行 / 通过率 / FAIL / 未复核FAIL。
 * 旧快照无 form_summary 时由父级 v-if 隐藏；「查看表单结果」带当前产品线 / 迭代下钻。
 */
import type { ReleaseFormMetrics } from '@/types/sechub-release'
import { computed } from 'vue'

import { rateText } from '../../../composables/releaseDashboardRules'
import { toFormResults } from '../../../composables/secNavigation'

const props = defineProps<{
  form: ReleaseFormMetrics
  productLine: string
  iterationId: string
}>()

const drill = computed(() => toFormResults({ product_line: props.productLine, iteration_id: props.iterationId }))

const stats = computed(() => [
  { label: '表单数', value: String(props.form.universe), fail: false },
  { label: '已覆盖', value: String(props.form.covered), fail: false },
  { label: '已执行', value: String(props.form.executed), fail: false },
  { label: '通过率', value: rateText(props.form.pass_rate), fail: false },
  { label: 'FAIL', value: String(props.form.fail), fail: props.form.fail > 0 },
  { label: '未复核FAIL', value: String(props.form.unreviewed_fail), fail: props.form.unreviewed_fail > 0 },
])
</script>

<template>
  <a-card :bordered="false">
    <div class="form-summary">
      <div class="form-summary-head">
        <span class="section-title">表单测试合计</span>
        <router-link class="drill-link" :to="drill">
          查看表单结果
        </router-link>
      </div>
      <div class="form-summary-stats">
        <div v-for="item in stats" :key="item.label" class="stat">
          <div class="stat-value" :class="{ 'stat-fail': item.fail }">
            {{ item.value }}
          </div>
          <div class="stat-label">
            {{ item.label }}
          </div>
        </div>
      </div>
    </div>
  </a-card>
</template>

<style scoped>
.form-summary-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.section-title {
  color: var(--color-text-1);
  font-size: 14px;
  font-weight: 600;
}
.drill-link {
  color: rgb(var(--link-6));
  font-size: 12px;
}
.form-summary-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 24px;
}
.stat-value {
  color: var(--color-text-1);
  font-size: 20px;
  font-weight: 700;
  line-height: 1.3;
}
.stat-fail {
  color: rgb(var(--danger-6));
}
.stat-label {
  color: var(--color-text-3);
  font-size: 12px;
}
</style>
