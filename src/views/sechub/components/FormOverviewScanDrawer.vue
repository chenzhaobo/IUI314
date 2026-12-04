<script setup lang="ts">
/** 表单概览/结果 → F3 元数据配置检查明细（内容与结果流水共用 FormF3DetailPanel）。 */
import FormF3DetailPanel from './FormF3DetailPanel.vue'

const props = withDefaults(defineProps<{
  formNumber: string
  envId?: string
  productLine?: string
}>(), { envId: '', productLine: '' })

const visible = defineModel<boolean>('visible', { required: true })
</script>

<template>
  <a-drawer
    v-model:visible="visible"
    :width="960"
    :footer="false"
    :title="`F3 元数据检查：${props.formNumber}`"
    unmount-on-close
  >
    <FormF3DetailPanel :form-number="formNumber" :env-id="envId" />
  </a-drawer>
</template>

<style scoped>
:deep(.arco-drawer-body) { background: var(--color-fill-2); padding: 16px; }
</style>
