<script setup lang="ts">
import type { TableData } from '@arco-design/web-vue'
import type { AgentCase, AgentResult, AgentTrialRun } from '@/types/api-agent'
import { computed, ref } from 'vue'
import { resultVerdictMeta, REVIEW_VERDICT_HINTS, reviewStatusMeta, runStatusMeta, TRIAL_VERDICT_HINTS } from '../apiAgentShared'
import ResultEvidenceDrawer from '../ResultEvidenceDrawer.vue'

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
const RESULT_PANE_HINT = '展示所选试跑轮次（默认最新一轮）每条用例的执行结论与独立 AI 复核定性，不是多轮汇总。执行结论来自断言引擎（PASS/FAIL/REVIEW/BLOCKED/ERROR）；复核结论是 AI 读证据后的定性，未复核的结果不允许 API 判 passed。同一脚本可能被多个用例复用、每次执行会自报全部探针，故结果按用例去重为一行，展开行按「脚本」折叠。'

const EXEC_VERDICT_META: Record<string, { label: string, color: string }> = {
  PASS: { label: '通过', color: 'green' },
  FAIL: { label: '未通过', color: 'red' },
  REVIEW: { label: '待判定', color: 'orange' },
  BLOCKED: { label: '阻塞', color: 'gray' },
  ERROR: { label: '执行错误', color: 'purple' },
}
function execMeta(verdict?: string | null) {
  return EXEC_VERDICT_META[(verdict || '').toUpperCase()] || { label: verdict || '未执行', color: 'gray' }
}

const resultSummary = computed(() => {
  const counts: Record<string, number> = { total: props.results.length, true_positive: 0 }
  for (const item of props.results) {
    const key = (item.verdict || '').toUpperCase()
    counts[key] = (counts[key] || 0) + 1
    if (item.review_verdict === 'true_positive')
      counts.true_positive += 1
  }
  return counts
})

// 执行证据（请求/响应/断言）抽屉
const evidenceVisible = ref(false)
const evidenceRunId = ref<string | null>(null)
const evidenceResultId = ref<string | null>(null)
function openEvidence(resultId?: string | null) {
  if (!resultId)
    return
  evidenceRunId.value = effectiveSelected.value || null
  evidenceResultId.value = resultId
  evidenceVisible.value = true
}
</script>

<template>
  <div>
    <div class="pane-head">
      <div class="head-left">
        <span class="pane-title">测试明细</span>
        <a-tooltip :content="RESULT_PANE_HINT" mini>
          <icon-info-circle class="info-icon" />
        </a-tooltip>
      </div>
      <div class="result-tags">
        <span class="muted">结果 {{ resultSummary.total }}</span>
        <a-tag v-if="resultSummary.PASS" color="green" size="small">
          PASS {{ resultSummary.PASS }}
        </a-tag>
        <a-tag v-if="resultSummary.FAIL" color="red" size="small">
          FAIL {{ resultSummary.FAIL }}
        </a-tag>
        <a-tag v-if="resultSummary.REVIEW" color="orange" size="small">
          REVIEW {{ resultSummary.REVIEW }}
        </a-tag>
        <a-tag v-if="resultSummary.BLOCKED" color="gray" size="small">
          BLOCKED {{ resultSummary.BLOCKED }}
        </a-tag>
        <a-tag v-if="resultSummary.ERROR" color="purple" size="small">
          ERROR {{ resultSummary.ERROR }}
        </a-tag>
        <a-tag v-if="resultSummary.true_positive" color="red" size="small">
          真实漏洞 {{ resultSummary.true_positive }}
        </a-tag>
      </div>
    </div>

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
        <a-table-column title="状态" :width="90">
          <template #cell="{ record }">
            <a-tag :color="runStatusMeta(record.status).color" size="small">
              {{ runStatusMeta(record.status).label }}
            </a-tag>
          </template>
        </a-table-column>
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
            <a-tooltip :content="trialHint(record.verdict)" mini>
              <a-tag :color="execMeta(record.verdict).color" size="small">
                {{ record.verdict || '未执行' }}
              </a-tag>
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
        <a-table-column :width="130">
          <template #title>
            <a-tooltip content="本轮涉及的不同脚本数 · 同一脚本运行次数之和；展开行按脚本折叠查看明细">
              <span>脚本 / 执行</span>
            </a-tooltip>
          </template>
          <template #cell="{ record }">
            {{ record.script_cnt ?? 1 }} 脚本 · {{ record.script_run_total ?? record.execution_cnt ?? 1 }} 次
          </template>
        </a-table-column>
        <a-table-column title="复核意见" data-index="review_comment" ellipsis tooltip />
        <a-table-column title="操作" :width="100">
          <template #cell="{ record }">
            <a-button size="mini" type="text" status="success" @click="openEvidence(record.result_id)">
              查看证据
            </a-button>
          </template>
        </a-table-column>
      </template>
      <template #expand-row="{ record }">
        <a-table
          :data="record.executions || []"
          :pagination="false"
          row-key="script_path"
          size="mini"
          class="exec-table"
        >
          <template #columns>
            <a-table-column title="脚本" data-index="script_path" :width="240" ellipsis tooltip />
            <a-table-column title="运行次数" data-index="run_cnt" :width="90" />
            <a-table-column title="覆盖探针" data-index="probe_cnt" :width="90" />
            <a-table-column title="最近结论" data-index="verdict" :width="100" />
            <a-table-column title="覆盖探针编码" :width="220" ellipsis tooltip>
              <template #cell="{ record: ex }">
                {{ (ex.probe_case_codes || []).join(' / ') || ex.probe_case_code || '--' }}
              </template>
            </a-table-column>
            <a-table-column title="最近执行" data-index="tested_at" ellipsis tooltip />
            <a-table-column title="操作" :width="100">
              <template #cell="{ record: ex }">
                <a-button size="mini" type="text" status="success" :disabled="!(ex.result_ids && ex.result_ids.length)" @click="openEvidence(ex.result_ids && ex.result_ids[0])">
                  查看证据
                </a-button>
              </template>
            </a-table-column>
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
                <a-tag :color="reviewStatusMeta(record.review_status).color">
                  {{ reviewStatusMeta(record.review_status).label }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="断言" data-index="assertion" :width="130" />
          </template>
        </a-table>
      </a-collapse-item>
    </a-collapse>

    <ResultEvidenceDrawer v-model:visible="evidenceVisible" :run-id="evidenceRunId" :result-id="evidenceResultId" />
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
  gap: 6px;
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
.result-tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.muted {
  color: var(--color-text-3);
  font-size: 12px;
}
.trial-table { cursor: pointer; }
/* Arco 单元格自带不透明底色，选中高亮必须打在 td 上才可见 */
.trial-table :deep(.trial-row-selected .arco-table-td) { background-color: var(--color-primary-light-1); }
.trial-table :deep(.trial-row-selected:hover .arco-table-td) { background-color: var(--color-primary-light-2); }
.exec-table { margin: 4px 0; }
.cases-collapse { margin-top: 12px; }
</style>
