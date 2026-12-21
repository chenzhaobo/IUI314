<script setup lang="ts">
import type {
  AgentAudit,
  AgentCandidate,
  AgentDispatch,
  AgentEnvAccount,
  AgentPipelineView,
  AgentRunContext,
} from '@/types/api-agent'
import { computed, ref, watch } from 'vue'
import { ApiSecScan } from '@/api/sechubApis'
import { getAction } from '@/hooks'
import { accountRoleMeta } from '@/views/sechub/composables/agentRunResultRules'
import { auditVerdictMeta, modeMeta, nextActionLabel, stageLabel, stageStatusMeta, statusMeta } from '../apiAgentShared'

const props = defineProps<{
  dispatch?: AgentDispatch
  pipeline?: AgentPipelineView | null
  latestAudit?: AgentAudit | null
  candidates?: AgentCandidate[]
  contexts?: AgentRunContext[]
}>()

const AUDIT_LABELS: Record<string, { label: string, color: string }> = {
  usable: { label: '已完成', color: 'green' },
  pending: { label: '进行中', color: 'orange' },
  not_found: { label: '未定位到代码/无操作插件', color: 'orange' },
  none: { label: '未触发', color: 'gray' },
}
function auditMeta(s?: string) {
  return AUDIT_LABELS[s || 'none'] || AUDIT_LABELS.none
}
function reviewLabel(s?: string | null) {
  return s === 'approved' ? '已通过' : (s === 'rejected' ? '已驳回' : (s === 'needs_fix' ? '待修复' : '草稿'))
}

/** 各 API 子进度：候选（静态补审/第三方应用授权）+ 需求评审状态合并 */
const apiProgress = computed(() => {
  const ctxByPath = new Map((props.contexts || []).map(c => [c.api_path, c]))
  return (props.candidates || []).map(c => ({
    api_path: c.api_path,
    app_number: c.app_number || '--',
    app_label: appLabel(c),
    group_label: groupLabel(c),
    audit: c.custom_audit_status || 'none',
    thirdapp: c.thirdapp_auth === '1' ? '需授权' : '未开启',
    review: reviewLabel(ctxByPath.get(c.api_path)?.review_status),
  }))
})

/** 应用 / 项目组展示：名称（编码），缺名称时只显示编码 */
function appLabel(c: AgentCandidate): string {
  const code = (c.app_number || '').trim()
  const name = (c.app_name || '').trim()
  if (name && code)
    return `${name}（${code}）`
  return name || code || '--'
}

function groupLabel(c: AgentCandidate): string {
  const code = (c.project_group_code || '').trim()
  const name = (c.project_group_name || '').trim()
  if (name && code)
    return `${name}（${code}）`
  return name || code || '--'
}

/** 概览里展示的应用 / 项目组（去重，供手工提单抄录） */
const appSummary = computed(() => [...new Set((props.candidates || []).map(appLabel).filter(v => v !== '--'))])
const groupSummary = computed(() => [...new Set((props.candidates || []).map(groupLabel).filter(v => v !== '--'))])

// ── 测试账号矩阵（ALL / LIM / NONE，脱敏）──────────────────
const accounts = ref<AgentEnvAccount[]>([])
const accountsLoading = ref(false)
const accountsError = ref('')

async function loadAccounts(envId?: string) {
  const id = (envId || '').trim()
  if (!id) {
    accounts.value = []
    return
  }
  accountsLoading.value = true
  accountsError.value = ''
  try {
    const data = await getAction<AgentEnvAccount[]>(ApiSecScan.envAccounts, { env_id: id })
    accounts.value = Array.isArray(data) ? data : []
  }
  catch (error) {
    accountsError.value = error instanceof Error ? error.message : '读取测试账号失败'
    accounts.value = []
  }
  finally {
    accountsLoading.value = false
  }
}

watch(
  () => props.dispatch?.sec_env_id,
  envId => void loadAccounts(envId),
  { immediate: true },
)
</script>

