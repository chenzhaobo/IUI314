<script lang="ts" setup>
import type { AiAccountMatchRule, AiCliAccountOption } from '@/api/aiApis'
import { Message, Modal } from '@arco-design/web-vue'
import { computed, ref } from 'vue'
import { ApiAiAccount } from '@/api/aiApis'
import { ErrorFlag } from '@/api/apis'
import { useDelete, useGet, usePost, usePut, withTableDefaults } from '@/hooks'
import { useAccountRuleOptions } from './composables/useAccountRuleOptions'

defineOptions({ name: 'AiAccountRule' })

interface RuleForm {
  id?: string
  name: string
  priority: number
  enabled: boolean
  agent_type: string
  product_line: string
  product_domains: string[]
  business_areas: string[]
  project_groups: string[]
  apps: string[]
  account_code: string
  model: string
}

function emptyForm(): RuleForm {
  return {
    name: '',
    priority: 100,
    enabled: true,
    agent_type: '',
    product_line: '',
    product_domains: [],
    business_areas: [],
    project_groups: [],
    apps: [],
    account_code: '',
    model: '',
  }
}

const { isFetching: loading, data: rulesRaw, execute: fetchRules } = useGet<AiAccountMatchRule[]>(ApiAiAccount.ruleList, undefined, { immediate: true })
const rules = computed(() => Array.isArray(rulesRaw.value) ? rulesRaw.value : [])
const { data: accountRaw } = useGet<AiCliAccountOption[]>(ApiAiAccount.options, undefined, { immediate: true })
const accounts = computed(() => Array.isArray(accountRaw.value) ? accountRaw.value : [])

const modalVisible = ref(false)
const isEdit = ref(false)
const submitting = ref(false)
const form = ref<RuleForm>(emptyForm())

const {
  appLoading,
  appSelectOptions,
  businessAreaOptions,
  domainOptions,
  onAppPopupVisible,
  productLineSelectOptions,
  projectGroupOptions,
  scopeLoading,
} = useAccountRuleOptions({
  productLine: computed(() => form.value.product_line),
  productDomains: computed(() => form.value.product_domains),
  businessAreas: computed(() => form.value.business_areas),
  apps: computed(() => form.value.apps),
})

const filteredAccounts = computed(() => {
  const type = form.value.agent_type.trim()
  return type ? accounts.value.filter(account => account.cli_kind === type) : accounts.value
})

function openAdd() {
  isEdit.value = false
  form.value = emptyForm()
  modalVisible.value = true
}

function openEdit(record: AiAccountMatchRule) {
  isEdit.value = true
  form.value = {
    id: record.id,
    name: record.name,
    priority: record.priority,
    enabled: record.enabled === '1',
    agent_type: record.agent_type || '',
    product_line: record.product_line || '',
    product_domains: Array.isArray(record.product_domains) ? record.product_domains : [],
    business_areas: Array.isArray(record.business_areas) ? record.business_areas : [],
    project_groups: Array.isArray(record.project_groups) ? record.project_groups : [],
    apps: Array.isArray(record.apps) ? record.apps : [],
    account_code: record.account_code,
    model: record.model || '',
  }
  modalVisible.value = true
}

function normalizeValues(values: string[]): string[] {
  const out: string[] = []
  for (const raw of values) {
    const value = raw.trim()
    if (value && !out.some(existing => existing.toLowerCase() === value.toLowerCase()))
      out.push(value)
  }
  return out
}

async function handleSubmit() {
  if (!form.value.name.trim() || !form.value.account_code.trim()) {
    Message.warning('规则名称和账号不能为空')
    return
  }
  submitting.value = true
  try {
    const payload = {
      id: form.value.id,
      name: form.value.name.trim(),
      priority: form.value.priority,
      enabled: form.value.enabled,
      agent_type: form.value.agent_type.trim() || null,
      product_line: form.value.product_line.trim() || null,
      product_domains: normalizeValues(form.value.product_domains),
      business_areas: normalizeValues(form.value.business_areas),
      project_groups: normalizeValues(form.value.project_groups),
      apps: normalizeValues(form.value.apps),
      account_code: form.value.account_code.trim(),
      model: form.value.model.trim() || null,
    }
    if (isEdit.value) {
      const { execute, error } = usePut(ApiAiAccount.ruleEdit, payload)
      await execute()
      if (error.value)
        return
    }
    else {
      const { execute, error } = usePost(ApiAiAccount.ruleAdd, payload)
      await execute()
      if (error.value)
        return
    }
    Message.success(isEdit.value ? '规则已更新' : '规则已创建')
    modalVisible.value = false
    fetchRules()
  }
  finally {
    submitting.value = false
  }
}

function handleDelete(record: AiAccountMatchRule) {
  Modal.confirm({
    title: '删除规则',
    content: `确认删除规则「${record.name}」？删除后不再参与默认账号解析。`,
    okText: '删除',
    okButtonProps: { status: 'danger' },
    onOk: async () => {
      const { data, execute, error } = useDelete(ApiAiAccount.ruleDelete, { id: record.id })
      await execute()
      if (error.value || data.value === ErrorFlag)
        return
      Message.success('规则已删除')
      fetchRules()
    },
  })
}

function dimensionSummary(record: AiAccountMatchRule): string {
  const parts: string[] = []
  if (record.product_line)
    parts.push(`产品线:${record.product_line}`)
  if (record.product_domains?.length)
    parts.push(`领域:${record.product_domains.join('/')}`)
  if (record.business_areas?.length)
    parts.push(`业务:${record.business_areas.join('/')}`)
  if (record.project_groups?.length)
    parts.push(`项目组:${record.project_groups.join('/')}`)
  if (record.apps?.length)
    parts.push(`应用:${record.apps.join('/')}`)
  return parts.join('；') || '全部范围'
}

