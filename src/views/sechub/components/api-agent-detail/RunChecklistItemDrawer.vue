<script setup lang="ts">
import type { AgentChecklistDefectView, AgentChecklistItem, AgentPatternItem } from '@/types/api-agent'
import { checklistStatusMeta, patternStatusMeta } from '@/views/sechub/composables/agentRunResultRules'

defineProps<{
  apiPath: string
  item: AgentChecklistItem | null
  patterns?: AgentPatternItem[]
}>()

const emit = defineEmits<{
  openDefect: [defect: AgentChecklistDefectView]
}>()
const visible = defineModel<boolean>('visible', { default: false })

function riskStatusColor(status?: string | null): string {
  if (status === 'applicable')
    return 'red'
  if (status === 'needs_review')
    return 'orange'
  if (status === 'not_applicable')
    return 'green'
  return 'gray'
}

function verdictColor(verdict?: string | null): string {
  if (verdict === 'PASS')
    return 'green'
  if (verdict === 'FAIL')
    return 'red'
  if (verdict === 'REVIEW')
    return 'orange'
  if (verdict === 'BLOCKED')
    return 'gray'
  return 'gray'
}

function reviewColor(verdict?: string | null): string {
  if (verdict === 'true_positive')
    return 'red'
  if (verdict === 'confirmed_safe')
    return 'green'
  if (verdict === 'false_positive' || verdict === 'test_defect')
    return 'orange'
  return 'blue'
}
</script>

<template>
  <a-drawer
    v-model:visible="visible"
    :width="560"
    :footer="false"
    title="检查项详情"
    unmount-on-close
  >
    <template v-if="item">
      <div class="detail-head">
        <div class="detail-api" :title="apiPath">
          {{ apiPath }}
        </div>
        <div class="detail-title">
          <span class="detail-label">{{ item.group }} · {{ item.label }}</span>
          <a-tag :color="checklistStatusMeta(item.status).color" size="small">
            {{ checklistStatusMeta(item.status).label }}
          </a-tag>
          <a-tag :color="item.covered ? 'green' : 'gray'" size="small">
            {{ item.covered ? `已覆盖${item.case_count ? ` ${item.case_count}` : ''}` : '未覆盖' }}
          </a-tag>
        </div>
      </div>

      <div class="detail-section">
        <div class="section-title">
          判定依据
        </div>
        <div v-if="item.reasons?.length" class="reason-list">
          <div v-for="(reason, index) in item.reasons" :key="index" class="reason-line">
            {{ reason }}
          </div>
        </div>
        <div v-else class="muted">
          暂无派生依据
        </div>
      </div>

      <div v-if="patterns?.length" class="detail-section">
        <div class="section-title">
          基准测试套路（{{ patterns.length }}）
        </div>
        <div v-for="p in patterns" :key="p.code" class="pattern-item">
          <div class="pattern-head">
            <span class="pattern-code">{{ p.code }}</span>
            <span class="pattern-name">{{ p.name }}</span>
            <a-tag :color="patternStatusMeta(p.status).color" size="small">
              {{ patternStatusMeta(p.status).label }}
            </a-tag>
          </div>
          <div class="pattern-goal">
            {{ p.goal }}
          </div>
          <div class="pattern-line">
            <span class="pattern-label">方法</span>{{ p.method }}
          </div>
          <div class="pattern-line">
            <span class="pattern-label">样本</span><code>{{ p.payload }}</code>
          </div>
          <div class="pattern-line">
            <span class="pattern-label">判据</span>{{ p.expectation }}
          </div>
          <div v-if="p.cases?.length" class="pattern-line">
            <span class="pattern-label">用例</span>{{ p.cases.map(c => c.case_code || c.title || '用例').join('、') }}
          </div>
          <div v-if="p.reasons?.length" class="pattern-reasons">
            {{ p.reasons.join('；') }}
          </div>
        </div>
      </div>

      <div v-if="item.evidence?.risks?.length" class="detail-section">
        <div class="section-title">
          风险自检（risk_profile）
        </div>
        <div v-for="risk in item.evidence.risks" :key="risk.risk" class="risk-row">
          <a-tag size="small">
            {{ risk.risk }}
          </a-tag>
          <a-tag :color="riskStatusColor(risk.status)" size="small">
            {{ risk.status || '--' }}
          </a-tag>
          <span class="risk-evidence">{{ risk.evidence || '--' }}</span>
        </div>
        <div v-if="item.evidence.missing_risks?.length" class="muted missing-risks">
          缺失风险面：{{ item.evidence.missing_risks.join(' / ') }}
        </div>
      </div>

      <div v-if="item.evidence?.cases?.length" class="detail-section">
        <div class="section-title">
          关联用例（{{ item.evidence.cases.length }}）
        </div>
        <div v-for="c in item.evidence.cases" :key="c.case_code || c.test_type || 'case'" class="case-row">
          <span class="case-code">{{ c.case_code || '用例' }}</span>
          <a-tag size="small">
            {{ c.test_type || '--' }}
          </a-tag>
          <a-tag :color="verdictColor(c.verdict)" size="small">
            {{ c.verdict || '未执行' }}
          </a-tag>
          <a-tag v-if="c.review_verdict" :color="reviewColor(c.review_verdict)" size="small">
            {{ c.review_verdict }}
          </a-tag>
        </div>
      </div>

      <div v-if="item.evidence?.audit" class="detail-section">
        <div class="section-title">
          静态补审
        </div>
        <div class="audit-row">
          <a-tag size="small">
            {{ item.evidence.audit.verdict || item.evidence.audit.locate_status || '未判定' }}
          </a-tag>
          <span class="muted">{{ item.evidence.audit.summary || '--' }}</span>
        </div>
      </div>

      <div v-if="item.evidence?.defects?.length" class="detail-section">
        <div class="section-title">
          关联缺陷
        </div>
        <a-space wrap>
          <a-button
            v-for="d in item.evidence.defects"
            :key="d.id"
            size="mini"
            type="outline"
            status="danger"
            @click="emit('openDefect', d)"
          >
            打开缺陷报告 {{ d.defect_code || d.id.slice(-8) }}
          </a-button>
        </a-space>
      </div>
    </template>
    <a-empty v-else description="未选择检查项" />
  </a-drawer>
