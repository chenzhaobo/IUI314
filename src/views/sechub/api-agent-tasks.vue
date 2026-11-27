<script setup lang="ts">
import type { AgentRunListItem } from '@/types/api-agent'
/**
 * API安全测试 → Agent任务。
 *
 * 首屏即派发历史列表（候选数、已回写用例、approved、试跑通过/失败、进度、失败原因）。
 * 「新建派发」弹窗选范围/环境/配额并预览派发；「每日任务」抽屉配置 scheduler。
 * 详情弹窗（七页签）展示候选、用例评审、试跑与复核、审计报告、缺陷报告。
 */
import { Message } from '@arco-design/web-vue'
import { onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
import ListPage from '@/components/common/ListPage.vue'
import { formatTime, getAction, postAction } from '@/hooks'
import ApiAgentDailyDrawer from './components/ApiAgentDailyDrawer.vue'
import ApiAgentDispatchModal from './components/ApiAgentDispatchModal.vue'
import ApiAgentRunDetailModal from './components/ApiAgentRunDetailModal.vue'
import { gateMeta, modeMeta, nextActionLabel, stageLabel, statusMeta } from './components/apiAgentShared'

// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'api-agent-tasks' })

const router = useRouter()

// ── 派发历史 ─────────────────────────────────────────────
const runs = ref<AgentRunListItem[]>([])
const runsLoading = ref(false)
const total = ref(0)
const pageNum = ref(1)
const pageSize = ref(20)
const keyword = ref('')

async function loadRuns() {
  runsLoading.value = true
  try {
    const data = await getAction<{ list?: AgentRunListItem[], total?: number }>(ApiSecScan.apiAgentRuns, {
      page_num: pageNum.value,
      page_size: pageSize.value,
      keyword: keyword.value || undefined,
    })
    if (!data)
      return
    runs.value = Array.isArray(data.list) ? data.list : []
    total.value = data.total || 0
  }
  finally {
    runsLoading.value = false
  }
}

// ── 详情 ───────────────────────────────────────────────
const detailVisible = ref(false)
const detailRunId = ref('')

function openDetail(runId: string) {
  detailRunId.value = runId
  detailVisible.value = true
}

// ── 新建派发 / 每日任务 ──────────────────────────────────
const dispatchModal = ref<InstanceType<typeof ApiAgentDispatchModal>>()
const dailyDrawer = ref<InstanceType<typeof ApiAgentDailyDrawer>>()

function openDispatch() {
  dispatchModal.value?.open()
}
function openDaily() {
  dailyDrawer.value?.open()
}
async function onStarted(runId: string) {
  await loadRuns()
  if (runId)
    openDetail(runId)
}

async function retry(record: AgentRunListItem) {
  const res = await postAction<{ message?: string }>(resolveStaticScanApi(ApiSecScan.apiAgentRetry, { run_id: record.run_id }))
  if (res === null)
    return
  Message.success('已重新派发')
  await loadRuns()
}

async function resumeRun(record: AgentRunListItem) {
  const res = await postAction<{ message?: string, stage?: string }>(resolveStaticScanApi(ApiSecScan.apiAgentResume, { run_id: record.run_id }))
  if (res === null)
    return
  Message.success(res.message || `已恢复主会话（${res.stage || '当前阶段'}）`)
  await loadRuns()
}

async function reviewRun(record: AgentRunListItem) {
  const res = await postAction<{ message?: string }>(resolveStaticScanApi(ApiSecScan.apiAgentReview, { run_id: record.run_id }))
  if (res === null)
    return
  Message.success(res.message || '独立评审已启动')
  await loadRuns()
}

async function repairRun(record: AgentRunListItem) {
  const res = await postAction<{ message?: string, round?: number }>(resolveStaticScanApi(ApiSecScan.apiAgentRepair, { run_id: record.run_id }))
  if (res === null)
    return
  Message.success(res.message || `修复轮已启动（第 ${res.round || '?'} 轮）`)
  await loadRuns()
}

async function resultReviewRun(record: AgentRunListItem) {
  const res = await postAction<{ message?: string, results?: number }>(resolveStaticScanApi(ApiSecScan.apiAgentResultReview, { run_id: record.run_id }))
  if (res === null)
    return
  Message.success(res.message || `结果复核已启动（${res.results || 0} 条结果）`)
  await loadRuns()
}

async function auditRun(record: AgentRunListItem) {
  const res = await postAction<{ message?: string, round?: number }>(resolveStaticScanApi(ApiSecScan.apiAgentAudit, { run_id: record.run_id }))
  if (res === null)
    return
  Message.success(res.message || `最终审计已启动（第 ${res.round || '?'} 轮）`)
  await loadRuns()
}

async function regression(record: AgentRunListItem) {
  const res = await postAction<{ message?: string }>(ApiSecScan.apiAgentRegression, {
    sec_env_id: record.sec_env_id,
    dimension: record.dimension,
    code: record.code,
  })
  if (res === null)
    return
  Message.success(res.message || '回归已启动')
}

let timer: ReturnType<typeof setInterval> | null = null
onMounted(async () => {
  await loadRuns()
  timer = setInterval(() => {
    if (runs.value.some(r => r.status === 'queued' || r.status === 'running'))
      void loadRuns()
  }, 5000)
})
onUnmounted(() => {
  if (timer)
    clearInterval(timer)
})
</script>

<template>
  <div class="agent-tasks">
    <ListPage>
      <template #toolbar>
        <a-button type="primary" @click="openDispatch">
          新建派发
        </a-button>
        <a-button @click="openDaily">
          每日任务
        </a-button>
        <a-button @click="router.push('/sechub/api-test/api-agent-feedback')">
          Agent反馈
        </a-button>
        <div class="toolbar-spacer" />
        <a-input v-model="keyword" placeholder="范围/状态" allow-clear style="width: 200px" @press-enter="loadRuns" @clear="loadRuns" />
        <a-button @click="loadRuns">
          刷新
        </a-button>
      </template>

      <template #default="{ tableHeight }">
        <a-table
          :data="runs"
          :loading="runsLoading"
          row-key="dispatch_id"
          :pagination="{ current: pageNum, pageSize, total, showTotal: true, showPageSize: true }"
          :scroll="{ minWidth: 2400, y: tableHeight }"
          @page-change="(p: number) => { pageNum = p; loadRuns() }"
          @page-size-change="(s: number) => { pageSize = s; pageNum = 1; loadRuns() }"
        >
          <template #columns>
            <a-table-column title="创建时间" :width="160">
              <template #cell="{ record }">
                {{ formatTime(record.created_at) }}
              </template>
            </a-table-column>
            <a-table-column title="任务编码" :width="190" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.task_code || '--' }}
              </template>
            </a-table-column>
            <a-table-column title="任务名称" :width="240" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.task_name || '--' }}
              </template>
            </a-table-column>
            <a-table-column title="范围" :width="200" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.dimension }} / {{ record.code || 'all' }}
              </template>
            </a-table-column>
            <a-table-column title="状态" :width="100">
              <template #cell="{ record }">
                <a-tag :color="statusMeta(record.status).color">
                  {{ statusMeta(record.status).label }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="流水线" :width="120">
              <template #cell="{ record }">
                <a-tag :color="modeMeta(record.pipeline?.mode).color">
                  {{ modeMeta(record.pipeline?.mode).label }}
                </a-tag>
                <div class="stage-hint">
                  {{ stageLabel(record.pipeline?.stage) }}
                </div>
              </template>
            </a-table-column>
            <a-table-column :width="180">
              <template #title>
                <a-tooltip content="阶段加权进度：需求10/用例20/评审10/脚本10/试跑20/复核10/报告10/审计10；当前阶段进行中计一半">
                  <span>进度</span>
                </a-tooltip>
              </template>
              <template #cell="{ record }">
                <a-progress :percent="(record.progress || 0) / 100" size="small" />
              </template>
            </a-table-column>
            <a-table-column title="候选 / 用例 / approved" :width="180">
              <template #cell="{ record }">
                {{ record.candidate_total }} / {{ record.case_cnt }} / {{ record.approved_cnt }}
              </template>
            </a-table-column>
            <a-table-column title="试跑 PASS / FAIL" :width="140">
              <template #cell="{ record }">
                {{ record.trial_pass }} / {{ record.trial_fail }}
              </template>
            </a-table-column>
            <a-table-column title="门禁" :width="170">
              <template #cell="{ record }">
                <a-space :size="4" wrap>
                  <a-tag :color="gateMeta(record.pipeline?.requirements_gate_status).color" size="small">
                    需
                  </a-tag>
                  <a-tag :color="gateMeta(record.pipeline?.cases_gate_status).color" size="small">
                    例{{ record.pipeline?.cases_gate_round ? `·R${record.pipeline.cases_gate_round}` : '' }}
                  </a-tag>
                  <a-tag :color="gateMeta(record.pipeline?.pre_trial_gate_status).color" size="small">
                    跑
                  </a-tag>
                  <a-tag :color="gateMeta(record.pipeline?.results_gate_status).color" size="small">
                    果{{ record.pipeline?.trial_round ? `·R${record.pipeline.trial_round}` : '' }}
                  </a-tag>
                </a-space>
                <div class="stage-hint">
                  {{ nextActionLabel(record.pipeline?.next_action) }}
                </div>
              </template>
            </a-table-column>
            <a-table-column title="Findings / 覆盖缺口" :width="150">
              <template #cell="{ record }">
                <a-tag :color="(record.finding_cnt || 0) > 0 ? 'orange' : 'gray'" size="small">
                  F {{ record.finding_cnt || 0 }}
                </a-tag>
                <a-tag :color="(record.coverage_gap_cnt || 0) > 0 ? 'red' : 'gray'" size="small">
                  C {{ record.coverage_gap_cnt || 0 }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="审计 / 结果复核" :width="140">
              <template #cell="{ record }">
                <a-tag :color="gateMeta(record.pipeline?.final_audit_status).color" size="small">
                  审{{ record.pipeline?.final_audit_round ? `·R${record.pipeline.final_audit_round}` : '' }}
                </a-tag>
                <br>
                <a-tag :color="gateMeta(record.result_review_status).color" size="small">
                  {{ record.result_review_status }}
                </a-tag>
              </template>
            </a-table-column>
            <a-table-column title="失败原因" :width="220" ellipsis tooltip>
              <template #cell="{ record }">
                {{ record.failed_reason || '--' }}
              </template>
            </a-table-column>
            <a-table-column title="操作" :width="300" fixed="right">
              <template #cell="{ record }">
                <a-space>
                  <a-link @click="openDetail(record.run_id)">
                    详情
                  </a-link>
                  <a-link
                    v-if="(record.status === 'failed' || record.status === 'timeout') && record.pipeline?.mode !== 'strict'"
                    @click="resumeRun(record)"
                  >
                    继续
                  </a-link>
                  <a-link v-if="(record.status === 'failed' || record.status === 'timeout') && record.pipeline?.mode === 'strict'" @click="retry(record)">
                    重试
                  </a-link>
                  <a-link
                    v-if="record.pipeline?.mode === 'strict' && record.case_cnt > 0 && record.reviewer_status !== 'running'"
                    @click="reviewRun(record)"
                  >
                    独立评审
                  </a-link>
                  <a-link
                    v-if="record.pipeline?.mode === 'strict' && record.reviewer_status === 'completed' && record.repair_status !== 'running' && (record.repair_round || 0) < 2"
                    @click="repairRun(record)"
                  >
                    修复
                  </a-link>
                  <a-link
                    v-if="record.pipeline?.mode !== 'strict' && record.status !== 'completed' && record.pipeline?.final_audit_status !== 'running' && record.pipeline?.final_audit_status !== 'passed'"
                    @click="auditRun(record)"
                  >
                    最终审计
                  </a-link>
                  <a-link v-if="record.trial_total > 0 && record.result_review_status !== 'running'" @click="resultReviewRun(record)">
                    结果复核
                  </a-link>
                  <a-link @click="regression(record)">
                    回归
                  </a-link>
                </a-space>
              </template>
            </a-table-column>
          </template>
          <template #empty>
            <a-empty description="还没有 Agent 任务：点「新建派发」选范围后开始" />
          </template>
        </a-table>
      </template>
    </ListPage>

    <ApiAgentDispatchModal ref="dispatchModal" @started="onStarted" />
    <ApiAgentDailyDrawer ref="dailyDrawer" />
    <ApiAgentRunDetailModal v-model:visible="detailVisible" :run-id="detailRunId" />
  </div>
</template>

<style scoped>
.agent-tasks {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}
.agent-tasks > :deep(.list-page) {
  flex: 1 1 auto;
  min-height: 0;
}
.toolbar-spacer { flex: 1; }
.stage-hint { margin-top: 2px; color: var(--color-text-3); font-size: 12px; }
</style>
