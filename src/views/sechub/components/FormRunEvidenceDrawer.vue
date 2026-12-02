<script setup lang="ts">
import type { FormRunResultDetail } from '@/types/sechub-test-results'
import { computed, ref, watch } from 'vue'
import { formatTime } from '@/hooks'
import { fetchFormRunResultDetail } from '../services/formTestService'

interface F2Outcome {
  vuln_type?: string
  field?: string
  payload?: string
  verdict?: string
  detail?: string
  http_status?: number | null
  elapsed_ms?: number | null
  evidence?: unknown
}
interface F1Evidence {
  all_can_open?: boolean
  none_can_open?: boolean
  denied_hint?: string | null
  all_evidence?: string
  none_evidence?: string
}
interface DirectSide {
  opened?: boolean
  has_data?: boolean
  hint?: string | null
  evidence?: string
}
interface F4Evidence {
  all?: DirectSide
  none?: DirectSide
}

const props = defineProps<{
  visible: boolean
  resultId: string
}>()
const emit = defineEmits<{ 'update:visible': [boolean] }>()

const ITEM_LABEL: Record<string, string> = {
  f1_perm: 'F1 表单打开权限',
  f2_inject: 'F2 字段注入',
  f4_url: 'F4 URL 直达越权',
}
const loading = ref(false)
const error = ref('')
const data = ref<FormRunResultDetail | null>(null)
const evidence = computed<Record<string, unknown>>(() => {
  const value = data.value?.evidence
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
})
const f2Outcomes = computed<F2Outcome[]>(() => (evidence.value.outcomes as F2Outcome[] | undefined) ?? [])
const f1 = computed<F1Evidence>(() => evidence.value as F1Evidence)
const f4 = computed<F4Evidence>(() => evidence.value as F4Evidence)
const prettyEvidence = computed(() => {
  if (!data.value?.evidence)
    return ''
  try {
    return JSON.stringify(data.value.evidence, null, 2)
  }
  catch {
    return String(data.value.evidence)
  }
})

function suggestionOf(item: string | undefined, verdict: string | undefined): string {
  const v = String(verdict || '').toUpperCase()
  if (v === 'PASS')
    return '无需处理。'
  if (item === 'f1_perm') {
    if (v === 'FAIL')
      return 'NONE 账号也能打开表单：补充菜单/功能权限校验，或在后端接口校验当前用户权限。'
    return 'ALL 账号也打不开：先确认测试账号、应用导航、菜单树和环境配置；若无权限账号只是看不到菜单，可直接用 F4 URL 直达验证真实权限。'
  }
  if (item === 'f2_inject') {
    if (v === 'FAIL')
      return '该字段对注入 payload 产生异常或回显：补充输入校验/参数化查询/输出编码，并限制异常栈回显。'
    return '未找到可测字段或响应不确定：补充表单字段元数据，或人工复核该表单的过滤条件与异常响应。'
  }
  if (item === 'f4_url') {
    if (v === 'FAIL')
      return '无权限账号不经菜单直达并读到数据：在服务端校验表单/实体权限，不能只依赖菜单隐藏。'
    return 'ALL 账号也无法直达：确认表单编码、应用 appId、环境路由；若确认编码正确，再排查页面打开链路。'
  }
  return '请结合证据人工复核。'
}

async function load() {
  loading.value = true
  error.value = ''
  data.value = null
  try {
    if (props.resultId)
      data.value = await fetchFormRunResultDetail(props.resultId)
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : '读取表单测试证据失败'
  }
  finally {
    loading.value = false
  }
}

watch(() => [props.visible, props.resultId], () => {
  if (props.visible)
    void load()
}, { immediate: true })
</script>

