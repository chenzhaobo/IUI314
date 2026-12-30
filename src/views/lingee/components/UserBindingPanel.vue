<script setup lang="ts">
import type {
  LingeeCredentialView,
  LingeeMetaListResult,
  LingeePlatformUserOption,
  LingeeUserBinding,
  SaveUserBindingPayload,
} from '@/api/lingeeApis'
import { Message } from '@arco-design/web-vue'
import { computed, ref } from 'vue'
import { ApiLingee } from '@/api/lingeeApis'
import { getAction, postAction, useGet } from '@/hooks'

const props = defineProps<{
  credentials: LingeeCredentialView[]
}>()

interface UserBindingForm extends SaveUserBindingPayload {
  remark: string
}

const { data: rawData, isFetching: loading, execute: reload } = useGet<LingeeUserBinding[]>(
  ApiLingee.userBindingList,
  undefined,
  { immediate: true },
)
const rows = computed(() => rawData.value || [])
const defaultEnv = computed(() => props.credentials.find(item => item.is_default)?.env_code || props.credentials[0]?.env_code || 'patch')

const visible = ref(false)
const saving = ref(false)
const editingId = ref('')
const verifying = ref(false)
const userKeyword = ref('')
const userOptions = ref<LingeePlatformUserOption[]>([])
const form = ref<UserBindingForm>(emptyForm())

function emptyForm(): UserBindingForm {
  return {
    user_id: '',
    employee_no: '',
    dmp_user_id: '',
    dmp_user_name: '',
    enabled: true,
    remark: '',
  }
}

function openCreate() {
  editingId.value = ''
  form.value = emptyForm()
  userKeyword.value = ''
  userOptions.value = []
  visible.value = true
  void searchUsers()
}

function openEdit(record: LingeeUserBinding) {
  editingId.value = record.id
  form.value = {
    user_id: record.user_id,
    employee_no: record.employee_no,
    dmp_user_id: record.dmp_user_id,
    dmp_user_name: record.dmp_user_name,
    enabled: record.enabled,
    remark: record.remark || '',
  }
  userOptions.value = [{
    id: record.user_id,
    user_name: record.user_name,
    user_nickname: record.user_nickname,
  }]
  userKeyword.value = ''
  visible.value = true
}

async function searchUsers() {
  const data = await getAction<LingeePlatformUserOption[]>(ApiLingee.platformUsers, {
    keyword: userKeyword.value.trim() || undefined,
  })
  if (!data)
    return
  userOptions.value = data
  if (!data.length)
    Message.warning('未查询到平台用户，请调整关键字')
}

async function verifyEmployeeNo() {
  const employeeNo = form.value.employee_no.trim()
  if (!employeeNo) {
    Message.warning('请先填写灵基工号')
    return
  }
  verifying.value = true
  try {
    const data = await getAction<LingeeMetaListResult>(ApiLingee.metaUsers, {
      env_code: defaultEnv.value,
      keyword: employeeNo,
    })
    if (!data)
      return
    const matched = (data.items || []).find((item) => {
      const userNo = item.user_no
      return userNo !== null && userNo !== undefined && String(userNo) === employeeNo
    })
    if (!matched) {
      Message.warning(`灵基环境 ${defaultEnv.value} 未查到工号 ${employeeNo}`)
      return
    }
    form.value.dmp_user_id = String(matched.user_id ?? '')
    form.value.dmp_user_name = String(matched.user_name ?? '')
    Message.success(`已匹配灵基用户：${form.value.dmp_user_name || employeeNo}`)
  }
  finally {
    verifying.value = false
  }
}

async function save() {
  if (!form.value.user_id || !form.value.employee_no.trim()) {
    Message.warning('平台用户与灵基工号均为必填')
    return
  }
  saving.value = true
  try {
    const payload: SaveUserBindingPayload = {
      user_id: form.value.user_id,
      employee_no: form.value.employee_no.trim(),
      dmp_user_id: form.value.dmp_user_id || undefined,
      dmp_user_name: form.value.dmp_user_name || undefined,
      enabled: form.value.enabled,
      remark: form.value.remark?.trim() || undefined,
    }
    const res = await postAction(ApiLingee.userBindingSave, payload)
    if (!res)
      return
    Message.success('人员映射已保存')
    visible.value = false
    reload()
  }
  finally {
    saving.value = false
  }
}

