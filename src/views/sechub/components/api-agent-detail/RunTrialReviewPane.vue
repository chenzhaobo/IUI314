<script setup lang="ts">
import type { TableData } from '@arco-design/web-vue'
import type { AgentCase, AgentResult, AgentTrialRun } from '@/types/api-agent'
import { computed } from 'vue'
import { resultVerdictMeta, REVIEW_VERDICT_HINTS, TRIAL_VERDICT_HINTS } from '../apiAgentShared'

const props = defineProps<{
  trialRuns: AgentTrialRun[]
  results: AgentResult[]
  cases: AgentCase[]
  selectedTrialRunId?: string
  resultsTrialRunId?: string | null
}>()
const emit = defineEmits<{
  change: [id: string]
}>()

interface TrialRow extends AgentTrialRun {
  seq: number
}

// 序号按时间正序 R1..Rn；展示倒序（最新排前）。
const displayTrialRuns = computed<TrialRow[]>(() =>
  props.trialRuns.map((r, i) => ({ ...r, seq: i + 1 })).reverse(),
)

const effectiveSelected = computed<string | undefined>(
  () => props.selectedTrialRunId || props.resultsTrialRunId || props.trialRuns[props.trialRuns.length - 1]?.run_id,
)

function rowClass(record: TableData) {
  return record.run_id === effectiveSelected.value ? 'trial-row-selected' : ''
}

function onRowClick(record: TableData) {
  emit('change', String(record.run_id))
}

function trialHint(key: string) {
  return TRIAL_VERDICT_HINTS[key] || key
}
function reviewHint(verdict?: string | null) {
  return (verdict && REVIEW_VERDICT_HINTS[verdict]) || '待复核：尚未提交复核定性'
}
const execCountHint = '执行结论条数（探针×脚本交叉上报），非用例数；用例级结论见下方去重表。'
</script>

