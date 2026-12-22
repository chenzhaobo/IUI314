<script lang="ts" setup>
import type { ColumnFilterState } from '@/hooks'
import { ref, computed, watch, onMounted } from 'vue'
import { Message } from '@arco-design/web-vue'
import ColumnFilterPanel from '@/components/common/ColumnFilterPanel.vue'
import { formatTime, useGet, useToken, postAction, putAction, deleteAction, emptyFilter, isFilterActive, toServerFilters, mergeServerFilters, remoteTableQueryPatch, type RemoteTableChange, useFilterPersistence, useTableAutoHeight, withTableDefaults } from '@/hooks'
import { ApiPerfEnv, ApiSysDictData } from '@/api/apis'

defineOptions({ name: 'env-manage' })

// ── 列表查询 ──────────────────────────────────
const queryParams = ref({
  page_num: 1,
  page_size: 10,
  keyword: '',
  env_type: '',
  status: '',
  product_line: '',
  filters: undefined as string | undefined,
  sort_by: undefined as string | undefined,
  sort_order: undefined as string | undefined,
})

// ── 产品线字典 ──────────────────────────────────
const { data: dictRaw } = useGet<any>(ApiSysDictData.getByType, { dict_type: 'perf_product_line' }, { immediate: true })
const productLineOptions = computed(() => (Array.isArray(dictRaw.value) ? dictRaw.value : []).map((d: any) => ({ label: d.dict_label, value: d.dict_value })))
const defaultProductLine = computed(() => {
  const arr = Array.isArray(dictRaw.value) ? dictRaw.value : []
  const defaultItem = arr.find((d: any) => d.is_default === 'Y')
  return defaultItem?.dict_value || arr[0]?.dict_value || ''
})

watch(dictRaw, (val) => {
  if (!queryParams.value.product_line && Array.isArray(val) && val.length > 0) {
    queryParams.value.product_line = defaultProductLine.value
  }
}, { immediate: true })

const { isFetching: isLoading, data: rawListData, execute: getList } = useGet<any>(ApiPerfEnv.getList, queryParams, { immediate: true })
const dataList = computed(() => rawListData.value?.list || [])
const total = computed(() => rawListData.value?.total || 0)

function handleSearch() {
  queryParams.value.page_num = 1
  getList()
}
function handlePageChange(page: number) {
  queryParams.value.page_num = page
  getList()
}
// 改每页条数必须同时回到第 1 页：原本停在第 5 页、条数从 10 改成 50 时，
// 第 5 页往往已超出新的总页数，后端返回空列表，看起来像"数据没了"。
function handlePageSizeChange(size: number) {
  queryParams.value.page_size = size
  queryParams.value.page_num = 1
  getList()
}

// ── 列头筛选（服务端）──────────────────────────────
// 服务端分页页面必须走后端筛：前端筛只筛当前页，搜靠后的记录会搜不到。
const FILTERABLE_COLUMNS = ['env_name', 'env_code', 'db_host', 'meta_db_name', 'db_prefix'] as const
const columnFilters = ref<Record<string, ColumnFilterState>>(
  Object.fromEntries(FILTERABLE_COLUMNS.map(k => [k, emptyFilter('text')])),
)
const autoFilters = ref<string | undefined>(undefined)

function filterableOf(key: string) {
  return {
    slotName: `filter-${key}`,
    filteredValue: isFilterActive(columnFilters.value[key]) ? ['1'] : [],
    filter: () => true,
    hideButton: true,
  }
}

function onColumnFilterChange() {
  queryParams.value.filters = mergeServerFilters(toServerFilters(columnFilters.value), autoFilters.value)
  queryParams.value.page_num = 1
  getList()
}
function handleRemoteChange(change: RemoteTableChange) {
  autoFilters.value = change.filtersJson
  Object.assign(queryParams.value, remoteTableQueryPatch(change, toServerFilters(columnFilters.value)))
  getList()
}

