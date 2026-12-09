<script setup lang="ts">
/** 表单自动化回归：批量选择表单 + F1/F2/F4/F3 发起一次表单测试运行。 */
import { Message } from '@arco-design/web-vue'
import { computed, ref, watch } from 'vue'
import { ApiMetadataEntityMeta } from '@/api/metadataApis'
import { ApiSecTestEnv } from '@/api/sechubApis'
import { getAction } from '@/hooks'
import { createFormRun, createFormTask, fetchFormRun, updateFormTask } from '../services/formTestService'

interface EnvOption {
  id: string
  env_name?: string | null
  meta_env_id?: string | null
}
interface TaskRecord {
  id: string
  name?: string
  sec_env_id?: string
  env_id?: string
  dimension?: string
  scope_values?: string[]
  time_range?: string | null
  form_numbers?: string[]
  test_items?: string[]
}

const props = defineProps<{
  visible: boolean
  initialFormNumbers?: string[]
  initialEnvId?: string
  /** run=一次性运行；task=创建/编辑可复用任务 */
  mode?: 'run' | 'task'
  /** 传入任务则为编辑 */
  task?: TaskRecord | null
}>()
const emit = defineEmits<{
  'update:visible': [boolean]
  'completed': [id: string]
}>()

const ITEMS = [
  { value: 'f1_perm', label: 'F1 表单打开权限' },
  { value: 'f2_inject', label: 'F2 字段注入（XSS/SQLi/Java反射）' },
  { value: 'f4_url', label: 'F4 URL 直达越权' },
  { value: 'f3_meta', label: 'F3 元数据检查' },
]
const DEFAULT_SELECTED = ['f1_perm', 'f2_inject', 'f4_url', 'f3_meta']
const envs = ref<EnvOption[]>([])
const secEnvId = ref('')
const formsText = ref('')
const taskName = ref('')
const dimension = ref('project_group')
const scopeValues = ref<string[]>([])
const scopeOptions = ref<Array<{ value: string, label: string }>>([])
const scopeLoading = ref(false)
const timeMode = ref<'all' | 'since' | 'quarter' | 'month' | 'days'>('all')
const timeSince = ref('')
const timeDays = ref(30)
const editingId = computed(() => props.task?.id || '')
const selected = ref<string[]>(ITEMS.map(item => item.value))
const running = ref(false)
const statusText = ref('')
const progress = ref(0)
const formCount = computed(() => parseForms(formsText.value).length)
const DIMENSIONS = [
  { value: 'project_group', label: '项目组' },
  { value: 'business_area', label: '业务领域' },
  { value: 'product_domain', label: '产品领域' },
  { value: 'cloud', label: '云' },
  { value: 'app', label: '应用' },
]
const metaEnvId = computed(() => envs.value.find(env => env.id === secEnvId.value)?.meta_env_id || '')
const timeRangeToken = computed<string | undefined>(() => {
  if (timeMode.value === 'all')
    return undefined
  if (timeMode.value === 'since')
    return timeSince.value ? `since:${timeSince.value}` : undefined
  if (timeMode.value === 'days')
    return timeDays.value > 0 ? `days:${timeDays.value}` : undefined
  return timeMode.value
})
const modalTitle = computed(() => {
  if (editingId.value)
    return '编辑表单测试任务'
  return props.mode === 'task' ? '新建表单测试任务' : '新建表单测试'
})
const okText = computed(() => {
  if (editingId.value)
    return '保存'
  return props.mode === 'task' ? '创建任务' : '开始测试'
})

function applyTimeRange(raw?: string | null) {
  const value = String(raw || '').trim()
  if (value.startsWith('since:')) {
    timeMode.value = 'since'
    timeSince.value = value.slice(6)
    return
  }
  if (value === 'quarter' || value === 'month') {
    timeMode.value = value
    return
  }
  if (value.startsWith('days:')) {
    timeMode.value = 'days'
    timeDays.value = Number(value.slice(5)) || 30
    return
  }
  timeMode.value = 'all'
}

function parseForms(raw: string): string[] {
  const values = raw.split(/[\s,，;；]+/).map(value => value.trim()).filter(Boolean)
  return [...new Set(values)].slice(0, 50)
}

async function loadEnvs() {
  const res = await getAction<{ list?: EnvOption[] }>(ApiSecTestEnv.getList, { page_num: 1, page_size: 200 })
  envs.value = res?.list || []
  if (!secEnvId.value) {
    const matched = props.initialEnvId ? envs.value.find(env => env.meta_env_id === props.initialEnvId) : undefined
    secEnvId.value = matched?.id || envs.value[0]?.id || ''
  }
}

watch(() => props.visible, async (visible) => {
  if (!visible)
    return
  const task = props.task
  formsText.value = (task?.form_numbers?.length ? task.form_numbers : props.initialFormNumbers || []).join('\n')
  taskName.value = task?.name || ''
  selected.value = task?.test_items?.length ? [...task.test_items] : [...DEFAULT_SELECTED]
  secEnvId.value = task?.sec_env_id || ''
  statusText.value = ''
  dimension.value = task?.dimension && !['all', 'recent'].includes(task.dimension) ? task.dimension : 'project_group'
  scopeValues.value = [...(task?.scope_values || [])]
  applyTimeRange(task?.time_range || (task?.dimension === 'recent' ? task.scope_values?.[0] : ''))
  if (task?.dimension === 'recent')
    scopeValues.value = []
  await loadEnvs()
  void loadScopeOptions()
})

async function loadScopeOptions() {
  if (!metaEnvId.value) {
    scopeOptions.value = []
    return
  }
  scopeLoading.value = true
  try {
    const res = await getAction<Array<{ value: string, label: string }>>(ApiMetadataEntityMeta.options, {
      level: dimension.value,
      env_id: metaEnvId.value,
    })
    scopeOptions.value = Array.isArray(res) ? res : []
  }
  finally {
    scopeLoading.value = false
  }
}