<template>
  <div>
    <a-alert type="info" class="hint-alert">
      结果复核展示所选试跑轮次（默认最新一轮）每条用例的执行结论与独立 AI 复核定性，不是多轮汇总。
      执行结论来自断言引擎（PASS/FAIL/REVIEW/BLOCKED/ERROR）；复核结论是 AI 读证据后的定性，未复核的结果不允许 API 判 passed。
      同一探针脚本可能挂在多个用例上、每次执行上报全部探针，故下方按「归属脚本执行」去重为一行/用例，「执行次数」列与展开行保留全部执行可追溯。
      上方轮次表 PASS/FAIL 与列表「候选/用例/approved」口径不同：前者是执行结论条数，后者是用例数。
    </a-alert>

    <a-divider orientation="left">
      轮次（点击行切换，最新排前）
    </a-divider>
    <a-table
      :data="displayTrialRuns"
      :pagination="false"
      row-key="run_id"
      size="small"
      :row-class="rowClass"
      class="trial-table"
      @row-click="onRowClick"
    >
      <template #columns>
        <a-table-column title="序号" :width="70">
          <template #cell="{ record }">
            R{{ record.seq }}
          </template>
        </a-table-column>
        <a-table-column title="运行" data-index="run_name" ellipsis tooltip />
        <a-table-column title="状态" data-index="status" :width="90" />
        <a-table-column title="用例数" data-index="total" :width="80" />
        <a-table-column :width="80">
          <template #title>
            <a-tooltip :content="execCountHint">
              <span>PASS</span>
            </a-tooltip>
          </template>
          <template #cell="{ record }">
            {{ record.pass }}
          </template>
        </a-table-column>
        <a-table-column :width="80">
          <template #title>
            <a-tooltip :content="execCountHint">
              <span>FAIL</span>
            </a-tooltip>
          </template>
          <template #cell="{ record }">
            {{ record.fail }}
          </template>
        </a-table-column>
        <a-table-column :width="90">
          <template #title>
            <a-tooltip :content="trialHint('REVIEW')">
              <span>REVIEW</span>
            </a-tooltip>
          </template>
          <template #cell="{ record }">
            {{ record.review }}
          </template>
        </a-table-column>
        <a-table-column :width="90">
          <template #title>
            <a-tooltip :content="trialHint('BLOCKED')">
              <span>BLOCKED</span>
            </a-tooltip>
          </template>
          <template #cell="{ record }">
            {{ record.block }}
          </template>
        </a-table-column>
        <a-table-column :width="80">
          <template #title>
            <a-tooltip :content="trialHint('ERROR')">
              <span>ERROR</span>
            </a-tooltip>
          </template>
          <template #cell="{ record }">
            {{ record.error }}
          </template>
        </a-table-column>
      </template>
      <template #empty>
        <a-empty description="尚未试跑" />
      </template>
    </a-table>

    <a-divider orientation="left">
      结果复核（按用例去重）
    </a-divider>
    <a-table :data="results" :pagination="false" row-key="result_id" size="small" :scroll="{ y: 320 }" :expandable="{ width: 36 }">
      <template #columns>
        <a-table-column title="用例" :width="180" ellipsis tooltip>
          <template #cell="{ record }">
            {{ record.case_code || record.case_id }}
          </template>
        </a-table-column>
        <a-table-column title="API" data-index="api_path" ellipsis tooltip />
        <a-table-column :width="100">
          <template #title>
            <a-tooltip content="断言引擎的原始执行结论（归属脚本执行）">
              <span>执行结论</span>
            </a-tooltip>
          </template>
          <template #cell="{ record }">
            <a-tooltip :content="trialHint(record.verdict)">
              <span>{{ record.verdict }}</span>
            </a-tooltip>
          </template>
        </a-table-column>
        <a-table-column :width="120">
          <template #title>
            <a-tooltip content="AI 读证据后的定性；需深挖=证据不足的提示性结论，不阻塞门禁">
              <span>复核结论</span>
            </a-tooltip>
          </template>
          <template #cell="{ record }">
            <a-tooltip :content="reviewHint(record.review_verdict)">
              <a-tag :color="resultVerdictMeta(record.review_verdict).color">
                {{ resultVerdictMeta(record.review_verdict).label }}
              </a-tag>
            </a-tooltip>
          </template>
        </a-table-column>
        <a-table-column title="HTTP" data-index="http_status" :width="80" />
        <a-table-column :width="90">
          <template #title>
            <a-tooltip content="该用例在本轮的全部执行次数（探针×脚本）；展开行可看每次执行">
              <span>执行次数</span>
            </a-tooltip>
          </template>
          <template #cell="{ record }">
            {{ record.execution_cnt ?? 1 }}
          </template>
        </a-table-column>
        <a-table-column title="复核意见" data-index="review_comment" ellipsis tooltip />
      </template>
      <template #expand-row="{ record }">
        <a-table
          :data="record.executions || []"
          :pagination="false"
          row-key="result_id"
          size="mini"
          class="exec-table"
        >
          <template #columns>
            <a-table-column title="归属脚本" data-index="script_case_id" :width="180" ellipsis tooltip />
            <a-table-column title="探针" data-index="probe_case_code" :width="160" ellipsis tooltip />
            <a-table-column title="执行结论" data-index="verdict" :width="100" />
            <a-table-column title="复核" :width="110">
              <template #cell="{ record: ex }">
                <a-tag :color="resultVerdictMeta(ex.review_verdict).color">
                  {{ resultVerdictMeta(ex.review_verdict).label }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="HTTP" data-index="http_status" :width="80" />
            <a-table-column title="耗时(ms)" data-index="elapsed_ms" :width="90" />
            <a-table-column title="执行时间" data-index="tested_at" ellipsis tooltip />
          </template>
        </a-table>
      </template>
      <template #empty>
        <a-empty description="该轮次没有执行结果" />
      </template>
    </a-table>

    <a-collapse :default-active-key="[]" class="cases-collapse">
      <a-collapse-item key="cases" :header="`回写用例（${cases.length}）`">
        <a-table :data="cases" :pagination="false" row-key="id" size="small" :scroll="{ y: 260 }">
          <template #columns>
            <a-table-column title="用例" :width="160" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.case_code || record.id?.slice(-8) }}
              </template>
            </a-table-column>
            <a-table-column title="标题" data-index="title" ellipsis tooltip />
            <a-table-column title="角色" data-index="test_role" :width="80" />
            <a-table-column title="类型" data-index="test_type" :width="100" />
            <a-table-column title="评审" :width="100">
              <template #cell="{ record }">
                <a-tag :color="record.review_status === 'approved' ? 'green' : record.review_status === 'rejected' ? 'red' : 'gray'">
                  {{ record.review_status }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="断言" data-index="assertion" :width="130" />
          </template>
        </a-table>
      </a-collapse-item>
    </a-collapse>
  </div>
</template>

<style scoped>
.hint-alert { margin-bottom: 12px; }
.trial-table { cursor: pointer; }
.trial-table :deep(.trial-row-selected) { background-color: var(--color-primary-light-1); }
.exec-table { margin: 4px 0; }
.cases-collapse { margin-top: 12px; }
</style>