// ── 环境类型字典 ──────────────────────────────
const { data: envTypeDictRaw } = useGet<any>(ApiSysDictData.getByType, { dict_type: 'perf_env_type' }, { immediate: true })
const envTypeOptions = computed(() => {
  const items = (Array.isArray(envTypeDictRaw.value) ? envTypeDictRaw.value : []).map((d: any) => ({ label: d.dict_label, value: d.dict_value }))
  return [{ label: '全部', value: '' }, ...items]
})
const envTypeFormOptions = computed(() => (Array.isArray(envTypeDictRaw.value) ? envTypeDictRaw.value : []).map((d: any) => ({ label: d.dict_label, value: d.dict_value })))

const columns = computed(() => withTableDefaults([
  { title: '环境名称', dataIndex: 'env_name', width: 160, filterable: filterableOf('env_name') },
  { title: '编码', dataIndex: 'env_code', width: 100, filterable: filterableOf('env_code') },
  { title: '产品线', dataIndex: 'product_line', width: 80 },
  { title: '类型', dataIndex: 'env_type', width: 70, slotName: 'env_type' },
  { title: 'DB地址', dataIndex: 'db_host', width: 130, filterable: filterableOf('db_host') },
  { title: '端口', dataIndex: 'db_port', width: 60 },
  { title: 'Meta库', dataIndex: 'meta_db_name', width: 140, filterable: filterableOf('meta_db_name') },
  { title: 'DB前缀', dataIndex: 'db_prefix', width: 110, filterable: filterableOf('db_prefix') },
  { title: '同步状态', dataIndex: 'sync_status', width: 80, slotName: 'sync_status' },
  { title: '最后同步', dataIndex: 'last_sync_at', width: 160, slotName: 'last_sync' },
  { title: '状态', dataIndex: 'status', width: 60, slotName: 'status' },
  { title: '操作', dataIndex: 'operations', slotName: 'operations', width: 200, fixed: 'right' as const },
]))

// ── 表格高度自适应（滚动条在表格内，表头固定）──────────
const tableWrap = ref<HTMLElement>()
const { tableHeight } = useTableAutoHeight(tableWrap)

// 列筛选条件按标签页暂存；恢复后同步到查询参数并重查一次
useFilterPersistence('perf-env-manage', { columnFilters })
onMounted(() => {
  const restored = mergeServerFilters(toServerFilters(columnFilters.value), autoFilters.value)
  if (restored) {
    queryParams.value.filters = restored
    queryParams.value.page_num = 1
    getList()
  }
})

// ── 新增/编辑弹窗 ──────────────────────────────────
const modalVisible = ref(false)
const isEdit = ref(false)
const form = ref<any>({
  jmx_params_json: { p_URL: '', p_userName: '', p_passWord: '', p_accountId: '' }
})
const submitting = ref(false)

function handleAdd() {
  isEdit.value = false
  form.value = {
    env_name: '', env_code: '', env_type: 'sit', product_line: defaultProductLine.value,
    db_host: '', db_port: 5432, db_user: 'fitest',
    db_password: '', db_prefix: 'benchmarksit_', meta_db_name: 'benchmarksit_meta',
    status: '1', remark: '', jmx_params_json: { p_URL: '', p_userName: '', p_passWord: '', p_accountId: '' },
  }
  modalVisible.value = true
}

function handleEdit(record: any) {
  isEdit.value = true
  const jmxParams = record.jmx_params_json || {}
  form.value = {
    ...record,
    jmx_params_json: {
      p_URL: jmxParams.p_URL || '',
      p_userName: jmxParams.p_userName || '',
      p_passWord: jmxParams.p_passWord || '',
      p_accountId: jmxParams.p_accountId || '',
    },
  }
  modalVisible.value = true
}

async function handleSubmit() {
  if (!form.value.env_name) { Message.warning('请输入环境名称'); return }
  if (!form.value.env_code) { Message.warning('请输入环境编码'); return }
  if (!form.value.db_host) { Message.warning('请输入数据库地址'); return }
  submitting.value = true
  try {
    if (isEdit.value) {
      const res = await putAction(ApiPerfEnv.edit, form.value)
      if (!res) return
      Message.success('编辑成功')
    } else {
      const res = await postAction(ApiPerfEnv.add, form.value)
      if (!res) return
      Message.success('添加成功')
    }
    modalVisible.value = false
    getList()
  } finally {
    submitting.value = false
  }
}

