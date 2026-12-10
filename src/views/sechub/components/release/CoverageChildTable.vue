<script setup lang="ts">
/**
 * 覆盖页签：左树当前选中节点的「下一级」覆盖统计。
 *
 * 项目组维度下：选「全部」→ 列出所有项目组；选某个项目组 → 列出它下面的应用。
 * 其他维度同理（层级由后端 scope-tree 的 mode 决定）。数据直接取自左树节点
 * （后端已按同样过滤口径给每个节点带完整覆盖统计），不需要额外请求。
 * 本表只展示不筛选——范围联动只走左树。
 */
import type { ReleaseScopeTreeNode } from '@/types/sechub-release'
import { computed } from 'vue'

import { coverageRateText } from '../../composables/releaseCoverageRules'

const props = defineProps<{
  /** 左树当前选中节点（未选中时为根） */
  node: ReleaseScopeTreeNode | null
}>()

const LEVEL_LABEL: Record<string, string> = {
  product_domain: '产品领域',
  business_area: '业务领域',
  project_group: '项目组',
  app: '应用',
  handler: '处理人',
  rule: '规则',
  root: '全部',
}

/** 下一级节点；末级节点没有子节点时退化成自身一行，避免空白 */
const rows = computed(() => {
  const node = props.node
  if (!node)
    return []
  const children = node.children ?? []
  return children.length ? children : [node]
})

const isLeaf = computed(() => !(props.node?.children?.length))
const parentTitle = computed(() => props.node?.title ?? '全部')
/** 列头用下一级的实际层级名，不用泛化的「节点」——层级左树已经表达了 */
const columnTitle = computed(() => LEVEL_LABEL[rows.value[0]?.level ?? ''] ?? '名称')
</script>

<template>
  <div>
    <a-alert type="info" class="hint">
      <template v-if="isLeaf">
        「{{ parentTitle }}」已是末级，下方是它自身的覆盖情况。
      </template>
      <template v-else>
        「{{ parentTitle }}」下 {{ rows.length }} 个{{ columnTitle }}的覆盖情况；本表只展示，范围联动请点左树。
      </template>
    </a-alert>
    <a-table
      :data="rows"
      :pagination="false"
      :scroll="{ minWidth: 1080 }"
      row-key="key"
      size="small"
    >
      <template #columns>
        <a-table-column :title="columnTitle" :width="260" ellipsis tooltip>
          <template #cell="{ record }">
            <span class="node-name">{{ record.title }}</span>
          </template>
        </a-table-column>
        <a-table-column title="总数" :width="80">
          <template #cell="{ record }">
            {{ record.coverage?.total ?? record.counts?.total ?? 0 }}
          </template>
        </a-table-column>
        <a-table-column title="已覆盖" :width="90">
          <template #cell="{ record }">
            {{ record.coverage?.covered ?? 0 }}
          </template>
        </a-table-column>
        <a-table-column title="覆盖率" :width="90">
          <template #cell="{ record }">
            {{ coverageRateText(record.coverage?.covered ?? 0, record.coverage?.total ?? 0) }}
          </template>
        </a-table-column>
        <a-table-column title="新增 / 已覆盖" :width="130">
          <template #cell="{ record }">
            {{ record.coverage?.new_total ?? 0 }} / {{ record.coverage?.new_covered ?? 0 }}
          </template>
        </a-table-column>
        <a-table-column title="未覆盖" :width="90">
          <template #cell="{ record }">
            {{ record.coverage?.uncovered ?? 0 }}
          </template>
        </a-table-column>
        <a-table-column title="待评审" :width="90">
          <template #cell="{ record }">
            {{ record.coverage?.pending_review ?? 0 }}
          </template>
        </a-table-column>
        <a-table-column title="未通过" :width="90">
          <template #cell="{ record }">
            {{ record.coverage?.failed ?? 0 }}
          </template>
        </a-table-column>
        <a-table-column title="阻塞" :width="80">
          <template #cell="{ record }">
            {{ record.coverage?.blocked ?? 0 }}
          </template>
        </a-table-column>
      </template>
      <template #empty>
        <a-empty description="左树当前节点没有可展示的覆盖统计" />
      </template>
    </a-table>
  </div>
</template>

<style scoped>
.hint { margin-bottom: 8px; }
.node-name {
  color: var(--color-text-1);
  font-weight: 500;
}
</style>
