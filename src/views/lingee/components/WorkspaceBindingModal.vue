<script setup lang="ts">
import type {
  LingeeCredentialView,
  LingeeMetaListResult,
  LingeeProjectGroupOption,
  LingeeWorkspaceBinding,
  SaveWorkspaceBindingPayload,
} from '@/api/lingeeApis'
import { Message } from '@arco-design/web-vue'
import { computed, ref, watch } from 'vue'
import { ApiLingee } from '@/api/lingeeApis'
import { getAction, postAction, useGet } from '@/hooks'

const props = defineProps<{
  credentials: LingeeCredentialView[]
}>()

const emit = defineEmits<{
  saved: []
}>()

interface BindingOption {
  id: string
  name: string
  code: string
}

interface BindingForm extends SaveWorkspaceBindingPayload {
  default_dataenv: string
  default_discoverystage: string
  default_bugsource: string
  default_bugtype: string
  default_priority: string
  remark: string
}

const visible = ref(false)
const saving = ref(false)
const editingId = ref('')
const workspaceKeyword = ref('')
const moduleKeyword = ref('')
const workspaceOptions = ref<BindingOption[]>([])
const moduleOptions = ref<BindingOption[]>([])
const form = ref<BindingForm>(emptyForm())

const { data: groupRaw } = useGet<LingeeProjectGroupOption[]>(ApiLingee.projectGroups, undefined, { immediate: true })
const groups = computed(() => groupRaw.value || [])
const envOptions = computed(() => {
  const set = new Set(props.credentials.map(item => item.env_code))
  if (!set.size)
    set.add('patch')
  return Array.from(set)
})
const defaultEnv = computed(() => props.credentials.find(item => item.is_default)?.env_code || envOptions.value[0] || 'patch')

watch(defaultEnv, (value) => {
  if (!visible.value && form.value.env_code === 'patch')
    form.value.env_code = value
})

function emptyForm(): BindingForm {
  return {
    env_code: defaultEnv.value,
    project_group_id: '',
    workspace_id: '',
    workspace_code: '',
    workspace_name: '',
    module_id: '',
    module_name: '',
    default_dataenv: '安全测试',
    default_discoverystage: '',
    default_bugsource: '',
    default_bugtype: '',
    default_priority: '',
    enabled: true,
    remark: '',
  }
}

function readText(item: Record<string, unknown>, key: string): string {
  const value = item[key]
  return value === null || value === undefined ? '' : String(value)
}

function toOptions(items: Array<Record<string, unknown>>): BindingOption[] {
  return items.map(item => ({ id: readText(item, 'id'), name: readText(item, 'name'), code: readText(item, 'code') }))
}

function open(record?: LingeeWorkspaceBinding) {
  workspaceKeyword.value = ''
  moduleKeyword.value = ''
  if (record) {
    editingId.value = record.id
    form.value = {
      env_code: record.env_code,
      project_group_id: record.project_group_id,
      workspace_id: record.workspace_id,
      workspace_code: record.workspace_code,
      workspace_name: record.workspace_name,
      module_id: record.module_id,
      module_name: record.module_name,
      default_dataenv: record.default_dataenv || '',
      default_discoverystage: record.default_discoverystage || '',
      default_bugsource: record.default_bugsource || '',
      default_bugtype: record.default_bugtype || '',
      default_priority: record.default_priority || '',
      enabled: record.enabled,
      remark: record.remark || '',
    }
    workspaceOptions.value = record.workspace_id
      ? [{ id: record.workspace_id, name: record.workspace_name, code: record.workspace_code }]
      : []
    moduleOptions.value = record.module_id
      ? [{ id: record.module_id, name: record.module_name, code: '' }]
      : []
  }
  else {
    editingId.value = ''
    form.value = emptyForm()
    workspaceOptions.value = []
    moduleOptions.value = []
  }
  visible.value = true
}

function onEnvChange() {
  form.value.workspace_id = ''
  form.value.workspace_code = ''
  form.value.workspace_name = ''
  form.value.module_id = ''
  form.value.module_name = ''
  workspaceOptions.value = []
  moduleOptions.value = []
}

async function searchWorkspaces() {
  if (!form.value.env_code) {
    Message.warning('请先选择环境并配置对应灵基凭证')
    return
  }
  const data = await getAction<LingeeMetaListResult>(ApiLingee.metaWorkspaces, {
    env_code: form.value.env_code,
    keyword: workspaceKeyword.value.trim() || undefined,
  })
  if (!data)
    return
  workspaceOptions.value = toOptions(data.items || [])
  if (!workspaceOptions.value.length)
    Message.warning('未查询到灵基工作区，请调整关键字')
}

