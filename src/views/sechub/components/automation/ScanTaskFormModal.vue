<script setup lang="ts">
/**
 * 扫描任务新建/编辑弹窗。
 *
 * scope 由两部分组成：
 *   · 表单范围：TaskScopePicker 维护 form_ids（表单类测试唯一消费的范围）
 *   · 高级参数：除 form_ids 外的其他 scope key（并发、上限等），保留原 JSON
 * 保存时合并，避免覆盖存量未知参数。
 */
import type { AiCliAccountOption } from '@/api/aiApis'
import { Message } from '@arco-design/web-vue'
import { computed, reactive, ref, watch } from 'vue'

import { ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
import { formatTime, postAction, putAction } from '@/hooks'
import { validateCron } from '@/utils/cron'
import { FORM_SCOPE_TEST_TYPES, SCAN_TEST_TYPE_OPTIONS } from '../../composables/scanTaskMeta'
import { mergeTaskScope, parseScopeRest, parseTaskScope, stringifyScopeRest } from '../../composables/taskScope'
import TaskScheduleFields from '../TaskScheduleFields.vue'
import TaskScopePicker from './TaskScopePicker.vue'

const props = withDefaults(defineProps<{
  visible: boolean
  task?: Record<string, any> | null
  envOptions: Array<{ value: string, label: string }>
  accountOptions: AiCliAccountOption[]
}>(), { task: null })

const emit = defineEmits<{
  (e: 'update:visible', visible: boolean): void
  (e: 'saved'): void
}>()

const form = reactive({
  name: '',
  description: '',
  env_id: '',
  test_types: [] as string[],
  schedule_enabled: false,
  schedule_cron: '',
  ai_account_code: '',
})

const modalLoading = ref(false)
const editingId = ref('')
const editingRecord = ref<Record<string, any> | null>(null)
const formIds = ref<string[]>([])
const advancedJson = ref('')
const advancedError = ref('')
const advancedKeys = ref<string[]>([])
const pickerVisible = ref(false)

const hasFormType = computed(() => form.test_types.some(type => FORM_SCOPE_TEST_TYPES.includes(type)))

function parseTestTypes(raw?: string | null): string[] {
  if (!raw)
    return []
  try {
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.map(String) : []
  }
  catch {
    return []
  }
}

function fill(task?: Record<string, any> | null) {
  editingRecord.value = task || null
  editingId.value = task?.id || ''
  form.name = task?.name || ''
  form.description = task?.description || ''
  form.env_id = task?.env_id || ''
  form.schedule_enabled = task?.schedule_enabled === '1'
  form.schedule_cron = task?.schedule_cron || ''
  form.ai_account_code = task?.ai_account_code || ''
  form.test_types = task ? parseTestTypes(task.test_types) : SCAN_TEST_TYPE_OPTIONS.map(option => option.value)

  const parsed = parseTaskScope(task?.scope)
  formIds.value = parsed.formIds
  advancedJson.value = stringifyScopeRest(parsed.rest)
  advancedKeys.value = advancedJson.value ? ['advanced'] : []
  advancedError.value = ''
  pickerVisible.value = false
}

watch(
  () => props.visible,
  (visible) => {
    if (visible) {
      fill(props.task)
    }
  },
)

function handleEnvChange() {
  if (formIds.value.length) {
    formIds.value = []
    Message.info('已切换环境，请重新选择表单范围')
  }
}

function validateAdvanced(): boolean {
  try {
    parseScopeRest(advancedJson.value)
    advancedError.value = ''
    return true
  }
  catch (error) {
    advancedError.value = error instanceof Error ? error.message : '高级参数格式不正确'
    return false
  }
}

async function handleSubmit() {
  if (!form.name.trim()) {
    Message.warning('请填写扫描名称')
    return
  }
  if (!form.test_types.length) {
    Message.warning('请至少选择一种测试类型')
    return
  }
  if (form.schedule_enabled && !validateCron(form.schedule_cron)) {
    Message.warning('请填写合法的 6 段 cron 表达式（秒 分 时 日 月 周）')
    return
  }
  if (!validateAdvanced()) {
    Message.warning(advancedError.value)
    advancedKeys.value = ['advanced']
    return
  }

  const rest = parseScopeRest(advancedJson.value)
  const base = {
    name: form.name.trim(),
    description: form.description || null,
    env_id: form.env_id || null,
    test_types: JSON.stringify(form.test_types),
    scope: mergeTaskScope(formIds.value, rest),
    schedule_enabled: form.schedule_enabled ? '1' : '0',
    schedule_cron: form.schedule_cron.trim() || null,
    ai_account_code: form.ai_account_code || null,
  }

  modalLoading.value = true
  try {
    if (editingId.value) {
      // PUT body 是完整 SecSecTaskModel：带上原记录其余字段，避免非 Option 字段缺失
      const payload = { ...(editingRecord.value || {}), ...base }
      const res = await putAction<string>(resolveStaticScanApi(ApiSecScan.taskById, { id: editingId.value }), payload)
      if (res === null)
        return
      Message.success('已保存')
    }
    else {
      const res = await postAction<string>(ApiSecScan.taskList, {
        ...base,
        id: '',
        account_overrides: null,
        status: 'active',
        last_run_id: null,
        last_run_status: null,
        last_run_at: null,
        create_by: '',
      })
      if (res === null)
        return
      Message.success('创建成功')
    }
    emit('update:visible', false)
    emit('saved')
  }
  finally {
    modalLoading.value = false
  }
}
</script>

<template>
  <a-modal
    :visible="visible"
    :title="editingId ? '编辑扫描任务' : '新建扫描任务'"
    :width="720"
    :ok-loading="modalLoading"
    @update:visible="emit('update:visible', $event)"
    @ok="handleSubmit"
  >
    <a-form :model="form" layout="vertical">
      <a-form-item label="扫描名称" required>
        <a-input v-model="form.name" placeholder="如：财务V3.2发版安检" :max-length="200" />
      </a-form-item>
      <a-form-item label="描述">
        <a-textarea
          v-model="form.description"
          placeholder="任务用途、覆盖范围说明"
          :auto-size="{ minRows: 2, maxRows: 4 }"
        />
      </a-form-item>
      <a-form-item label="目标环境">
        <a-select v-model="form.env_id" placeholder="选择测试环境" allow-clear allow-search @change="handleEnvChange">
          <a-option v-for="env in envOptions" :key="env.value" :value="env.value">
            {{ env.label }}
          </a-option>
        </a-select>
      </a-form-item>
      <a-form-item label="测试类型" required>
        <a-checkbox-group v-model="form.test_types" :options="SCAN_TEST_TYPE_OPTIONS" />
      </a-form-item>

      <a-form-item v-if="hasFormType" label="表单范围">
        <a-space wrap>
          <a-tag color="arcoblue">
            已选 {{ formIds.length }} 个表单
          </a-tag>
          <a-button size="small" @click="pickerVisible = true">
            选择范围
          </a-button>
          <a-button v-if="formIds.length" size="small" @click="formIds = []">
            清空
          </a-button>
        </a-space>
        <template #extra>
          不选则表单类测试不会执行；表单权限/URL 各最多执行 50 个，注入默认 3 个（可在高级参数调整）。
        </template>
      </a-form-item>
      <a-form-item v-else label="表单范围">
        <div class="scope-hint">
          当前测试类型不消费表单范围；OpenAPI/脚本的参数可在下方高级参数配置。
        </div>
      </a-form-item>

      <a-collapse v-model:active-key="advancedKeys">
        <a-collapse-item key="advanced" header="高级参数（scope JSON 的其他键）">
          <a-textarea
            v-model="advancedJson"
            placeholder="如 {&quot;api_anon_limit&quot;: 500, &quot;form_concurrency&quot;: 3}"
            :auto-size="{ minRows: 3, maxRows: 8 }"
            @blur="validateAdvanced"
          />
          <div v-if="advancedError" class="form-error">
            {{ advancedError }}
          </div>
          <div class="scope-hint">
            只编辑除 form_ids 外的参数；保存时与表单范围合并，未知键原样保留。
          </div>
        </a-collapse-item>
      </a-collapse>

      <a-form-item label="AI CLI 账号">
        <a-select v-model="form.ai_account_code" placeholder="留空：Agent 默认 > 全局默认" allow-clear allow-search>
          <a-option v-for="a in accountOptions" :key="a.account_code" :value="a.account_code">
            {{ a.account_name || a.account_code }}（{{ a.account_code }} · {{ a.status }}）
          </a-option>
        </a-select>
        <template #extra>
          API-Agent 主会话与后续评审/修复/审计都继承该账号；定时触发同样生效。
        </template>
      </a-form-item>
      <a-form-item label="定时执行">
        <TaskScheduleFields
          v-model:enabled="form.schedule_enabled"
          v-model:cron="form.schedule_cron"
          :next-run-at="editingRecord?.next_run_at ? formatTime(editingRecord.next_run_at) : ''"
        />
      </a-form-item>
    </a-form>
  </a-modal>

  <TaskScopePicker
    v-model="formIds"
    v-model:visible="pickerVisible"
    :env-id="form.env_id"
  />
</template>

<style scoped>
.scope-hint {
  color: var(--color-text-3);
  font-size: 12px;
}

.form-error {
  margin-top: 4px;
  color: rgb(var(--red-6));
  font-size: 12px;
}
</style>
