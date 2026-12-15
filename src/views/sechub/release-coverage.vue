<script setup lang="ts">
/**
 * 发版质量 → 接口覆盖（菜单 sys_menu.component = 'sechub/release-coverage'）。
 *
 * 布局：范围筛选（含接口明细筛选，同一行）→ 汇总指标 → 左树 + 右栏页签。
 * 右栏两个页签：
 *   · 接口明细（默认）：覆盖状态 / 标签 / 关键字筛选后的接口列表，可勾选一键测试；
 *   · 覆盖：左树当前选中节点的「子节点」覆盖统计，只展示不筛选（范围联动只走左树）。
 * 取数、分页、勾选在 `useReleaseCoverage`，派发在 `useAgentBatchRun`。
 */
import type { ReleaseScopeSelection } from './composables/releaseScopeRules'
import type { TreeModeOption } from './composables/useReleaseScopeTree'
import type { ReleaseTreeScope } from '@/types/sechub-release'
import { computed, onMounted, ref } from 'vue'
import { useAutoHeight } from '@/hooks'

import AgentBatchRunModal from './components/release/AgentBatchRunModal.vue'
import CoverageApiTable from './components/release/CoverageApiTable.vue'
import CoverageChildTable from './components/release/CoverageChildTable.vue'
import CoverageSummaryBar from './components/release/CoverageSummaryBar.vue'
import ReleaseScopeBar from './components/release/ReleaseScopeBar.vue'
import ReleaseScopeTree from './components/release/ReleaseScopeTree.vue'
import { COVERAGE_STATUS_OPTIONS, COVERAGE_TAG_OPTIONS } from './composables/releaseCoverageRules'
import { useReleaseCoverage } from './composables/useReleaseCoverage'
import { fetchCoverageScopeTree } from './services/releaseService'

// 组件名必须与路由 name（= sys_menu.path）一致，keep-alive :include 按它对上缓存
// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'release-coverage' })

const TREE_MODES: TreeModeOption[] = [
  { value: 'project_group', label: '项目组' },
  { value: 'business_area', label: '业务领域' },
  { value: 'product_domain', label: '产品领域' },
]

const {
  loading,
  scopeLoading,
  scopeOptions,
  productLine,
  iterationId,
  roundId,
  rounds,
  roundLoading,
  setRound,
  productDomain,
  businessArea,
  projectGroup,
  effectiveDomains,
  envUnavailable,
  appNumber,
  handler,
  mine,
  treeScope,
  setTreeScope,
  projectGroupLabel,
  appLabel,
  toggleMine,
  listQuery,
  treeBaseQuery,
  summaryText,
  filters,
  list,
  summary,
  iterationScope,
  env,
  removedTotal,
  pagination,
  pageAllSelected,
  hasPageSelectable,
  selectedCount,
  selectedKeys,
  selectedByGroup,
  selectedGroupCount,
  init,
  handleSearch,
  handleReset,
  handleScopeChange,
  sortBy,
  sortOrder,
  handlePageChange,
  handlePageSizeChange,
  handleSortChange,
  toggleApi,
  togglePageSelection,
} = useReleaseCoverage()

/** 时间区间选择器绑定数组；写回 filters 的 from/to 供查询用 */
const createdRange = computed<string[]>({
  get: () => [filters.createdFrom, filters.createdTo].filter(Boolean) as string[],
  set: (value) => {
    filters.createdFrom = value?.[0] ?? ''
    filters.createdTo = value?.[1] ?? ''
  },
})
const updatedRange = computed<string[]>({
  get: () => [filters.updatedFrom, filters.updatedTo].filter(Boolean) as string[],
  set: (value) => {
    filters.updatedFrom = value?.[0] ?? ''
    filters.updatedTo = value?.[1] ?? ''
  },
})

const batchModal = ref<InstanceType<typeof AgentBatchRunModal>>()
const scopeTree = ref<InstanceType<typeof ReleaseScopeTree>>()
// 左树高度实测顶边反推，避免写死 100vh 偏移在筛选区/面包屑变化时顶出滚动条。
// ignoreBelow：左树在横向 flex 行里，下一个兄弟是右侧栏 .release-main，不能当「下方内容」扣掉
const treePanel = ref<HTMLElement>()
const { height: treeHeight } = useAutoHeight(treePanel, { min: 400, ignoreBelow: true })
const treeStyle = computed(() => treeHeight.value ? { height: `${treeHeight.value}px` } : {})
const activeTab = ref<'detail' | 'coverage'>('detail')
const emptyText = '该产品线暂无测试环境，暂无发版数据'

/**
 * 点树只过滤右栏：不写回顶部范围下拉、不改 URL，
 * 避免 router.replace 让页面看起来像整页重载。
 */
function onTreeSelect(scope: ReleaseTreeScope) {
  setTreeScope(scope)
}

function openBatchRun() {
  if (!selectedCount.value)
    return
  // 整批一次派发，不再按项目组拆成多次调用
  batchModal.value?.open(Object.values(selectedByGroup.value).flat())
}

