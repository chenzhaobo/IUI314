<script setup lang="ts">
/**
 * 安全测试 → 自动化回归（单页容器）
 *
 * 回归套件是主视图，扫描任务是单环境执行单元，作为同页 Tab。
 * 路由名必须保持 regression-suites（keep-alive 按 route.name 匹配）。
 * 切 Tab 不写 query：app-main.vue 以 route.fullPath 作 key，写 query 会整页重挂。
 */
import { ref } from 'vue'
import { useRoute } from 'vue-router'

import RegressionSuitesPanel from './components/automation/RegressionSuitesPanel.vue'
import ScanTasksPanel from './components/automation/ScanTasksPanel.vue'
import { firstQueryText } from './composables/secNavigation'

// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'regression-suites' })

const props = withDefaults(defineProps<{
  /** 旧路由兜底渲染时可指定初始 Tab；正常路由从 query 推导 */
  initialTab?: 'suites' | 'tasks' | ''
  /** 无 regression-suites 菜单授权的旧路由兜底时隐藏套件页签 */
  showSuites?: boolean
}>(), { initialTab: '', showSuites: true })

const route = useRoute()
const defaultTab = props.initialTab || (route.query.tab === 'tasks' || Boolean(route.query.task_id) ? 'tasks' : 'suites')
const activeTab = ref(props.showSuites ? defaultTab : 'tasks')
const initialSuiteCode = firstQueryText(route.query.suite_code)
const initialTaskId = firstQueryText(route.query.task_id)
</script>

<template>
  <div class="automation-regression">
    <div class="automation-header">
      <a-tabs v-model:active-key="activeTab" size="small" type="line" lazy-load>
        <a-tab-pane v-if="showSuites" key="suites" title="定时任务" />
        <a-tab-pane key="tasks" title="单次任务" />
      </a-tabs>
      <span class="automation-hint">定时任务用于多环境按迭代定时回归；单次任务是单环境执行单元</span>
    </div>
    <div class="automation-body">
      <RegressionSuitesPanel
        v-if="showSuites && activeTab === 'suites'"
        :initial-suite-code="initialSuiteCode"
      />
      <ScanTasksPanel
        v-else
        :initial-task-id="initialTaskId"
      />
    </div>
  </div>
</template>

<style scoped>
.automation-regression {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.automation-header {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 12px;
  padding: 0 8px;
  border-bottom: 1px solid var(--color-border-2);
}

.automation-header :deep(.arco-tabs-nav) {
  margin-bottom: 0;
}

.automation-hint {
  overflow: hidden;
  color: var(--color-text-3);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.automation-body {
  flex: 1 1 auto;
  min-height: 0;
}
</style>
