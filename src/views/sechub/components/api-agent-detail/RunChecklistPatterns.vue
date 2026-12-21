<script setup lang="ts">
import type { AgentCandidate, AgentChecklistApi, AgentPatternItem, AgentPatternStatus } from '@/types/api-agent'
import { computed, ref } from 'vue'
import { patternStatusMeta } from '@/views/sechub/composables/agentRunResultRules'

const props = defineProps<{
  apis: AgentChecklistApi[]
  candidates?: AgentCandidate[]
}>()

type PatternRow = AgentPatternItem & { api_path: string, checklist_label: string }

interface PatternGroup {
  key: string
  label: string
  rows: PatternRow[]
}

interface ApiSection {
  api_path: string
  label: string
  groups: PatternGroup[]
}

const statusFilter = ref<'all' | AgentPatternStatus>('all')

const candidateByPath = computed(() => {
  const map = new Map<string, AgentCandidate>()
  for (const candidate of props.candidates || [])
    map.set(candidate.api_path, candidate)
  return map
})

const rows = computed<PatternRow[]>(() => {
  const out: PatternRow[] = []
  for (const api of props.apis) {
    const labels = new Map((api.items || []).map(item => [item.key, item.label]))
    for (const pattern of api.patterns || []) {
      out.push({
        ...pattern,
        api_path: api.api_path,
        checklist_label: labels.get(pattern.checklist_key) || pattern.checklist_key,
      })
    }
  }
  return out
})

const summary = computed(() => {
  const counts: Record<string, number> = { all: rows.value.length, pass: 0, fail: 0, review: 0, na: 0, untested: 0 }
  for (const row of rows.value)
    counts[row.status] = (counts[row.status] || 0) + 1
  return counts
})

const filterOptions = computed(() => [
  { value: 'all' as const, label: '全部', count: summary.value.all },
  { value: 'fail' as const, label: '不通过', count: summary.value.fail },
  { value: 'review' as const, label: '待确认', count: summary.value.review },
  { value: 'pass' as const, label: '通过', count: summary.value.pass },
  { value: 'na' as const, label: '不涉及', count: summary.value.na },
  { value: 'untested' as const, label: '未测', count: summary.value.untested },
])

const filteredRows = computed(() =>
  statusFilter.value === 'all' ? rows.value : rows.value.filter(row => row.status === statusFilter.value),
)

const sections = computed<ApiSection[]>(() => {
  const apiMap = new Map<string, Map<string, PatternGroup>>()
  for (const row of filteredRows.value) {
    let groupMap = apiMap.get(row.api_path)
    if (!groupMap) {
      groupMap = new Map()
      apiMap.set(row.api_path, groupMap)
    }
    let group = groupMap.get(row.checklist_key)
    if (!group) {
      group = { key: row.checklist_key, label: row.checklist_label, rows: [] }
      groupMap.set(row.checklist_key, group)
    }
    group.rows.push(row)
  }
  return [...apiMap.entries()].map(([api_path, groupMap]) => ({
    api_path,
    label: apiLabel(api_path),
    groups: [...groupMap.values()],
  }))
})

function apiLabel(apiPath: string): string {
  const candidate = candidateByPath.value.get(apiPath)
  if (!candidate)
    return apiPath
  const app = candidate.app_name || candidate.app_number || ''
  return app ? `${app} · ${apiPath}` : apiPath
}

function caseColor(review?: string | null): string {
  if (review === 'true_positive')
    return 'red'
  if (review === 'confirmed_safe')
    return 'green'
  if (review === 'false_positive' || review === 'test_defect')
    return 'orange'
  return 'arcoblue'
}

function blindColor(verdict?: string | null): string {
  const value = (verdict || '').toUpperCase()
  if (value === 'FAIL')
    return 'red'
  if (value === 'REVIEW')
    return 'orange'
  if (value === 'PASS')
    return 'green'
  return 'gray'
}
</script>

