<script setup lang="ts">
import type { LingeeSubmitPayload, LingeeSubmitResult } from '@/api/lingeeApis'
import { Message } from '@arco-design/web-vue'
import { computed, ref } from 'vue'
import { ApiLingee } from '@/api/lingeeApis'
import { isRequestFailed, usePost } from '@/hooks'

interface SubmitTarget {
  defectId: string
  reportId?: string
  code?: string
  title?: string
}

const emit = defineEmits<{
  submitted: [result: LingeeSubmitResult]
}>()

const visible = ref(false)
const loading = ref(false)
const submitting = ref(false)
const failed = ref(false)
const previewError = ref('')
const submitError = ref('')
const current = ref<SubmitTarget | null>(null)
const preview = ref<LingeeSubmitResult | null>(null)
const assigneeNo = ref('')
const payload = ref<LingeeSubmitPayload>({ source_id: '' })
const { data: submitData, error: submitRequestError, execute: executeSubmit } = usePost<LingeeSubmitResult>(
  ApiLingee.bugSubmit,
  payload,
  { immediate: false },
)

const modalTitle = computed(() => {
  const target = current.value
  if (!target)
    return '提交灵基'
  return `提交灵基${target.code ? ` · ${target.code}` : ''}${target.title ? ` ${target.title}` : ''}`
})

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message)
    return error.message
  return fallback
}

function buildPayload(target: SubmitTarget, dryRun: boolean, assignee?: string): LingeeSubmitPayload {
  return {
    source_type: 'sec_defect',
    source_id: target.defectId,
    report_id: target.reportId || undefined,
    assignee_no: assignee?.trim() || undefined,
    dry_run: dryRun,
  }
}

async function open(target: SubmitTarget) {
  current.value = target
  preview.value = null
  failed.value = false
  previewError.value = ''
  submitError.value = ''
  assigneeNo.value = ''
  visible.value = true
  loading.value = true
  try {
    payload.value = buildPayload(target, true)
    await executeSubmit()
    if (isRequestFailed(submitData.value)) {
      failed.value = true
      previewError.value = errorMessage(submitRequestError.value, '预检失败，请检查灵基对接配置（凭证、项目组工作区映射、人员工号映射）')
      return
    }
    preview.value = submitData.value as LingeeSubmitResult
    assigneeNo.value = preview.value?.assignee_no || ''
  }
  finally {
    loading.value = false
  }
}

async function confirmSubmit() {
  const target = current.value
  if (!target || !preview.value || preview.value.status === 'already_submitted')
    return
  submitting.value = true
  try {
    payload.value = buildPayload(target, false, assigneeNo.value)
    await executeSubmit()
    if (isRequestFailed(submitData.value)) {
      submitError.value = errorMessage(submitRequestError.value, '提交灵基失败')
      return
    }
    const result = submitData.value as LingeeSubmitResult
    Message.success(result.dmp_number ? `已提交灵基：${result.dmp_number}` : '已提交灵基')
    visible.value = false
    emit('submitted', result)
  }
  finally {
    submitting.value = false
  }
}

function fieldText(key: string): string {
  const fields = preview.value?.mapped_fields
  if (!fields)
    return ''
  const value = fields[key]
  return value === null || value === undefined ? '' : String(value)
}

defineExpose({ open })
</script>

<template>
  <a-modal v-model:visible="visible" :title="modalTitle" :width="720" :footer="false" unmount-on-close>
    <a-spin :loading="loading" style="display: block">
      <a-alert v-if="failed" type="error" class="m-b-12px">
        {{ previewError || '预检失败' }}
      </a-alert>
      <template v-else-if="preview">
        <template v-if="preview.status === 'already_submitted'">
          <a-alert type="info" class="m-b-12px">
            该缺陷已提交灵基{{ preview.dmp_number ? `：${preview.dmp_number}` : '' }}，无需重复提交。
          </a-alert>
          <div class="modal-actions">
            <a-button @click="visible = false">
              关闭
            </a-button>
          </div>
        </template>
        <template v-else>
          <a-alert v-if="submitError" type="error" class="m-b-8px">
            {{ submitError }}
          </a-alert>
          <a-alert v-for="(warning, index) in preview.warnings" :key="index" type="warning" class="m-b-8px">
            {{ warning }}
          </a-alert>
          <a-descriptions :column="2" bordered size="small" class="m-b-12px">
            <a-descriptions-item label="目标环境">
              {{ preview.env_code }}
            </a-descriptions-item>
            <a-descriptions-item label="灵基工作区">
              {{ preview.workspace_name || preview.workspace_id }}
            </a-descriptions-item>
            <a-descriptions-item label="模块">
              {{ preview.module_name || '--' }}（ID {{ preview.module_id }}）
            </a-descriptions-item>
            <a-descriptions-item label="测试环境">
              {{ fieldText('dataenv') || '--' }}
            </a-descriptions-item>
            <a-descriptions-item label="标题" :span="2">
              {{ fieldText('name') }}
            </a-descriptions-item>
            <a-descriptions-item label="创建人">
              {{ fieldText('creator') }}
            </a-descriptions-item>
            <a-descriptions-item label="修改人">
              {{ fieldText('modifier') }}
            </a-descriptions-item>
            <a-descriptions-item label="处理人">
              {{ assigneeNo || fieldText('assignee') }}
            </a-descriptions-item>
            <a-descriptions-item label="发现阶段">
              {{ fieldText('discoverystage') || '--' }}
            </a-descriptions-item>
          </a-descriptions>
          <a-form :model="{}" layout="vertical">
            <a-form-item label="处理人工号（可选，留空使用上方默认处理人）">
              <a-input v-model="assigneeNo" placeholder="灵基工号（employee_number）" allow-clear />
            </a-form-item>
          </a-form>
          <div class="modal-actions">
            <a-button @click="visible = false">
              取消
            </a-button>
            <a-button type="primary" :loading="submitting" @click="confirmSubmit">
              确认提交
            </a-button>
          </div>
        </template>
      </template>
      <div v-else-if="!loading" class="modal-actions">
        <a-button @click="visible = false">
          关闭
        </a-button>
      </div>
    </a-spin>
  </a-modal>
</template>

<style scoped>
.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}
</style>
