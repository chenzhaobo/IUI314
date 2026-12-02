<script setup lang="ts">
import type { FormOverviewItemRow } from '@/types/sechub-test-results'
/**
 * 单表单测试发起：F1 表单权限 / F2 字段注入 / F4 URL 直达 / F3 元数据检查。
 * F3 只扫描当前表单，结果写配置检查项。
 */
import { Message } from '@arco-design/web-vue'
import { computed, ref, watch } from 'vue'
import { createFormRun, fetchFormRun } from '../services/formTestService'

const props = defineProps<{
  visible: boolean
  row: FormOverviewItemRow | null
}>()
const emit = defineEmits<{
  'update:visible': [boolean]
  'completed': [runId: string]
}>()

const ITEMS = [
  { value: 'f1_perm', label: 'F1 表单打开权限' },
  { value: 'f2_inject', label: 'F2 字段注入（XSS/SQLi/Java反射）' },
  { value: 'f4_url', label: 'F4 URL 直达越权' },
  { value: 'f3_meta', label: 'F3 元数据检查' },
]
const DEFAULT_SELECTED = ['f1_perm', 'f2_inject', 'f4_url', 'f3_meta']
const selected = ref<string[]>(ITEMS.map(item => item.value))
const running = ref(false)
const polling = ref(false)
const statusText = ref('')
const progress = ref(0)
const envText = computed(() => String(props.row?.env_name || props.row?.env_id || '--'))
const formText = computed(() => String(props.row?.form_number || ''))

watch(() => props.visible, (visible) => {
  if (visible && !polling.value) {
    selected.value = [...DEFAULT_SELECTED]
    running.value = false
    statusText.value = ''
    progress.value = 0
  }
})

function close() {
  emit('update:visible', false)
}

function minimize() {
  close()
  Message.info('测试已转入后台执行，可在「表单测试结果」查看进度')
}

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function submit() {
  if (!props.row)
    return
  if (!selected.value.length) {
    Message.warning('至少选择一个测试项')
    return
  }
  running.value = true
  statusText.value = '已提交，等待执行…'
  try {
    const res = await createFormRun({
      env_id: props.row.env_id || undefined,
      product_line: props.row.product_line || undefined,
      form_numbers: [props.row.form_number],
      test_items: selected.value,
    })
    if (!res?.run_id)
      return
    polling.value = true
    const dynamicCount = selected.value.filter(item => item !== 'f3_meta').length
    const hasF3 = selected.value.includes('f3_meta')
    for (let i = 0; i < 150; i++) {
      await sleep(2000)
      const run = await fetchFormRun(res.run_id)
      if (!run)
        break
      if (dynamicCount > 0) {
        progress.value = Math.min(99, Math.round((run.result_count / dynamicCount) * 100))
        statusText.value = `执行中：${run.status}（${run.result_count} / ${dynamicCount} 项）`
      }
      else {
        statusText.value = '正在执行 F3 元数据检查…'
      }
      if (run.status !== 'pending' && run.status !== 'running') {
        if (dynamicCount === 0 && hasF3) {
          Message.success('F3 元数据检查完成，可点击 F3 标签查看操作级结果')
        }
        else {
          const summary = `PASS ${run.pass_cnt} / FAIL ${run.fail_cnt} / REVIEW ${run.review_cnt} / BLOCKED ${run.block_cnt} / ERROR ${run.error_cnt}`
          if (run.fail_cnt > 0 || run.error_cnt > 0)
            Message.warning(`表单测试完成：${summary}`)
          else
            Message.success(`表单测试完成：${summary}`)
        }
        emit('completed', res.run_id)
        close()
        return
      }
    }
    Message.warning('表单测试仍在执行，可稍后在表单测试结果查看')
  }
  finally {
    running.value = false
    polling.value = false
  }
}
</script>

<template>
  <a-modal
    :visible="visible"
    title="测试此表单"
    :footer="false"
    :mask-closable="true"
    :closable="true"
    @cancel="close"
  >
    <a-descriptions :column="1" bordered size="small">
      <a-descriptions-item label="表单">
        {{ formText }} {{ row?.entity_name || '' }}
      </a-descriptions-item>
      <a-descriptions-item label="环境">
        {{ envText }}
      </a-descriptions-item>
    </a-descriptions>
    <div class="section">
      <div class="label">
        测试项
      </div>
      <a-checkbox-group v-model="selected" :options="ITEMS" />
      <div class="hint">
        F3 只扫描当前表单；F1/F2/F4 也按当前表单执行。
      </div>
    </div>
    <a-progress
      v-if="running || polling"
      :percent="progress / 100"
      :status="polling ? 'normal' : 'success'"
      :show-text="true"
    />
    <a-alert v-if="statusText" type="info" :show-icon="true">
      {{ statusText }}
    </a-alert>
    <div class="modal-footer">
      <span v-if="running || polling" class="footer-hint">测试在后台继续执行，收起后可在「表单测试结果」查看</span>
      <a-button v-if="running || polling" @click="minimize">
        收起
      </a-button>
      <template v-else>
        <a-button @click="close">
          取消
        </a-button>
        <a-button type="primary" @click="submit">
          开始测试
        </a-button>
      </template>
    </div>
  </a-modal>
</template>

<style scoped>
.section { margin-top: 16px; }
.label { margin-bottom: 8px; color: var(--color-text-2); font-weight: 600; }
.hint { margin-top: 8px; color: var(--color-text-3); font-size: 12px; }
.modal-footer { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 18px; }
.footer-hint { margin-right: auto; color: var(--color-text-3); font-size: 12px; }
</style>