watch([metaEnvId, dimension], () => {
  if (props.visible)
    void loadScopeOptions()
})

function close() {
  emit('update:visible', false)
}

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function submit() {
  const forms = parseForms(formsText.value)
  const scope = scopeValues.value
  const timeRange = timeRangeToken.value
  if (!secEnvId.value) {
    Message.warning('请选择测试环境')
    return
  }
  if (timeMode.value === 'since' && !timeRange) {
    Message.warning('请选择起始日期')
    return
  }
  if (timeMode.value === 'days' && !timeRange) {
    Message.warning('请输入最近天数')
    return
  }
  if (!forms.length && !scope.length && !timeRange) {
    Message.warning('请填写表单编码，或选择表单范围/时间范围')
    return
  }
  if (props.mode === 'task' && !taskName.value.trim()) {
    Message.warning('请填写任务名称')
    return
  }
  if (!selected.value.length) {
    Message.warning('至少选择一个测试项')
    return
  }
  const payload = {
    name: taskName.value.trim(),
    sec_env_id: secEnvId.value,
    form_numbers: forms,
    dimension: scope.length ? dimension.value : undefined,
    scope_values: scope,
    time_range: timeRange,
    test_items: selected.value,
  }
  running.value = true
  statusText.value = props.mode === 'task' ? (editingId.value ? '正在保存任务…' : '正在创建任务…') : '已提交，等待执行…'
  try {
    if (props.mode === 'task') {
      if (editingId.value) {
        const updated = await updateFormTask(editingId.value, payload)
        if (updated) {
          Message.success('任务已更新')
          emit('completed', editingId.value)
          close()
        }
        return
      }
      const task = await createFormTask(payload)
      if (task?.task_id) {
        Message.success('任务已创建，可在列表中执行')
        emit('completed', task.task_id)
        close()
      }
      return
    }
    const res = await createFormRun(payload)
    if (!res?.run_id)
      return
    for (let i = 0; i < 150; i++) {
      await sleep(2000)
      const run = await fetchFormRun(res.run_id)
      if (!run)
        break
      const expected = forms.length * selected.value.filter(item => item !== 'f3_meta').length
      progress.value = expected > 0
        ? Math.min(99, Math.round((run.result_count / expected) * 100))
        : Math.min(95, run.result_count * 5)
      statusText.value = `执行中：${run.status}（${run.result_count} 项）`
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
    :title="modalTitle"
    :ok-loading="running"
    :ok-text="okText"
    @ok="submit"
    @cancel="close"
  >
    <a-form :model="{}" layout="vertical">
      <a-form-item v-if="mode === 'task'" label="任务名称">
        <a-input v-model="taskName" placeholder="如：财务共享表单回归" />
      </a-form-item>
      <a-form-item label="测试环境">
        <a-select v-model="secEnvId" placeholder="选择测试环境" @change="scopeValues = []">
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
          已识别 {{ formCount }} 个表单；也可用下方表单范围/时间范围批量圈定。F1/F2/F4/F3 均按选中的表单执行，F3 只扫描本次范围内的表单。
        </div>
      </a-form-item>
      <a-form-item label="表单范围">
        <div class="scope-row">
          <a-select v-model="dimension" style="width: 130px" @change="scopeValues = []">
            <a-option v-for="item in DIMENSIONS" :key="item.value" :value="item.value">
              {{ item.label }}
            </a-option>
          </a-select>
          <a-select
            v-model="scopeValues"
            multiple
            allow-clear
            :loading="scopeLoading"
            placeholder="按维度选择范围（可多选）"
            style="flex: 1"
          >
            <a-option v-for="option in scopeOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </a-option>
          </a-select>
        </div>
      </a-form-item>
      <a-form-item label="时间范围">
        <div class="scope-row">
          <a-select v-model="timeMode" style="width: 130px">
            <a-option value="all">
              不限
            </a-option>
            <a-option value="since">
              从某一天起
            </a-option>
            <a-option value="quarter">
              本季度
            </a-option>
            <a-option value="month">
              本月
            </a-option>
            <a-option value="days">
              最近 N 天
            </a-option>
          </a-select>
          <a-date-picker
            v-if="timeMode === 'since'"
            v-model="timeSince"
            value-format="YYYY-MM-DD"
            placeholder="选择起始日期"
            style="flex: 1"
          />
          <a-input-number
            v-else-if="timeMode === 'days'"
            v-model="timeDays"
            :min="1"
            :max="3650"
            style="flex: 1"
          />
          <span v-else-if="timeMode === 'quarter'" class="hint inline">
            从本季度第一天起
          </span>
          <span v-else-if="timeMode === 'month'" class="hint inline">
            从本月第一天起
          </span>
          <span v-else class="hint inline">
            不限制新增/修改时间
          </span>
        </div>
        <div class="hint">
          与表单范围取交集，按表单在苍穹（源库）的最后修改时间过滤；默认不限。
        </div>
      </a-form-item>
      <a-form-item label="测试项">
        <a-checkbox-group v-model="selected" :options="ITEMS" />
      </a-form-item>
      <a-progress v-if="running" :percent="progress / 100" :status="running ? 'normal' : 'success'" />
      <a-alert v-if="statusText" type="info" :show-icon="true">
        {{ statusText }}
      </a-alert>
    </a-form>
  </a-modal>
</template>

<style scoped>
.hint { margin-top: 6px; color: var(--color-text-3); font-size: 12px; }
.hint.inline { margin-top: 0; align-self: center; }
.scope-row { display: flex; gap: 8px; width: 100%; margin-top: 8px; }
</style>
