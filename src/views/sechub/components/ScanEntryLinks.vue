<script setup lang="ts">
/**
 * 自动化回归入口（整组隐藏后的唯一入口）：套件与扫描任务已合并为同页 Tab。
 */
import { toSuite } from '../composables/secNavigation'
</script>

<template>
  <div class="scan-entry">
    <router-link class="scan-entry-link" :to="toSuite()">
      自动化回归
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