// ── 删除 ──────────────────────────────────
async function handleDelete(record: any) {
  const res = await deleteAction(ApiPerfEnv.delete, { ids: [record.id] })
  if (!res) return
  Message.success('删除成功')
  getList()
}


// ── 环境健康检查 ──────────────────────────────────
const healthCheckVisible = ref(false)
const healthCheckLoading = ref(false)
const healthCheckResult = ref<any>(null)

async function handleHealthCheck(record: any) {
  healthCheckVisible.value = true
  healthCheckLoading.value = true
  healthCheckResult.value = null
  const { token } = useToken()
  const base = import.meta.env.VITE_API_BASE_URL || ''
  try {
    const resp = await fetch(`${base}/perf/env/health_check?id=${encodeURIComponent(record.id)}`, {
      headers: { Authorization: token },
    })
    const data = await resp.json()
    healthCheckResult.value = data.data || data
  } finally {
    healthCheckLoading.value = false
  }
}
</script>

<template>
  <div class="perf-env-manage">
    <a-card :bordered="false" class="m-b-8px">
      <a-row :gutter="16">
        <a-col :span="6">
          <a-input-search v-model="queryParams.keyword" placeholder="搜索环境名称/编码" allow-clear @search="handleSearch" @press-enter="handleSearch" />
        </a-col>
        <a-col :span="4">
          <a-select v-model="queryParams.env_type" :options="envTypeOptions" placeholder="环境类型" allow-clear @change="handleSearch" />
        </a-col>
        <a-col :span="4">
          <a-select v-model="queryParams.product_line" :options="productLineOptions" placeholder="产品线" allow-clear @change="handleSearch" />
        </a-col>
        <a-col :span="6">
          <a-space>
            <a-button type="primary" @click="handleSearch">搜索</a-button>
            <a-button type="primary" status="success" @click="handleAdd">
              <template #icon><icon-plus /></template>
              新增环境
            </a-button>
          </a-space>
        </a-col>
      </a-row>
    </a-card>

    <a-card :bordered="false">
    <div ref="tableWrap">