<template>
  <div v-if="rows.length" class="patterns-view">
    <div class="pattern-toolbar">
      <a-radio-group v-model="statusFilter" type="button" size="small">
        <a-radio v-for="opt in filterOptions" :key="opt.value" :value="opt.value">
          {{ opt.label }} {{ opt.count }}
        </a-radio>
      </a-radio-group>
      <div class="spacer" />
      <span class="muted">基准套路是固定底稿；状态由用例结果、盲扫证据与静态补审派生，AI 仍需补充接口特有测试</span>
    </div>

    <div v-for="section in sections" :key="section.api_path" class="api-section">
      <div v-if="sections.length > 1" class="api-title" :title="section.api_path">
        {{ section.label }}
      </div>
      <div v-for="group in section.groups" :key="group.key" class="pattern-group">
        <div class="group-head">
          <span class="group-label">{{ group.label }}</span>
          <span class="group-count">{{ group.rows.length }} 条套路</span>
        </div>
        <a-table
          :data="group.rows"
          :pagination="false"
          row-key="code"
          size="small"
          :expandable="{ width: 36 }"
          :scroll="{ x: 1040 }"
        >
          <template #columns>
            <a-table-column title="编号" :width="112">
              <template #cell="{ record }">
                <span class="pattern-code">{{ record.code }}</span>
              </template>
            </a-table-column>
            <a-table-column title="状态" :width="96">
              <template #cell="{ record }">
                <a-tag :color="patternStatusMeta(record.status).color" size="small">
                  {{ patternStatusMeta(record.status).label }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="基准套路" :min-width="320">
              <template #cell="{ record }">
                <div class="pattern-name">
                  {{ record.name }}
                </div>
                <div class="pattern-goal">
                  {{ record.goal }}
                </div>
              </template>
            </a-table-column>
            <a-table-column title="测试角色" :width="110">
              <template #cell="{ record }">
                {{ record.roles?.length ? record.roles.join(' / ') : '按接口' }}
              </template>
            </a-table-column>
            <a-table-column title="依据" :min-width="260" ellipsis tooltip>
              <template #cell="{ record }">
                {{ (record.reasons || []).join('；') || '--' }}
              </template>
            </a-table-column>
          </template>
          <template #expand-row="{ record }">
            <div class="pattern-detail">
              <div class="detail-row">
                <span class="detail-label">测试方法</span>
                <span>{{ record.method }}</span>
              </div>
              <div class="detail-row">
                <span class="detail-label">固定样本</span>
                <code class="pattern-payload">{{ record.payload }}</code>
              </div>
              <div class="detail-row">
                <span class="detail-label">期望判据</span>
                <span>{{ record.expectation }}</span>
              </div>
              <div class="detail-row">
                <span class="detail-label">匹配规则</span>
                <span>
                  风险面 {{ record.risk }} · 用例类型 {{ record.tests?.length ? record.tests.join(' / ') : '静态/不限' }}
                </span>
              </div>
              <div v-if="record.cases?.length" class="detail-row">
                <span class="detail-label">关联用例</span>
                <span class="chips">
                  <a-tag
                    v-for="c in record.cases"
                    :key="c.case_code || c.title || 'case'"
                    :color="caseColor(c.review_verdict)"
                    size="small"
                  >
                    {{ c.case_code || '用例' }} · {{ c.verdict || '未执行' }}{{ c.review_verdict ? ` / ${c.review_verdict}` : '' }}
                  </a-tag>
                </span>
              </div>
              <div v-if="record.blind_groups?.length" class="detail-row">
                <span class="detail-label">盲扫观测</span>
                <span class="chips">
                  <a-tag
                    v-for="(g, index) in record.blind_groups"
                    :key="`${g.group}-${index}`"
                    :color="blindColor(g.verdict)"
                    size="small"
                  >
                    {{ g.group }} · {{ g.waived ? '已确认安全' : (g.verdict || '--') }}{{ g.payload ? ` · ${g.payload}` : '' }}
                  </a-tag>
                </span>
              </div>
            </div>
          </template>
          <template #empty>
            <a-empty description="当前筛选条件下没有基准套路" />
          </template>
        </a-table>
      </div>
    </div>
  </div>
  <a-empty v-else description="暂无基准套路（旧任务或无候选 API）" />
</template>

<style scoped>
.pattern-toolbar {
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
.muted {
  color: var(--color-text-3);
  font-size: 12px;
}
.api-section {
  margin-bottom: 8px;
}
.api-title {
  margin: 6px 0;
  overflow: hidden;
  color: var(--color-text-2);
  font-family: var(--font-mono, monospace);
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.pattern-group {
  margin-bottom: 12px;
}
.group-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 4px;
}
.group-label {
  color: var(--color-text-1);
  font-size: 13px;
  font-weight: 600;
}
.group-count {
  color: var(--color-text-3);
  font-size: 12px;
}
.pattern-code {
  color: var(--color-text-2);
  font-family: var(--font-mono, monospace);
  font-size: 12px;
  font-weight: 600;
}
.pattern-name {
  color: var(--color-text-1);
  font-size: 13px;
  font-weight: 500;
}
.pattern-goal {
  margin-top: 2px;
  color: var(--color-text-3);
  font-size: 12px;
  line-height: 1.5;
}
.pattern-detail {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 8px;
}
.detail-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12px;
  line-height: 1.6;
}
.detail-label {
  flex: 0 0 64px;
  color: var(--color-text-3);
}
.pattern-payload {
  padding: 1px 6px;
  color: var(--color-text-1);
  font-family: var(--font-mono, monospace);
  word-break: break-all;
  background: var(--color-fill-2);
  border-radius: 3px;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
</style>
