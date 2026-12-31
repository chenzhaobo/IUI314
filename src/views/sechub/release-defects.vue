<script setup lang="ts">
/**
 * 发版质量 → 缺陷草稿（菜单 sys_menu.component = 'sechub/release-defects'）。
 *
 * 页面只做组装：范围筛选（ReleaseScopeBar）+ 工具栏（DefectToolbar，含全部筛选与批量动作）
 * + 表格 + 详情抽屉 + 编辑弹窗 + 批量结果 / 不处理弹窗 + 状态流转弹窗。
 * 取数、分页、勾选、编辑保存在 `useDefectDrafts`，批量动作在 `useDefectBatchActions`。
 */
import type { TreeModeOption } from './composables/useReleaseScopeTree'
import type { ReleaseTreeScope } from '@/types/sechub-release'
import { computed, onMounted, ref } from 'vue'

import { ApiLingee } from '@/api/lingeeApis'
import { hasPermission } from '@/hooks'
import DefectBatchSummaryModal from './components/release/defect/DefectBatchSummaryModal.vue'
import DefectDetailDrawer from './components/release/defect/DefectDetailDrawer.vue'
import DefectEditModal from './components/release/defect/DefectEditModal.vue'
import DefectNofixModal from './components/release/defect/DefectNofixModal.vue'
import DefectStatusModal from './components/release/defect/DefectStatusModal.vue'
import DefectTable from './components/release/defect/DefectTable.vue'
import DefectToolbar from './components/release/defect/DefectToolbar.vue'
import ReleaseScopeBar from './components/release/ReleaseScopeBar.vue'
import ReleaseScopeTree from './components/release/ReleaseScopeTree.vue'
import { defectHandlerOptions } from './composables/defectDraftRules'
import { useDefectBatchActions } from './composables/useDefectBatchActions'
import { useDefectDrafts } from './composables/useDefectDrafts'
import { useDefectInteractions } from './composables/useDefectInteractions'
import { fetchDefectScopeTree } from './services/defectDraftService'

// 组件名必须与路由 name（= sys_menu.path）一致，keep-alive :include 按它对上缓存
// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'release-defects' })

const TREE_MODES: TreeModeOption[] = [
  { value: 'project_group', label: '项目组' },
  { value: 'business_area', label: '业务领域' },
  { value: 'product_domain', label: '产品领域' },
  { value: 'handler', label: '处理人' },
]

const scopeTreeRef = ref<InstanceType<typeof ReleaseScopeTree>>()

function reloadTree() {
  scopeTreeRef.value?.reload()
}

const {
  loading,
  exporting,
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
  summaryText,
  envUnavailable,
  appNumber,
  handler,
  mine,
  structuralScope,
  projectGroupLabel,
  appLabel,
  toggleMine,
  applyTreeScope,
  listQuery,
  filters,
  selectedKeys,
  list,
  pagination,
  init,
  loadDefects,
  handleScopeChange,
  handleSearch,
  handleReset,
  handlePageChange,
  handlePageSizeChange,
  applyAction,
  saveDefect,
  exportMarkdown,
  scriptDownloading,
  downloadVerifyScript,
} = useDefectDrafts()

const {
  detailVisible,
  detailDefect,
  statusVisible,
  statusDefect,
  statusAction,
  statusLoading,
  editVisible,
  editDefect,
  editLoading,
  openDetail,
  copyTitle,
  copyContent,
  downloadScript,
  downloadDetailScript,
  openAction,
  confirmAction,
  openEdit,
  confirmEdit,
} = useDefectInteractions({
  applyAction,
  saveDefect,
  downloadVerifyScript,
  reloadTree,
})

const handlerOptions = computed(() => defectHandlerOptions(scopeOptions.value?.handlers ?? []))
const projectGroups = computed(() => scopeOptions.value?.project_groups ?? [])
const canSubmitLingee = computed(() => hasPermission(ApiLingee.bugSubmit))

