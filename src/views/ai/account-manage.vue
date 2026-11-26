<script lang="ts" setup>
import type { AiCliAccount, AiListResult } from '@/api/aiApis'
import { Message, Modal } from '@arco-design/web-vue'
import { computed, ref } from 'vue'
import { ApiAiAccount } from '@/api/aiApis'
import { ErrorFlag } from '@/api/apis'
import { useDelete, useGet, usePost, usePut, useTableAutoHeight, withTableDefaults } from '@/hooks'

defineOptions({ name: 'ai-account-manage' })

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

function handleSearch() { queryParams.value.page_num = 1; fetchList() }
function handlePageChange(page: number) { queryParams.value.page_num = page; fetchList() }

const modalVisible = ref(false)
const isEdit = ref(false)
const form = ref<AccountForm>(emptyForm())
const submitting = ref(false)

function handleAdd() {
  isEdit.value = false
  form.value = emptyForm()
  modalVisible.value = true
}

function handleEdit(record: AiCliAccount) {
  isEdit.value = true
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

async function handleSubmit() {
  if (!form.value.account_code.trim() || !form.value.account_name.trim()) {
    Message.warning('账号编码与名称不能为空')
    return
  }
  if (!isEdit.value && form.value.credential_mode === 'pat' && !form.value.pat.trim()) {
    Message.warning('PAT 模式需要粘贴令牌；也可先建 oauth 账号再在服务器登录')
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
    if (isEdit.value) {
      payload.id = form.value.id
      payload.status = form.value.status
      const result = usePut(ApiAiAccount.edit, payload)
      await result.execute()
      error = result.error.value
    }
    else {
      const result = usePost(ApiAiAccount.add, payload)
      await result.execute()
      error = result.error.value
    }
    if (error) return
    Message.success(isEdit.value ? '已保存；建议立即探活' : '已创建；请到列表点「探活」')
    modalVisible.value = false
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
      if (error.value || data.value === ErrorFlag) return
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

function statusColor(status: string) {
  if (status === 'active') return 'green'
  if (status === 'pending') return 'orange'
  if (status === 'expired') return 'red'
  return 'gray'
}

const columns = withTableDefaults([
  { title: '账号编码', dataIndex: 'account_code', width: 150 },
  { title: '名称', dataIndex: 'account_name', width: 130 },
  { title: 'CLI', dataIndex: 'cli_kind', width: 70 },
  { title: '认证', dataIndex: 'credential_mode', width: 80 },
  { title: '状态目录', dataIndex: 'state_dir', width: 220 },
  { title: '归属/部门', dataIndex: 'owner_user_id', width: 130, slotName: 'owner' },
  { title: '状态', dataIndex: 'status', width: 90, slotName: 'status' },
  { title: '最近探活', dataIndex: 'last_health_at', width: 170, slotName: 'health' },
  { title: '操作', dataIndex: 'operations', slotName: 'operations', width: 220, fixed: 'right' as const },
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
            <a-option value="active">可用</a-option>
            <a-option value="pending">待探活</a-option>
            <a-option value="expired">已过期</a-option>
            <a-option value="disabled">已停用</a-option>
          </a-select>
        </a-col>
        <a-col :span="4">
          <a-select v-model="queryParams.cli_kind" placeholder="CLI" allow-clear @change="handleSearch">
            <a-option value="qoder">qoder</a-option>
          </a-select>
        </a-col>
        <a-col :span="10">
          <a-space>
            <a-button type="primary" @click="handleSearch">搜索</a-button>
            <a-button type="primary" status="success" @click="handleAdd">
              <template #icon><icon-plus /></template>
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
            <a-tag :color="statusColor(record.status)">{{ record.status }}</a-tag>
          </template>
          <template #health="{ record }">
            <span v-if="record.last_health_at">
              {{ record.last_health_at }}
              <a-tag :color="record.last_health_ok ? 'green' : 'red'">{{ record.last_health_ok ? 'OK' : 'FAIL' }}</a-tag>
            </span>
            <span v-else>-</span>
          </template>
          <template #operations="{ record }">
            <a-space>
              <a-button size="small" :loading="healthCheckingId === record.id" @click="handleHealthCheck(record)">探活</a-button>
              <a-button size="small" @click="handleEdit(record)">编辑</a-button>
              <a-button size="small" status="danger" @click="handleDelete(record)">删除</a-button>
            </a-space>
          </template>
        </a-table>
      </a-card>
    </div>

    <a-modal v-model:visible="modalVisible" :title="isEdit ? '编辑 CLI 账号' : '新增 CLI 账号'" :width="720" :ok-loading="submitting" @ok="handleSubmit">
      <a-form :model="form" layout="vertical">
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="账号编码" required><a-input v-model="form.account_code" placeholder="如：qoder-alice" :disabled="isEdit" /></a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="显示名称" required><a-input v-model="form.account_name" placeholder="如：Alice 的 qoder 账号" /></a-form-item>
          </a-col>
        </a-row>
        <a-row :gutter="16">
          <a-col :span="8">
            <a-form-item label="CLI 类型">
              <a-select v-model="form.cli_kind"><a-option value="qoder">qoder</a-option></a-select>
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="认证方式">
              <a-select v-model="form.credential_mode">
                <a-option value="pat">PAT（推荐）</a-option>
                <a-option value="oauth">设备码登录</a-option>
              </a-select>
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="最大并发（预留）"><a-input-number v-model="form.max_concurrent" :min="1" :max="10" /></a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="状态目录（state_dir，qodercli --config-dir）">
          <a-input v-model="form.state_dir" placeholder="如：/data/ai-accounts/qoder-alice；留空使用进程默认 ~/.qoder（不推荐）" />
          <template #extra>建议每账号一个目录，隔离会话/技能/缓存。目录需服务运行账号可读写。</template>
        </a-form-item>
        <a-form-item v-if="form.credential_mode === 'pat'" label="PAT">
          <a-input-password v-model="form.pat" :placeholder="isEdit ? '留空表示不修改；粘贴新 PAT 会覆盖' : '粘贴 qoder_... 令牌（加密存储，不回显）'" />
          <template #extra>PAT 在 qoder 网页创建；平台用 secret_box 加密落库，执行时只注入子进程环境变量。</template>
        </a-form-item>
        <a-alert v-else type="info">
          设备码登录方式：创建后在服务器执行
          <code>qodercli --config-dir {{ form.state_dir || '<state_dir>' }} login</code>
          ，由账号本人在浏览器完成授权，再回列表点「探活」。
        </a-alert>
        <a-row :gutter="16">
          <a-col :span="12"><a-form-item label="归属用户 ID"><a-input v-model="form.owner_user_id" placeholder="sys_user.id（可选）" /></a-form-item></a-col>
          <a-col :span="12"><a-form-item label="部门 ID"><a-input v-model="form.dept_id" placeholder="费用归集用（可选）" /></a-form-item></a-col>
        </a-row>
        <a-form-item v-if="isEdit" label="状态">
          <a-select v-model="form.status">
            <a-option value="active">active</a-option>
            <a-option value="pending">pending</a-option>
            <a-option value="expired">expired</a-option>
            <a-option value="disabled">disabled</a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="备注"><a-textarea v-model="form.remark" :auto-size="{ minRows: 2, maxRows: 4 }" /></a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<style scoped>
.ai-account-manage { padding: 0; }
code { padding: 0 4px; background: var(--color-fill-2); border-radius: 2px; }
</style>
