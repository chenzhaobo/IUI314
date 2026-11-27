<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
import { formatTime } from '@/hooks'
import { getAction } from '@/hooks/util/useRequest'
import { resultVerdictMeta } from './apiAgentShared'

interface ResultEvidence {
  result_id: string
  run_id: string
  case_code?: string | null
  case_title?: string | null
  api_path?: string | null
  http_method?: string | null
  test_type?: string | null
  test_role?: string | null
  exec_mode?: string | null
  assertion?: string | null
  verdict?: string | null
  detail?: string | null
  actual_hint?: string | null
  http_status?: number | null
  elapsed_ms?: number | null
  response_body_preview?: string | null
  error_message?: string | null
  evidence?: unknown
  tested_at?: string | null
  review_verdict?: string | null
  review_comment?: string | null
  review_evidence?: unknown
  review_round?: number | null
}

const props = defineProps<{
  visible: boolean
  runId?: string | null
  resultId?: string | null
}>()
const emit = defineEmits<{ 'update:visible': [boolean] }>()

const loading = ref(false)
const error = ref('')
const data = ref<ResultEvidence | null>(null)

const evidenceText = computed(() => pretty(data.value?.evidence))
const reviewText = computed(() => pretty(data.value?.review_evidence))
const hasEvidence = computed(() => !!evidenceText.value && evidenceText.value !== 'null' && evidenceText.value !== '{}')

function pretty(v: unknown): string {
  if (v == null)
    return ''
  try {
    return JSON.stringify(v, null, 2)
  }
  catch {
    return String(v)
  }
}

async function load() {
  const runId = props.runId?.trim()
  const resultId = props.resultId?.trim()
  if (!runId || !resultId)
    return
  loading.value = true
  error.value = ''
  data.value = null
  try {
    data.value = await getAction<ResultEvidence>(resolveStaticScanApi(ApiSecScan.runResultDetail, { id: runId, result_id: resultId }))
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : '读取执行证据失败'
  }
  finally {
    loading.value = false
  }
}

watch(() => props.visible, (v) => {
  if (v)
    void load()
})

function close() {
  emit('update:visible', false)
}
</script>

<template>
  <a-drawer :visible="visible" :width="860" title="执行结果证据" unmount-on-close @cancel="close">
    <template #footer>
      <a-button @click="close">
        关闭
      </a-button>
    </template>
    <a-spin :loading="loading" style="display: block">
      <a-alert v-if="error" type="error">
        {{ error }}
      </a-alert>
      <template v-else-if="data">
        <a-descriptions :column="3" bordered size="small">
          <a-descriptions-item label="用例" :span="2">
            {{ data.case_code || data.result_id }}<span v-if="data.case_title"> · {{ data.case_title }}</span>
          </a-descriptions-item>
          <a-descriptions-item label="判定">
            <a-tag :color="resultVerdictMeta(data.verdict ?? undefined).color">
              {{ resultVerdictMeta(data.verdict ?? undefined).label }}
            </a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="接口" :span="2">
            {{ data.http_method || '' }} {{ data.api_path || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="类型">
            {{ data.test_type || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="角色">
            {{ data.test_role || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="执行方式">
            {{ data.exec_mode || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="HTTP">
            {{ data.http_status ?? '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="耗时(ms)">
            {{ data.elapsed_ms ?? '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="执行时间">
            {{ formatTime(data.tested_at) }}
          </a-descriptions-item>
          <a-descriptions-item label="断言" :span="3">
            {{ data.assertion || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="实际/提示" :span="3">
            {{ data.actual_hint || data.detail || '--' }}
          </a-descriptions-item>
        </a-descriptions>

        <a-alert v-if="data.error_message" type="error" class="block">
          {{ data.error_message }}
        </a-alert>

        <a-divider orientation="left">
          响应内容
        </a-divider>
        <pre class="code">{{ data.response_body_preview || '（无响应预览）' }}</pre>

        <a-divider orientation="left">
          执行证据
        </a-divider>
        <a-alert type="info" class="block">
          脚本用例的证据来自脚本 stdout/stderr 与脚本自报 evidence；编排用例为结构化请求/响应。下方为原始证据 JSON。
        </a-alert>
        <pre v-if="hasEvidence" class="code">{{ evidenceText }}</pre>
        <a-empty v-else description="该结果无额外证据 JSON（可查看上方响应内容）" />

        <template v-if="data.review_verdict">
          <a-divider orientation="left">
            复核
          </a-divider>
          <a-descriptions :column="2" bordered size="small">
            <a-descriptions-item label="复核结论">
              <a-tag :color="resultVerdictMeta(data.review_verdict ?? undefined).color">
                {{ resultVerdictMeta(data.review_verdict ?? undefined).label }}
              </a-tag>
            </a-descriptions-item>
            <a-descriptions-item label="复核轮次">
              R{{ data.review_round ?? 0 }}
            </a-descriptions-item>
            <a-descriptions-item label="复核意见" :span="2">
              {{ data.review_comment || '--' }}
            </a-descriptions-item>
          </a-descriptions>
          <pre v-if="reviewText && reviewText !== '{}'" class="code">{{ reviewText }}</pre>
        </template>
      </template>
      <a-empty v-else-if="!loading" description="没有执行证据" />
    </a-spin>
  </a-drawer>
</template>

<style scoped>
.block { margin-top: 8px; }
.code {
  max-height: 320px;
  overflow: auto;
  margin: 0 0 8px;
  padding: 12px;
  background: var(--color-fill-2);
  border-radius: 4px;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
