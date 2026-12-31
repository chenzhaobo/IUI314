<script setup lang="ts">
/**
 * 缺陷草稿工具栏：状态 / 域 / 来源 / 优先级 / 处理人 / 关键字筛选 +
 * 导出 / 重置 + 批量动作（提交灵基 / 验证 / 认领 / 不处理）。
 *
 * 只发事件，不直接请求；筛选变化由页面重置分页并走服务端查询。
 */
import type { DefectDomain, DefectPriority, DefectSource, DefectStatus } from '@/types/sechub-release'
import { computed } from 'vue'

import {
  DEFECT_DOMAIN_OPTIONS,
  DEFECT_HANDLER_NONE,
  DEFECT_PRIORITY_FILTER_OPTIONS,
  DEFECT_SOURCE_OPTIONS,
  DEFECT_STATUS_OPTIONS,
  DEFECT_TRIAGE_FILTER_OPTIONS,
} from '../../../composables/defectDraftRules'

const props = defineProps<{
  total: number
  handler: string
  handlerOptions: Array<{ value: string, label: string }>
  selectedCount: number
  canSubmitLingee: boolean
  actionLoading: boolean
  exporting: boolean
}>()

const emit = defineEmits<{
  (e: 'change'): void
  (e: 'search'): void
  (e: 'reset'): void
  (e: 'export'): void
  (e: 'handlerChange', value: string): void
  (e: 'batchSubmitLingee'): void
  (e: 'batchVerify'): void
  (e: 'batchClaim'): void
  (e: 'batchNofix'): void
}>()

const status = defineModel<'' | DefectStatus>('status', { default: '' })
const source = defineModel<'' | DefectSource>('source', { default: '' })
const domain = defineModel<'' | DefectDomain>('domain', { default: '' })
const priority = defineModel<'' | DefectPriority>('priority', { default: '' })
const triage = defineModel<string>('triage', { default: '' })
const keyword = defineModel<string>('keyword', { default: '' })

const handlerSelectOptions = computed(() => {
  const items = [...props.handlerOptions]
  const current = props.handler.trim()
  if (current && !items.some(item => item.value === current)) {
    items.push({
      value: current,
      label: current === DEFECT_HANDLER_NONE ? '未指定处理人' : current,
    })
  }
  return items
})

const batchDisabled = computed(() => !props.selectedCount || props.actionLoading)

function onHandlerChange(value: unknown) {
  emit('handlerChange', typeof value === 'string' ? value : '')
}
</script>

<template>
  <div class="defect-toolbar">
    <div class="toolbar-head">
      <div>
        <div class="section-title">
          缺陷草稿
        </div>
        <span class="hint">共 {{ total }} 条；复制标题 / 内容可直接粘贴到外部缺陷系统</span>
      </div>
      <a-space wrap :size="8">
        <a-select
          v-model="status"
          :options="DEFECT_STATUS_OPTIONS"
          allow-clear
          placeholder="状态"
          style="width: 130px"
          @change="emit('change')"
        />
        <a-select
          v-model="domain"
          :options="DEFECT_DOMAIN_OPTIONS"
          allow-clear
          placeholder="域"
          style="width: 110px"
          @change="emit('change')"
        />
        <a-select
          v-model="source"
          :options="DEFECT_SOURCE_OPTIONS"
          allow-clear
          placeholder="来源"
          style="width: 160px"
          @change="emit('change')"
        />
        <a-select
          v-model="priority"
          :options="DEFECT_PRIORITY_FILTER_OPTIONS"
          allow-clear
          placeholder="优先级"
          style="width: 140px"
          @change="emit('change')"
        />
        <a-select
          v-model="triage"
          :options="DEFECT_TRIAGE_FILTER_OPTIONS"
          allow-clear
          placeholder="关注状态"
          style="width: 190px"
          @change="emit('change')"
        />
        <a-select
          :model-value="handler"
          :options="handlerSelectOptions"
          allow-clear
          allow-search
          placeholder="处理人"
          style="width: 160px"
          @change="onHandlerChange"
        />
        <a-input-search
          v-model="keyword"
          allow-clear
          placeholder="编号 / 标题"
          style="width: 210px"
          @search="emit('search')"
        />
        <a-button @click="emit('reset')">
          重置
        </a-button>
        <a-button :loading="exporting" @click="emit('export')">
          导出 Markdown
        </a-button>
      </a-space>
    </div>
    <div class="batch-row">
      <a-space wrap :size="8">
        <a-button
          v-if="canSubmitLingee"
          size="small"
          :disabled="batchDisabled"
          @click="emit('batchSubmitLingee')"
        >
          提交灵基
        </a-button>
        <a-button size="small" :disabled="batchDisabled" @click="emit('batchVerify')">
          验证
        </a-button>
        <a-button size="small" :disabled="batchDisabled" @click="emit('batchClaim')">
          认领
        </a-button>
        <a-button size="small" status="warning" :disabled="batchDisabled" @click="emit('batchNofix')">
          不处理
        </a-button>
      </a-space>
      <span class="hint">已选 {{ selectedCount }} 条</span>
    </div>
  </div>
</template>

<style scoped>
.toolbar-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.batch-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 8px;
}
.section-title {
  color: var(--color-text-1);
  font-size: 14px;
  font-weight: 600;
}
.hint {
  color: var(--color-text-3);
  font-size: 12px;
}
</style>
