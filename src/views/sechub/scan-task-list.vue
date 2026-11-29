<script setup lang="ts">
/**
 * 旧「扫描任务」路由兼容壳：任务页已并入 regression-suites 的同页 Tab。
 * 优先重定向到新页面；若当前角色没有 regression-suites 路由授权，
 * 直接内嵌渲染同一页面，避免历史用户点进来 404。
 */
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import RegressionSuitesPage from './regression-suites.vue'

// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'scan-task-list' })

const route = useRoute()
const router = useRouter()
const fallback = ref(false)

onMounted(() => {
  if (router.hasRoute('regression-suites')) {
    void router.replace({
      name: 'regression-suites',
      query: { ...route.query, tab: 'tasks' },
    })
    return
  }
  fallback.value = true
})
</script>

<template>
  <RegressionSuitesPage v-if="fallback" initial-tab="tasks" :show-suites="false" />
  <div v-else />
</template>
