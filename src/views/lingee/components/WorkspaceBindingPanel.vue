<script setup lang="ts">
import type { LingeeCredentialView, LingeeWorkspaceBinding } from '@/api/lingeeApis'
import { Message } from '@arco-design/web-vue'
import { computed, ref } from 'vue'
import { ApiLingee } from '@/api/lingeeApis'
import { postAction, useGet } from '@/hooks'
import WorkspaceBindingModal from './WorkspaceBindingModal.vue'

defineProps<{
  credentials: LingeeCredentialView[]
}>()

const { data: rawData, isFetching: loading, execute: reload } = useGet<LingeeWorkspaceBinding[]>(
  ApiLingee.workspaceBindingList,
  undefined,
  { immediate: true },
)
const rows = computed(() => rawData.value || [])
const modalRef = ref<InstanceType<typeof WorkspaceBindingModal>>()

function openCreate() {
  modalRef.value?.open()
}

function openEdit(record: LingeeWorkspaceBinding) {
  modalRef.value?.open(record)
}

async function remove(record: LingeeWorkspaceBinding) {
  const res = await postAction(ApiLingee.workspaceBindingDelete, { id: record.id })
  if (!res)
    return
  Message.success('已删除')
  reload()
}
</script>

<template>
  <div>
    <div class="panel-toolbar">
      <span class="panel-hint">平台项目组 → 灵基工作区 + 默认模块（必须是灵基模块数字 ID）；模块查询选择后自动填 ID。</span>
      <a-button type="primary" @click="openCreate">
        新增映射
      </a-button>
    </div>
    <data-table :data="rows" :loading="loading" :pagination="false" row-key="id" :scroll="{ x: 1320 }">
      <template #columns>
        <a-table-column data-index="env_code" title="环境" :width="90" />
        <a-table-column data-index="project_group_name" title="平台项目组" :width="160" ellipsis tooltip />
        <a-table-column data-index="workspace_name" title="灵基工作区" :width="220" ellipsis tooltip>
          <template #cell="{ record }">
            <span>{{ record.workspace_name || '--' }}</span>
            <span v-if="record.workspace_code" class="sub-text">（{{ record.workspace_code }}）</span>
          </template>
        </a-table-column>
        <a-table-column data-index="module_name" title="默认模块" :width="180" ellipsis tooltip>
          <template #cell="{ record }">
            <span>{{ record.module_name || '--' }}</span>
            <span v-if="record.module_id" class="sub-text">（ID {{ record.module_id }}）</span>
          </template>
        </a-table-column>
        <a-table-column data-index="default_dataenv" title="默认测试环境" :width="140" ellipsis tooltip />
        <a-table-column data-index="enabled" title="启用" :width="70">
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
    <WorkspaceBindingModal ref="modalRef" :credentials="credentials" @saved="reload" />
  </div>
</template>

<style scoped>
.panel-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.panel-hint { color: var(--color-text-3); font-size: 12px; }
.sub-text { color: var(--color-text-3); font-size: 12px; }
</style>
