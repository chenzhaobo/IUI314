<script setup lang="ts">
import type { AgentChecklist, AgentChecklistItem } from '@/types/api-agent'
import { Message } from '@arco-design/web-vue'
import { onMounted, ref, watch } from 'vue'
import { ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
import { getAction, postAction } from '@/hooks'

const props = defineProps<{ runId: string }>()

const loading = ref(false)
const data = ref<AgentChecklist | null>(null)

const STATUS_META: Record<string, { label: string, color: string }> = {
  pass: { label: '通过', color: 'green' },
  na: { label: '不涉及（通过）', color: 'gray' },
  review: { label: '待确认', color: 'orange' },
  fail: { label: '未通过', color: 'red' },
}
function statusMeta(status?: string) {
  return STATUS_META[status || ''] || { label: status || '--', color: 'gray' }
}

async function load() {
  if (!props.runId)
    return
  loading.value = true
  try {
    data.value = await getAction<AgentChecklist>(resolveStaticScanApi(ApiSecScan.apiAgentChecklist, { run_id: props.runId }))
  }
  finally {
    loading.value = false
  }
}

onMounted(() => void load())
watch(() => props.runId, () => void load())

const BACKFILL_DEFAULT = `本任务运行时还没有完整的白盒检查项清单。请按当前 15 项风险面补齐该 API 的 risk_profile 缺失项（hardcoded_secret / crypto / file_upload / file_download / xxe 等）：
1. 已存在的风险面保持原结论，不要改动；
2. 缺失项结合源码（source/*）与静态补审结论判定 applicable / not_applicable / needs_review，并给出 evidence（文件+行号或反证）；
3. 判定为适用的新风险，按需补充用例或触发静态补审 / 试跑；
4. 把白盒检查项逐条结论补进报告；结束前调用 complete（幂等）。`
const backfillVisible = ref(false)
const backfillInstruction = ref(BACKFILL_DEFAULT)
const backfillSubmitting = ref(false)

function openBackfill() {
  backfillInstruction.value = BACKFILL_DEFAULT
  backfillVisible.value = true
}

async function submitBackfill() {
  backfillSubmitting.value = true
  const res = await postAction<{ spawned?: boolean, reason?: string }>(
    resolveStaticScanApi(ApiSecScan.apiAgentChecklistBackfill, { run_id: props.runId }),
    { instruction: backfillInstruction.value.trim() || undefined },
  )
  backfillSubmitting.value = false
  if (res === null)
    return
  backfillVisible.value = false
  if (res.spawned)
    Message.success('已启动主会话回补检查项，进度看「工作日志」；完成后刷新本页')
  else
    Message.warning(`未启动主会话：${res.reason || '未知原因'}`)
}

function evidenceText(item: AgentChecklistItem) {
  const parts: string[] = []
  for (const c of item.evidence?.cases || []) {
    const v = [c.verdict, c.review_verdict].filter(Boolean).join('/')
    parts.push(`${c.case_code || '用例'}(${v || '未执行'})`)
  }
  for (const r of item.evidence?.risks || []) {
    if (r.status === 'not_applicable' && r.evidence)
      parts.push(`风险面 ${r.risk} 不适用：${r.evidence}`)
  }
  if (item.evidence?.audit)
    parts.push(`补审 ${item.evidence.audit.verdict || item.evidence.audit.locate_status || '未判定'}`)
  return parts.join('；')
}
</script>

<template>
  <div class="checklist-pane">
    <a-alert type="info" class="hint-alert">
      检查项结论由「风险自检 risk_profile + 最新一轮试跑结果与复核 + 静态补审」确定性派生：<b>不涉及 = 通过（已给反证）</b>，<b>待确认不算通过</b>。
    </a-alert>
    <a-spin :loading="loading" style="display: block">
      <template v-if="data">
        <div class="summary-bar">
          <a-tag color="green">
            通过 {{ data.summary.pass }}
          </a-tag>
          <a-tag color="gray">
            不涉及（通过） {{ data.summary.na }}
          </a-tag>
          <a-tag color="orange">
            待确认 {{ data.summary.review }}
          </a-tag>
          <a-tag color="red">
            未通过 {{ data.summary.fail }}
          </a-tag>
          <span class="muted">共 {{ data.summary.total }} 项</span>
          <div class="spacer" />
          <a-button size="small" type="primary" @click="openBackfill">
            回补检查项
          </a-button>
        </div>
        <a-alert v-if="data.summary.legacy_uncovered > 0" type="warning" class="hint-alert">
          有 {{ data.summary.legacy_uncovered }} 项为「历史任务未覆盖」（当时 risk_profile 还没有白盒检查项）。点「回补检查项」让主会话按新清单补齐后再刷新。
        </a-alert>
        <template v-for="api in data.apis" :key="api.api_path">
          <a-divider orientation="left">
            {{ api.api_path }}（通过 {{ api.summary.pass }} / 不涉及 {{ api.summary.na }} / 待确认 {{ api.summary.review }} / 未通过 {{ api.summary.fail }}）
          </a-divider>
          <a-table :data="api.items" :pagination="false" row-key="key" size="small">
            <template #columns>
              <a-table-column title="分组" :width="110">
                <template #cell="{ record }">
                  <a-tag size="small">
                    {{ record.group }}
                  </a-tag>
                </template>
              </a-table-column>
              <a-table-column title="检查项" :width="260" ellipsis tooltip>
                <template #cell="{ record }">
                  {{ record.label }}
                </template>
              </a-table-column>
              <a-table-column title="结论" :width="130">
                <template #cell="{ record }">
                  <a-tag :color="statusMeta(record.status).color">
                    {{ statusMeta(record.status).label }}
                  </a-tag>
                </template>
              </a-table-column>
              <a-table-column title="依据" :min-width="360">
                <template #cell="{ record }">
                  <div v-for="(r, i) in record.reasons" :key="i" class="reason-line">
                    {{ r }}
                  </div>
                  <div v-if="evidenceText(record)" class="muted">
                    {{ evidenceText(record) }}
                  </div>
                </template>
              </a-table-column>
            </template>
          </a-table>
        </template>
        <a-empty v-if="!data.apis.length" description="本派发没有候选 API" />
      </template>
    </a-spin>

    <a-modal v-model:visible="backfillVisible" :width="720" title="回补检查项" unmount-on-close>
      <a-space direction="vertical" :size="10" style="width: 100%">
        <a-alert type="info">
          旧任务运行时的 risk_profile 只有 10 项风险面；回补会让主会话按当前 15 项补齐缺失项（只补缺的，不改已有结论），并按需补审/补用例、更新报告。
        </a-alert>
        <a-textarea v-model="backfillInstruction" :auto-size="{ minRows: 8, maxRows: 14 }" />
      </a-space>
      <template #footer>
        <a-button @click="backfillVisible = false">
          取消
        </a-button>
        <a-button type="primary" :loading="backfillSubmitting" @click="submitBackfill">
          启动回补
        </a-button>
      </template>
    </a-modal>
  </div>
</template>

<style scoped>
.hint-alert { margin-bottom: 10px; }
.summary-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.spacer { flex: 1; }
.muted { color: var(--color-text-3); font-size: 12px; }
.reason-line { line-height: 1.5; }
</style>