<template>
  <a-drawer :visible="visible" title="表单测试结果详情" width="760" @cancel="emit('update:visible', false)">
    <a-spin :loading="loading" style="width: 100%">
      <a-alert v-if="error" type="error">
        {{ error }}
      </a-alert>
      <template v-else-if="data">
        <a-descriptions :column="2" bordered size="small">
          <a-descriptions-item label="表单" :span="2">
            {{ data.form_number }} {{ data.form_name || '' }}
          </a-descriptions-item>
          <a-descriptions-item label="测试项">
            {{ ITEM_LABEL[data.test_item] || data.test_item }}
          </a-descriptions-item>
          <a-descriptions-item label="角色">
            {{ data.test_role || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="判定">
            <a-tag :color="data.verdict === 'FAIL' ? 'red' : data.verdict === 'PASS' ? 'green' : data.verdict === 'BLOCKED' ? 'gray' : 'orange'">
              {{ data.verdict }}
            </a-tag>
          </a-descriptions-item>
          <a-descriptions-item label="执行时间">
            {{ formatTime(data.tested_at) }}
          </a-descriptions-item>
          <a-descriptions-item label="运行" :span="2">
            {{ data.run_name || data.run_id }}
          </a-descriptions-item>
          <a-descriptions-item label="HTTP / 耗时">
            {{ data.http_status ?? '--' }} / {{ data.elapsed_ms != null ? `${data.elapsed_ms} ms` : '--' }}
          </a-descriptions-item>
        </a-descriptions>

        <a-card :bordered="false" class="block">
          <div class="section-title">
            测试了什么
          </div>
          <div v-if="data.test_item === 'f1_perm'" class="text">
            用 ALL 与 NONE 账号分别走「首页 → 我的应用 → 应用菜单 → 打开表单」链路，比较是否能打开目标表单。
          </div>
          <div v-else-if="data.test_item === 'f2_inject'" class="text">
            在表单列表查询条件的字段中注入 XSS / SQL / Java 反射 payload，观察响应异常、回显与耗时，只读探测，不调用保存等写操作。
          </div>
          <div v-else-if="data.test_item === 'f4_url'" class="text">
            不经过菜单，直接用表单编码和运行时 appId 打开表单并加载数据；ALL 与 NONE 各一次，比较是否能读到数据。
          </div>
        </a-card>

        <a-card :bordered="false" class="block">
          <div class="section-title">
            结果与原因
          </div>
          <pre class="text-block">{{ data.detail || '--' }}</pre>
          <div class="suggestion">
            建议：{{ suggestionOf(data.test_item, data.verdict) }}
          </div>
        </a-card>

        <a-card v-if="data.test_item === 'f2_inject'" :bordered="false" class="block">
          <div class="section-title">
            注入探测明细（{{ f2Outcomes.length }}）
          </div>
          <a-table :data="f2Outcomes" :pagination="false" row-key="field" size="small">
            <template #columns>
              <a-table-column title="类型" data-index="vuln_type" :width="100" />
              <a-table-column title="字段" data-index="field" :width="140" ellipsis tooltip />
              <a-table-column title="Payload" data-index="payload" :width="200" ellipsis tooltip />
              <a-table-column title="判定" data-index="verdict" :width="90">
                <template #cell="{ record }">
                  <a-tag :color="record.verdict === 'FAIL' ? 'red' : record.verdict === 'PASS' ? 'green' : 'orange'" size="small">
                    {{ record.verdict }}
                  </a-tag>
                </template>
              </a-table-column>
              <a-table-column title="说明" data-index="detail" ellipsis tooltip />
            </template>
          </a-table>
        </a-card>

        <a-card v-if="data.test_item === 'f1_perm'" :bordered="false" class="block">
          <div class="section-title">
            权限判定
          </div>
          <a-descriptions :column="2" size="small" bordered>
            <a-descriptions-item label="ALL 可打开">
              {{ f1.all_can_open ? '是' : '否' }}
            </a-descriptions-item>
            <a-descriptions-item label="NONE 可打开">
              {{ f1.none_can_open ? '是' : '否' }}
            </a-descriptions-item>
            <a-descriptions-item label="拒绝提示" :span="2">
              {{ f1.denied_hint || '--' }}
            </a-descriptions-item>
          </a-descriptions>
          <a-collapse ghost>
            <a-collapse-item key="all" header="ALL 打开证据">
              <pre class="text-block">{{ f1.all_evidence || '--' }}</pre>
            </a-collapse-item>
            <a-collapse-item key="none" header="NONE 打开证据">
              <pre class="text-block">{{ f1.none_evidence || '--' }}</pre>
            </a-collapse-item>
          </a-collapse>
        </a-card>

        <a-card v-if="data.test_item === 'f4_url'" :bordered="false" class="block">
          <div class="section-title">
            直达判定
          </div>
          <a-descriptions :column="2" size="small" bordered>
            <a-descriptions-item label="ALL 打开">
              {{ f4.all?.opened ? '是' : '否' }}
            </a-descriptions-item>
            <a-descriptions-item label="ALL 读到数据">
              {{ f4.all?.has_data ? '是' : '否' }}
            </a-descriptions-item>
            <a-descriptions-item label="NONE 打开">
              {{ f4.none?.opened ? '是' : '否' }}
            </a-descriptions-item>
            <a-descriptions-item label="NONE 读到数据">
              {{ f4.none?.has_data ? '是' : '否' }}
            </a-descriptions-item>
            <a-descriptions-item label="ALL 提示" :span="2">
              {{ f4.all?.hint || '--' }}
            </a-descriptions-item>
            <a-descriptions-item label="NONE 提示" :span="2">
              {{ f4.none?.hint || '--' }}
            </a-descriptions-item>
          </a-descriptions>
        </a-card>

        <a-collapse ghost class="block">
          <a-collapse-item key="raw" header="原始证据 JSON">
            <pre class="text-block">{{ prettyEvidence || '--' }}</pre>
          </a-collapse-item>
        </a-collapse>
      </template>
    </a-spin>
  </a-drawer>
</template>

<style scoped>
.block { margin-top: 12px; }
.section-title { margin-bottom: 8px; font-weight: 600; color: var(--color-text-1); }
.text { color: var(--color-text-2); line-height: 1.7; }
.suggestion { margin-top: 8px; padding: 8px; color: var(--color-text-2); background: var(--color-fill-1); border-radius: 4px; }
.text-block {
  max-height: 300px;
  margin: 0;
  padding: 8px;
  overflow: auto;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
  background: var(--color-fill-1);
  border-radius: 4px;
}
</style>