async function remove(record: LingeeUserBinding) {
  const res = await postAction(ApiLingee.userBindingDelete, { id: record.id })
  if (!res)
    return
  Message.success('已删除')
  reload()
}
</script>

<template>
  <div>
    <div class="panel-toolbar">
      <span class="panel-hint">提交灵基时创建人/修改人/处理人需要传工号；这里把平台用户映射到灵基工号（employee_number），查询校验来自已配置的灵基工作区成员。</span>
      <a-button type="primary" @click="openCreate">
        新增人员映射
      </a-button>
    </div>
    <data-table :data="rows" :loading="loading" :pagination="false" row-key="id" :scroll="{ x: 1000 }">
      <template #columns>
        <a-table-column data-index="user_nickname" title="平台用户" :width="180">
          <template #cell="{ record }">
            <span>{{ record.user_nickname || '--' }}</span>
            <span class="sub-text">（{{ record.user_name }}）</span>
          </template>
        </a-table-column>
        <a-table-column data-index="employee_no" title="灵基工号" :width="120" />
        <a-table-column data-index="dmp_user_name" title="灵基用户" :width="180">
          <template #cell="{ record }">
            <span>{{ record.dmp_user_name || '--' }}</span>
            <span v-if="record.dmp_user_id" class="sub-text">（{{ record.dmp_user_id }}）</span>
          </template>
        </a-table-column>
        <a-table-column data-index="enabled" title="启用" :width="80">
          <template #cell="{ record }">
            <a-tag :color="record.enabled ? 'green' : 'gray'" size="small">
              {{ record.enabled ? '启用' : '停用' }}
            </a-tag>
          </template>
        </a-table-column>
        <a-table-column data-index="updated_at" title="更新时间" :width="170" />
        <a-table-column title="操作" :width="130" fixed="right">
          <template #cell="{ record }">
            <a-space>
              <a-link @click="openEdit(record)">
                编辑
              </a-link>
              <a-popconfirm content="确认删除该映射？" @ok="remove(record)">
                <a-link status="danger">
                  删除
                </a-link>
              </a-popconfirm>
            </a-space>
          </template>
        </a-table-column>
      </template>
    </data-table>

    <a-modal v-model:visible="visible" :title="editingId ? '编辑人员映射' : '新增人员映射'" :width="600" :ok-loading="saving" @ok="save">
      <a-form :model="form" layout="vertical">
        <a-form-item label="平台用户" required>
          <div class="search-row">
            <a-input v-model="userKeyword" placeholder="姓名/账号关键字" allow-clear @press-enter="searchUsers" />
            <a-button @click="searchUsers">
              查询用户
            </a-button>
          </div>
          <a-select v-model="form.user_id" style="width: 100%; margin-top: 8px" placeholder="选择平台用户" :disabled="Boolean(editingId)">
            <a-option v-for="user in userOptions" :key="user.id" :value="user.id">
              {{ user.user_nickname || user.user_name }}（{{ user.user_name }}）
            </a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="灵基工号（employee_number）" required>
          <div class="search-row">
            <a-input v-model="form.employee_no" placeholder="如 47844" allow-clear @press-enter="verifyEmployeeNo" />
            <a-button :loading="verifying" @click="verifyEmployeeNo">
              查询校验
            </a-button>
          </div>
        </a-form-item>
        <a-form-item label="灵基用户（校验结果，可选）">
          <a-input v-model="form.dmp_user_name" placeholder="姓名" allow-clear />
          <a-input v-model="form.dmp_user_id" placeholder="user_id" allow-clear style="margin-top: 8px" />
        </a-form-item>
        <a-form-item label="启用">
          <a-switch v-model="form.enabled" />
        </a-form-item>
        <a-form-item label="备注">
          <a-input v-model="form.remark" allow-clear />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<style scoped>
.panel-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.panel-hint { color: var(--color-text-3); font-size: 12px; }
.sub-text { color: var(--color-text-3); font-size: 12px; }
.search-row { display: flex; align-items: center; gap: 8px; }
</style>
