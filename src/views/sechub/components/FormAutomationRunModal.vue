<script setup lang="ts">
/** 表单自动化回归：批量选择表单 + F1/F2/F4/F3 发起一次表单测试运行。 */
import { Message } from '@arco-design/web-vue'
import { computed, ref, watch } from 'vue'
import { ApiMetadataEntityMeta } from '@/api/metadataApis'
import { ApiSecTestEnv } from '@/api/sechubApis'
import { getAction } from '@/hooks'
import { createFormRun, createFormTask, fetchFormRun } from '../services/formTestService'

interface EnvOption {
  id: string
  env_name?: string | null
  meta_env_id?: string | null
}

const props = defineProps<{
  visible: boolean
  initialFormNumbers?: string[]
  initialEnvId?: string
  /** run=一次性运行；task=创建可复用任务 */
  mode?: 'run' | 'task'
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
const DEFAULT_SELECTED = ['f1_perm', 'f2_inject', 'f4_url']
const envs = ref<EnvOption[]>([])
const secEnvId = ref('')
const formsText = ref('')
const taskName = ref('')
const dimension = ref('project_group')
const rangeMode = ref<'dimension' | 'recent'>('dimension')
const scopeValues = ref<string[]>([])
const scopeOptions = ref<Array<{ value: string, label: string }>>([])
const scopeLoading = ref(false)
const recentMode = ref<'since' | 'quarter' | 'month' | 'days'>('month')
const recentSince = ref('')
const recentDays = ref(30)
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
const effectiveDimension = computed(() => rangeMode.value === 'recent' ? 'recent' : dimension.value)
const recentScope = computed<string[]>(() => {
  if (rangeMode.value !== 'recent')
    return scopeValues.value
  if (recentMode.value === 'since')
    return recentSince.value ? [`since:${recentSince.value}`] : []
  if (recentMode.value === 'days')
    return recentDays.value > 0 ? [`days:${recentDays.value}`] : []
  return [recentMode.value]
})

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

watch(() => props.visible, (visible) => {
  if (!visible)
    return
  formsText.value = (props.initialFormNumbers || []).join('\n')
  taskName.value = ''
  selected.value = [...DEFAULT_SELECTED]
  secEnvId.value = ''
  statusText.value = ''
  dimension.value = 'project_group'
  rangeMode.value = 'dimension'
  scopeValues.value = []
  recentMode.value = 'month'
  recentSince.value = ''
  recentDays.value = 30
  void loadEnvs()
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

watch([() => props.visible, metaEnvId, dimension, rangeMode], () => {
  if (props.visible) {
    scopeValues.value = []
    if (rangeMode.value === 'dimension')
      void loadScopeOptions()
  }
})

function close() {
  emit('update:visible', false)
}

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function submit() {
  const forms = parseForms(formsText.value)
  const scope = recentScope.value
  if (!secEnvId.value) {
    Message.warning('请选择测试环境')
    return
  }
  if (rangeMode.value === 'recent' && !scope.length) {
    Message.warning('请选择起始日期或天数')
    return
  }
  if (!forms.length && !scope.length) {
    Message.warning('请填写表单编码，或选择维度范围')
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
  running.value = true
  statusText.value = props.mode === 'task' ? '正在创建任务…' : '已提交，等待执行…'
  try {
    if (props.mode === 'task') {
      const task = await createFormTask({
        name: taskName.value.trim(),
        sec_env_id: secEnvId.value,
        form_numbers: forms,
        dimension: scope.length ? effectiveDimension.value : undefined,
        scope_values: scope,
        test_items: selected.value,
      })
      if (task?.task_id) {
        Message.success('任务已创建，可在列表中执行')
        emit('completed', task.task_id)
        close()
      }
      return
    }
    const res = await createFormRun({
      sec_env_id: secEnvId.value,
      form_numbers: forms,
      dimension: scope.length ? effectiveDimension.value : undefined,
      scope_values: scope,
      test_items: selected.value,
    })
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
    :title="mode === 'task' ? '新建表单测试任务' : '新建表单测试'"
    :ok-loading="running"
    ok-text="开始测试"
    @ok="submit"
    @cancel="close"
  >
    <a-form :model="{}" layout="vertical">
      <a-form-item v-if="mode === 'task'" label="任务名称">
        <a-input v-model="taskName" placeholder="如：财务共享表单回归" />
      </a-form-item>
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
          已识别 {{ formCount }} 个表单；也可用下方表单范围批量圈定。F1/F2/F4/F3 均按选中的表单执行，F3 只扫描本次范围内的表单。
        </div>
      </a-form-item>
      <a-form-item label="表单范围">
        <div class="scope-stack">
          <a-radio-group v-model="rangeMode" type="button" size="small">
            <a-radio value="dimension">
              按维度
            </a-radio>
            <a-radio value="recent">
              最近新增/修改
            </a-radio>
          </a-radio-group>
          <div class="scope-row">
            <template v-if="rangeMode === 'recent'">
              <a-select v-model="recentMode" style="width: 130px">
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
                v-if="recentMode === 'since'"
                v-model="recentSince"
                value-format="YYYY-MM-DD"
                placeholder="选择起始日期"
                style="flex: 1"
              />
              <a-input-number
                v-else-if="recentMode === 'days'"
                v-model="recentDays"
                :min="1"
                :max="3650"
                style="flex: 1"
              />
              <span v-else class="hint inline">
                {{ recentMode === 'quarter' ? '从本季度第一天起' : '从本月第一天起' }}
              </span>
            </template>
            <template v-else>
              <a-select v-model="dimension" style="width: 130px">
                <a-option v-for="item in DIMENSIONS" :key="item.value" :value="item.value">
                  {{ item.label }}
                </a-option>
              </a-select>
              <a-select
                v-model="scopeValues"
                multiple
                allow-clear
                :loading="scopeLoading"
                placeholder="选择范围（可多选）"
                style="flex: 1"
              >
                <a-option v-for="option in scopeOptions" :key="option.value" :value="option.value">
                  {{ option.label }}
                </a-option>
              </a-select>
            </template>
          </div>
          <div v-if="rangeMode === 'recent'" class="hint">
            按表单元数据的创建或更新时间过滤，命中新增或修改过的表单。
          </div>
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
.scope-stack { display: flex; flex-direction: column; width: 100%; }
.scope-row { display: flex; gap: 8px; width: 100%; margin-top: 8px; }
</style>
