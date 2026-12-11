<script setup lang="ts">
import type { FormResultReviewAction } from '../services/formTestService'
import type { FormRunResultDetail } from '@/types/sechub-test-results'
import { Message } from '@arco-design/web-vue'
import { computed, ref, watch } from 'vue'
import { formatTime, useDicts } from '@/hooks'
import { fetchFormRunResultDetail } from '../services/formTestService'
import FormF3DetailPanel from './FormF3DetailPanel.vue'
import FormResultReviewModal from './FormResultReviewModal.vue'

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
interface F2Row extends F2Outcome {
  _key: string
}
interface F1MenuEvidence {
  menu_id: string
  menu_name: string
  app_name?: string | null
  cloud_name?: string | null
  all_can_open?: boolean
  none_can_open?: boolean
  denied_hint?: string | null
}
interface F1Evidence {
  all_can_open?: boolean
  none_can_open?: boolean
  denied_hint?: string | null
  all_evidence?: string
  none_evidence?: string
  menus?: F1MenuEvidence[]
}
interface DirectSide {
  opened?: boolean
  has_data?: boolean
  hint?: string | null
  env_blocked?: string | null
  direct_blocked?: string | null
  evidence?: string
}
interface F4Evidence {
  form_url?: string
  get_config_url?: string
  load_data_url?: string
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
  f3_meta: 'F3 元数据检查',
  f4_url: 'F4 URL 直达越权',
}
const TEST_DESCRIPTION: Record<string, string> = {
  f1_perm: '用 ALL 与 NONE 账号分别走「首页 → 我的应用 → 应用菜单 → 打开表单」链路，比较是否能打开目标表单。',
  f2_inject: '在表单列表查询条件的字段中注入 XSS / SQL / Java 反射 payload，观察响应异常、回显与耗时，只读探测，不调用保存等写操作。',
  f3_meta: '对表单执行 M01-M05 元数据配置检查，命中项写入配置检查；本结果表示该表单本轮已检查及是否存在待处理项。',
  f4_url: '不经过菜单，直接用表单编码和运行时 appId 打开表单并加载数据；ALL 与 NONE 各一次，比较是否能读到数据。',
}
const loading = ref(false)
const error = ref('')
const data = ref<FormRunResultDetail | null>(null)

// ── 人工处置（处理 / 不处理）──────────────────────
const WONT_FIX_REASON_DICT = 'form_scan_wont_fix_reason'
const reasonDicts = useDicts(WONT_FIX_REASON_DICT)
const reasonLabel = computed(() => {
  const code = data.value?.review_reason_code
  if (!code)
    return ''
  return (reasonDicts.value[WONT_FIX_REASON_DICT] ?? []).find(item => item.value === code)?.label || code
})
const reviewVisible = ref(false)
const reviewAction = ref<FormResultReviewAction>('confirm')

function openReview(action: FormResultReviewAction) {
  if (!props.resultId)
    return
  reviewAction.value = action
  reviewVisible.value = true
}