const columns = withTableDefaults([
  { title: '优先级', dataIndex: 'priority', width: 80 },
  { title: '规则名称', dataIndex: 'name', width: 160 },
  { title: 'Agent 类型', dataIndex: 'agent_type', width: 110 },
  { title: '范围', dataIndex: 'scope', width: 360 },
  { title: '账号', dataIndex: 'account_code', width: 160 },
  { title: '模型', dataIndex: 'model', width: 140 },
  { title: '状态', dataIndex: 'enabled', width: 80 },
  { title: '操作', dataIndex: 'operations', slotName: 'operations', width: 140, fixed: 'right' as const },
])
</script>

<template>
  <div class="ai-account-rule">
    <a-card :bordered="false" class="m-b-8px">
      <a-space>
        <a-button type="primary" status="success" @click="openAdd">
          新增规则
        </a-button>
        <span class="hint">规则只决定弹窗默认账号；任务显式账号仍然优先。</span>
      </a-space>
    </a-card>

    <a-card :bordered="false">
      <a-table :data="rules" :columns="columns" :loading="loading" row-key="id" :pagination="false">
        <template #agent_type="{ record }">
          {{ record.agent_type || '全部类型' }}
        </template>
        <template #scope="{ record }">
          <span class="scope-text">{{ dimensionSummary(record) }}</span>
        </template>
        <template #enabled="{ record }">
          <a-tag :color="record.enabled === '1' ? 'green' : 'gray'">
            {{ record.enabled === '1' ? '启用' : '停用' }}
          </a-tag>
        </template>
        <template #operations="{ record }">
          <a-space>
            <a-button type="text" size="small" @click="openEdit(record)">
              编辑
            </a-button>
            <a-button type="text" size="small" status="danger" @click="handleDelete(record)">
              删除
            </a-button>
          </a-space>
        </template>
      </a-table>
    </a-card>

    <a-modal v-model:visible="modalVisible" :title="isEdit ? '编辑账号匹配规则' : '新增账号匹配规则'" :width="760" :ok-loading="submitting" @ok="handleSubmit">
      <a-form :model="form" layout="vertical">
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="规则名称" required>
              <a-input v-model="form.name" placeholder="如：集团财务-灵基默认" />
            </a-form-item>
          </a-col>
          <a-col :span="6">
            <a-form-item label="优先级">
              <a-input-number v-model="form.priority" :min="0" :max="99999" style="width: 100%" />
            </a-form-item>
          </a-col>
          <a-col :span="6">
            <a-form-item label="启用">
              <a-switch v-model="form.enabled" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-row :gutter="16">
          <a-col :span="8">
            <a-form-item label="Agent 类型">
              <a-select v-model="form.agent_type" placeholder="全部类型" allow-clear>
                <a-option value="qoder">qoder</a-option>
                <a-option value="lingeebuild">lingeebuild</a-option>
                <a-option value="kiro">kiro</a-option>
                <a-option value="dsh">dsh</a-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="账号" required>
              <a-select v-model="form.account_code" placeholder="选择 CLI 账号" allow-search>
                <a-option v-for="a in filteredAccounts" :key="a.account_code" :value="a.account_code">
                  {{ a.account_name || a.account_code }}（{{ a.account_code }} · {{ a.cli_kind }} · {{ a.status }}）
                </a-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="默认模型">
              <a-input v-model="form.model" placeholder="留空：使用 Agent 默认模型" allow-clear />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="产品线">
          <a-select
            v-model="form.product_line"
            :options="productLineSelectOptions"
            placeholder="留空不限制"
            allow-clear
            allow-search
          />
        </a-form-item>
        <a-form-item label="产品领域">
          <a-select
            v-model="form.product_domains"
            :options="domainOptions"
            :loading="scopeLoading"
            placeholder="留空不限制"
            multiple
            allow-clear
            allow-search
            :max-tag-count="2"
          />
        </a-form-item>
        <a-form-item label="业务领域">
          <a-select
            v-model="form.business_areas"
            :options="businessAreaOptions"
            :loading="scopeLoading"
            placeholder="留空不限制"
            multiple
            allow-clear
            allow-search
            :max-tag-count="2"
          />
        </a-form-item>
        <a-form-item label="项目组">
          <a-select
            v-model="form.project_groups"
            :options="projectGroupOptions"
            :loading="scopeLoading"
            placeholder="留空不限制"
            multiple
            allow-clear
            allow-search
            :max-tag-count="2"
          />
        </a-form-item>
        <a-form-item label="应用">
          <a-select
            v-model="form.apps"
            :options="appSelectOptions"
            :loading="appLoading"
            placeholder="搜索应用编码/名称，留空不限制"
            multiple
            allow-clear
            allow-search
            :max-tag-count="2"
            @popup-visible-change="onAppPopupVisible"
          />
        </a-form-item>
        <div class="hint">
          匹配语义：同维度多值 OR，不同维度 AND，空=通配；按优先级取第一条启用规则。
        </div>
      </a-form>
    </a-modal>
  </div>
</template>

<style scoped>
.ai-account-rule { padding: 0; }
.hint { color: var(--color-text-3); font-size: 12px; }
.scope-text { font-size: 12px; color: var(--color-text-2); }
</style>
