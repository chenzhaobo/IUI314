<script setup lang="ts">
/**
 * 表单结果人工处置弹窗（表单测试结果 → 「标记处理 / 标记不处理」）。
 *
 * - 处理（confirm）：说明选填，确认后按「表单 + 测试项」生成/更新一条缺陷草稿。
 * - 不处理（wont_fix）：原因（字典 form_scan_wont_fix_reason）+ 理由必填；已有草稿会被置 closed 并写进备注。
 *
 * 批量与单条共用：resultIds 长度为 1 即证据抽屉里的单条标记。
 */
import type { FormResultReviewAction, FormResultReviewOutcome } from '../services/formTestService'
import { Message } from '@arco-design/web-vue'
import { computed, reactive, ref, watch } from 'vue'
import { useDicts } from '@/hooks'
import { reviewFormResults } from '../services/formTestService'

const props = defineProps<{
  visible: boolean
  action: FormResultReviewAction
  resultIds: string[]
}>()

const emit = defineEmits<{
  'update:visible': [boolean]
  'submitted': [outcome: FormResultReviewOutcome]
}>()

const WONT_FIX_REASON_DICT = 'form_scan_wont_fix_reason'

const reasonDicts = useDicts(WONT_FIX_REASON_DICT)
const reasonOptions = computed(() => (reasonDicts.value[WONT_FIX_REASON_DICT] ?? []).map(item => ({ label: item.label, value: item.value })))

const submitting = ref(false)
const form = reactive({ reason_code: '', comment: '' })

const isWontFix = computed(() => props.action === 'wont_fix')
const title = computed(() => (isWontFix.value ? '标记不处理' : '标记处理'))

watch(() => props.visible, (visible) => {
  if (visible) {
    form.reason_code = ''
    form.comment = ''
  }
})

function summaryText(outcome: FormResultReviewOutcome): string {
  const effects = outcome.defects.reduce<Record<string, number>>((acc, item) => {
    acc[item.effect] = (acc[item.effect] || 0) + 1
    return acc
  }, {})
  if (isWontFix.value) {
    const closed = effects.closed || 0
    return closed ? `已标记不处理 ${outcome.updated} 条，关闭缺陷草稿 ${closed} 条` : `已标记不处理 ${outcome.updated} 条`
  }
  const parts = [
    effects.created ? `新建草稿 ${effects.created}` : '',
    effects.updated ? `更新草稿 ${effects.updated}` : '',
    effects.reopened ? `重新打开 ${effects.reopened}` : '',
  ].filter(Boolean)
  return parts.length ? `已标记处理 ${outcome.updated} 条（${parts.join('、')}）` : `已标记处理 ${outcome.updated} 条`
}

async function submit() {
  if (isWontFix.value) {
    if (!form.reason_code) {
      Message.warning('请选择不处理原因')
      return
    }
    if (!form.comment.trim()) {
      Message.warning('请填写不处理理由')
      return
    }
  }
  submitting.value = true
  try {
    const outcome = await reviewFormResults({
      result_ids: props.resultIds,
      action: props.action,
      reason_code: isWontFix.value ? form.reason_code : undefined,
      comment: form.comment.trim() || undefined,
    })
    if (!outcome)
      return
    Message.success(summaryText(outcome))
    if (outcome.skipped.length)
      Message.warning(`${outcome.skipped.length} 条未处理：${outcome.skipped[0].reason}`)
    emit('submitted', outcome)
    emit('update:visible', false)
  }
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <a-modal
    :visible="visible"
    :title="`${title}（${resultIds.length} 条）`"
    :width="520"
    :ok-loading="submitting"
    ok-text="提交"
    @ok="submit"
    @cancel="emit('update:visible', false)"
  >
    <a-form :model="form" layout="vertical">
      <a-alert v-if="!isWontFix" type="info" style="margin-bottom: 12px">
        确认后按「表单 + 测试项」生成或更新一条缺陷草稿（跨轮次只一条）；已有草稿会刷新证据。
      </a-alert>
      <a-form-item v-if="isWontFix" label="不处理原因" required>
        <a-select v-model="form.reason_code" :options="reasonOptions" placeholder="选择原因" allow-search />
      </a-form-item>
      <a-form-item :label="isWontFix ? '理由' : '说明（选填）'" :required="isWontFix">
        <a-textarea
          v-model="form.comment"
          :auto-size="{ minRows: 3, maxRows: 6 }"
          :placeholder="isWontFix ? '填写不处理的具体理由，会写进缺陷草稿备注' : '补充说明（选填）'"
        />
      </a-form-item>
    </a-form>
  </a-modal>
</template>
