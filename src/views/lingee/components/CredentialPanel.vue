<script setup lang="ts">
import type {
  LingeeCredentialTestResult,
  LingeeCredentialView,
  SaveCredentialPayload,
} from '@/api/lingeeApis'
import { Message } from '@arco-design/web-vue'
import { computed, ref } from 'vue'
import { ApiLingee } from '@/api/lingeeApis'
import { postAction } from '@/hooks'

const props = defineProps<{
  credentials: LingeeCredentialView[]
  loading?: boolean
}>()

const emit = defineEmits<{
  changed: []
}>()

interface CredentialForm extends SaveCredentialPayload {
  app_secret: string
}

const visible = ref(false)
const saving = ref(false)
const editingEnv = ref('')
const testingEnv = ref('')
const form = ref<CredentialForm>(emptyForm())

const defaultEnv = computed(() => props.credentials.find(item => item.is_default)?.env_code || props.credentials[0]?.env_code || 'patch')

function emptyForm(): CredentialForm {
  return {
    env_code: 'patch',
    base_url: '',
    app_key: '',
    app_secret: '',
    is_default: false,
    enabled: true,
    remark: '',
  }
}

function openCreate() {
  editingEnv.value = ''
  form.value = emptyForm()
  form.value.env_code = defaultEnv.value
  form.value.is_default = props.credentials.length === 0
  visible.value = true
}

function openEdit(record: LingeeCredentialView) {
  editingEnv.value = record.env_code
  form.value = {
    env_code: record.env_code,
    base_url: record.base_url,
    app_key: record.app_key,
    app_secret: '',
    is_default: record.is_default,
    enabled: record.enabled,
    remark: record.remark || '',
  }
  visible.value = true
}

async function save() {
  const envCode = form.value.env_code.trim()
  const baseUrl = form.value.base_url.trim()
  const appKey = form.value.app_key.trim()
  if (!envCode || !baseUrl || !appKey) {
    Message.warning('环境编码、Base URL、AppKey 均为必填')
    return
  }
  if (!editingEnv.value && !form.value.app_secret.trim()) {
    Message.warning('新增凭证必须填写 AppSecret')
    return
  }
  saving.value = true
  try {
    const payload: SaveCredentialPayload = {
      env_code: envCode,
      base_url: baseUrl,
      app_key: appKey,
      app_secret: form.value.app_secret.trim() || undefined,
      is_default: form.value.is_default,
      enabled: form.value.enabled,
      remark: form.value.remark?.trim() || undefined,
    }
    const res = await postAction(ApiLingee.credentialSave, payload)
    if (!res)
      return
    Message.success('凭证已保存')
    visible.value = false
    emit('changed')
  }
  finally {
    saving.value = false
  }
}

async function testCredential(record: LingeeCredentialView) {
  testingEnv.value = record.env_code
  try {
    const res = await postAction<LingeeCredentialTestResult>(ApiLingee.credentialTest, { env_code: record.env_code })
    if (!res)
      return
    if (res.ok)
      Message.success(res.message)
    else
      Message.error(res.message)
    emit('changed')
  }
  finally {
    testingEnv.value = ''
  }
}

function verifyText(record: LingeeCredentialView) {
  if (record.last_verify_ok === null || record.last_verify_ok === undefined)
    return '未校验'
  return record.last_verify_ok ? '正常' : '失败'
}

function verifyColor(record: LingeeCredentialView) {
  if (record.last_verify_ok === null || record.last_verify_ok === undefined)
    return 'gray'
  return record.last_verify_ok ? 'green' : 'red'
}
</script>

<template>
  <div>
    <div class="panel-toolbar">
      <span class="panel-hint">每个环境（如 patch / prd）维护一套灵基 Open API 凭证；AppSecret 加密存储，接口只回显掩码。</span>
      <a-button type="primary" @click="openCreate">
        新增凭证
      </a-button>
    </div>
    <data-table :data="credentials" :loading="loading" :pagination="false" row-key="id" :scroll="{ x: 1180 }">
      <template #columns>
        <a-table-column data-index="env_code" title="环境" :width="100" />
        <a-table-column data-index="base_url" title="Base URL" :width="240" ellipsis tooltip />
        <a-table-column data-index="app_key" title="AppKey" :width="220" ellipsis tooltip />
        <a-table-column data-index="has_secret" title="密钥" :width="80">
          <template #cell="{ record }">
            <a-tag :color="record.has_secret ? 'green' : 'red'" size="small">
              {{ record.has_secret ? '已配置' : '缺失' }}
            </a-tag>
          </template>
        </a-table-column>
        <a-table-column data-index="is_default" title="默认" :width="70">
          <template #cell="{ record }">
            <a-tag v-if="record.is_default" color="arcoblue" size="small">
              默认
            </a-tag>
            <span v-else>--</span>
          </template>
        </a-table-column>
        <a-table-column data-index="enabled" title="启用" :width="70">
          <template #cell="{ record }">
            <a-tag :color="record.enabled ? 'green' : 'gray'" size="small">
              {{ record.enabled ? '启用' : '停用' }}
            </a-tag>
          </template>
        </a-table-column>
        <a-table-column data-index="last_verify_ok" title="最近校验" :width="180" ellipsis tooltip>
          <template #cell="{ record }">
            <a-tag :color="verifyColor(record)" size="small">
              {{ verifyText(record) }}
            </a-tag>
            <span v-if="record.last_verify_message" class="verify-message">{{ record.last_verify_message }}</span>
          </template>
        </a-table-column>
        <a-table-column title="操作" :width="150" fixed="right">
          <template #cell="{ record }">
            <a-space>
              <a-link @click="openEdit(record)">
                编辑
              </a-link>
              <a-link :loading="testingEnv === record.env_code" @click="testCredential(record)">
                测试连接
              </a-link>
            </a-space>
          </template>
        </a-table-column>
      </template>
    </data-table>

    <a-modal v-model:visible="visible" :title="editingEnv ? `编辑凭证 · ${editingEnv}` : '新增灵基凭证'" :width="640" :ok-loading="saving" @ok="save">
      <a-form :model="form" layout="vertical">
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="环境编码" required>
              <a-input v-model="form.env_code" placeholder="patch / prd" :disabled="Boolean(editingEnv)" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="默认提交环境">
              <a-switch v-model="form.is_default" />
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item label="Base URL" required>
              <a-input v-model="form.base_url" placeholder="如 https://feature.kingdee.com:2055" />
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item label="AppKey" required>
              <a-input v-model="form.app_key" placeholder="lk_ak_..." />
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item :label="editingEnv ? 'AppSecret（留空表示不修改）' : 'AppSecret'" :required="!editingEnv">
              <a-input-password v-model="form.app_secret" placeholder="lk_sk_..." />
            </a-form-item>
          </a-col>
          <a-col :span="24">
            <a-form-item label="启用">
              <a-switch v-model="form.enabled" />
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
  </div>
</template>

<style scoped>
.panel-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.panel-hint { color: var(--color-text-3); font-size: 12px; }
.verify-message { margin-left: 6px; color: var(--color-text-3); font-size: 12px; }
</style>
