<script setup lang="ts">
/**
 * 新建自定义API测试任务弹窗：从 API 资产选择（默认）/ 粘贴导入。
 * 状态与请求都在 useCustomApiCreate；本组件只渲染，创建成功 emit('created') 由页面刷新列表。
 */
import type { ImportResult } from '@/views/sechub/composables/customApiTaskTypes'
import ApiInventoryTree from '@/views/metadata/components/ApiInventoryTree.vue'
import { useCustomApiCreate } from '@/views/sechub/composables/useCustomApiCreate'

const emit = defineEmits<{
  (e: 'created', res: ImportResult): void
}>()

const DIMENSION_OPTIONS = [
  { value: 'app', label: '按应用' },
  { value: 'project_group', label: '按项目组' },
  { value: 'business_area', label: '按业务领域' },
  { value: 'product_domain', label: '按产品领域' },
]

const {
  visible,
  mode,
  name,
  submitting,
  envId,
  envOptions,
  envLoading,
  dimension,
  keyword,
  rows,
  listLoading,
  pagination,
  selectedRows,
  selectedKeys,
  text,
  inputLineCount,
  open,
  handleEnvChange,
  handleTreeSelect,
  handleSearch,
  handlePageChange,
  handlePageSizeChange,
  handleSelectionChange,
  clearSelection,
  handleSubmit,
} = useCustomApiCreate(res => emit('created', res))

defineExpose({ open })
</script>

<template>
  <a-modal
    v-model:visible="visible"
    title="新建自定义API测试任务"
    :width="980"
    :ok-loading="submitting"
    ok-text="生成任务"
    :on-before-ok="handleSubmit"
  >
    <a-radio-group v-model="mode" type="button" class="mode-switch">
      <a-radio value="inventory">
        从API资产选择
      </a-radio>
      <a-radio value="text">
        粘贴导入
      </a-radio>
    </a-radio-group>

    <a-form :model="{ name, text, envId }" layout="vertical">
      <a-form-item label="任务名称">
        <a-input v-model="name" placeholder="留空自动生成" :max-length="200" allow-clear />
      </a-form-item>

      <template v-if="mode === 'inventory'">
        <a-form-item label="测试环境" required>
          <a-select
            v-model="envId"
            placeholder="选择 API 资产所属环境"
            allow-search
            :loading="envLoading"
            @change="handleEnvChange"
          >
            <a-option v-for="e in envOptions" :key="e.id" :value="e.id">
              {{ e.env_name }}<template v-if="e.env_code">
                （{{ e.env_code }}）
              </template>
            </a-option>
          </a-select>
        </a-form-item>
        <div class="picker">
          <div class="picker-tree">
            <a-select v-model="dimension" size="small" class="dimension-select">
              <a-option v-for="d in DIMENSION_OPTIONS" :key="d.value" :value="d.value">
                {{ d.label }}
              </a-option>
            </a-select>
            <ApiInventoryTree
              :dimension="dimension"
              depth="app"
              :env-id="envId"
              :idle="!envId"
              empty-text="暂无 API 资产"
              @select="handleTreeSelect"
            />
          </div>
          <div class="picker-table">
            <div class="picker-toolbar">
              <a-input
                v-model="keyword"
                placeholder="编码 / 名称 / 调用路径"
                allow-clear
                class="picker-keyword"
                @press-enter="handleSearch"
                @clear="handleSearch"
              />
              <a-button type="primary" size="small" @click="handleSearch">
                查询
              </a-button>
              <div class="toolbar-spacer" />
              <a-tag color="arcoblue">
                已选 {{ selectedRows.length }}
              </a-tag>
              <a-button size="small" :disabled="!selectedRows.length" @click="clearSelection">
                清空
              </a-button>
            </div>
            <a-table
              :data="rows"
              :loading="listLoading"
              :pagination="pagination"
              :row-selection="{ type: 'checkbox', showCheckedAll: true }"
              :selected-keys="selectedKeys"
              row-key="id"
              size="small"
              :scroll="{ y: 300 }"
              @page-change="handlePageChange"
              @page-size-change="handlePageSizeChange"
              @selection-change="handleSelectionChange"
            >
              <template #columns>
                <a-table-column title="调用路径" :min-width="240">
                  <template #cell="{ record }">
                    <span class="mono">{{ record.http_method }} {{ record.call_path }}</span>
                  </template>
                </a-table-column>
                <a-table-column title="API 名称" data-index="name" :width="160" ellipsis tooltip />
                <a-table-column title="应用" :width="150" ellipsis tooltip>
                  <template #cell="{ record }">
                    {{ record.app_number || '未归属' }} {{ record.app_name || '' }}
                  </template>
                </a-table-column>
              </template>
              <template #empty>
                <a-empty description="当前环境/筛选下没有 API 资产" />
              </template>
            </a-table>
          </div>
        </div>
      </template>

      <a-form-item v-else label="要测试的 API（每行一个调用路径）" required>
        <a-textarea
          v-model="text"
          :auto-size="{ minRows: 8, maxRows: 16 }"
          placeholder="/v2/pom/mftOrderTransmit&#10;/v2/iscc/getQueryBillInfo"
        />
        <template #extra>
          已输入 {{ inputLineCount }} 行。在 API 资产中按调用路径精确匹配，不带 /kapi 前缀时自动补上；也可以带 HTTP 方法或完整 URL。
        </template>
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<style scoped>
.mode-switch {
  margin-bottom: 12px;
}

.picker {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}

.picker-tree {
  width: 240px;
  flex: none;
}

.dimension-select {
  width: 100%;
  margin-bottom: 8px;
}

.picker-table {
  flex: 1;
  min-width: 0;
}

.picker-toolbar {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}

/* 宽度落在包裹类上：Arco 的 Input 是 inheritAttrs: false */
.picker-keyword {
  width: 220px;
}

.toolbar-spacer {
  flex: 1;
}

.mono {
  font-family: var(--font-family-mono, Consolas, monospace);
  font-size: 12px;
  word-break: break-all;
}
</style>
