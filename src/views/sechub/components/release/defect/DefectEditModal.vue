<script setup lang="ts">
/**
 * 缺陷编辑弹窗：标题 / 内容（Markdown 文本）/ 优先级 / 项目组（按 id 保存）/ 处理人 / 备注。
 *
 * 只负责校验与表单组装，保存请求由页面 composable 调用
 * `PUT /sechub/release/defects/{id}`，成功后刷新列表与左树。
 */
import type { DefectUpdatePayload, ReleaseDefect, ReleaseScopeProjectGroupOption } from '@/types/sechub-release'
import { Message } from '@arco-design/web-vue'
import { computed, reactive, watch } from 'vue'

import { DEFECT_PRIORITY_EDIT_OPTIONS } from '../../../composables/defectDraftRules'

const props = defineProps<{
  defect: ReleaseDefect | null
  projectGroups: ReleaseScopeProjectGroupOption[]
  loading?: boolean
}>()

const emit = defineEmits<{
  (e: 'submit', payload: DefectUpdatePayload): void
}>()

const visible = defineModel<boolean>('visible', { default: false })

interface EditForm {
  defect_title: string
  description: string
  priority: string
  project_group_id: string
  assignee_names: string
  remark: string
}

const form = reactive<EditForm>({
  defect_title: '',
  description: '',
  priority: 'medium',
  project_group_id: '',
  assignee_names: '',
  remark: '',
})

/** 当前项目组不在选项里时补一项，避免下拉只显示 id */
const projectGroupOptions = computed(() => {
  const items = props.projectGroups.map(group => ({
    value: group.id,
    label: group.name || group.code || group.id,
  }))
  const current = form.project_group_id
  if (current && !items.some(item => item.value === current)) {
    items.unshift({
      value: current,
      label: props.defect?.project_group_name || current,
    })
  }
  return items
})

function resetForm() {
  const current = props.defect
  form.defect_title = current?.title ?? ''
  form.description = current?.content ?? ''
  form.priority = current?.priority ?? 'medium'
  form.project_group_id = current?.project_group_id ?? ''
  form.assignee_names = current?.handler ?? ''
  form.remark = current?.remark ?? ''
}

watch(
  () => [visible.value, props.defect?.id] as const,
  ([open]) => {
    if (open)
      resetForm()
  },
)

function confirm() {
  if (!form.defect_title.trim()) {
    Message.warning('请填写缺陷标题')
    return
  }
  emit('submit', {
    defect_title: form.defect_title.trim(),
    description: form.description,
    priority: form.priority,
    project_group_id: form.project_group_id,
    assignee_names: form.assignee_names.trim(),
    remark: form.remark.trim(),
  })
}
</script>

<template>
  <a-modal
    v-model:visible="visible"
    :closable="!loading"
    :mask-closable="!loading"
    :ok-loading="loading"
    :width="760"
    ok-text="保存"
    title="编辑缺陷"
    unmount-on-close
    @ok="confirm"
  >
    <template v-if="defect">
      <a-alert type="info" :show-icon="false" style="margin-bottom: 12px">
        {{ defect.defect_code }} · {{ defect.title }}
      </a-alert>
      <a-form :model="form" layout="vertical">
        <a-form-item label="缺陷标题" required>
          <a-input v-model="form.defect_title" allow-clear placeholder="缺陷标题" />
        </a-form-item>
        <a-form-item label="缺陷内容（Markdown）">
          <a-textarea
            v-model="form.description"
            :auto-size="{ minRows: 8, maxRows: 18 }"
            placeholder="缺陷内容，支持 Markdown"
          />
        </a-form-item>
        <a-row :gutter="12">
          <a-col :span="12">
            <a-form-item label="优先级">
              <a-select v-model="form.priority" :options="DEFECT_PRIORITY_EDIT_OPTIONS" />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item label="项目组">
              <a-select
                v-model="form.project_group_id"
                :options="projectGroupOptions"
                allow-clear
                allow-search
                placeholder="选择项目组"
              />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item label="处理人">
          <a-input v-model="form.assignee_names" allow-clear placeholder="处理人姓名" />
        </a-form-item>
        <a-form-item label="备注">
          <a-textarea
            v-model="form.remark"
            :auto-size="{ minRows: 2, maxRows: 6 }"
            placeholder="备注"
          />
        </a-form-item>
      </a-form>
    </template>
  </a-modal>
</template>
