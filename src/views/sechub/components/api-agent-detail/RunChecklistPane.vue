<script setup lang="ts">
import type { TableData } from '@arco-design/web-vue'
import type {
  AgentCandidate,
  AgentChecklist,
  AgentChecklistApi,
  AgentChecklistDefectView,
  AgentChecklistItem,
  AgentChecklistStatus,
} from '@/types/api-agent'
import { computed, ref } from 'vue'
import { buildChecklistGroups, CHECKLIST_STATUS_META, checklistStatusMeta } from '@/views/sechub/composables/agentRunResultRules'
import RunChecklistBackfillModal from './RunChecklistBackfillModal.vue'
import RunChecklistDefectReportModal from './RunChecklistDefectReportModal.vue'
import RunChecklistItemDrawer from './RunChecklistItemDrawer.vue'
import RunChecklistMatrix from './RunChecklistMatrix.vue'
import RunChecklistPatterns from './RunChecklistPatterns.vue'

const props = defineProps<{
  runId: string
  checklist: AgentChecklist | null
  loading: boolean
  candidates?: AgentCandidate[]
}>()

const emit = defineEmits<{
  refresh: []
}>()

const CHECKLIST_HINT = '检查项结论由风险自检 risk_profile + 最新一轮试跑结果与复核 + 静态补审确定性派生：不涉及 = 通过（已给反证），待确认不算通过。点击矩阵单元格查看依据、用例与缺陷；按状态筛选时矩阵只保留命中的检查项列。'

const statusFilter = ref<'all' | AgentChecklistStatus | 'uncovered'>('all')
const viewMode = ref<'matrix' | 'list' | 'patterns'>('matrix')

const summary = computed(() => props.checklist?.summary)
const groupsData = computed(() => buildChecklistGroups(props.checklist?.apis || []))

const filterOptions = computed(() => {
  const s = summary.value
  return [
    { value: 'all' as const, label: '全部', count: s?.total ?? 0 },
    { value: 'fail' as const, label: '未通过', count: s?.fail ?? 0 },
    { value: 'review' as const, label: '待确认', count: s?.review ?? 0 },
    { value: 'pass' as const, label: '通过', count: s?.pass ?? 0 },
    { value: 'na' as const, label: '不涉及', count: s?.na ?? 0 },
    { value: 'uncovered' as const, label: '未覆盖', count: s?.uncovered ?? 0 },
  ]
})

const legend = computed(() => (Object.keys(CHECKLIST_STATUS_META) as AgentChecklistStatus[]).map(status => ({
  status,
  label: CHECKLIST_STATUS_META[status].label,
  short: CHECKLIST_STATUS_META[status].short,
})))

function matchesFilter(api: AgentChecklistApi, filter: typeof statusFilter.value): boolean {
  const items = api.items || []
  if (filter === 'all')
    return true
  if (filter === 'uncovered')
    return items.some(item => !item.covered)
  return items.some(item => item.status === filter)
}

const filteredApis = computed(() =>
  (props.checklist?.apis || []).filter(api => matchesFilter(api, statusFilter.value)),
)

/** 矩阵列也跟随筛选：只保留至少在一个 API 中命中的检查项。 */
const visibleItems = computed(() => {
  const items = groupsData.value.items
  const filter = statusFilter.value
  if (filter === 'all')
    return items
  const apis = props.checklist?.apis || []
  return items.filter((def) => {
    return apis.some((api) => {
      const item = (api.items || []).find(entry => entry.key === def.key)
      if (!item)
        return false
      return filter === 'uncovered' ? !item.covered : item.status === filter
    })
  })
})

const visibleGroups = computed(() => {
  const keys = new Set(visibleItems.value.map(item => item.key))
  return groupsData.value.groups
    .map(group => ({ label: group.label, items: group.items.filter(item => keys.has(item.key)) }))
    .filter(group => group.items.length > 0)
})

interface FlatItemRow {
  key: string
  api_path: string
  group: string
  label: string
  status: AgentChecklistStatus
  covered: boolean
  reasons: string
  item: AgentChecklistItem
  api: AgentChecklistApi
}

const flatRows = computed<FlatItemRow[]>(() => {
  const out: FlatItemRow[] = []
  for (const api of filteredApis.value) {
    for (const item of api.items || []) {
      if (statusFilter.value === 'uncovered') {
        if (item.covered)
          continue
      }
      else if (statusFilter.value !== 'all' && item.status !== statusFilter.value) {
        continue
      }
      out.push({
        key: `${api.api_path}|${item.key}`,
        api_path: api.api_path,
        group: item.group,
        label: item.label,
        status: item.status,
        covered: Boolean(item.covered),
        reasons: (item.reasons || []).join('；'),
        item,
        api,
      })
    }
  }
  return out
})

// ── 检查项详情抽屉 / 关联缺陷报告 / 回补弹窗 ─────────────────
const detailVisible = ref(false)
const detailApiPath = ref('')
const detailItem = ref<AgentChecklistItem | null>(null)
const defectReportVisible = ref(false)
const defectReportDefect = ref<AgentChecklistDefectView | null>(null)
const backfillVisible = ref(false)

const detailPatterns = computed(() => {
  if (!detailItem.value)
    return []
  const api = props.checklist?.apis.find(entry => entry.api_path === detailApiPath.value)
  return (api?.patterns || []).filter(pattern => pattern.checklist_key === detailItem.value?.key)
})

function openDetail(api: AgentChecklistApi, item: AgentChecklistItem) {
  detailApiPath.value = api.api_path
  detailItem.value = item
  detailVisible.value = true
}

