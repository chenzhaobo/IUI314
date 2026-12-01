<script setup lang="ts">
import type { FormRunResultDetail } from '@/types/sechub-test-results'
import { computed, ref, watch } from 'vue'
import { formatTime } from '@/hooks'
import { fetchFormRunResultDetail } from '../services/formTestService'

const props = defineProps<{
  visible: boolean
  resultId: string
}>()
const emit = defineEmits<{ 'update:visible': [boolean] }>()

const loading = ref(false)
const error = ref('')
const data = ref<FormRunResultDetail | null>(null)
const evidenceText = computed(() => {
  if (data.value?.evidence == null)
    return ''
  try {
    return JSON.stringify(data.value.evidence, null, 2)
  }
  catch {
    return String(data.value.evidence)
  }
})

watch(() => props.visible, async (visible) => {
  if (!visible)
    return
  loading.value = true
  error.value = ''
  data.value = null
  try {
    if (props.resultId)
      data.value = await fetchFormRunResultDetail(props.resultId)
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : '读取表单测试证据失败'
  }
  finally {
    loading.value = false
  }
})
</script>

<template>
  <a-drawer
    :visible="visible"
    title="表单测试证据"
    width="640"
    @cancel="emit('update:visible', false)"
  >
    <a-spin :loading="loading" style="width: 100%">
      <a-alert v-if="error" type="error">
        {{ error }}
      </a-alert>
      <template v-else-if="data">
        <a-descriptions :column="2" bordered size="small">
          <a-descriptions-item label="表单" :span="2">
            {{ data.form_number }} {{ data.form_name || '' }}
          </a-descriptions-item>
          <a-descriptions-item label="测试项">
            {{ data.test_item }}
          </a-descriptions-item>
          <a-descriptions-item label="判定">
            {{ data.verdict }}
          </a-descriptions-item>
          <a-descriptions-item label="执行时间">
            {{ formatTime(data.tested_at) }}
          </a-descriptions-item>
          <a-descriptions-item label="运行">
            {{ data.run_name || data.run_id }}
          </a-descriptions-item>
          <a-descriptions-item label="HTTP / 耗时">
            {{ data.http_status ?? '--' }} / {{ data.elapsed_ms != null ? `${data.elapsed_ms} ms` : '--' }}
          </a-descriptions-item>
        </a-descriptions>
        <a-divider>说明</a-divider>
        <pre class="text-block">{{ data.detail || '--' }}</pre>
        <a-divider>证据 JSON</a-divider>
        <pre class="text-block">{{ evidenceText || '--' }}</pre>
      </template>
    </a-spin>
  </a-drawer>
</template>

<style scoped>
.text-block {
  max-height: 360px;
  margin: 0;
  padding: 8px;
  overflow: auto;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
  background: var(--color-fill-1);
  border-radius: 4px;
}
</style>