async function searchModules() {
  if (!form.value.env_code) {
    Message.warning('请先选择环境并配置对应灵基凭证')
    return
  }
  const data = await getAction<LingeeMetaListResult>(ApiLingee.metaModules, {
    env_code: form.value.env_code,
    keyword: moduleKeyword.value.trim() || undefined,
  })
  if (!data)
    return
  moduleOptions.value = toOptions(data.items || [])
  if (!moduleOptions.value.length)
    Message.warning('未查询到灵基模块，请调整关键字')
}

function onWorkspaceChange(value: unknown) {
  const option = workspaceOptions.value.find(item => item.id === String(value || ''))
  form.value.workspace_id = option?.id || ''
  form.value.workspace_code = option?.code || ''
  form.value.workspace_name = option?.name || ''
}

function onModuleChange(value: unknown) {
  const option = moduleOptions.value.find(item => item.id === String(value || ''))
  form.value.module_id = option?.id || ''
  form.value.module_name = option?.name || ''
}

async function save() {
  if (!form.value.env_code || !form.value.project_group_id || !form.value.workspace_id || !form.value.module_id) {
    Message.warning('环境、项目组、灵基工作区与默认模块均为必填')
    return
  }
  if (!form.value.default_dataenv.trim()) {
    Message.warning('请填写默认测试环境')
    return
  }
  saving.value = true
  try {
    const res = await postAction(ApiLingee.workspaceBindingSave, { ...form.value })
    if (!res)
      return
    Message.success('工作区映射已保存')
    visible.value = false
    emit('saved')
  }
  finally {
    saving.value = false
  }
}

defineExpose({ open })
</script>

<template>
  <a-modal v-model:visible="visible" :title="editingId ? '编辑工作区映射' : '新增工作区映射'" :width="720" :ok-loading="saving" @ok="save">
    <a-form :model="form" layout="vertical">
      <a-row :gutter="16">
        <a-col :span="8">
          <a-form-item label="环境" required>
            <a-select v-model="form.env_code" @change="onEnvChange">
              <a-option v-for="env in envOptions" :key="env" :value="env">
                {{ env }}
              </a-option>
            </a-select>
          </a-form-item>
        </a-col>
        <a-col :span="16">
          <a-form-item label="平台项目组" required>
            <a-select v-model="form.project_group_id" allow-search placeholder="搜索选择项目组">
              <a-option v-for="group in groups" :key="group.id" :value="group.id">
                {{ group.name }}{{ group.code ? ` (${group.code})` : '' }}
              </a-option>
            </a-select>
          </a-form-item>
        </a-col>
        <a-col :span="24">
          <a-form-item label="灵基工作区" required>
            <div class="search-row">
              <a-input v-model="workspaceKeyword" placeholder="输入工作区名称关键字后查询" allow-clear @press-enter="searchWorkspaces" />
              <a-button @click="searchWorkspaces">
                查询工作区
              </a-button>
              <a-select :model-value="form.workspace_id" style="flex: 1; min-width: 240px" placeholder="选择工作区" @change="onWorkspaceChange">
                <a-option v-for="option in workspaceOptions" :key="option.id" :value="option.id">
                  {{ option.name }}{{ option.code ? ` (${option.code})` : '' }}
                </a-option>
              </a-select>
            </div>
          </a-form-item>
        </a-col>
        <a-col :span="24">
          <a-form-item label="默认模块（提交缺陷必填）" required>
            <div class="search-row">
              <a-input v-model="moduleKeyword" placeholder="输入模块名称/编码关键字后查询" allow-clear @press-enter="searchModules" />
              <a-button @click="searchModules">
                查询模块
              </a-button>
              <a-select :model-value="form.module_id" style="flex: 1; min-width: 240px" placeholder="选择模块" @change="onModuleChange">
                <a-option v-for="option in moduleOptions" :key="option.id" :value="option.id">
                  {{ option.name }}（ID {{ option.id }}{{ option.code ? ` / ${option.code}` : '' }}）
                </a-option>
              </a-select>
            </div>
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="默认测试环境" required>
            <a-input v-model="form.default_dataenv" placeholder="如 测试环境 / SIT" />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="启用">
            <a-switch v-model="form.enabled" />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="发现阶段（可选）">
            <a-input v-model="form.default_discoverystage" allow-clear placeholder="灵基下拉中文名，如 主干测试" />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="缺陷来源（可选）">
            <a-input v-model="form.default_bugsource" allow-clear placeholder="灵基下拉中文名" />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="缺陷类型（可选）">
            <a-input v-model="form.default_bugtype" allow-clear placeholder="灵基下拉中文名" />
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item label="优先级（可选）">
            <a-input v-model="form.default_priority" allow-clear placeholder="灵基下拉中文名" />
          </a-form-item>
        </a-col>
        <a-col :span="24">
          <a-form-item label="备注">
            <a-input v-model="form.remark" allow-clear />
          </a-form-item>
        </a-col>
      </a-row>
    </a-form>
  </a-modal>
</template>

<style scoped>
.search-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
</style>
