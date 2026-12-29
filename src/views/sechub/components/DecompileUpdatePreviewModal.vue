<script setup lang="ts">
import type { DecompileUpdateChange, DecompileUpdatePreviewResult, DecompileUpdatePreviewRow } from '@/types/decompile'
import { Message } from '@arco-design/web-vue'
import { computed, ref } from 'vue'
import { ApiSecDecompile } from '@/api/sechubApis'
import { isRequestFailed, useGet, usePost } from '@/hooks'

interface SourceRef {
  id: string
  name: string
}

const emit = defineEmits<{
  (e: 'updated'): void
}>()

const visible = ref(false)
const source = ref<SourceRef>()
const loading = ref(false)
const failed = ref(false)
const submitting = ref(false)
const preview = ref<DecompileUpdatePreviewResult | null>(null)

const previewParams = ref({ id: '' })
const { data: previewData, execute: loadPreview } = useGet<DecompileUpdatePreviewResult>(ApiSecDecompile.updatePreview, previewParams, { immediate: false })
const syncPayload = ref({ source_id: '', force: false, only: '' })
const { data: syncData, execute: doSync } = usePost<string>(ApiSecDecompile.sync, syncPayload, { immediate: false })

const rows = computed<DecompileUpdatePreviewRow[]>(() => preview.value?.packages || [])
const summary = computed(() => preview.value?.summary)
const actionable = computed(() => rows.value.filter(row => row.change === 'added' || row.change === 'updated'))

const changeMeta: Record<DecompileUpdateChange, { label: string, color: string }> = {
  added: { label: '新增', color: 'arcoblue' },
  updated: { label: '有更新', color: 'orange' },
  unchanged: { label: '未变化', color: 'gray' },
  placeholder: { label: '占位包', color: 'gray' },
  error: { label: '检查失败', color: 'red' },
}

function changeInfo(change: string) {
  return changeMeta[change as DecompileUpdateChange] || { label: change, color: 'gray' }
}

function formatBytes(value?: number | null) {
  if (!value || value <= 0)
    return '—'
  if (value >= 1024 ** 3)
    return `${(value / 1024 ** 3).toFixed(2)} GB`
  if (value >= 1024 ** 2)
    return `${(value / 1024 ** 2).toFixed(1)} MB`
  return `${(value / 1024).toFixed(1)} KB`
}

function shortCommit(value?: string | null) {
  return value ? value.slice(0, 8) : '—'
}

async function open(value: SourceRef) {
  source.value = value
  preview.value = null
  failed.value = false
  loading.value = true
  previewParams.value = { id: value.id }
  visible.value = true
  try {
    await loadPreview()
    if (isRequestFailed(previewData.value)) {
      failed.value = true
      return
    }
    preview.value = previewData.value
  }
  finally {
    loading.value = false
  }
}

async function triggerChangedSync() {
  if (!source.value || !actionable.value.length) {
    Message.warning('没有需要更新的包')
    return
  }
  const names = actionable.value.map(row => row.package_name)
  submitting.value = true
  syncPayload.value = { source_id: source.value.id, force: false, only: names.join(',') }
  try {
    await doSync()
    if (isRequestFailed(syncData.value))
      return
    Message.success(`已触发 ${names.length} 个包的更新`)
    visible.value = false
    emit('updated')
  }
  finally {
    submitting.value = false
  }
}

defineExpose({ open })
</script>

<template>
  <a-modal
    v-model:visible="visible"
    :title="`预览更新${source?.name ? ` · ${source.name}` : ''}`"
    :width="1080"
    :footer="false"
  >
    <a-space direction="vertical" fill size="medium">
      <a-alert v-if="failed" type="warning">
        预览失败，请检查包索引地址或稍后重试（后端已提示具体原因）。
      </a-alert>
      <template v-else>
        <a-alert>
          只读取 zip 尾部与中央目录比对 jar 内容指纹（不下载整包、不反编译）；上游环境同步改写 zip 时间不会触发更新。
          <template v-if="summary">
            共 {{ summary.total }} 个包：有变化 <b>{{ summary.changed }}</b>（新增 {{ summary.added }} / 更新 {{ summary.updated }}），
            未变化 {{ summary.unchanged }}，占位包 {{ summary.placeholder }}，检查失败 {{ summary.error }}。
          </template>
        </a-alert>
        <data-table
          :data="rows"
          :loading="loading"
          :pagination="{ pageSize: 15, showTotal: true }"
          row-key="package_name"
          :scroll="{ y: 420, x: 960 }"
        >
          <template #columns>
            <a-table-column title="包名" data-index="package_name" :width="190" ellipsis tooltip />
            <a-table-column title="变更" data-index="change" :width="100">
              <template #cell="{ record }">
                <a-tag :color="changeInfo(record.change).color" size="small">
                  {{ changeInfo(record.change).label }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="远端修改时间" data-index="remote_modified" :width="165" />
            <a-table-column title="包内生成时间" data-index="inner_generate_time" :width="165">
              <template #cell="{ record }">
                <span>{{ record.inner_generate_time || '—' }}</span>
              </template>
            </a-table-column>
            <a-table-column title="Commit" data-index="commit_id" :width="100">
              <template #cell="{ record }">
                <span :title="record.commit_id || ''">{{ shortCommit(record.commit_id) }}</span>
              </template>
            </a-table-column>
            <a-table-column title="远端大小" data-index="remote_bytes" :width="100">
              <template #cell="{ record }">
                <span>{{ formatBytes(record.remote_bytes) }}</span>
              </template>
            </a-table-column>
            <a-table-column title="上次反编译" data-index="decompiled_at" :width="165" />
            <a-table-column title="说明" data-index="message" :width="220" ellipsis tooltip />
          </template>
        </data-table>
      </template>
      <div class="preview-footer">
        <span class="preview-tip">仅更新有变化的包会触发后台反编译，其余包由内容指纹自动跳过。</span>
        <a-space>
          <a-button @click="visible = false">
            关闭
          </a-button>
          <a-button type="primary" :loading="submitting" :disabled="!actionable.length" @click="triggerChangedSync">
            仅更新有变化的包{{ actionable.length ? `（${actionable.length}）` : '' }}
          </a-button>
        </a-space>
      </div>
    </a-space>
  </a-modal>
</template>

<style scoped>
.preview-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
}
.preview-tip {
  color: var(--color-text-3);
  font-size: 12px;
}
</style>
