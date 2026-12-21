<script setup lang="ts">
import { Message } from '@arco-design/web-vue'
import { computed, ref, watch } from 'vue'
import { ApiPerfBenchmark, ApiPerfEnv, ApiPerfLoadNode } from '@/api/apis'
import { postAction, useGet } from '@/hooks'

interface EnvRow {
  id: string
  env_name: string
  env_code: string
}

interface LoadNodeRow {
  id: string
  node_name: string
  host_ip: string
  status: string
}

interface RerunResult {
  task_id: string
  mode: string
  scripts: Array<{ script_code: string, txn_codes: string[] }>
  skipped_txn_codes: string[]
}

const props = defineProps<{ txnCodes: string[], iterationId?: string }>()
const emit = defineEmits<{ submitted: [taskId: string] }>()
const visible = defineModel<boolean>('visible', { required: true })
const envId = ref('')
const loadNodeId = ref('')
const mode = ref<'normal' | 'stability'>('normal')
const timeoutSec = ref<number | undefined>(1800)
const submitting = ref(false)
const result = ref<RerunResult | null>(null)

const envPayload = ref<Record<string, unknown>>({ page_num: 1, page_size: 100, status: '1' })
const envRequest = useGet<{ list?: EnvRow[] }>(ApiPerfEnv.getList, envPayload, { immediate: false })
const nodePayload = ref<Record<string, unknown>>({ page_num: 1, page_size: 100 })
const nodeRequest = useGet<{ list?: LoadNodeRow[] }>(ApiPerfLoadNode.getList, nodePayload, { immediate: false })

const envOptions = computed(() => (envRequest.data.value?.list || []).map(e => ({ label: `${e.env_name} (${e.env_code})`, value: e.id })))
const nodeOptions = computed(() => (nodeRequest.data.value?.list || [])
  .filter(n => n.status === 'online')
  .map(n => ({ label: `${n.node_name} (${n.host_ip})`, value: n.id })))

const selectedLabel = computed(() => `已选 ${props.txnCodes.length} 个事务`)

watch(visible, async (open) => {
  if (!open)
    return
  result.value = null
  mode.value = 'normal'
  timeoutSec.value = 1800
  loadNodeId.value = ''
  await Promise.all([envRequest.execute(), nodeRequest.execute()])
  if (!envId.value && envOptions.value.length)
    envId.value = envOptions.value[0].value
})

watch(mode, (val) => {
  if (val === 'stability' && !timeoutSec.value)
    timeoutSec.value = 1800
})

async function submit() {
  if (!props.txnCodes.length) {
    Message.warning('请选择要重跑的事务')
    return
  }
  if (!envId.value) {
    Message.warning('请选择执行环境')
    return
  }
  submitting.value = true
  try {
    const res = await postAction<RerunResult>(ApiPerfBenchmark.rerun, {
      txn_codes: props.txnCodes,
      iteration_id: props.iterationId || undefined,
      env_id: envId.value,
      load_node_id: loadNodeId.value || undefined,
      mode: mode.value,
      timeout_sec: timeoutSec.value,
    })
    if (!res || !res.task_id) {
      Message.error('重跑任务创建失败')
      return
    }
    result.value = res
    Message.success(`已创建重跑任务 ${res.task_id}，共 ${res.scripts?.length || 0} 个脚本`)
    emit('submitted', res.task_id)
  }
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <a-modal
    v-model:visible="visible"
    title="重跑选中事务"
    :width="620"
    :ok-loading="submitting"
    :ok-text="result ? '关闭' : '开始重跑'"
    @ok="result ? (visible = false) : submit()"
  >
    <a-alert type="info" class="m-b-12px">
      重跑执行单位是脚本：{{ selectedLabel }} 会先解析到所属脚本；同一脚本只执行一次，跑完后按事务查看新结果。
    </a-alert>
    <a-form :model="{ envId, loadNodeId, mode, timeoutSec }" layout="vertical">
      <a-form-item label="执行环境" required>
        <a-select v-model="envId" :options="envOptions" placeholder="选择被测环境" allow-search />
      </a-form-item>
      <a-form-item label="执行机">
        <a-select v-model="loadNodeId" :options="nodeOptions" placeholder="留空=本地执行" allow-clear />
      </a-form-item>
      <a-form-item label="重跑模式">
        <a-radio-group v-model="mode" type="button">
          <a-radio value="normal">
            普通重跑
          </a-radio>
          <a-radio value="stability">
            稳定重跑（完整循环/不早停）
          </a-radio>
        </a-radio-group>
      </a-form-item>
      <a-form-item label="超时(秒)">
        <a-input-number v-model="timeoutSec" :min="60" :step="60" placeholder="默认 1800" style="width: 180px" />
      </a-form-item>
    </a-form>
    <template v-if="result">
      <a-divider />
      <a-descriptions :column="1" size="small">
        <a-descriptions-item label="任务 ID">
          {{ result.task_id }}
        </a-descriptions-item>
        <a-descriptions-item label="模式">
          {{ result.mode === 'stability' ? '稳定重跑' : '普通重跑' }}
        </a-descriptions-item>
        <a-descriptions-item label="脚本数">
          {{ result.scripts?.length || 0 }}
        </a-descriptions-item>
        <a-descriptions-item label="未映射事务">
          {{ result.skipped_txn_codes?.length ? result.skipped_txn_codes.join('、') : '无' }}
        </a-descriptions-item>
      </a-descriptions>
    </template>
  </a-modal>
</template>
