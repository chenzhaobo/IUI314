<script setup lang="ts">
/** 表单自动化回归：批量选择表单 + F1/F2/F4 发起一次表单测试运行。 */
import { Message } from '@arco-design/web-vue'
import { computed, ref, watch } from 'vue'
import { ApiSecTestEnv } from '@/api/sechubApis'
import { getAction } from '@/hooks'
import { createFormRun, fetchFormRun } from '../services/formTestService'

interface EnvOption {
  id: string
  env_name?: string | null
  meta_env_id?: string | null
}

const props = defineProps<{ visible: boolean }>()
const emit = defineEmits<{
  'update:visible': [boolean]
  'completed': [runId: string]
}>()

const ITEMS = [
  { value: 'f1_perm', label: 'F1 表单打开权限' },
  { value: 'f2_inject', label: 'F2 字段注入（XSS/SQLi/Java反射）' },
  { value: 'f4_url', label: 'F4 URL 直达越权' },
]
const envs = ref<EnvOption[]>([])
const secEnvId = ref('')
const formsText = ref('')
const selected = ref<string[]>(ITEMS.map(item => item.value))
const running = ref(false)
const statusText = ref('')
const formCount = computed(() => parseForms(formsText.value).length)

function parseForms(raw: string): string[] {
  const values = raw.split(/[\s,，;；]+/).map(value => value.trim()).filter(Boolean)
  return [...new Set(values)].slice(0, 50)
}

async function loadEnvs() {
  const res = await getAction<{ list?: EnvOption[] }>(ApiSecTestEnv.getList, { page_num: 1, page_size: 200 })
  envs.value = res?.list || []
  if (!secEnvId.value)
    secEnvId.value = envs.value[0]?.id || ''
}

watch(() => props.visible, (visible) => {
  if (!visible)
    return
  formsText.value = ''
  selected.value = ITEMS.map(item => item.value)
  statusText.value = ''
  void loadEnvs()
})

function close() {
  emit('update:visible', false)
}

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function submit() {
  const forms = parseForms(formsText.value)
  if (!secEnvId.value) {
    Message.warning('请选择测试环境')
    return
  }
  if (!forms.length) {
    Message.warning('请填写至少一个表单编码（逗号/空格/换行分隔）')
    return
  }
  if (!selected.value.length) {
    Message.warning('至少选择一个测试项')
    return
  }
  running.value = true
  statusText.value = '已提交，等待执行…'
  try {
    const res = await createFormRun({
      sec_env_id: secEnvId.value,
      form_numbers: forms,
      test_items: selected.value,
    })
    if (!res?.run_id)
      return
    for (let i = 0; i < 150; i++) {
      await sleep(2000)
      const run = await fetchFormRun(res.run_id)
      if (!run)
        break
      statusText.value = `执行中：${run.status}（${run.total_cases} 项）`
      if (run.status !== 'pending' && run.status !== 'running') {
        Message.success(`表单测试完成：PASS ${run.pass_cnt} / FAIL ${run.fail_cnt} / REVIEW ${run.review_cnt}`)
        emit('completed', res.run_id)
        close()
        return
      }
    }
    Message.warning('表单测试仍在执行，可稍后在运行列表查看')
  }
  finally {
    running.value = false
  }
}
</script>

<template>
  <a-modal
    :visible="visible"
    title="新建表单测试"
    :ok-loading="running"
    ok-text="开始测试"
    @ok="submit"
    @cancel="close"
  >
    <a-form :model="{}" layout="vertical">
      <a-form-item label="测试环境">
        <a-select v-model="secEnvId" placeholder="选择测试环境">
          <a-option v-for="env in envs" :key="env.id" :value="env.id">
            {{ env.env_name || env.id }}
          </a-option>
        </a-select>
      </a-form-item>
      <a-form-item label="表单编码">
        <a-textarea
          v-model="formsText"
          placeholder="每行一个或逗号分隔，最多 50 个"
          :auto-size="{ minRows: 3, maxRows: 8 }"
        />
        <div class="hint">
          已识别 {{ formCount }} 个表单；F1/F2/F4 按表单执行，F3 元数据检查不随单次运行执行。
        </div>
      </a-form-item>
      <a-form-item label="测试项">
        <a-checkbox-group v-model="selected" :options="ITEMS" />
      </a-form-item>
      <a-alert v-if="statusText" type="info" :show-icon="true">
        {{ statusText }}
      </a-alert>
    </a-form>
  </a-modal>
</template>

<style scoped>
.hint { margin-top: 6px; color: var(--color-text-3); font-size: 12px; }
</style>