<template>
  <div>
    <a-descriptions :column="3" bordered size="small">
      <a-descriptions-item label="任务编码">
        {{ dispatch?.task_code || '--' }}
      </a-descriptions-item>
      <a-descriptions-item label="任务名称" :span="2">
        {{ dispatch?.task_name || '--' }}
      </a-descriptions-item>
      <a-descriptions-item label="应用">
        {{ appSummary.length ? appSummary.join('、') : '--' }}
      </a-descriptions-item>
      <a-descriptions-item label="项目组">
        {{ groupSummary.length ? groupSummary.join('、') : '--' }}
      </a-descriptions-item>
      <a-descriptions-item label="测试环境">
        {{ dispatch?.sec_env_id || dispatch?.env_id || '--' }}
      </a-descriptions-item>
      <a-descriptions-item label="状态">
        <a-tag :color="statusMeta(dispatch?.status).color">
          {{ statusMeta(dispatch?.status).label }}
        </a-tag>
      </a-descriptions-item>
      <a-descriptions-item label="流水线">
        <a-tag :color="modeMeta(dispatch?.pipeline_mode).color">
          {{ modeMeta(dispatch?.pipeline_mode).label }}
        </a-tag>
        <span class="hint">{{ stageLabel(pipeline?.stage) }} / {{ stageStatusMeta(pipeline?.stage_status).label }}</span>
      </a-descriptions-item>
      <a-descriptions-item label="下一步">
        {{ nextActionLabel(pipeline?.next_action) }}
      </a-descriptions-item>
      <a-descriptions-item label="候选 / 用例 / approved">
        {{ dispatch?.candidate_total }} / {{ dispatch?.case_cnt }} / {{ dispatch?.approved_cnt }}
      </a-descriptions-item>
      <a-descriptions-item label="试跑轮次">
        {{ dispatch?.trial_round || 0 }}
      </a-descriptions-item>
      <a-descriptions-item label="Findings / 覆盖缺口">
        {{ dispatch?.finding_cnt || 0 }} / {{ dispatch?.coverage_gap_cnt || 0 }}
      </a-descriptions-item>
      <a-descriptions-item label="最新审计">
        <a-tag v-if="latestAudit" :color="auditVerdictMeta(latestAudit.verdict).color">
          R{{ latestAudit.round }} · {{ auditVerdictMeta(latestAudit.verdict).label }}
        </a-tag>
        <span v-else>--</span>
      </a-descriptions-item>
      <a-descriptions-item label="失败原因" :span="2">
        {{ dispatch?.failed_reason || '--' }}
      </a-descriptions-item>
    </a-descriptions>

    <a-divider orientation="left">
      测试账号矩阵
    </a-divider>
    <a-spin :loading="accountsLoading" style="display: block">
      <a-table v-if="accounts.length" :data="accounts" :pagination="false" row-key="id" size="small">
        <template #columns>
          <a-table-column title="角色" :width="220">
            <template #cell="{ record }">
              <a-tag :color="accountRoleMeta(record.role).color" size="small">
                {{ accountRoleMeta(record.role).label }}
              </a-tag>
            </template>
          </a-table-column>
          <a-table-column title="账号" :width="220">
            <template #cell="{ record }">
              <div class="account-name" :title="record.username">
                {{ record.username || '--' }}
              </div>
              <div v-if="record.user_id" class="account-sub">
                ID {{ record.user_id }}
              </div>
            </template>
          </a-table-column>
          <a-table-column title="组织" :width="160">
            <template #cell="{ record }">
              {{ record.org_id || '--' }}
            </template>
          </a-table-column>
          <a-table-column title="用途 / 权限配置">
            <template #cell="{ record }">
              {{ record.remark || accountRoleMeta(record.role).purpose }}
            </template>
          </a-table-column>
        </template>
      </a-table>
      <a-empty v-else-if="!accountsLoading" :description="accountsError || '该测试环境尚未配置 ALL / LIM / NONE 账号'" />
    </a-spin>

    <template v-if="apiProgress.length">
      <a-divider orientation="left">
        候选 API 进度（{{ apiProgress.length }}）
      </a-divider>
      <a-table :data="apiProgress" :pagination="false" row-key="api_path" size="small" :scroll="{ y: 300 }">
        <template #columns>
          <a-table-column title="API" data-index="api_path" ellipsis tooltip />
          <a-table-column title="应用" data-index="app_label" :width="180" ellipsis tooltip />
          <a-table-column title="项目组" data-index="group_label" :width="200" ellipsis tooltip />
          <a-table-column title="需求评审" data-index="review" :width="90" />
          <a-table-column title="静态补审" :width="190">
            <template #cell="{ record }">
              <a-tag :color="auditMeta(record.audit).color" size="small">
                {{ auditMeta(record.audit).label }}
              </a-tag>
            </template>
          </a-table-column>
          <a-table-column title="第三方应用授权" data-index="thirdapp" :width="120" />
        </template>
      </a-table>
    </template>
  </div>
</template>

<style scoped>
.hint { margin-left: 8px; color: var(--color-text-3); font-size: 12px; }
.account-name {
  overflow: hidden;
  color: var(--color-text-1);
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.account-sub { color: var(--color-text-3); font-size: 11px; }
</style>
