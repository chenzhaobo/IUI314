<script setup lang="ts">
/**
 * API 用例表格（API测试用例页）
 *
 * 列：用例ID / 标题 / 接口 / 测试类型 / 角色 / 断言 / 执行方式 / 启用 / 操作。
 * 纯展示组件：分页、勾选与行操作都 emit 给页面，避免把数据加载逻辑散到子组件里。
 */
import type { TableRowSelection } from '@arco-design/web-vue'
import type { CaseDetailRow } from '@/types/api-agent'

import {
  ASSERTION_LABELS,
  caseIdText,
  EXEC_MODE_LABELS,
  REVIEW_STATUS_LABELS,
  reviewStatusColor,
  TEST_ROLE_LABELS,
  TEST_TYPE_LABELS,
} from './apiTestShared'

const props = defineProps<{
  rows: any[]
  loading?: boolean
  pagination: Record<string, any>
  tableHeight?: number
  /** 勾选中的用例 id（受控，页面持有以便批量执行） */
  selectedKeys?: (string | number)[]
}>()

const emit = defineEmits<{
  /** 事件名用 camelCase（模板里仍可写 @page-change，编译后即 onPageChange） */
  (e: 'pageChange', page: number): void
  (e: 'pageSizeChange', size: number): void
  (e: 'edit', record: any): void
  (e: 'delete', record: any): void
  (e: 'selectionChange', keys: (string | number)[]): void
  (e: 'run', record: any): void
  (e: 'viewResult', record: { api_path?: string | null, http_method?: string | null }): void
  (e: 'review', record: any, status: 'approved' | 'rejected'): void
  (e: 'openDetail', record: CaseDetailRow): void
}>()

const rowSelection: TableRowSelection = {
  type: 'checkbox',
  showCheckedAll: true,
}

function reviewIssues(record: any): any[] {
  return Array.isArray(record.review_issues_json) ? record.review_issues_json : []
}
function reviewIssueText(record: any): string {
  const issues = reviewIssues(record)
  if (!issues.length)
    return '无独立评审问题'
  return issues.map((i: any) => `[${i.severity || '-'}] ${i.issue || i.detail || ''}${i.suggestion ? ` → ${i.suggestion}` : ''}`).join('\n')
}

/** 可试跑：平台编排（配了断言）或 Python 脚本（与后端 case_trial::classify 同规则） */
function runnable(record: any): boolean {
  if (record.case_type === 'script')
    return !!record.script_path
  const isOrch = record.case_type === 'openapi_perm' || record.case_type === 'openapi_inject'
  return isOrch && !!String(record.assertion || '').trim()
}
</script>

<template>
  <a-table
    :data="rows"
    :loading="loading"
    :pagination="pagination"
    :row-selection="rowSelection"
    :selected-keys="props.selectedKeys || []"
    :scroll="{ minWidth: 1750, y: tableHeight }"
    row-key="id"
    @page-change="emit('pageChange', $event)"
    @page-size-change="emit('pageSizeChange', $event)"
    @selection-change="emit('selectionChange', $event)"
  >
    <template #columns>
      <a-table-column title="用例ID" :width="160" ellipsis tooltip>
        <template #cell="{ record }">
          <a-link @click="emit('openDetail', record)">
            {{ caseIdText(record) }}
          </a-link>
        </template>
      </a-table-column>
      <a-table-column title="标题" :width="220" ellipsis tooltip>
        <template #cell="{ record }">
          <a-link @click="emit('openDetail', record)">
            {{ record.title || record.entity_name || '--' }}
          </a-link>
        </template>
      </a-table-column>
      <a-table-column title="接口" data-index="api_path" :width="240" ellipsis tooltip />
      <a-table-column title="产品线" data-index="product_line" :width="90" ellipsis tooltip>
        <template #cell="{ record }">
          {{ record.product_line || '--' }}
        </template>
      </a-table-column>
      <a-table-column title="测试类型" :width="100">
        <template #cell="{ record }">
          {{ record.test_type ? TEST_TYPE_LABELS[record.test_type] || record.test_type : '--' }}
        </template>
      </a-table-column>
      <a-table-column title="角色" :width="110">
        <template #cell="{ record }">
          {{ record.test_role ? TEST_ROLE_LABELS[record.test_role] || record.test_role : '--' }}
        </template>
      </a-table-column>
      <a-table-column title="断言" :width="110">
        <template #cell="{ record }">
          {{ record.assertion ? ASSERTION_LABELS[record.assertion] || record.assertion : '--' }}
        </template>
      </a-table-column>
      <a-table-column title="执行方式" :width="100">
        <template #cell="{ record }">
          {{ record.exec_mode ? EXEC_MODE_LABELS[record.exec_mode] || record.exec_mode : '--' }}
        </template>
      </a-table-column>
      <a-table-column title="评审" :width="110">
        <template #cell="{ record }">
          <a-tag :color="reviewStatusColor(record.review_status)" size="small">
            {{ REVIEW_STATUS_LABELS[record.review_status] || record.review_status || '待评审' }}
          </a-tag>
          <a-tag v-if="record.review_round > 0" color="arcoblue" size="small" style="margin-left: 4px">
            R{{ record.review_round }}
          </a-tag>
        </template>
      </a-table-column>
      <a-table-column title="评审问题" :width="120">
        <template #cell="{ record }">
          <a-tooltip v-if="reviewIssues(record).length" :content="reviewIssueText(record)" mini>
            <a-tag color="orange" size="small">
              {{ reviewIssues(record).length }} 个问题
            </a-tag>
          </a-tooltip>
          <span v-else class="no-issue">--</span>
        </template>
      </a-table-column>
      <a-table-column title="启用" :width="80">
        <template #cell="{ record }">
          <a-tag :color="record.enabled === 'Y' ? 'green' : 'gray'" size="small">
            {{ record.enabled === 'Y' ? '启用' : '停用' }}
          </a-tag>
        </template>
      </a-table-column>
      <a-table-column title="操作" :width="310" fixed="right">
        <template #cell="{ record }">
          <a-space>
            <a-link v-if="record.api_path" @click="emit('viewResult', record)">
              看结果
            </a-link>
            <a-tooltip v-if="!runnable(record)" content="仅平台编排（配了断言）与已配脚本的 Python 用例可试跑">
              <a-link disabled>
                执行
              </a-link>
            </a-tooltip>
            <a-link v-else @click="emit('run', record)">
              执行
            </a-link>
            <a-link v-if="record.review_status !== 'approved'" @click="emit('review', record, 'approved')">
              通过
            </a-link>
            <a-link v-else status="warning" @click="emit('review', record, 'rejected')">
              驳回
            </a-link>
            <a-link @click="emit('edit', record)">
              编辑
            </a-link>
            <a-link status="danger" @click="emit('delete', record)">
              删除
            </a-link>
          </a-space>
        </template>
      </a-table-column>
    </template>
    <template #empty>
      <a-empty description="暂无 API 用例：点右上角新建（平台编排 / Python脚本）" />
    </template>
  </a-table>
</template>

<style scoped>
.no-issue { color: var(--color-text-3); font-size: 12px; }
</style>