function onListRowClick(record: TableData) {
  const row = record as unknown as FlatItemRow
  openDetail(row.api, row.item)
}

function openDefectReport(defect: AgentChecklistDefectView) {
  defectReportDefect.value = defect
  defectReportVisible.value = true
}

function openDefectFromDrawer(defect: AgentChecklistDefectView) {
  detailVisible.value = false
  openDefectReport(defect)
}
</script>

<template>
  <div class="checklist-pane">
    <div class="pane-head">
      <div class="head-left">
        <span class="pane-title">检查项矩阵</span>
        <a-tooltip :content="CHECKLIST_HINT" mini>
          <icon-info-circle class="info-icon" />
        </a-tooltip>
        <span class="legend">
          <span v-for="item in legend" :key="item.status" class="legend-item">
            <span class="legend-dot" :class="`status-${item.status}`">{{ item.short }}</span>
            {{ item.label }}
          </span>
        </span>
      </div>
      <div class="head-right">
        <a-radio-group v-model="viewMode" type="button" size="small">
          <a-radio value="matrix">
            矩阵
          </a-radio>
          <a-radio value="list">
            列表
          </a-radio>
          <a-radio value="patterns">
            基准套路
          </a-radio>
        </a-radio-group>
        <a-button size="small" type="primary" @click="backfillVisible = true">
          回补检查项
        </a-button>
      </div>
    </div>

    <div v-if="viewMode !== 'patterns'" class="summary-bar">
      <a-radio-group v-model="statusFilter" type="button" size="small">
        <a-radio v-for="opt in filterOptions" :key="opt.value" :value="opt.value">
          {{ opt.label }} {{ opt.count }}
        </a-radio>
      </a-radio-group>
      <div class="spacer" />
      <span v-if="summary" class="coverage-text">
        已覆盖 {{ summary.covered ?? 0 }} / 未覆盖 {{ summary.uncovered ?? 0 }}
      </span>
      <a-tooltip
        v-if="summary && summary.legacy_uncovered > 0"
        :content="`有 ${summary.legacy_uncovered} 项为历史任务未覆盖（当时 risk_profile 还没有白盒检查项），可点「回补检查项」让主会话补齐`"
        mini
      >
        <a-tag color="orange" size="small">
          历史未覆盖 {{ summary.legacy_uncovered }}
        </a-tag>
      </a-tooltip>
    </div>

    <a-spin :loading="loading" style="display: block">
      <template v-if="checklist">
        <RunChecklistMatrix
          v-if="viewMode === 'matrix'"
          :apis="filteredApis"
          :items="visibleItems"
          :groups="visibleGroups"
          :candidates="candidates"
          @select="openDetail"
        />
        <a-table
          v-else-if="viewMode === 'list'"
          :data="flatRows"
          :pagination="false"
          row-key="key"
          size="small"
          :scroll="{ y: 420 }"
          class="list-table"
          @row-click="onListRowClick"
        >
          <template #columns>
            <a-table-column title="API" data-index="api_path" :width="240" ellipsis tooltip />
            <a-table-column title="分组" data-index="group" :width="110" />
            <a-table-column title="检查项" data-index="label" :width="240" ellipsis tooltip />
            <a-table-column title="结论" data-index="status" :width="110">
              <template #cell="{ record }">
                <a-tag :color="checklistStatusMeta(record.status).color" size="small">
                  {{ checklistStatusMeta(record.status).label }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="覆盖" data-index="covered" :width="90">
              <template #cell="{ record }">
                <a-tag :color="record.covered ? 'green' : 'gray'" size="small">
                  {{ record.covered ? '已覆盖' : '未覆盖' }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="依据" data-index="reasons" ellipsis tooltip />
          </template>
          <template #empty>
            <a-empty description="当前筛选条件下没有检查项" />
          </template>
        </a-table>
        <RunChecklistPatterns
          v-else
          :apis="checklist.apis"
          :candidates="candidates"
        />
      </template>
      <a-empty v-else-if="!loading" description="暂无检查项" />
    </a-spin>

    <RunChecklistItemDrawer
      v-model:visible="detailVisible"
      :api-path="detailApiPath"
      :item="detailItem"
      :patterns="detailPatterns"
      @open-defect="openDefectFromDrawer"
    />
    <RunChecklistDefectReportModal
      v-model:visible="defectReportVisible"
      :defect="defectReportDefect"
      @submitted="emit('refresh')"
    />
    <RunChecklistBackfillModal
      v-model:visible="backfillVisible"
      :run-id="runId"
      @submitted="emit('refresh')"
    />
  </div>
</template>

<style scoped>
.pane-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.head-left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.pane-title {
  color: var(--color-text-1);
  font-size: 14px;
  font-weight: 600;
}
.info-icon {
  color: var(--color-text-3);
  cursor: help;
}
.legend {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  color: var(--color-text-3);
  font-size: 12px;
}
.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.legend-dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  font-size: 11px;
  font-weight: 600;
  border-radius: 4px;
}
.legend-dot.status-pass { color: rgb(var(--green-6)); background: var(--color-success-light-1); }
.legend-dot.status-na { color: var(--color-text-3); background: var(--color-fill-2); }
.legend-dot.status-review { color: rgb(var(--orange-6)); background: var(--color-warning-light-1); }
.legend-dot.status-fail { color: rgb(var(--red-6)); background: var(--color-danger-light-1); }
.head-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.summary-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}
.spacer {
  flex: 1;
  min-width: 4px;
}
.coverage-text {
  color: var(--color-text-3);
  font-size: 12px;
}
.list-table {
  cursor: pointer;
}
</style>
