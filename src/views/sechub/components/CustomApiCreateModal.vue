<script setup lang="ts">
/**
 * 新建API静态扫描任务弹窗：从 API 资产选择（默认）/ 粘贴导入。
 * 状态与请求都在 useCustomApiCreate；本组件只渲染，创建成功 emit('created') 由页面刷新列表。
 */
import type { ImportResult } from '@/views/sechub/composables/customApiTaskTypes'
import { formatTime } from '@/hooks'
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

const HAS_TEST_OPTIONS = [
  { value: '', label: '测试记录：全部' },
  { value: 'yes', label: '有测试记录' },
  { value: 'no', label: '无测试记录' },
]

/** 测试状态（后端 test_status）：pass=全部用例成功 / fail / none=无用例 */
const TEST_STATUS_META: Record<string, { label: string, color: string }> = {
  pass: { label: '通过', color: 'green' },
  fail: { label: '不通过', color: 'red' },
  none: { label: '未测试', color: 'gray' },
}
function testStatusMeta(s?: string) {
  return TEST_STATUS_META[s || ''] ?? { label: s || '--', color: 'gray' }
}

const {
  visible,
  mode,
  name,
  submitting,
  dimension,
  keyword,
  hasTest,
  createdRange,
  rows,
  listLoading,
  pagination,
  selectedRows,
  selectedKeys,
  text,
  inputLineCount,
  open,
  handleTreeSelect,
  handleSearch,
  handleFilterChange,
  handleSorterChange,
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
    title="新建API静态扫描任务"
    :width="1200"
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

    <a-form :model="{ name, text }" layout="vertical">
      <a-form-item label="任务名称">
        <a-input v-model="name" placeholder="留空自动生成" :max-length="200" allow-clear />
      </a-form-item>

      <template v-if="mode === 'inventory'">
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
              :idle="!visible"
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
              <a-select v-model="hasTest" size="small" class="picker-has-test" @change="handleFilterChange">
                <a-option v-for="o in HAS_TEST_OPTIONS" :key="o.value" :value="o.value">
                  {{ o.label }}
                </a-option>
              </a-select>
              <a-range-picker
                v-model="createdRange"
                size="small"
                class="picker-created"
                value-format="YYYY-MM-DD"
                :placeholder="['创建起', '创建止']"
                allow-clear
                @change="handleFilterChange"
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
              :scroll="{ x: 1660, y: 320 }"
              @page-change="handlePageChange"
              @page-size-change="handlePageSizeChange"
              @selection-change="handleSelectionChange"
              @sorter-change="handleSorterChange"
            >
              <template #columns>
                <a-table-column title="编号" :width="160" ellipsis tooltip>
                  <template #cell="{ record }">
                    <span>{{ record.number }}</span>
                    <a-tag v-if="record.has_context" color="arcoblue" size="small" style="margin-left: 6px">
                      已录入
                    </a-tag>
                  </template>
                </a-table-column>
                <a-table-column title="名称" data-index="name" :width="170" ellipsis tooltip />
                <a-table-column
                  title="创建时间"
                  data-index="source_created_at"
                  :width="156"
                  :sortable="{ sortDirections: ['ascend', 'descend'] }"
                >
                  <template #cell="{ record }">
                    {{ formatTime(record.source_created_at) }}
                  </template>
                </a-table-column>
                <a-table-column
                  title="更新时间"
                  data-index="source_updated_at"
                  :width="156"
                  :sortable="{ sortDirections: ['ascend', 'descend'] }"
                >
                  <template #cell="{ record }">
                    {{ formatTime(record.source_updated_at) }}
                  </template>
                </a-table-column>
                <a-table-column title="版本" data-index="api_version" :width="70" />
                <a-table-column title="方法" data-index="http_method" :width="80" />
                <a-table-column title="调用路径" data-index="call_path" :width="240" ellipsis tooltip>
                  <template #cell="{ record }">
                    <span class="mono">{{ record.call_path }}</span>
                  </template>
                </a-table-column>
                <a-table-column title="开发模式" :width="100" ellipsis tooltip>
                  <template #cell="{ record }">
                    <a-tooltip v-if="record.dev_mode" :content="`原始值：${record.dev_mode}`" mini>
                      <span>{{ record.dev_mode_label || record.dev_mode }}</span>
                    </a-tooltip>
                    <span v-else>--</span>
                  </template>
                </a-table-column>
                <a-table-column title="状态" :width="76">
                  <template #cell="{ record }">
                    <a-tooltip v-if="record.status" :content="`原始值：${record.status}`" mini>
                      <a-tag :color="record.status === 'C' || record.status === 'enabled' ? 'green' : record.status === 'D' || record.status === 'disabled' ? 'gray' : 'blue'">
                        {{ record.status_label || record.status }}
                      </a-tag>
                    </a-tooltip>
                    <span v-else>--</span>
                  </template>
                </a-table-column>
                <a-table-column title="第三方应用授权" :width="120">
                  <template #cell="{ record }">
                    <a-tag :color="record.thirdapp_auth ? 'orange' : 'gray'">
                      {{ record.thirdapp_auth ? '是' : '否' }}
                    </a-tag>
                  </template>
                </a-table-column>
                <a-table-column title="应用" :width="150" ellipsis tooltip>
                  <template #cell="{ record }">
                    {{ record.app_number ? `${record.app_number} ${record.app_name || ''}` : '未归属' }}
                  </template>
                </a-table-column>
                <a-table-column title="云" :width="100" ellipsis tooltip>
                  <template #cell="{ record }">
                    {{ record.cloud_name || '--' }}
                  </template>
                </a-table-column>
                <a-table-column title="测试状态" :width="90">
                  <template #cell="{ record }">
                    <a-tag :color="testStatusMeta(record.test_status).color">
                      {{ testStatusMeta(record.test_status).label }}
                    </a-tag>
                  </template>
                </a-table-column>
              </template>
              <template #empty>
                <a-empty description="当前筛选下没有 API 资产" />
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
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
}

/* 宽度落在包裹类上：Arco 的 Input 是 inheritAttrs: false */
.picker-keyword {
  width: 200px;
}

.picker-has-test {
  width: 150px;
}

.picker-created {
  width: 240px;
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
