<script setup lang="ts">
import type { AgentCandidate, AgentChecklistApi, AgentChecklistItem } from '@/types/api-agent'
import type { ChecklistGroup, ChecklistItemDef } from '@/views/sechub/composables/agentRunResultRules'
import { computed } from 'vue'
import { checklistStatusMeta } from '@/views/sechub/composables/agentRunResultRules'

const props = defineProps<{
  apis: AgentChecklistApi[]
  items: ChecklistItemDef[]
  groups: ChecklistGroup[]
  candidates?: AgentCandidate[]
}>()

const emit = defineEmits<{
  select: [api: AgentChecklistApi, item: AgentChecklistItem]
}>()

interface MatrixRow {
  api: AgentChecklistApi
  candidate?: AgentCandidate
  itemMap: Record<string, AgentChecklistItem>
}

const candidateByPath = computed(() => {
  const map = new Map<string, AgentCandidate>()
  for (const candidate of props.candidates || [])
    map.set(candidate.api_path, candidate)
  return map
})

const rows = computed<MatrixRow[]>(() => props.apis.map((api) => {
  const itemMap: Record<string, AgentChecklistItem> = {}
  for (const item of api.items || [])
    itemMap[item.key] = item
  return {
    api,
    candidate: candidateByPath.value.get(api.api_path),
    itemMap,
  }
}))

function candidateLabel(candidate?: AgentCandidate): string {
  if (!candidate)
    return ''
  const app = candidate.app_name || candidate.app_number || ''
  const group = candidate.project_group_name || ''
  return [app, group].filter(Boolean).join(' · ')
}

function cellOf(row: MatrixRow, item: ChecklistItemDef): AgentChecklistItem | undefined {
  return row.itemMap[item.key]
}

function selectCell(row: MatrixRow, item: ChecklistItemDef) {
  const value = cellOf(row, item)
  if (value)
    emit('select', row.api, value)
}

function cellTooltip(item: ChecklistItemDef, value?: AgentChecklistItem): string {
  if (!value)
    return `${item.label} · 未提供`
  const meta = checklistStatusMeta(value.status)
  const reason = value.reasons?.length ? `：${value.reasons[0]}` : ''
  return `${item.label} · ${meta.label}${reason}`
}
</script>

<template>
  <div v-if="rows.length && items.length" class="matrix-wrap">
    <div v-for="group in groups" :key="group.label" class="matrix-block">
      <div class="group-title">
        {{ group.label }}（{{ group.items.length }} 项）
      </div>
      <div class="matrix-scroll">
        <table class="matrix">
          <thead>
            <tr class="item-row">
              <th class="api-head">
                API / 检查项
              </th>
              <th
                v-for="item in group.items"
                :key="item.key"
                :title="`${item.group} · ${item.label}`"
              >
                {{ item.short }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.api.api_path">
              <td class="api-cell">
                <div class="api-path" :title="row.api.api_path">
                  {{ row.api.api_path }}
                </div>
                <div v-if="row.candidate" class="api-sub" :title="candidateLabel(row.candidate)">
                  {{ candidateLabel(row.candidate) }}
                </div>
                <div class="api-summary">
                  <span class="sum-ok">✓ {{ row.api.summary.pass }}</span>
                  <span v-if="row.api.summary.na" class="sum-na">– {{ row.api.summary.na }}</span>
                  <span v-if="row.api.summary.review" class="sum-review">? {{ row.api.summary.review }}</span>
                  <span v-if="row.api.summary.fail" class="sum-fail">✕ {{ row.api.summary.fail }}</span>
                </div>
              </td>
              <td v-for="item in group.items" :key="item.key" class="matrix-cell">
                <a-tooltip v-if="cellOf(row, item)" :content="cellTooltip(item, cellOf(row, item))" mini>
                  <button
                    type="button"
                    class="cell-btn"
                    :class="`status-${cellOf(row, item)?.status}`"
                    @click="selectCell(row, item)"
                  >
                    {{ checklistStatusMeta(cellOf(row, item)?.status).short }}
                  </button>
                </a-tooltip>
                <span v-else class="cell-missing">·</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
  <a-empty v-else description="当前筛选条件下没有检查项" />
</template>

<style scoped>
.matrix-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.group-title {
  margin-bottom: 4px;
  color: var(--color-text-2);
  font-size: 12px;
  font-weight: 600;
}
.matrix-scroll {
  overflow-x: auto;
  border: 1px solid var(--color-border-2);
  border-radius: 4px;
}
.matrix {
  min-width: 100%;
  border-spacing: 0;
  border-collapse: separate;
  font-size: 12px;
}
.matrix th,
.matrix td {
  padding: 4px 6px;
  border-right: 1px solid var(--color-border-1);
  border-bottom: 1px solid var(--color-border-1);
}
.matrix thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  height: 28px;
  color: var(--color-text-2);
  font-weight: 500;
  white-space: nowrap;
  text-align: center;
  background: var(--color-fill-2);
}
.matrix thead .api-head {
  left: 0;
  z-index: 3;
  min-width: 220px;
  width: 240px;
  text-align: left;
}
.matrix tbody td {
  background: var(--color-bg-2);
}
.matrix tbody tr:hover td {
  background: var(--color-fill-1);
}
.matrix tbody td.api-cell {
  position: sticky;
  left: 0;
  z-index: 1;
  max-width: 280px;
  padding: 8px 10px;
  text-align: left;
  vertical-align: top;
  border-right: 1px solid var(--color-border-2);
}
.api-path {
  overflow: hidden;
  color: var(--color-text-1);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.api-sub {
  margin-top: 2px;
  overflow: hidden;
  color: var(--color-text-3);
  font-size: 11px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.api-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
  font-size: 11px;
}
.sum-ok { color: rgb(var(--green-6)); }
.sum-na { color: var(--color-text-3); }
.sum-review { color: rgb(var(--orange-6)); }
.sum-fail { color: rgb(var(--red-6)); }
.matrix-cell {
  width: 58px;
  min-width: 58px;
  text-align: center;
  vertical-align: middle;
}
.cell-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  border: none;
  border-radius: 4px;
}
.cell-btn:hover {
  filter: brightness(0.95);
}
.status-pass {
  color: rgb(var(--green-6));
  background: var(--color-success-light-1);
}
.status-na {
  color: var(--color-text-3);
  background: var(--color-fill-2);
}
.status-review {
  color: rgb(var(--orange-6));
  background: var(--color-warning-light-1);
}
.status-fail {
  color: rgb(var(--red-6));
  background: var(--color-danger-light-1);
}
.cell-missing {
  color: var(--color-text-4);
}
</style>
