<script lang="ts" setup>
import type { AiCliAccount, AiListResult } from '@/api/aiApis'
import { Message, Modal } from '@arco-design/web-vue'
import { computed, ref } from 'vue'
import { ApiAiAccount } from '@/api/aiApis'
import { ErrorFlag } from '@/api/apis'
import { useDelete, useGet, usePost, usePut, useTableAutoHeight, useToken, withTableDefaults } from '@/hooks'

defineOptions({ name: 'AiAccountManage' })

interface AccountForm {
  id?: string
  account_code: string
  account_name: string
  cli_kind: string
  credential_mode: string
  state_dir: string
  owner_user_id: string
  dept_id: string
  max_concurrent: number
  status: string
  remark: string
  pat: string
}

function emptyForm(): AccountForm {
  return {
    account_code: '',
    account_name: '',
    cli_kind: 'qoder',
    credential_mode: 'pat',
    state_dir: '',
    owner_user_id: '',
    dept_id: '',
    max_concurrent: 1,
    status: 'pending',
    remark: '',
    pat: '',
  }
}

interface AccountHealthResult {
  ok?: boolean
  status?: string
  exit_code?: number | null
  message?: string | null
}

const queryParams = ref({ account_code: '', status: '', cli_kind: '', page_num: 1, page_size: 10 })
const { isFetching: loading, data: listRaw, execute: fetchList } = useGet<AiListResult<AiCliAccount>>(
  ApiAiAccount.getList,
  queryParams,
  { immediate: true },
)
const list = computed(() => listRaw.value?.list || [])
const total = computed(() => listRaw.value?.total || 0)

function handleSearch() {
  queryParams.value.page_num = 1
  fetchList()
}

function handlePageChange(page: number) {
  queryParams.value.page_num = page
  fetchList()
}

const modalVisible = ref(false)
const isEdit = ref(false)
const form = ref<AccountForm>(emptyForm())
const submitting = ref(false)
const pendingLoginFile = ref<File | null>(null)

const credentialModeOptions = computed(() => form.value.cli_kind === 'lingeebuild'
  ? [{ value: 'platform_login', label: '命令行登录态（platform_login）' }]
  : [
      { value: 'pat', label: 'PAT（推荐）' },
      { value: 'oauth', label: '设备码登录（oauth）' },
    ])

const isLingeeForm = computed(() => form.value.cli_kind === 'lingeebuild')
const stateDirLabel = computed(() => isLingeeForm.value ? 'LINGEE_BUILD_DIR（登录态数据根）' : '状态目录（state_dir / --config-dir）')
const stateDirPlaceholder = computed(() => isLingeeForm.value
  ? '留空自动：ai_account_root/<账号编码>（如 /data/nfs/ai-accounts/lingee-alice）'
  : '留空自动：ai_account_root/<账号编码>；也可手工指定 --config-dir 目录')

function onCliKindChange(value: unknown) {
  const kind = typeof value === 'string' && value ? value : 'qoder'
  form.value.cli_kind = kind
  form.value.credential_mode = kind === 'lingeebuild' ? 'platform_login' : 'pat'
  form.value.pat = ''
  pendingLoginFile.value = null
}

function onLoginFileChange(files: unknown) {
  const first = Array.isArray(files) ? files[0] as { file?: unknown } | undefined : undefined
  pendingLoginFile.value = first?.file instanceof File ? first.file : null
}

function handleAdd() {
  isEdit.value = false
  form.value = emptyForm()
  pendingLoginFile.value = null
  modalVisible.value = true
}

function handleEdit(record: AiCliAccount) {
  isEdit.value = true
  pendingLoginFile.value = null
  form.value = {
    id: record.id,
    account_code: record.account_code,
    account_name: record.account_name,
    cli_kind: record.cli_kind,
    credential_mode: record.credential_mode,
    state_dir: record.state_dir || '',
    owner_user_id: record.owner_user_id || '',
    dept_id: record.dept_id || '',
    max_concurrent: record.max_concurrent,
    status: record.status,
    remark: record.remark || '',
    pat: '',
  }
  modalVisible.value = true
}