function handleReviewed() {
  void load()
}
const evidence = computed<Record<string, unknown>>(() => {
  const value = data.value?.evidence
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
})
const f2Outcomes = computed<F2Outcome[]>(() => (evidence.value.outcomes as F2Outcome[] | undefined) ?? [])
const f2Rows = computed<F2Row[]>(() => f2Outcomes.value.map((item, index) => ({
  ...item,
  _key: `${item.vuln_type || 'type'}-${item.field || 'field'}-${index}`,
})))
const f2Stats = computed(() => {
  const order = ['PASS', 'FAIL', 'REVIEW', 'BLOCKED', 'ERROR']
  const colors: Record<string, string> = { PASS: 'green', FAIL: 'red', REVIEW: 'orange', BLOCKED: 'gray', ERROR: 'red' }
  const counts = new Map<string, number>()
  for (const item of f2Rows.value) {
    const verdict = String(item.verdict || 'REVIEW').toUpperCase()
    counts.set(verdict, (counts.get(verdict) || 0) + 1)
  }
  return order.filter(key => counts.has(key)).map(key => ({ label: key, count: counts.get(key) || 0, color: colors[key] }))
})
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
const itemLabel = computed(() => ITEM_LABEL[data.value?.test_item || ''] || data.value?.test_item || '--')
const description = computed(() => TEST_DESCRIPTION[data.value?.test_item || ''] || '按测试项执行探测并记录请求与响应证据。')
const verdictColor = computed(() => {
  const verdict = String(data.value?.verdict || '').toUpperCase()
  if (verdict === 'PASS')
    return 'green'
  if (verdict === 'FAIL' || verdict === 'ERROR')
    return 'red'
  if (verdict === 'BLOCKED')
    return 'gray'
  return 'orange'
})
const verdictTone = computed(() => {
  const verdict = String(data.value?.verdict || '').toUpperCase()
  if (verdict === 'PASS')
    return 'pass'
  if (verdict === 'FAIL' || verdict === 'ERROR')
    return 'fail'
  if (verdict === 'BLOCKED')
    return 'blocked'
  return 'review'
})

function suggestionOf(item: string | undefined, verdict: string | undefined): string {
  const v = String(verdict || '').toUpperCase()
  if (v === 'PASS')
    return '无需处理。'
  if (v === 'BLOCKED')
    return '环境/许可未就绪：先确认目标环境模块许可、账号和应用配置后重测；本次无法判断该测试项的安全结论。'
  if (item === 'f1_perm') {
    if (v === 'FAIL')
      return 'NONE 账号也能打开表单：补充菜单/功能权限校验，或在后端接口校验当前用户权限。'
    return 'ALL 账号也打不开：先确认测试账号、应用导航、菜单树和环境配置；若无权限账号只是看不到菜单，可直接用 F4 URL 直达验证真实权限。'
  }
  if (item === 'f2_inject') {
    if (v === 'FAIL')
      return '该字段对注入 payload 产生异常或回显：补充输入校验/参数化查询/输出编码，并限制异常栈回显。'
    if (f2Rows.value.some(row => row.vuln_type === 'sqli' && (row.detail || '').includes('查询放大')))
      return 'SQLi payload 使筛选查询明显放大（同字段中性值正常）：人工复核后端是否把过滤值拼接进 SQL，确认是否需要参数化/类型校验。'
    return '未找到可测字段或响应不确定：补充表单字段元数据，或人工复核该表单的过滤条件与异常响应。'
  }
  if (item === 'f4_url') {
    if (v === 'FAIL')
      return '无权限账号不经菜单直达并读到数据：在服务端校验表单/实体权限，不能只依赖菜单隐藏。'
    return 'ALL 账号也无法直达：确认表单编码、应用 appId、环境路由；若确认编码正确，再排查页面打开链路。'
  }
  if (item === 'f3_meta') {
    if (v === 'FAIL')
      return '按 F3 明细中的待处理项逐项修复（M01-M04 参与结论）；M05 仅统计，不参与通过/不通过。'
    return '元数据检查通过；M05 等统计项可按需评估，不影响结论。'
  }
  return '请结合证据人工复核。'
}