</template>

<style scoped>
.detail-head {
  padding-bottom: 10px;
  margin-bottom: 12px;
  border-bottom: 1px solid var(--color-border-2);
}
.detail-api {
  overflow: hidden;
  color: var(--color-text-2);
  font-family: var(--font-mono, monospace);
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.detail-title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}
.detail-label {
  color: var(--color-text-1);
  font-size: 14px;
  font-weight: 600;
}
.detail-section {
  margin-bottom: 14px;
}
.section-title {
  margin-bottom: 6px;
  color: var(--color-text-2);
  font-size: 12px;
  font-weight: 600;
}
.reason-line {
  margin-bottom: 4px;
  color: var(--color-text-1);
  font-size: 13px;
  line-height: 1.6;
}
.pattern-item {
  padding: 8px 10px;
  margin-bottom: 8px;
  background: var(--color-fill-1);
  border: 1px solid var(--color-border-2);
  border-radius: 4px;
}
.pattern-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.pattern-code {
  color: var(--color-text-2);
  font-family: var(--font-mono, monospace);
  font-size: 12px;
  font-weight: 600;
}
.pattern-name {
  flex: 1;
  min-width: 0;
  color: var(--color-text-1);
  font-size: 13px;
  font-weight: 500;
}
.pattern-goal {
  margin-top: 4px;
  color: var(--color-text-2);
  font-size: 12px;
  line-height: 1.5;
}
.pattern-line {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 4px;
  color: var(--color-text-2);
  font-size: 12px;
  line-height: 1.6;
  word-break: break-word;
}
.pattern-line code {
  font-family: var(--font-mono, monospace);
  color: var(--color-text-1);
}
.pattern-label {
  flex: 0 0 32px;
  color: var(--color-text-3);
}
.pattern-reasons {
  margin-top: 4px;
  color: var(--color-text-3);
  font-size: 12px;
  line-height: 1.5;
}
.risk-row {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-bottom: 6px;
  font-size: 12px;
}
.risk-evidence {
  flex: 1;
  color: var(--color-text-2);
  line-height: 1.6;
  word-break: break-word;
}
.missing-risks {
  margin-top: 4px;
}
.case-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 6px;
  font-size: 12px;
}
.case-code {
  font-family: var(--font-mono, monospace);
  color: var(--color-text-1);
}
.audit-row {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 12px;
}
.muted {
  color: var(--color-text-3);
  font-size: 12px;
  line-height: 1.6;
}
</style>