async function uploadLoginState(id: string, file: File) {
  if (file.size > 20 * 1024 * 1024)
    throw new Error('登录态 zip 不能超过 20MB')
  const formData = new FormData()
  formData.append('id', id)
  formData.append('file', file)
  const { token } = useToken()
  const base = import.meta.env.VITE_API_BASE_URL || '/api'
  const response = await fetch(`${base}${ApiAiAccount.uploadLoginState}`, {
    method: 'POST',
    headers: { Authorization: token },
    body: formData,
  })
  const body = await response.json() as { code?: number, msg?: string }
  if (!response.ok || body.code !== 200)
    throw new Error(body.msg || `HTTP ${response.status}`)
}

async function handleSubmit() {
  if (!form.value.account_code.trim() || !form.value.account_name.trim()) {
    Message.warning('账号编码与名称不能为空')
    return
  }
  if (!isEdit.value && form.value.credential_mode === 'pat' && !form.value.pat.trim()) {
    Message.warning('PAT 模式需要粘贴令牌；也可先建 oauth 账号再在服务器登录')
    return
  }
  if ((form.value.credential_mode === 'oauth' || form.value.credential_mode === 'platform_login') && !form.value.state_dir.trim()) {
    Message.warning('该认证方式必须填写状态目录')
    return
  }
  submitting.value = true
  try {
    const payload: Record<string, unknown> = {
      account_code: form.value.account_code,
      account_name: form.value.account_name,
      cli_kind: form.value.cli_kind,
      credential_mode: form.value.credential_mode,
      state_dir: form.value.state_dir || undefined,
      owner_user_id: form.value.owner_user_id || undefined,
      dept_id: form.value.dept_id || undefined,
      max_concurrent: form.value.max_concurrent,
      remark: form.value.remark,
    }
    if (form.value.pat.trim())
      payload.pat = form.value.pat.trim()
    let error
    let accountId = form.value.id || ''
    if (isEdit.value) {
      payload.id = form.value.id
      payload.status = form.value.status
      const result = usePut(ApiAiAccount.edit, payload)
      await result.execute()
      error = result.error.value
    }
    else {
      const result = usePost<string>(ApiAiAccount.add, payload)
      await result.execute()
      error = result.error.value
      if (!error && typeof result.data.value === 'string')
        accountId = result.data.value
    }
    if (error)
      return
    let uploadError = ''
    if (pendingLoginFile.value && isLingeeForm.value) {
      if (!accountId) {
        uploadError = '账号已保存，但未拿到账号 id，请到列表点「上传登录态」重试'
      }
      else {
        try {
          await uploadLoginState(accountId, pendingLoginFile.value)
        }
        catch (e) {
          uploadError = `账号已保存，但登录态上传失败：${(e as Error).message}`
        }
      }
    }
    if (uploadError) {
      Message.warning(uploadError)
    }
    else if (pendingLoginFile.value && isLingeeForm.value) {
      Message.success('账号已保存，登录态已上传并通过探活')
    }
    else {
      Message.success(isEdit.value
        ? '已保存；建议立即探活'
        : (isLingeeForm.value ? '已创建；可上传登录态后探活' : '已创建；请到列表点「探活」'))
    }
    modalVisible.value = false
    pendingLoginFile.value = null
    fetchList()
  }
  finally {
    submitting.value = false
  }
}

function handleDelete(record: AiCliAccount) {
  Modal.confirm({
    title: '删除账号',
    content: `确认删除账号 ${record.account_code}？删除后不再可用，历史执行记录保留用于对账。`,
    okText: '删除',
    okButtonProps: { status: 'danger' },
    onOk: async () => {
      const { data, execute, error } = useDelete(ApiAiAccount.delete, { id: record.id })
      await execute()
      if (error.value || data.value === ErrorFlag)
        return
      Message.success('删除成功')
      fetchList()
    },
  })
}

