<script setup lang="ts">
import { Message } from '@arco-design/web-vue'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ApiPerfEnv, ApiPerfIteration, ApiPerfLoadNode, ApiPerfRun } from '@/api/apis'
import { postAction, useGet } from '@/hooks'
import { PERF_REPORT_PATH, PERF_RUN_PATH } from '../routes'

interface ScriptRef {
  id: string
  name: string
  code?: string
}

interface EnvRow {
  id: string
  env_name: string
  env_code?: string
}

interface IterRow {
  id: string
  name: string
  code?: string
}

interface LoadNodeRow {
  id: string
  node_name: string
  host_ip: string
  status: string
}

interface TriggerForm {
  env_id: string
  iteration_id: string
  load_node_id: string
  threads: number | undefined
  rampup: number | undefined
  loops: number | undefined
  duration: number | undefined
  timeout_sec: number | undefined
  extra_props: string
}

const props = defineProps<{ script: ScriptRef | null }>()
const emit = defineEmits<{ triggered: [runId: string] }>()
const visible = defineModel<boolean>('visible', { required: true })
const router = useRouter()

const envPayload = ref<Record<string, unknown>>({ page_num: 1, page_size: 100, status: '1' })
const iterPayload = ref<Record<string, unknown>>({ page_num: 1, page_size: 100, status: '1' })
const nodePayload = ref<Record<string, unknown>>({ page_num: 1, page_size: 100 })

const envRequest = useGet<{ list?: EnvRow[] }>(ApiPerfEnv.getList, envPayload, { immediate: false })
const iterRequest = useGet<{ list?: IterRow[] }>(ApiPerfIteration.getList, iterPayload, { immediate: false })
const nodeRequest = useGet<{ list?: LoadNodeRow[] }>(ApiPerfLoadNode.getList, nodePayload, { immediate: false })

const envOptions = computed(() => (envRequest.data.value?.list || []).map(e => ({ label: `${e.env_name}${e.env_code ? ` (${e.env_code})` : ''}`, value: e.id })))
const iterOptions = computed(() => (iterRequest.data.value?.list || []).map(i => ({ label: `${i.name}${i.code ? ` (${i.code})` : ''}`, value: i.id })))
const nodeOptions = computed(() => [
  { label: '本地服务（默认）', value: '' },
  ...(nodeRequest.data.value?.list || [])
    .filter(n => n.status === 'online')
    .map(n => ({ label: `${n.node_name} (${n.host_ip})`, value: n.id })),
])

const form = ref<TriggerForm>(emptyForm())
const submitting = ref(false)
const runId = ref('')

function emptyForm(): TriggerForm {
  return {
    env_id: '',
    iteration_id: '',
    load_node_id: '',
    threads: undefined,
    rampup: undefined,
    loops: undefined,
    duration: undefined,
    timeout_sec: undefined,
    extra_props: '',
  }
}

watch(visible, async (open) => {
  if (!open)
    return
  runId.value = ''
  form.value = emptyForm()
  await Promise.all([envRequest.execute(), iterRequest.execute(), nodeRequest.execute()])
  if (envOptions.value.length)
    form.value.env_id = envOptions.value[0].value
  if (iterOptions.value.length)
    form.value.iteration_id = iterOptions.value[0].value
})

async function submit() {
  if (!props.script?.id) {
    Message.warning('脚本信息缺失，请重新打开')
    return
  }
  if (!form.value.env_id) {
    Message.warning('请选择执行环境')
    return
  }
  submitting.value = true
  try {
    const res = await postAction<string>(ApiPerfRun.trigger, {
      script_id: props.script.id,
      env_id: form.value.env_id,
      iteration_id: form.value.iteration_id || undefined,
      load_node_id: form.value.load_node_id || undefined,
      threads: form.value.threads,
      rampup: form.value.rampup,
      loops: form.value.loops,
      duration: form.value.duration,
      timeout_sec: form.value.timeout_sec,
      extra_props: form.value.extra_props.trim() || undefined,
    })
    if (!res)
      return
    runId.value = res
    Message.success('已触发执行，可在单次压测或报告管理查看结果')
    emit('triggered', res)
  }
  finally {
    submitting.value = false
  }
}

async function handleBeforeOk(): Promise<boolean> {
  if (runId.value)
    return true
  await submit()
  return false
}

function goRunList() {
  if (!props.script)
    return
  visible.value = false
  router.push({ path: PERF_RUN_PATH, query: { script_id: props.script.id } })
}

function goReportList() {
  if (!props.script)
    return
  visible.value = false
  router.push({ path: PERF_REPORT_PATH, query: { script_id: props.script.id } })
}
</script>

<template>
  <a-modal
    v-model:visible="visible"
    :title="`触发测试 - ${script?.name || ''}`"
    :width="580"
    :ok-loading="submitting"
    :ok-text="runId ? '关闭' : '开始测试'"
    :on-before-ok="handleBeforeOk"
  >
    <a-alert type="info" class="m-b-12px">
      将按当前脚本生成一条手动执行记录；执行中的状态和日志在「单次压测」查看，完成后聚合报告在「报告管理」查看。
      <template v-if="script?.code">
        当前脚本编码：{{ script.code }}。
      </template>
    </a-alert>
    <a-form :model="form" layout="vertical">
      <a-form-item label="执行环境" required>
        <a-select v-model="form.env_id" :options="envOptions" placeholder="选择被测环境" allow-search />
      </a-form-item>
      <a-row :gutter="16">
        <a-col :span="12">
          <a-form-item label="关联迭代">
            <a-select v-model="form.iteration_id" :options="iterOptions" placeholder="选择迭代" allow-clear allow-search />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="执行机">
            <a-select v-model="form.load_node_id" :options="nodeOptions" placeholder="选择执行机" />
          </a-form-item>
        </a-col>
      </a-row>
      <a-row :gutter="16">
        <a-col :span="12">
          <a-form-item label="线程数">
            <a-input-number v-model="form.threads" :min="1" placeholder="覆盖默认值" />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="Ramp-up(秒)">
            <a-input-number v-model="form.rampup" :min="0" placeholder="覆盖默认值" />
          </a-form-item>
        </a-col>
      </a-row>
      <a-row :gutter="16">
        <a-col :span="12">
          <a-form-item label="循环次数">
            <a-input-number v-model="form.loops" :min="1" placeholder="覆盖默认值" />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="持续时间(秒)">
            <a-input-number v-model="form.duration" :min="0" placeholder="0=不限" />
          </a-form-item>
        </a-col>
      </a-row>
      <a-form-item label="超时(秒)">
        <a-input-number v-model="form.timeout_sec" :min="10" :step="60" placeholder="留空使用默认超时" style="width: 220px" />
      </a-form-item>
      <a-form-item label="额外JMeter属性">
        <a-input v-model="form.extra_props" placeholder="key1=value1,key2=value2（覆盖环境同名参数）" />
      </a-form-item>
    </a-form>
    <template v-if="runId">
      <a-divider />
      <a-descriptions :column="1" size="small">
        <a-descriptions-item label="执行记录 ID">
          {{ runId }}
        </a-descriptions-item>
        <a-descriptions-item label="结果查看">
          执行状态见「单次压测」，完成后报告见「报告管理」
        </a-descriptions-item>
      </a-descriptions>
      <a-space style="margin-top: 12px">
        <a-button type="primary" @click="goRunList">
          查看执行记录
        </a-button>
        <a-button @click="goReportList">
          查看报告管理
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>
