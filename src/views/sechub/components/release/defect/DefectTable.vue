<script setup lang="ts">
/**
 * 缺陷草稿列表：勾选 + 编号 / 标题 / 项目组 / 应用 / 级别 / 状态 / 发现时间 / 外部编号。
 *
 * 行内只保留「详情」「编辑」「更多」；更多里收拢复制、批量动作（提交灵基 / 验证 / 认领 /
 * 不处理 / 下载验证脚本）与当前状态合法的流转（规则见 `defectDraftRules.defectActions`）。
 */
import type { TableRowSelection } from '@arco-design/web-vue'
import type { DefectAction } from '../../../composables/defectDraftRules'
import type { ReleaseDefect } from '@/types/sechub-release'
import { formatTime } from '@/hooks'

import {
  defectActions,
  defectPriorityColor,
  defectPriorityLabel,
  defectSourceLabel,
  defectStatusColor,
  defectRelationMeta,
  defectStatusLabel,
  defectTriageMeta,
} from '../../../composables/defectDraftRules'

interface TablePagination {
  current: number
  pageSize: number
  total: number
  showTotal: boolean
  showPageSize: boolean
}

withDefaults(defineProps<{
  list: ReleaseDefect[]
  loading: boolean
  pagination: TablePagination
  canSubmitLingee?: boolean
}>(), {
  canSubmitLingee: false,
})

const emit = defineEmits<{
  (e: 'copyTitle', defect: ReleaseDefect): void
  (e: 'copyContent', defect: ReleaseDefect): void
  (e: 'view', defect: ReleaseDefect): void
  (e: 'edit', defect: ReleaseDefect): void
  (e: 'submitLingee', defect: ReleaseDefect): void
  (e: 'verify', defect: ReleaseDefect): void
  (e: 'claim', defect: ReleaseDefect): void
  (e: 'nofix', defect: ReleaseDefect): void
  (e: 'downloadScript', defect: ReleaseDefect): void
  (e: 'action', defect: ReleaseDefect, action: DefectAction): void
  (e: 'pageChange', page: number): void
  (e: 'pageSizeChange', size: number): void
}>()

const selectedKeys = defineModel<string[]>('selectedKeys', { default: () => [] })

const rowSelection: TableRowSelection = {
  type: 'checkbox',
  showCheckedAll: true,
}

function onMoreSelect(defect: ReleaseDefect, value: unknown) {
  const key = typeof value === 'string' ? value : ''
  if (key.startsWith('action-')) {
    const actionKey = key.slice('action-'.length)
    const action = defectActions(defect.status).find(item => item.key === actionKey)
    if (action)
      emit('action', defect, action)
    return
  }
  switch (key) {
    case 'copy-title':
      emit('copyTitle', defect)
      break
    case 'copy-content':
      emit('copyContent', defect)
      break
    case 'submit-lingee':
      emit('submitLingee', defect)
      break
    case 'verify':
      emit('verify', defect)
      break
    case 'claim':
      emit('claim', defect)
      break
    case 'nofix':
      emit('nofix', defect)
      break
    case 'download-script':
      emit('downloadScript', defect)
      break
    default:
      break
  }
}
</script>

<template>
  <a-table
    v-model:selected-keys="selectedKeys"
    :data="list"
    :loading="loading"
    :pagination="pagination"
    :row-selection="rowSelection"
    :scroll="{ minWidth: 1620 }"
    row-key="id"
    size="small"
    @page-change="emit('pageChange', $event)"
    @page-size-change="emit('pageSizeChange', $event)"
  >
    <template #columns>
      <a-table-column title="编号" :width="150" ellipsis tooltip>
        <template #cell="{ record }">
          {{ record.defect_code }}
        </template>
      </a-table-column>
      <a-table-column title="标题" :width="320" ellipsis tooltip>
        <template #cell="{ record }">
          <div>{{ record.title }}</div>
          <div v-if="defectRelationMeta(record)" class="sub-text">
            <a-tag :color="defectRelationMeta(record)!.color" size="small">
              {{ defectRelationMeta(record)!.label }}
            </a-tag>
          </div>
        </template>
      </a-table-column>
      <a-table-column title="项目组" :width="140" ellipsis tooltip>
        <template #cell="{ record }">
          {{ record.project_group_name || '-' }}
        </template>
      </a-table-column>
      <a-table-column title="应用" :width="130" ellipsis tooltip>
        <template #cell="{ record }">
          <div>{{ record.app_name || '-' }}</div>
          <div class="sub-text">
            {{ defectSourceLabel(record.source) }}
          </div>
        </template>
      </a-table-column>
      <a-table-column title="处理人" :width="100" ellipsis tooltip>
        <template #cell="{ record }">
          {{ record.handler || '--' }}
        </template>
      </a-table-column>
      <a-table-column title="级别" :width="80">
        <template #cell="{ record }">
          <a-tag :color="defectPriorityColor(record.priority)" size="small">
            {{ defectPriorityLabel(record.priority) }}
          </a-tag>
        </template>
      </a-table-column>
      <a-table-column title="状态" :width="90">
        <template #cell="{ record }">
          <a-tag :color="defectStatusColor(record.status)" size="small">
            {{ defectStatusLabel(record.status) }}
          </a-tag>
        </template>
      </a-table-column>
      <a-table-column title="关注" :width="170" ellipsis tooltip>
        <template #cell="{ record }">
          <a-tag :color="defectTriageMeta(record).color" size="small">
            {{ defectTriageMeta(record).label }}
          </a-tag>
        </template>
      </a-table-column>
      <a-table-column title="发现时间" :width="165">
        <template #cell="{ record }">
          {{ formatTime(record.discovered_at) }}
        </template>
      </a-table-column>
      <a-table-column title="外部编号" :width="140" ellipsis tooltip>
        <template #cell="{ record }">
          <div>{{ record.external_no || '-' }}</div>
          <div v-if="record.lingee_number" class="sub-text">
            灵基：{{ record.lingee_number }}
          </div>
        </template>
      </a-table-column>
      <a-table-column title="操作" :width="180" fixed="right">
        <template #cell="{ record }">
          <a-space :size="8">
            <a-link @click="emit('view', record)">
              详情
            </a-link>
            <a-link @click="emit('edit', record)">
              编辑
            </a-link>
            <a-dropdown
              trigger="click"
              @select="(value: unknown) => onMoreSelect(record, value)"
            >
              <a-link>更多</a-link>
              <template #content>
                <a-doption value="copy-title">
                  复制标题
                </a-doption>
                <a-doption value="copy-content">
                  复制内容
                </a-doption>
                <a-doption v-if="canSubmitLingee" value="submit-lingee">
                  提交灵基
                </a-doption>
                <a-doption value="verify">
                  验证
                </a-doption>
                <a-doption value="claim">
                  认领
                </a-doption>
                <a-doption value="nofix">
                  不处理
                </a-doption>
                <a-doption v-if="record.source === 'release_api'" value="download-script">
                  下载验证脚本
                </a-doption>
                <a-doption
                  v-for="action in defectActions(record.status)"
                  :key="`action-${action.key}`"
                  :value="`action-${action.key}`"
                >
                  {{ action.label }}
                </a-doption>
              </template>
            </a-dropdown>
          </a-space>
        </template>
      </a-table-column>
    </template>
    <template #empty>
      <a-empty description="暂无缺陷草稿" />
    </template>
  </a-table>
</template>

<style scoped>
.sub-text {
  color: var(--color-text-3);
  font-size: 12px;
}
</style>