const healthCheckingId = ref('')
async function handleHealthCheck(record: AiCliAccount) {
  healthCheckingId.value = record.id
  const { data, execute, error } = useGet<AccountHealthResult>(ApiAiAccount.healthCheck, { id: record.id })
  await execute()
  healthCheckingId.value = ''
  if (error.value || !data.value || typeof data.value === 'string') {
    Message.error('探活失败')
    return
  }
  const result = data.value
  if (result?.ok)
    Message.success(`账号 ${record.account_code} 可用（${result.status}）`)
  else
    Message.warning(`账号 ${record.account_code} 不可用：${result?.message || result?.status || '-'}`)
  fetchList()
}

const uploadInput = ref<HTMLInputElement>()
const uploadTargetId = ref('')
const uploadingId = ref('')

function triggerUpload(record: AiCliAccount) {
  uploadTargetId.value = record.id
  uploadInput.value?.click()
}

async function onUploadFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  const id = uploadTargetId.value
  input.value = ''
  if (!file || !id)
    return
  uploadingId.value = id
  try {
    await uploadLoginState(id, file)
    Message.success('登录态已上传并通过探活')
    await fetchList()
  }
  catch (error) {
    Message.error(`上传登录态失败：${(error as Error).message}`)
  }
  finally {
    uploadingId.value = ''
    uploadTargetId.value = ''
  }
}

function statusColor(status: string) {
  if (status === 'active')
    return 'green'
  if (status === 'pending')
    return 'orange'
  if (status === 'expired')
    return 'red'
  return 'gray'
}

function formatBytes(value: number | null | undefined) {
  if (!value || value <= 0)
    return '-'
  if (value < 1024)
    return `${value} B`
  if (value < 1024 * 1024)
    return `${(value / 1024).toFixed(1)} KB`
  return `${(value / 1024 / 1024).toFixed(1)} MB`
}

function handleClearLoginState(record: AiCliAccount) {
  Modal.confirm({
    title: '清除登录态',
    content: `确认清除账号 ${record.account_code} 的登录态？只删除登录鉴权文件，账号和技能保留；清除后需重新上传/登录。`,
    okText: '清除',
    okButtonProps: { status: 'danger' },
    onOk: async () => {
      const { data, execute, error } = useDelete(ApiAiAccount.clearLoginState, { id: record.id })
      await execute()
      if (error.value || data.value === ErrorFlag)
        return
      Message.success('登录态已清除')
      fetchList()
    },
  })
}

const columns = withTableDefaults([
  { title: '账号编码', dataIndex: 'account_code', width: 150 },
  { title: '名称', dataIndex: 'account_name', width: 130 },
  { title: 'CLI', dataIndex: 'cli_kind', width: 70 },
  { title: '认证', dataIndex: 'credential_mode', width: 80 },
  { title: '状态目录', dataIndex: 'state_dir', width: 220 },
  { title: '登录态', dataIndex: 'login_state_present', width: 170, slotName: 'login_state' },
  { title: '归属/部门', dataIndex: 'owner_user_id', width: 130, slotName: 'owner' },
  { title: '状态', dataIndex: 'status', width: 90, slotName: 'status' },
  { title: '最近探活', dataIndex: 'last_health_at', width: 170, slotName: 'health' },
  { title: '操作', dataIndex: 'operations', slotName: 'operations', width: 360, fixed: 'right' as const },
])

const tableWrap = ref<HTMLElement>()
const { tableHeight } = useTableAutoHeight(tableWrap)
</script>