<data-table
  column-resizable
        :loading="isLoading"
        :data="dataList"
        :columns="columns"
        :pagination="{ total, current: queryParams.page_num, pageSize: queryParams.page_size, showTotal: true, showPageSize: true }"
        row-key="id"
        :scroll="{ y: tableHeight }"
        @page-change="handlePageChange"
        @page-size-change="handlePageSizeChange"
        @remote-change="handleRemoteChange"
        remote
      >
        <template v-for="key in FILTERABLE_COLUMNS" #[`filter-${key}`] :key="key">
          <ColumnFilterPanel v-model="columnFilters[key]" @change="onColumnFilterChange" />
        </template>
        <template #env_type="{ record }">
          <a-tag>{{ record.env_type }}</a-tag>
        </template>
        <template #sync_status="{ record }">
          <a-tag :color="record.sync_status === 'success' ? 'green' : record.sync_status === 'syncing' ? 'blue' : record.sync_status === 'failed' ? 'red' : 'gray'">
            {{ record.sync_status || 'idle' }}
          </a-tag>
        </template>
        <template #last_sync="{ record }">
          {{ formatTime(record.last_sync_at) }}
        </template>
        <template #status="{ record }">
          <a-tag :color="record.status === '1' ? 'green' : 'red'">{{ record.status === '1' ? '启用' : '禁用' }}</a-tag>
        </template>
        <template #operations="{ record }">
          <a-space>
            <a-button type="text" size="small" @click="handleEdit(record)">编辑</a-button>
            <a-button type="text" size="small" @click="handleHealthCheck(record)">健康检查</a-button>
            <a-popconfirm content="确认删除？删除后不可恢复" @ok="handleDelete(record)">
              <a-button type="text" size="small" status="danger">删除</a-button>
            </a-popconfirm>
          </a-space>
        </template>
      </data-table>
    </div>
    </a-card>

    <!-- 新增/编辑弹窗 -->
    <a-modal v-model:visible="modalVisible" :title="isEdit ? '编辑环境' : '新增环境'" :width="600" :ok-loading="submitting" @ok="handleSubmit">
      <a-form :model="form" layout="vertical">
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="环境名称" required>
              <a-input v-model="form.env_name" placeholder="如：SIT性能测试环境" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="环境编码" required>
              <a-input v-model="form.env_code" placeholder="如：benchmarksit" :disabled="isEdit" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-row :gutter="16">
          <a-col :span="8">
            <a-form-item label="环境类型">
              <a-select v-model="form.env_type" :options="envTypeFormOptions" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="产品线">
              <a-select v-model="form.product_line" :options="productLineOptions" placeholder="选择产品线" allow-search />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="状态">
              <a-select v-model="form.status">
                <a-option value="1">启用</a-option>
                <a-option value="0">禁用</a-option>
              </a-select>
            </a-form-item>
          </a-col>
        </a-row>
        <a-row :gutter="16">
          <a-col :span="16">
            <a-form-item label="数据库地址" required>
              <a-input v-model="form.db_host" placeholder="如：172.20.198.11" />
            </a-form-item>
          </a-col>
          <a-col :span="8">
            <a-form-item label="端口">
              <a-input-number v-model="form.db_port" :min="1" :max="65535" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-row :gutter="16">
          <a-col :span="8">
            <a-form-item label="数据库用户">
              <a-input v-model="form.db_user" placeholder="fitest" />
            </a-form-item>
          </a-col>
          <a-col :span="16">
            <a-form-item label="数据库密码">
              <a-input-password v-model="form.db_password" placeholder="密码" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="数据库前缀">
              <a-input v-model="form.db_prefix" placeholder="如：benchmarksit_" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="Meta库名">
              <a-input v-model="form.meta_db_name" placeholder="如：benchmarksit_meta" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="备注">
          <a-textarea v-model="form.remark" :auto-size="{ minRows: 2, maxRows: 4 }" />
        </a-form-item>
        <a-divider orientation="left">JMeter 参数覆盖</a-divider>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="应用URL">
              <a-input v-model="form.jmx_params_json.p_URL" placeholder="如：http://172.20.198.18:8023/ierp/" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="用户名">
              <a-input v-model="form.jmx_params_json.p_userName" placeholder="如：17299999999" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item label="密码">
              <a-input v-model="form.jmx_params_json.p_passWord" placeholder="如：1234567" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="租户ID">
              <a-input v-model="form.jmx_params_json.p_accountId" placeholder="如：2007312591172407296" />
            </a-form-item>
          </a-col>
        </a-row>
      </a-form>
    </a-modal>

    <!-- 环境健康检查弹窗 -->
    <a-modal v-model:visible="healthCheckVisible" title="环境健康检查" :footer="false" :width="480">
      <a-spin :loading="healthCheckLoading" style="width: 100%">
        <div v-if="healthCheckResult" style="text-align: center; padding: 20px 0">
          <a-result
            :status="healthCheckResult.status === 'healthy' ? 'success' : 'error'"
            :title="healthCheckResult.status === 'healthy' ? '连接正常' : '连接异常'"
          >
            <template #extra>
              <a-descriptions :column="1" layout="inline-horizontal" bordered size="small" style="text-align: left">
                <a-descriptions-item label="数据库地址">{{ healthCheckResult.db_host }}:{{ healthCheckResult.db_port }}</a-descriptions-item>
                <a-descriptions-item v-if="healthCheckResult.latency_ms !== undefined" label="连接延迟">{{ healthCheckResult.latency_ms }} ms</a-descriptions-item>
                <a-descriptions-item v-if="healthCheckResult.error" label="错误信息">{{ healthCheckResult.error }}</a-descriptions-item>
              </a-descriptions>
            </template>
          </a-result>
        </div>
      </a-spin>
    </a-modal>
  </div>
</template>

<style scoped>
.perf-env-manage { padding: 0; }
</style>
