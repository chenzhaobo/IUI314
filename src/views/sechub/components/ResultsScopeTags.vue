<script setup lang="ts">
/**
 * 下钻范围 tag 行（API / 表单测试结果页共用）：逐个可清除，多个时支持一键清空。
 */
import type { ScopeSeedKey, ScopeSeedTag } from '../composables/testResultsRules'

defineProps<{
  tags: ScopeSeedTag[]
}>()

const emit = defineEmits<{
  (e: 'clear', key: ScopeSeedKey): void
  (e: 'clearAll'): void
}>()
</script>

<template>
  <div v-if="tags.length" class="scope-tags">
    <span class="scope-tags-label">下钻范围</span>
    <a-tag
      v-for="tag in tags"
      :key="tag.key"
      closable
      color="arcoblue"
      size="small"
      @close="emit('clear', tag.key)"
    >
      {{ tag.label }}
    </a-tag>
    <a-link v-if="tags.length > 1" class="scope-tags-clear" @click="emit('clearAll')">
      清除全部
    </a-link>
  </div>
</template>

<style scoped>
.scope-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-top: 8px;
}
.scope-tags-label {
  color: var(--color-text-3);
  font-size: 12px;
}
.scope-tags-clear {
  font-size: 12px;
}
</style>