onMounted(() => {
  // 结构范围一律由左树表达：加载时清掉 URL / 其它发版页带来的产品领域、业务领域、
  // 项目组、应用、处理人，否则会和左树选中叠加（点「全部」也只剩某个应用的 36 条）。
  // 明细筛选（tag / status）仍按路由预填，产品线 / 迭代 / 轮次保持不变。
  const initial: Partial<ReleaseScopeSelection> = {
    productDomain: '',
    businessArea: '',
    projectGroup: '',
    appNumber: '',
    handler: '',
    mine: false,
  }
  void init(initial)
})
</script>

<template>
  <div class="release-coverage">
    <ReleaseScopeBar
      :app-label="appLabel"
      :app-number="appNumber"
      :business-area="businessArea"
      :effective-domains="effectiveDomains"
      :handler="handler"
      :iteration-id="iterationId"
      :loading="scopeLoading"
      :mine="mine"
      :options="scopeOptions"
      :product-domain="productDomain"
      :product-line="productLine"
      :round-id="roundId"
      :round-options="rounds"
      :round-loading="roundLoading"
      hide-summary
      hide-app-tag
      :project-group="projectGroup"
      :project-group-label="projectGroupLabel"
      :summary-text="summaryText"
      @change="handleScopeChange"
      @round-change="setRound"
      @toggle-mine="toggleMine"
    >
      <template #extra>
        <a-select
          v-model="filters.status"
          :options="COVERAGE_STATUS_OPTIONS"
          allow-clear
          placeholder="覆盖状态"
          style="width: 170px"
        />
        <a-select
          v-model="filters.tag"
          :options="COVERAGE_TAG_OPTIONS"
          allow-clear
          placeholder="标签"
          style="width: 130px"
        />
        <a-input
          v-model="filters.keyword"
          allow-clear
          placeholder="接口路径 / 名称 / 应用编号"
          style="width: 210px"
          @press-enter="handleSearch"
        />
        <a-range-picker
          v-model="createdRange"
          value-format="YYYY-MM-DD"
          :placeholder="['源库创建起', '源库创建止']"
          style="width: 250px"
          allow-clear
        />
        <a-range-picker
          v-model="updatedRange"
          value-format="YYYY-MM-DD"
          :placeholder="['源库修改起', '源库修改止']"
          style="width: 250px"
          allow-clear
        />
        <a-button type="primary" @click="handleSearch">
          查询
        </a-button>
        <a-button @click="handleReset">
          重置
        </a-button>
      </template>
    </ReleaseScopeBar>

    <a-card v-if="envUnavailable" :bordered="false">
      <a-empty :description="emptyText" />
    </a-card>

    <div v-else class="release-layout">
      <div ref="treePanel" class="release-scope-tree" :style="treeStyle">
        <ReleaseScopeTree
          ref="scopeTree"
          :fetcher="fetchCoverageScopeTree"
          :modes="TREE_MODES"
          :query="listQuery"
          :base-query="treeBaseQuery"
          :selected-scope="treeScope"
          persist-key="release-coverage-tree"
          @select="onTreeSelect"
        />
      </div>

      <div class="release-main">
        <CoverageSummaryBar
          :env="env"
          :iteration="iterationScope"
          :removed-total="removedTotal"
          :summary="summary"
        />

        <a-card :bordered="false">
          <a-tabs v-model:active-key="activeTab">
            <a-tab-pane key="detail" title="接口明细">
              <div class="detail-toolbar">
                <span class="selected-hint">
                  已选 {{ selectedCount }} 个接口<template v-if="selectedGroupCount">（{{ selectedGroupCount }} 个项目组）</template>
                </span>
                <a-button
                  :disabled="!selectedCount"
                  type="primary"
                  @click="openBatchRun"
                >
                  一键测试（{{ selectedCount }}）
                </a-button>
              </div>
              <CoverageApiTable
                :has-page-selectable="hasPageSelectable"
                :list="list"
                :loading="loading"
                :page-all-selected="pageAllSelected"
                :pagination="pagination"
                :selected-keys="selectedKeys"
                :sort-by="sortBy"
                :sort-order="sortOrder"
                @page-change="handlePageChange"
                @page-size-change="handlePageSizeChange"
                @sort-change="handleSortChange"
                @toggle="toggleApi"
                @toggle-all="togglePageSelection"
              />
            </a-tab-pane>

            <a-tab-pane key="coverage" title="覆盖">
              <CoverageChildTable :node="scopeTree?.selectedNode ?? null" />
            </a-tab-pane>
          </a-tabs>
        </a-card>
      </div>
    </div>

    <AgentBatchRunModal ref="batchModal" />
  </div>
</template>

<style scoped>
.release-coverage {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
/* 左树定宽，右栏占满剩余空间 */
.release-layout {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.release-scope-tree {
  flex: 0 0 300px;
  width: 300px;
  min-height: 400px;
}
.release-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
}
/* 右侧卡片收紧：内容区内边距与页签下边距都调小 */
.release-main :deep(.arco-card-body) {
  padding: 8px 12px;
}
.release-main :deep(.arco-tabs-content) {
  padding-top: 4px;
}
.detail-toolbar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  margin-bottom: 10px;
}
.selected-hint {
  color: var(--color-text-3);
  font-size: 12px;
}
</style>
