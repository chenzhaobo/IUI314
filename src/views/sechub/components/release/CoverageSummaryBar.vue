<script setup lang="ts">
/**
 * 接口覆盖看板顶部指标条：迭代信息 + 总数 / 覆盖率 / 新增覆盖率 / 待评审 / 下线数。
 *
 * 纯展示组件，所有比率与天数文案在这里算好，页面只传后端出参。
 */
import type { CoverageCounts, ReleaseEnv, ReleaseIterationScope } from '@/types/sechub-release'
import { computed } from 'vue'

import { coverageRateText } from '../../composables/releaseCoverageRules'

const props = defineProps<{
  iteration: ReleaseIterationScope | null
  summary: CoverageCounts | null
  removedTotal: number
  /** 后端实际取数的环境；不传 env_id 时是最近同步过清单的那个 */
  env?: ReleaseEnv | null
}>()

const daysLeftText = computed(() => {
  const days = props.iteration?.days_left
  if (days === undefined)
    return ''
  if (days < 0)
    return `已结束 ${-days} 天`
  if (days === 0)
    return '今天结束'
  return `剩余 ${days} 天`
})

const daysLeftColor = computed(() => {
  const days = props.iteration?.days_left ?? 0
  if (days < 0)
    return 'gray'
  if (days <= 3)
    return 'orange'
  return 'green'
})

const metrics = computed(() => {
  const s = props.summary
  return [
    { label: '接口总数', value: String(s?.total ?? 0), hint: '', inline: false },
    {
      label: '覆盖率',
      value: coverageRateText(s?.covered ?? 0, s?.total ?? 0),
      // 分子分母是数据，直接跟在标签后面比藏在 tooltip 里直观
      hint: `${s?.covered ?? 0} / ${s?.total ?? 0}`,
      inline: true,
    },
    {
      label: '新增接口覆盖率',
      value: s?.new_total ? coverageRateText(s.new_covered, s.new_total) : '-',
      hint: s?.new_total ? `${s.new_covered} / ${s.new_total}` : '本迭代无新增',
      inline: true,
    },
    // 口径说明不是数据，放 tooltip
    { label: '待评审', value: String(s?.pending_review ?? 0), hint: '接口无有效用例', inline: false },
    { label: '本迭代下线', value: String(props.removedTotal), hint: '清单内已删除', inline: false },
  ]
})
</script>

<template>
  <div class="summary-bar">
    <div class="summary-card iteration-card">
      <div class="summary-head">
        <span class="summary-label">当前迭代</span>
        <span v-if="iteration" class="summary-hint">{{ iteration.start_date }} ~ {{ iteration.end_date }}</span>
      </div>
      <div class="summary-value iteration-name">
        <span class="iteration-text">{{ iteration?.name || '-' }}</span>
        <a-tag v-if="iteration" :color="daysLeftColor" size="small">
          {{ daysLeftText }}
        </a-tag>
      </div>
      <div v-if="env" class="summary-env">
        取数环境：{{ env.name }}
      </div>
    </div>
    <div v-for="metric in metrics" :key="metric.label" class="summary-card">
      <div class="summary-head">
        <a-tooltip v-if="metric.hint && !metric.inline" :content="metric.hint">
          <span class="summary-label summary-label-tip">{{ metric.label }}</span>
        </a-tooltip>
        <span v-else class="summary-label">{{ metric.label }}</span>
        <span v-if="metric.inline && metric.hint" class="summary-hint">{{ metric.hint }}</span>
      </div>
      <div class="summary-value">
        {{ metric.value }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.summary-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
.summary-card {
  flex: 1 1 140px;
  min-width: 140px;
  padding: 8px 12px;
  border: 1px solid var(--color-border-2);
  border-radius: 6px;
  background: var(--color-bg-2);
}
.iteration-card {
  flex: 1.8 1 240px;
}
.summary-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  overflow: hidden;
}
.summary-label {
  flex-shrink: 0;
  color: var(--color-text-3);
  font-size: 12px;
}
.summary-label-tip {
  cursor: help;
  text-decoration: underline dotted var(--color-border-3);
}
.summary-hint {
  overflow: hidden;
  color: var(--color-text-3);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.summary-value {
  margin-top: 2px;
  color: var(--color-text-1);
  font-size: 22px;
  font-weight: 600;
  line-height: 1.25;
}
.iteration-name {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
}
.iteration-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.summary-env {
  margin-top: 2px;
  overflow: hidden;
  color: var(--color-text-3);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
