<script setup lang="ts">
import type { McpCapabilityView } from '@/api/mcpCatalogApis'
import { computed, ref } from 'vue'

defineOptions({ name: 'McpCapabilityTable' })

const props = defineProps<{
  capabilities: McpCapabilityView[]
  loading: boolean
}>()

const emit = defineEmits<{
  copy: [text: string, label: string]
}>()

const detailVisible = ref(false)
const selected = ref<McpCapabilityView | null>(null)

const selectedSchema = computed(() => {
  const schema = selected.value?.params_schema as { properties?: Record<string, unknown>, required?: string[] } | null | undefined
  if (!schema || typeof schema !== 'object')
    return '{}'
  return JSON.stringify(schema, null, 2)
})

const selectedRequired = computed(() => {
  const schema = selected.value?.params_schema as { required?: unknown } | null | undefined
  return Array.isArray(schema?.required) ? schema.required.length : 0
})

function paramSummary(record: McpCapabilityView) {
  const schema = record.params_schema as { properties?: Record<string, unknown>, required?: unknown } | null | undefined
  const count = schema?.properties && typeof schema.properties === 'object' ? Object.keys(schema.properties).length : 0
  if (!count)
    return '无参数'
  const required = Array.isArray(schema?.required) ? schema.required.length : 0
  return required ? `${count} 个参数 · 必填 ${required}` : `${count} 个可选参数`
}

function kindMeta(kind: string) {
  return kind === 'action' ? { label: '执行操作', color: 'orange' } : { label: '只读查询', color: 'arcoblue' }
}

function openDetail(record: McpCapabilityView) {
  selected.value = record
  detailVisible.value = true
}

function copyInvokeExample() {
  if (!selected.value)
    return
  emit('copy', JSON.stringify({ capability_id: selected.value.id, params: {} }, null, 2), '调用示例')
}
</script>

<template>
  <div class="capability-table">
    <data-table
      :data="capabilities"
      :loading="loading"
      :pagination="{ pageSize: 12, showTotal: true }"
      row-key="id"
      :scroll="{ x: 1180 }"
    >
      <template #columns>
        <a-table-column data-index="name" title="能力" :width="260" ellipsis tooltip>
          <template #cell="{ record }">
            <div class="cap-name">
              <span class="cap-title">{{ record.name }}</span>
              <code class="cap-id">{{ record.id }}</code>
            </div>
          </template>
        </a-table-column>
        <a-table-column data-index="domain_name" title="业务域" :width="130">
          <template #cell="{ record }">
            <a-tag color="blue" size="small">{{ record.domain_name }}</a-tag>
          </template>
        </a-table-column>
        <a-table-column data-index="kind" title="类型" :width="110">
          <template #cell="{ record }">
            <a-tag :color="kindMeta(record.kind).color" size="small">{{ kindMeta(record.kind).label }}</a-tag>
          </template>
        </a-table-column>
        <a-table-column data-index="description" title="说明" ellipsis tooltip />
        <a-table-column data-index="params_schema" title="参数" :width="150">
          <template #cell="{ record }">
            <span class="param-summary">{{ paramSummary(record) }}</span>
          </template>
        </a-table-column>
        <a-table-column data-index="operations" title="操作" :width="150" fixed="right">
          <template #cell="{ record }">
            <a-link @click="openDetail(record)">查看详情</a-link>
            <a-divider direction="vertical" />
            <a-link @click="emit('copy', record.id, '能力 ID')">复制 ID</a-link>
          </template>
        </a-table-column>
      </template>
    </data-table>

    <a-drawer v-model:visible="detailVisible" :width="720" :title="selected?.name || '能力详情'" :footer="false">
      <template v-if="selected">
        <div class="detail-header">
          <div class="detail-title-row">
            <h3>{{ selected.name }}</h3>
            <a-tag :color="kindMeta(selected.kind).color" size="small">{{ kindMeta(selected.kind).label }}</a-tag>
            <a-tag color="blue" size="small">{{ selected.domain_name }}</a-tag>
          </div>
          <code class="detail-id">{{ selected.id }}</code>
          <p class="detail-desc">{{ selected.description }}</p>
          <a-space>
            <a-button size="small" @click="emit('copy', selected.id, '能力 ID')">复制能力 ID</a-button>
            <a-button size="small" @click="copyInvokeExample">复制调用示例</a-button>
          </a-space>
        </div>
        <a-divider />
        <div class="section-label">参数 Schema <span>{{ selectedRequired ? `必填 ${selectedRequired} 个` : '无必填参数' }}</span></div>
        <pre class="code-block">{{ selectedSchema }}</pre>
        <div class="section-label" style="margin-top: 18px">调用方式</div>
        <pre class="code-block">{{ JSON.stringify({ capability_id: selected.id, params: {} }, null, 2) }}</pre>
      </template>
    </a-drawer>
  </div>
</template>

<style scoped>
.cap-name { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.cap-title { font-weight: 600; color: #1d2129; }
.cap-id { font-size: 12px; color: #6b7280; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.param-summary { font-size: 13px; color: #4b5563; }
.detail-header { display: flex; flex-direction: column; gap: 10px; }
.detail-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.detail-title-row h3 { margin: 0; font-size: 18px; color: #111827; }
.detail-id { font-size: 12px; color: #4f46e5; background: #f5f3ff; border-radius: 6px; padding: 4px 8px; align-self: flex-start; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.detail-desc { margin: 0; color: #4b5563; line-height: 1.7; white-space: pre-wrap; }
.section-label { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; font-size: 13px; font-weight: 600; color: #374151; }
.section-label span { font-weight: 400; color: #9ca3af; font-size: 12px; }
.code-block { margin: 0; padding: 14px 16px; background: #111827; color: #e5e7eb; border-radius: 10px; font-size: 12px; line-height: 1.65; overflow: auto; max-height: 360px; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
</style>
