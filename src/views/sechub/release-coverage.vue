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
import { useRoute } from 'vue-router'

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
  { value: 'handler', label: '处理人' },
]

/** 范围字段在路由 query 里的键；都没有才认为「直接打开页面」，需要清掉其它页面遗留的范围 */
const SCOPE_QUERY_KEYS = ['product_domains', 'product_domain', 'business_area', 'project_group', 'app_number', 'handler', 'mine']

const route = useRoute()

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
  summaryText,
  filters,
  list,
  total,
  summary,
  iterationScope,
  removedTotal,
  pagination,
  pageAllSelected,
  hasPageSelectable,
  selectedCount,
  selectedKeys,
  selectedByGroup,
  selectedGroupCount,
  selectedGroupNames,
  init,
  handleSearch,
  handleReset,
  handleScopeChange,
  handlePageChange,
  handlePageSizeChange,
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

/** 左树选中范围的可读描述；空表示未选中任何节点（列表不被左树过滤） */
const treeScopeText = computed(() => {
  const scope = treeScope.value
  const labels = scope.labels ?? {}
  const parts = [
    scope.product_domain,
    scope.business_area,
    labels.project_group || scope.project_group,
    labels.app_number || scope.app_number,
    scope.handler,
  ].filter((value): value is string => !!value && value.trim() !== '')
  return parts.join(' / ')
})
const hasTreeScope = computed(() => treeScopeText.value !== '')

function clearTreeScope() {
  setTreeScope({})
}

const batchModal = ref<InstanceType<typeof AgentBatchRunModal>>()
const scopeTree = ref<InstanceType<typeof ReleaseScopeTree>>()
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
  batchModal.value?.open(selectedByGroup.value, selectedGroupNames.value)
}

onMounted(() => {
  // 直接打开页面（URL 没带范围）时清掉其它发版页遗留的范围，默认展示全部数据；
  // 带参数的深链（如质量看板跳转）保持原样。
  const query = route.query as Record<string, unknown>
  const hasScope = SCOPE_QUERY_KEYS.some(key => typeof query[key] === 'string' && (query[key] as string).trim() !== '')
  const initial: Partial<ReleaseScopeSelection> | undefined = hasScope
    ? undefined
    : { productDomain: '', businessArea: '', projectGroup: '', appNumber: '', handler: '', mine: false }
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
      <ReleaseScopeTree
        ref="scopeTree"
        class="release-scope-tree"
        :fetcher="fetchCoverageScopeTree"
        :modes="TREE_MODES"
        :query="listQuery"
        :selected-scope="treeScope"
        persist-key="release-coverage-tree"
        @select="onTreeSelect"
      />

      <div class="release-main">
        <CoverageSummaryBar
          :iteration="iterationScope"
          :removed-total="removedTotal"
          :summary="summary"
        />

        <a-card :bordered="false">
          <a-tabs v-model:active-key="activeTab">
            <a-tab-pane key="detail" title="接口明细">
              <a-alert v-if="hasTreeScope" type="warning" class="tree-scope-alert">
                左树已选「{{ treeScopeText }}」，列表只显示该节点下的 {{ total }} 个接口。
                <a-link @click="clearTreeScope">
                  清除左树筛选
                </a-link>
              </a-alert>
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
                @page-change="handlePageChange"
                @page-size-change="handlePageSizeChange"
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
/* 左树定宽，右栏占满剩余空间；两栏等高，树内部自行滚动 */
.release-layout {
  display: flex;
  align-items: stretch;
  gap: 12px;
}
.release-scope-tree {
  flex: 0 0 300px;
  width: 300px;
}
.release-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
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
.tree-scope-alert {
  margin-bottom: 10px;
}
</style>
