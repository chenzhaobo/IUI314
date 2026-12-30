<script setup lang="ts">
import type { LingeeSubmitResult } from '@/api/lingeeApis'
import { useLingeeSubmitModal } from '../composables/useLingeeSubmitModal'

const emit = defineEmits<{
  submitted: [result: LingeeSubmitResult]
}>()

const {
  visible,
  loading,
  submitting,
  searchingModules,
  failed,
  previewError,
  submitError,
  preview,
  moduleKeyword,
  moduleOptions,
  form,
  modalTitle,
  open,
  searchModules,
  onModuleChange,
  confirmSubmit,
} = useLingeeSubmitModal(result => emit('submitted', result))

defineExpose({ open })
</script>

<template>
  <a-modal
    v-model:visible="visible"
    :title="modalTitle"
    :width="920"
    :footer="false"
    :body-style="{ maxHeight: '72vh', overflowY: 'auto' }"
    unmount-on-close
  >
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
          <a-alert type="info" class="m-b-12px">
            以下字段已按缺陷内容和映射配置预填，可按需修改后再提交。
          </a-alert>
          <a-descriptions :column="2" bordered size="small" class="m-b-12px">
            <a-descriptions-item label="目标环境">
              {{ preview.env_code }}
            </a-descriptions-item>
            <a-descriptions-item label="灵基工作区">
              {{ preview.workspace_name || preview.workspace_id }}
            </a-descriptions-item>
          </a-descriptions>
          <a-form :model="form" layout="vertical">
            <a-row :gutter="12">
              <a-col :span="24">
                <a-form-item label="缺陷标题" required>
                  <a-input v-model="form.title" placeholder="缺陷标题" />
                </a-form-item>
              </a-col>
              <a-col :span="24">
                <a-form-item label="模块" required>
                  <div class="module-row">
                    <a-input v-model="moduleKeyword" placeholder="输入应用/模块名称或编码关键字" allow-clear @press-enter="() => searchModules()" />
                    <a-button :loading="searchingModules" @click="() => searchModules()">
                      查询模块
                    </a-button>
                    <a-select :model-value="form.module_id" style="flex: 1; min-width: 260px" placeholder="选择灵基模块" @change="onModuleChange">
                      <a-option v-for="option in moduleOptions" :key="option.id" :value="option.id">
                        {{ option.name || '--' }}（ID {{ option.id }}{{ option.code ? ` / ${option.code}` : '' }}）
                      </a-option>
                    </a-select>
                  </div>
                </a-form-item>
              </a-col>
              <a-col :span="8">
                <a-form-item label="处理人工号">
                  <a-input v-model="form.assignee_no" placeholder="灵基工号" allow-clear />
                </a-form-item>
              </a-col>
              <a-col :span="8">
                <a-form-item label="创建人工号">
                  <a-input v-model="form.creator_no" placeholder="灵基工号" allow-clear />
                </a-form-item>
              </a-col>
              <a-col :span="8">
                <a-form-item label="修改人工号">
                  <a-input v-model="form.modifier_no" placeholder="灵基工号" allow-clear />
                </a-form-item>
              </a-col>
              <a-col :span="12">
                <a-form-item label="迭代阶段">
                  <a-input v-model="form.iteration" placeholder="灵基迭代名称，留空则不传" allow-clear />
                </a-form-item>
              </a-col>
              <a-col :span="12">
                <a-form-item label="测试环境">
                  <a-input v-model="form.dataenv" placeholder="如 测试环境 / SIT" allow-clear />
                </a-form-item>
              </a-col>
              <a-col :span="12">
                <a-form-item label="发现阶段">
                  <a-input v-model="form.discoverystage" placeholder="灵基下拉中文名，如 主干测试" allow-clear />
                </a-form-item>
              </a-col>
              <a-col :span="12">
                <a-form-item label="缺陷来源">
                  <a-input v-model="form.bugsource" placeholder="灵基下拉中文名" allow-clear />
                </a-form-item>
              </a-col>
              <a-col :span="12">
                <a-form-item label="缺陷类型">
                  <a-input v-model="form.bugtype" placeholder="灵基下拉中文名" allow-clear />
                </a-form-item>
              </a-col>
              <a-col :span="12">
                <a-form-item label="优先级">
                  <a-input v-model="form.priority" placeholder="灵基下拉中文名，如 高" allow-clear />
                </a-form-item>
              </a-col>
              <a-col :span="24">
                <a-form-item label="缺陷内容（Markdown，可修改）">
                  <a-textarea v-model="form.description" :auto-size="{ minRows: 4, maxRows: 12 }" placeholder="缺陷内容" />
                </a-form-item>
              </a-col>
            </a-row>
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
.module-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}
</style>
