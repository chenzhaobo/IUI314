<script setup lang="ts">
import type { AgentDispatch, AgentRunContext } from '@/types/api-agent'
import { Message } from '@arco-design/web-vue'
import { MdPreview } from 'md-editor-v3'
import { ref } from 'vue'
import { ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
import { postAction } from '@/hooks'
import ApiContextDrawer from '@/views/metadata/components/ApiContextDrawer.vue'
import 'md-editor-v3/lib/style.css'

const props = defineProps<{
  dispatch?: AgentDispatch
  contexts: AgentRunContext[]
  contextsMissing: string[]
  runId: string
}>()
const emit = defineEmits<{ refresh: [] }>()

/** 人工裁决背景需求：复用独立评审的校验（内容太短/风险清单不合法会被拒），只是裁决人换成你 */
const reviewVisible = ref(false)
const reviewApiPath = ref('')
const reviewVerdict = ref<'approved' | 'rejected'>('approved')
const reviewComment = ref('')
const reviewSubmitting = ref(false)

function openReview(apiPath: string, verdict: 'approved' | 'rejected') {
  reviewApiPath.value = apiPath
  reviewVerdict.value = verdict
  reviewComment.value = ''
  reviewVisible.value = true
}

async function submitReview() {
  const comment = reviewComment.value.trim()
  if (comment.length < 5) {
    Message.warning('裁决说明至少 5 个字')
    return
  }
  reviewSubmitting.value = true
  const res = await postAction(
    resolveStaticScanApi(ApiSecScan.apiAgentContextReview, { run_id: props.runId }),
    { api_path: reviewApiPath.value, verdict: reviewVerdict.value, comment },
  )
  reviewSubmitting.value = false
  if (res === null)
    return
  Message.success(reviewVerdict.value === 'approved' ? '已裁决通过' : '已驳回')
  reviewVisible.value = false
  emit('refresh')
}

function reviewMeta(s?: string | null) {
  switch (s) {
    case 'approved': return { label: '已评审通过', color: 'green', hint: 'AI 独立评审已通过，可进入下一步。' }
    case 'needs_fix': return { label: '待修复', color: 'orange', hint: 'AI 评审发现问题，需修复后重新提交评审。' }
    case 'rejected': return { label: '已驳回', color: 'red', hint: 'AI 评审驳回，不能进入下一步。' }
    default: return { label: '草稿（未评审通过）', color: 'gray', hint: 'AI 生成草稿，尚未通过独立评审；需评审 approved 才能进入下一步。' }
  }
}

// 人工补充：复用 API 资产的背景需求编辑抽屉（按 api_path）
const contextVisible = ref(false)
const contextKey = ref('')
const contextLabel = ref('')
function openContext(apiPath: string) {
  contextKey.value = apiPath
  contextLabel.value = apiPath
  contextVisible.value = true
}
function onContextSaved() {
  emit('refresh')
}

// MdPreview 的 editor-id 会拼进 CSS 选择器（#id ...），api_path 含 '/' 会致选择器非法，
// 必须替换为 CSS 安全字符。
function editorIdForApi(apiPath: string): string {
  return `ctx-${apiPath.replace(/[^\w-]/g, '-')}`
}
</script>

<template>
  <div>
    <div class="pane-hint">
      <icon-info-circle />
      <span>任务需求是本次派发的目标说明；API 背景需求是每个候选 API 的设计态上下文，须经 AI 独立评审通过才能进入下一步。</span>
    </div>

    <a-divider orientation="left">
      任务需求
    </a-divider>
    <div v-if="dispatch?.requirement_text" class="md-box">
      <MdPreview :editor-id="`req-task-${runId}`" :model-value="dispatch.requirement_text" />
    </div>
    <a-empty v-else description="本轮派发未填写任务需求" />

    <a-divider orientation="left">
      API 背景需求（{{ contexts.length }}）
    </a-divider>
    <a-alert v-if="contextsMissing.length" type="warning" class="missing-alert">
      有 {{ contextsMissing.length }} 个候选 API 尚未录入背景需求：{{ contextsMissing.slice(0, 5).join('、') }}{{ contextsMissing.length > 5 ? ' 等' : '' }}
    </a-alert>
    <a-modal
      v-model:visible="reviewVisible"
      :title="reviewVerdict === 'approved' ? '人工裁决通过背景需求' : '人工驳回背景需求'"
      :ok-loading="reviewSubmitting"
      ok-text="提交"
      @ok="submitReview"
    >
      <a-alert type="info" style="margin-bottom: 8px">
        裁决通过会走与独立评审同一套校验（业务说明太短、风险清单不合法、写接口缺造数契约都会被拒）。
      </a-alert>
      <a-textarea v-model="reviewComment" :auto-size="{ minRows: 3, maxRows: 6 }" placeholder="裁决说明（必填，至少 5 个字）" />
    </a-modal>
    <a-table :data="contexts" :pagination="false" row-key="api_path" size="small" :expandable="{ width: 36 }" :scroll="{ y: 360 }">
      <template #columns>
        <a-table-column title="API" data-index="api_path" :width="240" ellipsis tooltip />
        <a-table-column title="业务说明" data-index="biz_summary" ellipsis tooltip />
        <a-table-column title="人工需求" data-index="human_requirement" ellipsis tooltip />
        <a-table-column title="评审" :width="140">
          <template #cell="{ record }">
            <a-tooltip :content="reviewMeta(record.review_status).hint">
              <a-tag :color="reviewMeta(record.review_status).color">
                {{ reviewMeta(record.review_status).label }}
              </a-tag>
            </a-tooltip>
          </template>
        </a-table-column>
        <a-table-column title="操作" :width="240">
          <template #cell="{ record }">
            <a-space :size="4">
              <a-button size="mini" type="text" status="success" @click="openContext(record.api_path)">
                查看/补充
              </a-button>
              <template v-if="record.review_status !== 'approved'">
                <a-button size="mini" type="outline" status="success" @click="openReview(record.api_path, 'approved')">
                  裁决通过
                </a-button>
                <a-button size="mini" type="outline" status="warning" @click="openReview(record.api_path, 'rejected')">
                  驳回
                </a-button>
              </template>
            </a-space>
          </template>
        </a-table-column>
      </template>
      <template #expand-row="{ record }">
        <div class="ctx-detail">
          <template v-if="record.human_requirement">
            <div class="ctx-label">
              人工补充需求（权威，AI 不覆盖）
            </div>
            <MdPreview :editor-id="`human-${editorIdForApi(record.api_path)}`" :model-value="record.human_requirement" />
          </template>
          <div class="ctx-label">
            业务说明（Markdown）
          </div>
          <MdPreview v-if="record.biz_summary" :editor-id="editorIdForApi(record.api_path)" :model-value="record.biz_summary" />
          <a-empty v-else description="未填写业务说明" />
          <a-descriptions v-if="record.related_forms || record.review_comment" :column="1" size="small" bordered class="ctx-meta">
            <a-descriptions-item v-if="record.related_forms" label="关联表单">
              {{ record.related_forms }}
            </a-descriptions-item>
            <a-descriptions-item v-if="record.review_comment" label="评审意见">
              {{ record.review_comment }}
            </a-descriptions-item>
          </a-descriptions>
        </div>
      </template>
      <template #empty>
        <a-empty description="本轮候选 API 暂无背景需求" />
      </template>
    </a-table>

    <ApiContextDrawer v-model:visible="contextVisible" :api-key="contextKey" :api-label="contextLabel" @saved="onContextSaved" />
  </div>
</template>

<style scoped>
.pane-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 10px;
  color: var(--color-text-3);
  font-size: 12px;
}
.missing-alert { margin-bottom: 8px; }
.md-box {
  padding: 8px 12px;
  background: var(--color-fill-1);
  border-radius: 4px;
}
.ctx-detail { padding: 4px 8px; }
.ctx-label { color: var(--color-text-3); font-size: 12px; margin-bottom: 6px; }
.ctx-meta { margin-top: 8px; }
</style>
