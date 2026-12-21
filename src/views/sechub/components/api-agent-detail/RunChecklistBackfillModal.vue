<script setup lang="ts">
import { Message } from '@arco-design/web-vue'
import { ref, watch } from 'vue'
import { ApiSecScan, resolveStaticScanApi } from '@/api/sechubApis'
import { postAction } from '@/hooks'

const props = defineProps<{
  runId: string
}>()

const emit = defineEmits<{
  submitted: []
}>()
const visible = defineModel<boolean>('visible', { default: false })

const DEFAULT_INSTRUCTION = `本任务运行时还没有完整的检查项清单。请按当前 19 项风险面补齐该 API 的 risk_profile 缺失项（含 hardcoded_secret / crypto / file_upload / file_download / xxe / reflection_injection / command_injection / race_condition / business_logic 等）：
1. 已存在的风险面保持原结论，不要改动；
2. 缺失项结合源码（source/*）与静态补审结论判定 applicable / not_applicable / needs_review，并给出 evidence（文件+行号或反证）；
3. 判定为适用的新风险，按需补充用例或触发静态补审 / 试跑，并在用例 test_point 写明对应检查项；
4. 把检查项逐条覆盖结论补进报告；结束前调用 complete（幂等）。`

const instruction = ref(DEFAULT_INSTRUCTION)
const submitting = ref(false)

watch(visible, (open) => {
  if (open)
    instruction.value = DEFAULT_INSTRUCTION
})

async function submit() {
  submitting.value = true
  const res = await postAction<{ spawned?: boolean, reason?: string }>(
    resolveStaticScanApi(ApiSecScan.apiAgentChecklistBackfill, { run_id: props.runId }),
    { instruction: instruction.value.trim() || undefined },
  )
  submitting.value = false
  if (res === null)
    return
  visible.value = false
  if (res.spawned) {
    Message.success('已启动主会话回补检查项，进度看「过程详情 → 工作日志」；完成后刷新本页')
    emit('submitted')
  }
  else {
    Message.warning(`未启动主会话：${res.reason || '未知原因'}`)
  }
}
</script>

<template>
  <a-modal v-model:visible="visible" :width="720" title="回补检查项" unmount-on-close>
    <a-space direction="vertical" :size="10" style="width: 100%">
      <a-alert type="info">
        旧任务运行时的 risk_profile 只有 10 项风险面；回补会让主会话按当前 19 项补齐缺失项（只补缺的，不改已有结论），并按需补审/补用例、更新报告。
      </a-alert>
      <a-textarea v-model="instruction" :auto-size="{ minRows: 8, maxRows: 14 }" />
    </a-space>
    <template #footer>
      <a-button @click="visible = false">
        取消
      </a-button>
      <a-button type="primary" :loading="submitting" @click="submit">
        启动回补
      </a-button>
    </template>
  </a-modal>
</template>
