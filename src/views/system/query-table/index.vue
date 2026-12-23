<script setup lang="ts">
import type { DataQuerySyncResult, DataQueryTable } from '@/api/dataQueryApis'
import { Message } from '@arco-design/web-vue'
import { computed, reactive, ref } from 'vue'
import { ApiDataQuery } from '@/api/dataQueryApis'
import { formatTime, postAction, putAction, useGet } from '@/hooks'

defineOptions({ name: 'query-table' })

const DOMAINS = [
  ['container', '容器'], ['monitor', '监控'], ['flame', '火焰图'], ['log', '日志下载'],
  ['security', '安全测试'], ['static_scan', '静态扫描'], ['public_cloud_perf', '公有云性能'],
  ['platform_monitor', '平台自身监控'], ['ai_center', 'AI 中心'], ['perf_test', '性能压测'], ['platform_ops', '平台运维'],
] as const
const domainLabel = (key: string) => DOMAINS.find(([value]) => value === key)?.[1] || key

const filters = reactive({ keyword: '', domain: '', status: '' })
const queryParams = computed(() => ({
  keyword: filters.keyword || '',
  domain: filters.domain || '',
  status: filters.status || '',
}))
const { data: rawRows, isFetching: loading, execute: fetchList } = useGet<DataQueryTable[]>(ApiDataQuery.list, queryParams, { immediate: true })
const rows = computed(() => rawRows.value ?? [])
const syncing = ref(false)

async function syncTables() {
  syncing.value = true
  try {
    const res = await postAction<DataQuerySyncResult>(ApiDataQuery.sync, {})
    if (res !== null)
      Message.success(`同步完成：新增 ${res.added} 张表，共 ${res.total} 张`)
    await fetchList()
  } finally {
    syncing.value = false
  }
}

const modalVisible = ref(false)
const saving = ref(false)
const form = reactive({
  id: '', table_name: '', display_name: '', domain: 'platform_ops', status: '1', description: '', sort_order: 0,
})

function openEdit(record: DataQueryTable) {
  Object.assign(form, {
    id: record.id,
    table_name: record.table_name,
    display_name: record.display_name,
    domain: record.domain,
    status: record.status,
    description: record.description || '',
    sort_order: record.sort_order,
  })
  modalVisible.value = true
}

async function saveEdit() {
  if (!form.display_name.trim()) {
    Message.warning('显示名不能为空')
    return
  }
  saving.value = true
  try {
    const res = await putAction<DataQueryTable>(ApiDataQuery.edit, {
      id: form.id,
      display_name: form.display_name,
      domain: form.domain,
      status: form.status,
      description: form.description,
      sort_order: form.sort_order,
    })
    if (res === null)
      return
    Message.success('保存成功')
    modalVisible.value = false
    await fetchList()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="page-container">
    <a-card :bordered="false">
      <a-alert type="info" style="margin-bottom: 12px">
        平台只读 SQL 查询的可访问表清单：MCP 按业务域授权（用户只有某业务域权限时只能查询该域已启用的表），停用即加入黑名单。
      </a-alert>
      <div class="toolbar" style="display: flex; gap: 8px; margin-bottom: 12px">
        <a-input v-model="filters.keyword" placeholder="搜索表名/说明" allow-clear style="width: 220px" @press-enter="() => fetchList()" @clear="() => fetchList()" />
        <a-select v-model="filters.domain" placeholder="全部业务域" allow-clear style="width: 170px" @change="() => fetchList()">
          <a-option v-for="[value, label] in DOMAINS" :key="value" :value="value">{{ label }}</a-option>
        </a-select>
        <a-select v-model="filters.status" placeholder="全部状态" allow-clear style="width: 120px" @change="() => fetchList()">
          <a-option value="1">已启用</a-option>
          <a-option value="0">已停用/黑名单</a-option>
        </a-select>
        <a-button @click="() => fetchList()">刷新</a-button>
        <div style="flex: 1" />
        <a-button type="primary" :loading="syncing" @click="syncTables">同步数据库表</a-button>
      </div>
      <data-table :data="rows" :loading="loading" :pagination="false" row-key="id" :scroll="{ x: 1250 }">
        <template #columns>
          <a-table-column data-index="table_name" title="表名" :width="240" ellipsis tooltip />
          <a-table-column data-index="display_name" title="显示名" :width="200" ellipsis tooltip />
          <a-table-column data-index="domain" title="业务域" :width="130">
            <template #cell="{ record }">{{ domainLabel(record.domain) }}</template>
          </a-table-column>
          <a-table-column data-index="status" title="状态" :width="110">
            <template #cell="{ record }">
              <a-tag :color="record.status === '1' ? 'green' : 'red'" size="small">{{ record.status === '1' ? '启用' : '停用' }}</a-tag>
            </template>
          </a-table-column>
          <a-table-column data-index="description" title="说明" ellipsis tooltip />
          <a-table-column data-index="updated_at" title="更新时间" :width="170">
            <template #cell="{ record }">{{ record.updated_at ? formatTime(record.updated_at) : '-' }}</template>
          </a-table-column>
          <a-table-column data-index="operations" title="操作" :width="90" fixed="right">
            <template #cell="{ record }">
              <a-link @click="openEdit(record)">编辑</a-link>
            </template>
          </a-table-column>
        </template>
      </data-table>
    </a-card>
    <a-modal v-model:visible="modalVisible" title="编辑数据查询表" :confirm-loading="saving" @ok="saveEdit">
      <a-form :model="form" layout="vertical">
        <a-form-item label="表名"><a-input v-model="form.table_name" disabled /></a-form-item>
        <a-form-item label="显示名" required><a-input v-model="form.display_name" /></a-form-item>
        <a-form-item label="业务域" required>
          <a-select v-model="form.domain">
            <a-option v-for="[value, label] in DOMAINS" :key="value" :value="value">{{ label }}</a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="状态">
          <a-select v-model="form.status">
            <a-option value="1">启用</a-option>
            <a-option value="0">停用/黑名单</a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="说明"><a-textarea v-model="form.description" :max-length="500" show-word-limit /></a-form-item>
        <a-form-item label="排序"><a-input-number v-model="form.sort_order" /></a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>
