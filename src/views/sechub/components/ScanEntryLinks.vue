<script setup lang="ts">
/**
 * 自动化回归入口（撤组降为隐藏页后，结果页保留直达链接）：扫描任务 / 回归套件。
 */
import { toSuite, toTask } from '../composables/secNavigation'
</script>

<template>
  <div class="scan-entry">
    <router-link class="scan-entry-link" :to="toTask()">
      扫描任务
    </router-link>
    <a-divider direction="vertical" />
    <router-link class="scan-entry-link" :to="toSuite()">
      回归套件
    </router-link>
  </div>
</template>

<style scoped>
.scan-entry {
  display: flex;
  align-items: center;
  margin-left: auto;
}
.scan-entry-link {
  color: rgb(var(--link-6));
  font-size: 12px;
}
</style>
