<script setup lang="ts">
/**
 * 缺陷标记「不处理」弹窗：原因必填，确认后由页面调用 batch/nofix。
 */
import { Message } from '@arco-design/web-vue'
import { ref, watch } from 'vue'

const props = defineProps<{
  count: number
  loading?: boolean
}>()

const emit = defineEmits<{
  (e: 'confirm', reason: string): void
}>()

const visible = defineModel<boolean>('visible', { default: false })

const reason = ref('')

watch(visible, (value) => {
  if (value)
    reason.value = ''
})

function confirm() {
  const trimmed = reason.value.trim()
  if (!trimmed) {
    Message.warning('请填写不处理原因')
    return
  }
  emit('confirm', trimmed)
}
</script>

<template>
  <a-modal
    v-model:visible="visible"
    :closable="!loading"
    :mask-closable="!loading"
    :ok-loading="loading"
    :width="520"
    ok-text="确认不处理"
    title="标记不处理"
    @ok="confirm"
  >
    <a-alert type="info" :show-icon="false" style="margin-bottom: 12px">
      将对已选 {{ props.count }} 条缺陷标记「不处理」，请填写原因（必填）。
    </a-alert>
    <a-form :model="{ reason }" layout="vertical">
      <a-form-item label="不处理原因" required>
        <a-textarea
          v-model="reason"
          :auto-size="{ minRows: 3, maxRows: 8 }"
          placeholder="说明为什么不处理"
        />
      </a-form-item>
    </a-form>
  </a-modal>
</template>
