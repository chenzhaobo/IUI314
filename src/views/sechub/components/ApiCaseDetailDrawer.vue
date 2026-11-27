<script setup lang="ts">
import type { CaseDetailRow } from '@/types/api-agent'
import { computed, ref, watch } from 'vue'
import { ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
import { getAction } from '@/hooks/util/useRequest'

const props = defineProps<{
  visible: boolean
  row: CaseDetailRow | null
}>()
const emit = defineEmits<{ 'update:visible': [boolean] }>()

interface ReviewIssue {
  severity?: string
  issue?: string
  suggestion?: string
  evidence?: string
}

const showScript = ref(false)
const scriptLoading = ref(false)
const scriptContent = ref('')
const scriptError = ref('')

const issues = computed<ReviewIssue[]>(() => {
  const raw = props.row?.review_issues_json
  if (!raw)
    return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed))
      return []
    return parsed
      .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
      .map(o => ({
        severity: typeof o.severity === 'string' ? o.severity : undefined,
        issue: typeof o.issue === 'string' ? o.issue : undefined,
        suggestion: typeof o.suggestion === 'string' ? o.suggestion : undefined,
        evidence: typeof o.evidence === 'string' ? o.evidence : undefined,
      }))
  }
  catch {
    return []
  }
})

const caseIdText = computed(() => props.row?.case_code || props.row?.id || '--')
const reviewMeta = computed(() => {
  switch (props.row?.review_status) {
    case 'approved': return { label: '已通过', color: 'green' }
    case 'rejected': return { label: '已驳回', color: 'red' }
    default: return { label: '待评审', color: 'gray' }
  }
})

function resetScript() {
  showScript.value = false
  scriptLoading.value = false
  scriptContent.value = ''
  scriptError.value = ''
}

watch(() => props.visible, (v) => {
  if (!v)
    resetScript()
})
watch(() => props.row?.id, () => resetScript())

async function openScript() {
  const path = props.row?.script_path
  if (!path)
    return
  const name = path.split('/').pop() || ''
  showScript.value = true
  scriptLoading.value = true
  scriptContent.value = ''
  scriptError.value = ''
  try {
    const data = await getAction<{ content?: string }>(resolveStaticScanApi(ApiSecScan.scriptContent, { name }))
    scriptContent.value = data?.content || ''
  }
  catch (e) {
    scriptError.value = e instanceof Error ? e.message : '读取脚本失败'
  }
  finally {
    scriptLoading.value = false
  }
}

function close() {
  emit('update:visible', false)
}
</script>

<template>
  <a-drawer :visible="visible" :width="760" title="用例详情" unmount-on-close @cancel="close">
    <template #footer>
      <a-button @click="close">
        关闭
      </a-button>
    </template>
    <template v-if="row">
      <a-descriptions :column="2" bordered size="small">
        <a-descriptions-item label="用例ID">
          {{ caseIdText }}
        </a-descriptions-item>
        <a-descriptions-item label="标题">
          {{ row.title || row.entity_name || '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="接口" :span="2">
          {{ row.http_method || '' }} {{ row.api_path || '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="应用">
          {{ row.app_name || row.entity_name || '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="类型">
          {{ row.case_type || row.test_type || '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="角色">
          {{ row.test_role || '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="执行方式">
          {{ row.exec_mode || '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="断言">
          {{ row.assertion || '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="期望">
          {{ row.expected_verdict || '--' }}
        </a-descriptions-item>
        <a-descriptions-item label="评审状态">
          <a-tag :color="reviewMeta.color">
            {{ reviewMeta.label }}
          </a-tag>
          <span v-if="row.review_round"> R{{ row.review_round }}</span>
        </a-descriptions-item>
        <a-descriptions-item label="启用">
          {{ row.enabled === 'Y' ? '是' : '否' }}
        </a-descriptions-item>
        <a-descriptions-item label="评审意见" :span="2">
          {{ row.review_comment || '--' }}
        </a-descriptions-item>
      </a-descriptions>

      <a-divider orientation="left">
        测试点（为什么设计这个用例）
      </a-divider>
      <div v-if="row.test_point" class="text-block">
        {{ row.test_point }}
      </div>
      <a-empty v-else description="未填写测试点" />

      <template v-if="row.background_data">
        <a-divider orientation="left">
          背景数据
        </a-divider>
        <div class="text-block">
          {{ row.background_data }}
        </div>
      </template>

      <a-divider orientation="left">
        评审问题（{{ issues.length }}）
      </a-divider>
      <div v-if="issues.length" class="issues">
        <div v-for="(iss, idx) in issues" :key="idx" class="issue-item">
          <a-tag size="small" color="orange">
            {{ iss.severity || 'issue' }}
          </a-tag>
          <span class="issue-text">{{ iss.issue || '--' }}</span>
          <div v-if="iss.suggestion" class="issue-sub">
            建议：{{ iss.suggestion }}
          </div>
          <div v-if="iss.evidence" class="issue-sub">
            证据：{{ iss.evidence }}
          </div>
        </div>
      </div>
      <a-empty v-else description="无评审问题" />

      <template v-if="row.script_path">
        <a-divider orientation="left">
          脚本
        </a-divider>
        <div class="script-bar">
          <span class="script-path">{{ row.script_path }}</span>
          <a-button size="mini" type="outline" :loading="scriptLoading" @click="openScript">
            查看脚本内容
          </a-button>
        </div>
        <div v-if="showScript" class="script-view">
          <a-spin :loading="scriptLoading" style="display: block">
            <a-alert v-if="scriptError" type="error">
              {{ scriptError }}
            </a-alert>
            <pre v-else class="script-code">{{ scriptContent || '（空）' }}</pre>
          </a-spin>
        </div>
      </template>
    </template>
    <a-empty v-else description="无用例数据" />
  </a-drawer>
</template>

<style scoped>
.text-block {
  white-space: pre-wrap;
  line-height: 1.7;
  padding: 10px 12px;
  background: var(--color-fill-1);
  border-radius: 4px;
}
.issues { display: flex; flex-direction: column; gap: 8px; }
.issue-item { padding: 8px 10px; background: var(--color-fill-1); border-radius: 4px; }
.issue-text { margin-left: 6px; }
.issue-sub { color: var(--color-text-3); font-size: 12px; margin-top: 4px; }
.script-bar { display: flex; align-items: center; gap: 10px; }
.script-path { font-family: var(--font-mono, monospace); color: var(--color-text-2); }
.script-view { margin-top: 10px; }
.script-code {
  max-height: 420px;
  overflow: auto;
  margin: 0;
  padding: 12px;
  background: var(--color-fill-2);
  border-radius: 4px;
  font-size: 12px;
  line-height: 1.6;
}
</style>
