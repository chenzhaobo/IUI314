<script setup lang="ts">
import type { AgentCase, AgentResult, AgentTrialRun } from '@/types/api-agent'
import type { TrialOption } from '@/views/sechub/composables/useApiAgentRunDetail'
import { resultVerdictMeta, REVIEW_VERDICT_HINTS, TRIAL_VERDICT_HINTS } from '../apiAgentShared'

defineProps<{
  trialRuns: AgentTrialRun[]
  results: AgentResult[]
  cases: AgentCase[]
  trialOptions: TrialOption[]
  selectedTrialRunId?: string
  resultsTrialRunId?: string | null
}>()
const emit = defineEmits<{
  change: [id: string]
}>()

function trialHint(key: string) {
  return TRIAL_VERDICT_HINTS[key] || key
}
function reviewHint(verdict?: string | null) {
  return (verdict && REVIEW_VERDICT_HINTS[verdict]) || '待复核：尚未提交复核定性'
}
</script>

<template>
  <div>
    <a-alert type="info" class="hint-alert">
      结果复核展示所选试跑轮次（默认最新一轮）每条用例的执行结论与独立 AI 复核定性，不是多轮汇总。
      执行结论来自断言引擎（PASS/FAIL/REVIEW/BLOCKED/ERROR）；复核结论是 AI 读证据后的定性，未复核的结果不允许 API 判 passed。
    </a-alert>

    <a-divider orientation="left">
      试跑轮次
    </a-divider>
    <a-table :data="trialRuns" :pagination="false" row-key="run_id" size="small">
      <template #columns>
        <a-table-column title="运行" data-index="run_name" ellipsis tooltip />
        <a-table-column title="状态" data-index="status" :width="100" />
        <a-table-column :width="80">
          <template #title>
            <a-tooltip :content="trialHint('PASS')">
              <span>PASS</span>
            </a-tooltip>
          </template>
          <template #cell="{ record }">
            {{ record.pass }}
          </template>
        </a-table-column>
        <a-table-column :width="80">
          <template #title>
            <a-tooltip :content="trialHint('FAIL')">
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
        <a-table-column :width="90">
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
      结果复核
    </a-divider>
    <div class="review-toolbar">
      <span class="label">查看轮次</span>
      <a-select
        :model-value="selectedTrialRunId || resultsTrialRunId || undefined"
        :options="trialOptions"
        placeholder="最新一轮"
        size="small"
        class="trial-select"
        allow-clear
        @change="(id: unknown) => emit('change', typeof id === 'string' ? id : '')"
      />
      <span class="hint">当前展示：{{ resultsTrialRunId || '最新一轮' }}</span>
    </div>
    <a-table :data="results" :pagination="false" row-key="result_id" size="small" :scroll="{ y: 300 }">
      <template #columns>
        <a-table-column title="用例" :width="180" ellipsis tooltip>
          <template #cell="{ record }">
            {{ record.case_code || record.case_id }}
          </template>
        </a-table-column>
        <a-table-column title="API" data-index="api_path" ellipsis tooltip />
        <a-table-column :width="100">
          <template #title>
            <a-tooltip content="断言引擎的原始执行结论">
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
        <a-table-column title="复核意见" data-index="review_comment" ellipsis tooltip />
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
.review-toolbar { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; }
.label { font-size: 12px; color: var(--color-text-2); }
.trial-select { width: 320px; }
.hint { color: var(--color-text-3); font-size: 12px; }
.cases-collapse { margin-top: 12px; }
</style>