const {
  actionLoading,
  summaryVisible,
  summary,
  summaryTitle,
  nofixVisible,
  nofixCount,
  submitLingee: runSubmitLingee,
  verify: runVerify,
  claim: runClaim,
  openNofix,
  confirmNofix,
} = useDefectBatchActions({
  reload: async () => {
    await loadDefects()
    reloadTree()
  },
})

function onTreeSelect(scope: ReleaseTreeScope) {
  applyTreeScope(scope)
}

function onHandlerChange(value: string) {
  void handleScopeChange('handler', value)
}

onMounted(() => {
  void init()
})
</script>

<template>
  <div class="release-defects">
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
      :project-group="projectGroup"
      :project-group-label="projectGroupLabel"
      :round-id="roundId"
      :round-loading="roundLoading"
      :round-options="rounds"
      :summary-text="summaryText"
      @change="handleScopeChange"
      @round-change="setRound"
      @toggle-mine="toggleMine"
    />

    <a-card v-if="envUnavailable" :bordered="false">
      <a-empty description="该产品线暂无测试环境，暂无发版数据" />
    </a-card>

    <div v-else class="release-layout">
      <ReleaseScopeTree
        ref="scopeTreeRef"
        class="release-scope-tree"
        :fetcher="fetchDefectScopeTree"
        :modes="TREE_MODES"
        :query="listQuery"
        :selected-scope="structuralScope"
        persist-key="release-defects-tree"
        @select="onTreeSelect"
      />

      <a-card class="release-main" :bordered="false">
        <DefectToolbar
          v-model:status="filters.status"
          v-model:domain="filters.domain"
          v-model:priority="filters.priority"
          v-model:triage="filters.triage"
          v-model:source="filters.source"
          v-model:keyword="filters.keyword"
          :action-loading="actionLoading"
          :can-submit-lingee="canSubmitLingee"
          :exporting="exporting"
          :handler="handler"
          :handler-options="handlerOptions"
          :selected-count="selectedKeys.length"
          :total="pagination.total"
          @batch-claim="runClaim([...selectedKeys], true)"
          @batch-nofix="openNofix([...selectedKeys])"
          @batch-submit-lingee="runSubmitLingee([...selectedKeys], true)"
          @batch-verify="runVerify([...selectedKeys], true)"
          @change="handleSearch"
          @export="exportMarkdown"
          @handler-change="onHandlerChange"
          @reset="handleReset"
          @search="handleSearch"
        />
        <DefectTable
          v-model:selected-keys="selectedKeys"
          :can-submit-lingee="canSubmitLingee"
          :loading="loading"
          :list="list"
          :pagination="pagination"
          @action="openAction"
          @claim="(defect) => runClaim([defect.id], false)"
          @copy-content="copyContent"
          @copy-title="copyTitle"
          @download-script="downloadScript"
          @edit="openEdit"
          @nofix="(defect) => openNofix([defect.id])"
          @page-change="handlePageChange"
          @page-size-change="handlePageSizeChange"
          @submit-lingee="(defect) => runSubmitLingee([defect.id], false)"
          @verify="(defect) => runVerify([defect.id], false)"
          @view="openDetail"
        />
      </a-card>
    </div>

    <DefectDetailDrawer
      v-model:visible="detailVisible"
      :defect="detailDefect"
      :script-downloading="scriptDownloading"
      @download-script="downloadDetailScript"
      @reload="loadDefects"
    />
    <DefectEditModal
      v-model:visible="editVisible"
      :defect="editDefect"
      :loading="editLoading"
      :project-groups="projectGroups"
      @submit="confirmEdit"
    />
    <DefectNofixModal
      v-model:visible="nofixVisible"
      :count="nofixCount"
      :loading="actionLoading"
      @confirm="confirmNofix"
    />
    <DefectBatchSummaryModal
      v-model:visible="summaryVisible"
      :summary="summary"
      :title="summaryTitle"
    />
    <DefectStatusModal
      v-model:visible="statusVisible"
      :action="statusAction"
      :defect="statusDefect"
      :loading="statusLoading"
      @confirm="confirmAction"
    />
  </div>
</template>

<style scoped>
.release-defects {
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
  min-width: 0;
}
</style>