<template>
  <div class="ai-account-manage">
    <a-card :bordered="false" class="m-b-8px">
      <a-row :gutter="16" align="center">
        <a-col :span="6">
          <a-input-search v-model="queryParams.account_code" placeholder="搜索账号编码" allow-clear @search="handleSearch" @press-enter="handleSearch" />
        </a-col>
        <a-col :span="4">
          <a-select v-model="queryParams.status" placeholder="状态" allow-clear @change="handleSearch">
            <a-option value="active">
              可用
            </a-option>
            <a-option value="pending">
              待探活
            </a-option>
            <a-option value="expired">
              已过期
            </a-option>
            <a-option value="disabled">
              已停用
            </a-option>
          </a-select>
        </a-col>
        <a-col :span="4">
          <a-select v-model="queryParams.cli_kind" placeholder="CLI" allow-clear @change="handleSearch">
            <a-option value="qoder">
              qoder
            </a-option>
            <a-option value="lingeebuild">
              lingeebuild
            </a-option>
          </a-select>
        </a-col>
        <a-col :span="10">
          <a-space>
            <a-button type="primary" @click="handleSearch">
              搜索
            </a-button>
            <a-button type="primary" status="success" @click="handleAdd">
              <template #icon>
                <icon-plus />
              </template>
              新增账号
            </a-button>
          </a-space>
        </a-col>
      </a-row>
    </a-card>

    <div ref="tableWrap">
      <a-card :bordered="false">
        <a-table
          :loading="loading"
          :data="list"
          :columns="columns"
          :pagination="{ current: queryParams.page_num, pageSize: queryParams.page_size, total, showTotal: true }"
          :scroll="{ y: tableHeight }"
          row-key="id"
          @page-change="handlePageChange"
        >
          <template #owner="{ record }">
            {{ record.owner_user_id || '-' }}<span v-if="record.dept_id"> / {{ record.dept_id }}</span>
          </template>
          <template #status="{ record }">
            <a-tag :color="statusColor(record.status)">
              {{ record.status }}
            </a-tag>
          </template>
          <template #health="{ record }">
            <span v-if="record.last_health_at">
              {{ record.last_health_at }}
              <a-tag :color="record.last_health_ok ? 'green' : 'red'">{{ record.last_health_ok ? 'OK' : 'FAIL' }}</a-tag>
            </span>
            <span v-else>-</span>
          </template>
          <template #login_state="{ record }">
            <span v-if="record.login_state_present">
              <a-tag color="green">已就绪</a-tag>
              {{ formatBytes(record.login_state_size) }}
              <div class="login-state-time">{{ record.login_state_updated_at || '' }}</div>
            </span>
            <a-tag v-else color="gray">
              未上传
            </a-tag>
          </template>
          <template #operations="{ record }">
            <a-space>
              <a-button size="small" :loading="healthCheckingId === record.id" @click="handleHealthCheck(record)">
                探活
              </a-button>
              <a-button
                v-if="record.cli_kind === 'lingeebuild'"
                size="small"
                :loading="uploadingId === record.id"
                @click="triggerUpload(record)"
              >
                {{ record.login_state_present ? '更新登录态' : '上传登录态' }}
              </a-button>
              <a-button
                v-if="record.cli_kind === 'lingeebuild' && record.login_state_present"
                size="small"
                status="warning"
                @click="handleClearLoginState(record)"
              >
                清除登录态
              </a-button>
              <a-button size="small" @click="handleEdit(record)">
                编辑
              </a-button>
              <a-button size="small" status="danger" @click="handleDelete(record)">
                删除
              </a-button>
            </a-space>
          </template>
        </a-table>
      </a-card>
    </div>

    <a-modal v-model:visible="modalVisible" :title="isEdit ? '编辑 CLI 账号' : '新增 CLI 账号'" :width="720" :ok-loading="submitting" @ok="handleSubmit">
      <a-form :model="form" layout="vertical">
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="账号编码" required>
              <a-input v-model="form.account_code" placeholder="如：qoder-alice" :disabled="isEdit" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="显示名称" required>
              <a-input v-model="form.account_name" placeholder="如：Alice 的 qoder 账号" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-row :gutter="16">
          <a-col :span="8">
            <a-form-item label="CLI 类型">
              <a-select v-model="form.cli_kind" @change="onCliKindChange">
                <a-option value="qoder">
                  qoder
                </a-option>
                <a-option value="lingeebuild">
                  lingeebuild
                </a-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="认证方式">
              <a-select v-model="form.credential_mode">
                <a-option v-for="option in credentialModeOptions" :key="option.value" :value="option.value">
                  {{ option.label }}
                </a-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="最大并发（预留）">
              <a-input-number v-model="form.max_concurrent" :min="1" :max="10" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item :label="stateDirLabel">
          <a-input v-model="form.state_dir" :placeholder="stateDirPlaceholder" />
          <template #extra>
            {{ isLingeeForm ? '灵基的数据根：登录态、DB、日志、技能都会落在该目录；留空自动使用配置的 ai_account_root/<账号编码>。' : '建议每账号一个目录，隔离会话/技能/缓存；留空自动使用配置的 ai_account_root/<账号编码>。' }}
          </template>
        </a-form-item>
        <a-form-item v-if="form.credential_mode === 'pat'" label="PAT">
          <a-input-password v-model="form.pat" :placeholder="isEdit ? '留空表示不修改；粘贴新 PAT 会覆盖' : '粘贴 qoder_... 令牌（加密存储，不回显）'" />
          <template #extra>
            PAT 在 qoder 网页创建；平台用 secret_box 加密落库，执行时只注入子进程环境变量。
          </template>
        </a-form-item>
        <a-alert v-else-if="form.credential_mode === 'oauth'" type="info">
          设备码登录方式：创建后在服务器执行
          <code>qodercli --config-dir {{ form.state_dir || '<state_dir>' }} login</code>
          ，由账号本人在浏览器完成授权，再回列表点「探活」。
        </a-alert>
        <a-alert v-else type="info">
          灵基登录态：账号本人执行
          <code>LINGEE_BUILD_DIR={{ form.state_dir || '<state_dir>' }} lingeebuild auth login --qr</code>
          登录后，把 <code>~/.lingeebuild/data/lingeebuild.db</code> 与 <code>work-auth.json</code> 压缩成 zip；
          可在下方直接选择 zip，保存时自动上传并探活；也可保存后在列表点「上传登录态」。
        </a-alert>
        <a-form-item v-if="isLingeeForm" label="灵基登录态 zip（可选）">
          <a-upload :auto-upload="false" :show-file-list="false" accept=".zip,application/zip" @change="onLoginFileChange">
            <template #upload-button>
              <a-button>选择 zip</a-button>
            </template>
          </a-upload>
          <span v-if="pendingLoginFile" style="margin-left: 8px; color: var(--color-text-3)">
            {{ pendingLoginFile.name }}
          </span>
          <template #extra>
            选择后随账号保存一起上传；不选则保存后在列表上传。
          </template>
        </a-form-item>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="归属用户 ID">
              <a-input v-model="form.owner_user_id" placeholder="sys_user.id（可选）" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="部门 ID">
              <a-input v-model="form.dept_id" placeholder="费用归集用（可选）" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item v-if="isEdit" label="状态">
          <a-select v-model="form.status">
            <a-option value="active">
              active
            </a-option>
            <a-option value="pending">
              pending
            </a-option>
            <a-option value="expired">
              expired
            </a-option>
            <a-option value="disabled">
              disabled
            </a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="备注">
          <a-textarea v-model="form.remark" :auto-size="{ minRows: 2, maxRows: 4 }" />
        </a-form-item>
      </a-form>
    </a-modal>
    <input ref="uploadInput" type="file" accept=".zip,application/zip" style="display: none" @change="onUploadFile">
  </div>
</template>

<style scoped>
.ai-account-manage { padding: 0; }
code { padding: 0 4px; background: var(--color-fill-2); border-radius: 2px; }
.login-state-time { color: var(--color-text-3); font-size: 11px; }
</style>