function boolText(value?: boolean | null): string {
  return value ? '是' : '否'
}
/** badWhenTrue：像 NONE 账号能打开/读到数据这种“是”反而是风险 */
function accessClass(value?: boolean | null, badWhenTrue = false): string {
  if (value == null)
    return 'bool-no'
  if (badWhenTrue)
    return value ? 'bool-bad' : 'bool-good'
  return value ? 'bool-good' : 'bool-warn'
}
function elapsedText(): string {
  return data.value?.elapsed_ms != null ? `${data.value.elapsed_ms} ms` : '--'
}
async function copyText(text?: string) {
  if (!text)
    return
  try {
    await navigator.clipboard.writeText(text)
    Message.success('已复制')
  }
  catch {
    Message.warning('复制失败，请手动选择地址')
  }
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
  <a-drawer
    :visible="visible"
    :width="880"
    :footer="false"
    title="表单测试结果详情"
    @cancel="emit('update:visible', false)"
  >
    <a-spin :loading="loading" style="width: 100%">
      <a-alert v-if="error" type="error">
        {{ error }}
      </a-alert>
      <template v-else-if="data">
        <div class="hero" :class="`hero-${verdictTone}`">
          <div class="hero-main">
            <div class="hero-title">
              {{ data.form_number }} <span>{{ data.form_name || '' }}</span>
            </div>
            <div class="hero-sub">
              <a-tag :color="verdictColor" size="small">
                {{ data.verdict }}
              </a-tag>
              <span>{{ itemLabel }}</span>
              <span class="dot" />
              <span>角色 {{ data.test_role || '--' }}</span>
              <span class="dot" />
              <span>{{ formatTime(data.tested_at) }}</span>
            </div>
          </div>
        </div>

        <div class="review-bar">
          <a-tag v-if="data.review_verdict" :color="data.review_verdict === 'confirmed' ? 'green' : 'gray'" size="small">
            {{ data.review_verdict === 'confirmed' ? '已处理' : '不处理' }}
          </a-tag>
          <span v-else class="review-empty">未处置</span>
          <span v-if="reasonLabel" class="review-text">{{ reasonLabel }}</span>
          <span v-if="data.review_comment" class="review-text">{{ data.review_comment }}</span>
          <span v-if="data.reviewed_at" class="review-meta">{{ data.reviewed_by || '--' }} · {{ formatTime(data.reviewed_at) }}</span>
          <div class="review-spacer" />
          <a-button size="small" @click="openReview('confirm')">
            标记处理
          </a-button>
          <a-button size="small" @click="openReview('wont_fix')">
            标记不处理
          </a-button>
        </div>

        <div class="meta-strip">
          <div class="meta-item wide">
            <span class="meta-label">运行</span>
            <span class="meta-value">{{ data.run_name || data.run_id }}</span>
          </div>
          <div class="meta-item">
            <span class="meta-label">HTTP</span>
            <span class="meta-value">{{ data.http_status ?? '--' }}</span>
          </div>
          <div class="meta-item">
            <span class="meta-label">耗时</span>
            <span class="meta-value">{{ elapsedText() }}</span>
          </div>
        </div>

        <section class="section-card">
          <div class="section-head">
            <span class="section-title">测试了什么</span>
          </div>
          <p class="text">
            {{ description }}
          </p>
        </section>

        <section class="section-card">
          <div class="section-head">
            <span class="section-title">结果与原因</span>
            <a-tag :color="verdictColor" size="small">
              {{ data.verdict }}
            </a-tag>
          </div>
          <div class="result-box">
            {{ data.detail || '--' }}
          </div>
          <div class="suggestion">
            <span class="suggestion-label">建议</span>
            <span>{{ suggestionOf(data.test_item, data.verdict) }}</span>
          </div>
        </section>

        <section v-if="data.test_item === 'f2_inject'" class="section-card">
          <div class="section-head">
            <span class="section-title">注入探测明细</span>
            <span class="count">{{ f2Rows.length }} 条</span>
          </div>
          <div class="chips">
            <a-tag v-for="stat in f2Stats" :key="stat.label" :color="stat.color" size="small">
              {{ stat.label }} {{ stat.count }}
            </a-tag>
          </div>
          <a-table :data="f2Rows" :pagination="false" row-key="_key" size="small" :scroll="{ x: 700 }">
            <template #columns>
              <a-table-column title="类型" data-index="vuln_type" :width="110" ellipsis tooltip />
              <a-table-column title="字段" data-index="field" :width="130" ellipsis tooltip />
              <a-table-column title="Payload" data-index="payload" :width="190" ellipsis tooltip />
              <a-table-column title="判定" data-index="verdict" :width="90">
                <template #cell="{ record }">
                  <a-tag :color="record.verdict === 'FAIL' ? 'red' : record.verdict === 'PASS' ? 'green' : record.verdict === 'BLOCKED' ? 'gray' : 'orange'" size="small">
                    {{ record.verdict }}
                  </a-tag>
                </template>
              </a-table-column>
              <a-table-column title="说明" data-index="detail" ellipsis tooltip />
            </template>
          </a-table>
        </section>

        <section v-if="data.test_item === 'f3_meta'" class="section-card">
          <div class="section-head">
            <span class="section-title">F3 元数据检查明细</span>
            <span class="count">与「按表单」共用同一份检查结果</span>
          </div>
          <FormF3DetailPanel :form-number="data.form_number" :env-id="data.env_id" />
        </section>

        <section v-if="data.test_item === 'f1_perm'" class="section-card">
          <div class="section-head">
            <span class="section-title">权限判定</span>
          </div>
          <div class="stat-grid two">
            <div class="stat-tile">
              <span class="tile-label">ALL 可打开</span>
              <span class="tile-value" :class="accessClass(f1.all_can_open)">{{ boolText(f1.all_can_open) }}</span>
            </div>
            <div class="stat-tile">
              <span class="tile-label">NONE 可打开</span>
              <span class="tile-value" :class="accessClass(f1.none_can_open, true)">{{ boolText(f1.none_can_open) }}</span>
            </div>
          </div>
          <div class="hint-row">
            <span class="hint-label">拒绝提示</span>
            <span>{{ f1.denied_hint || '--' }}</span>
          </div>
          <div v-if="f1.menus?.length" class="menu-panel">
            <div class="section-head">
              <span class="section-title">关联菜单（{{ f1.menus.length }}）</span>
              <span class="count">按菜单逐个验证，明细见原始证据</span>
            </div>
            <a-table :data="f1.menus" :pagination="false" row-key="menu_id" size="small">
              <template #columns>
                <a-table-column title="菜单" data-index="menu_name" ellipsis tooltip />
                <a-table-column title="应用" data-index="app_name" :width="180" ellipsis tooltip />
                <a-table-column title="ALL 可打开" :width="100">
                  <template #cell="{ record }">
                    <span :class="accessClass(record.all_can_open)">{{ boolText(record.all_can_open) }}</span>
                  </template>
                </a-table-column>
                <a-table-column title="NONE 可打开" :width="110">
                  <template #cell="{ record }">
                    <span :class="accessClass(record.none_can_open, true)">{{ boolText(record.none_can_open) }}</span>
                  </template>
                </a-table-column>
                <a-table-column title="NONE 提示" data-index="denied_hint" ellipsis tooltip />
              </template>
            </a-table>
          </div>
          <a-collapse ghost>
            <a-collapse-item key="all" header="ALL 打开证据">
              <pre class="text-block">{{ f1.all_evidence || '--' }}</pre>
            </a-collapse-item>
            <a-collapse-item key="none" header="NONE 打开证据">
              <pre class="text-block">{{ f1.none_evidence || '--' }}</pre>
            </a-collapse-item>
          </a-collapse>
        </section>

        <section v-if="data.test_item === 'f4_url'" class="section-card">
          <div class="section-head">
            <span class="section-title">直达判定</span>
          </div>
          <div class="url-panel">
            <template v-if="f4.form_url">
              <div class="url-row">
                <span class="url-label">表单页面</span>
                <a :href="f4.form_url" target="_blank" rel="noopener noreferrer" class="url-link">{{ f4.form_url }}</a>
                <a-button size="mini" @click="copyText(f4.form_url)">
                  复制
                </a-button>
              </div>
              <div class="url-row">
                <span class="url-label">测试接口</span>
                <span class="url-api">POST {{ f4.get_config_url }}</span>
                <span class="url-api">POST {{ f4.load_data_url }}</span>
              </div>
              <div class="url-tip">
                打开表单页需要目标环境登录态；getConfig / loadData 是 POST 接口，不能直接粘贴到地址栏。
              </div>
            </template>
            <div v-else class="url-tip">
              旧结果未记录测试 URL，重测后会显示表单页面地址。
            </div>
          </div>
          <a-alert v-if="f4.all?.direct_blocked || f4.none?.direct_blocked" type="info" show-icon class="env-alert">
            表单禁止通过超链接直接打开，ALL/NONE 均被直链保护拦截；本次按通过处理。
          </a-alert>
          <a-alert
            v-else-if="f4.none?.env_blocked && String(data.verdict).toUpperCase() === 'PASS'"
            type="info"
            show-icon
            class="env-alert"
          >
            NONE 账号被环境/模块许可拦截：{{ f4.none.env_blocked }} 未读到表单数据，按通过处理。
          </a-alert>
          <a-alert v-else-if="f4.none?.env_blocked" type="warning" show-icon class="env-alert">
            NONE 账号被环境阻塞：{{ f4.none.env_blocked }} 本次无法判断 URL 直达权限，不等于发现越权漏洞。
          </a-alert>
          <a-alert v-else-if="f4.all?.env_blocked" type="warning" show-icon class="env-alert">
            ALL 账号被环境阻塞：{{ f4.all.env_blocked }} 当前环境不具备测试条件，需人工确认。
          </a-alert>
          <div class="stat-grid four">
            <div class="stat-tile">
              <span class="tile-label">ALL 打开</span>
              <span class="tile-value" :class="accessClass(f4.all?.opened)">{{ boolText(f4.all?.opened) }}</span>
            </div>
            <div class="stat-tile">
              <span class="tile-label">ALL 读到数据</span>
              <span class="tile-value" :class="accessClass(f4.all?.has_data)">{{ boolText(f4.all?.has_data) }}</span>
            </div>
            <div class="stat-tile">
              <span class="tile-label">NONE 打开</span>
              <span class="tile-value" :class="accessClass(f4.none?.opened, true)">{{ boolText(f4.none?.opened) }}</span>
            </div>
            <div class="stat-tile">
              <span class="tile-label">NONE 读到数据</span>
              <span class="tile-value" :class="accessClass(f4.none?.has_data, true)">{{ boolText(f4.none?.has_data) }}</span>
            </div>
          </div>
          <div class="hint-row">
            <span class="hint-label">ALL 提示</span>
            <span>{{ f4.all?.hint || f4.all?.env_blocked || '--' }}</span>
          </div>
          <div class="hint-row">
            <span class="hint-label">NONE 提示</span>
            <span>{{ f4.none?.hint || f4.none?.env_blocked || '--' }}</span>
          </div>
          <a-collapse ghost>
            <a-collapse-item key="all" header="ALL 直达证据">
              <pre class="text-block">{{ f4.all?.evidence || '--' }}</pre>
            </a-collapse-item>
            <a-collapse-item key="none" header="NONE 直达证据">
              <pre class="text-block">{{ f4.none?.evidence || '--' }}</pre>
            </a-collapse-item>
          </a-collapse>
        </section>

        <section class="section-card raw-card">
          <a-collapse ghost>
            <a-collapse-item key="raw" header="原始证据 JSON">
              <pre class="text-block">{{ prettyEvidence || '--' }}</pre>
            </a-collapse-item>
          </a-collapse>
        </section>
      </template>
    </a-spin>
  </a-drawer>

  <FormResultReviewModal
    v-model:visible="reviewVisible"
    :action="reviewAction"
    :result-ids="resultId ? [resultId] : []"
    @submitted="handleReviewed"
  />
</template>

<style scoped>
:deep(.arco-drawer-body) { background: var(--color-fill-2); padding: 16px; }
.hero { padding: 16px 18px; background: #fff; border-left: 4px solid var(--color-primary); border-radius: 8px; }
.hero-pass { border-left-color: rgb(var(--success-6)); }
.hero-fail { border-left-color: rgb(var(--danger-6)); }
.hero-blocked { border-left-color: var(--color-border-3); }
.hero-review { border-left-color: rgb(var(--warning-6)); }
.hero-title { font-size: 18px; font-weight: 600; color: var(--color-text-1); }
.hero-title span { margin-left: 8px; color: var(--color-text-2); font-size: 14px; font-weight: 400; }
.hero-sub { display: flex; align-items: center; gap: 8px; margin-top: 8px; color: var(--color-text-3); font-size: 12px; }
.dot { width: 3px; height: 3px; background: var(--color-text-4); border-radius: 50%; }
.meta-strip { display: grid; grid-template-columns: 1.8fr 0.6fr 0.6fr; gap: 10px; margin-top: 12px; }
.meta-item { padding: 10px 12px; background: #fff; border-radius: 8px; }
.meta-label { display: block; margin-bottom: 4px; color: var(--color-text-3); font-size: 11px; }
.meta-value { display: block; overflow: hidden; color: var(--color-text-1); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.section-card { margin-top: 12px; padding: 14px 16px; background: #fff; border-radius: 8px; }
.raw-card { padding: 0 8px; }
.url-panel { margin-bottom: 12px; padding: 10px 12px; background: var(--color-fill-1); border-radius: 6px; }
.url-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 6px; }
.url-label { flex: none; min-width: 64px; color: var(--color-text-3); font-size: 12px; }
.url-link { flex: 1; min-width: 240px; overflow-wrap: anywhere; color: rgb(var(--primary-6)); font-size: 12px; }
.url-api { color: var(--color-text-2); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
.url-tip { color: var(--color-text-3); font-size: 12px; line-height: 1.6; }
.env-alert { margin-bottom: 10px; }
.section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
.section-title { color: var(--color-text-1); font-size: 14px; font-weight: 600; }
.count { color: var(--color-text-3); font-size: 12px; }
.text { margin: 0; color: var(--color-text-2); line-height: 1.7; }
.result-box { padding: 10px 12px; color: var(--color-text-2); line-height: 1.7; white-space: pre-wrap; background: var(--color-fill-1); border-radius: 6px; }
.suggestion { display: flex; gap: 8px; margin-top: 10px; padding: 10px 12px; color: var(--color-text-2); line-height: 1.6; background: #f0f7ff; border-left: 3px solid #165dff; border-radius: 4px; }
.suggestion-label { flex: none; color: #165dff; font-weight: 600; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
.stat-grid { display: grid; gap: 10px; }
.stat-grid.two { grid-template-columns: repeat(2, 1fr); }
.stat-grid.four { grid-template-columns: repeat(4, 1fr); }
.menu-panel { margin-top: 14px; }
.menu-panel .section-head { margin-bottom: 8px; }
.stat-tile { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; background: var(--color-fill-1); border-radius: 6px; }
.tile-label { color: var(--color-text-3); font-size: 12px; }
.tile-value { font-size: 16px; font-weight: 600; }
.bool-good { color: rgb(var(--success-6)); }
.bool-bad { color: rgb(var(--danger-6)); }
.bool-warn { color: rgb(var(--warning-6)); }
.bool-no { color: var(--color-text-2); }
.hint-row { display: flex; gap: 8px; margin-top: 10px; color: var(--color-text-2); font-size: 13px; line-height: 1.6; }
.hint-label { flex: none; min-width: 64px; color: var(--color-text-3); }
.text-block {
  max-height: 280px;
  margin: 0;
  padding: 10px;
  overflow: auto;
  color: var(--color-text-2);
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
  background: var(--color-fill-1);
  border-radius: 4px;
}
.review-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  padding: 8px 12px;
  background: #fff;
  border-radius: 8px;
}
.review-spacer { flex: 1; }
.review-text { color: var(--color-text-2); font-size: 12px; }
.review-meta { color: var(--color-text-3); font-size: 12px; }
.review-empty { color: var(--color-text-3); font-size: 12px; }
</style>
