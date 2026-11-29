<script setup lang="ts">
/** 表单概览筛选条：仅展示与触发事件，级联逻辑在 useFormOverviewFilters */
import type { FormOverviewFilterValues, SelectOption } from '../composables/useFormOverviewFilters'

defineProps<{
  productLineOptions: SelectOption[]
  productDomainOptions: SelectOption[]
  businessAreaOptions: SelectOption[]
  projectGroupOptions: SelectOption[]
  cloudOptions: SelectOption[]
  appOptions: SelectOption[]
  formOptions: SelectOption[]
  verdictOptions: SelectOption[]
  loading: Record<string, boolean>
}>()

const emit = defineEmits<{
  (e: 'change', field: string): void
  (e: 'search'): void
  (e: 'reset'): void
  (e: 'formSearch', keyword: string): void
}>()

const model = defineModel<FormOverviewFilterValues>({ required: true })
</script>

<template>
  <div class="filter-bar">
    <div class="f-mid">
      <a-select
        v-model="model.product_line"
        placeholder="产品线"
        allow-clear
        @change="emit('change', 'product_line')"
      >
        <a-option v-for="option in productLineOptions" :key="option.value" :value="option.value">
          {{ option.label }}
        </a-option>
      </a-select>
    </div>
    <div class="f-mid">
      <a-select
        v-model="model.product_domain"
        placeholder="产品领域"
        allow-clear
        @change="emit('change', 'product_domain')"
      >
        <a-option v-for="option in productDomainOptions" :key="option.value" :value="option.value">
          {{ option.label }}
        </a-option>
      </a-select>
    </div>
    <div class="f-mid">
      <a-select
        v-model="model.business_area"
        placeholder="业务领域"
        allow-clear
        @change="emit('change', 'business_area')"
      >
        <a-option v-for="option in businessAreaOptions" :key="option.value" :value="option.value">
          {{ option.label }}
        </a-option>
      </a-select>
    </div>
    <div class="f-mid">
      <a-select
        v-model="model.project_group"
        placeholder="项目组"
        allow-clear
        allow-search
        @change="emit('change', 'project_group')"
      >
        <a-option v-for="option in projectGroupOptions" :key="option.value" :value="option.value">
          {{ option.label }}
        </a-option>
      </a-select>
    </div>
    <div class="f-mid">
      <a-select
        v-model="model.cloud"
        placeholder="云"
        allow-clear
        allow-search
        @change="emit('change', 'cloud')"
      >
        <a-option v-for="option in cloudOptions" :key="option.value" :value="option.value">
          {{ option.label }}
        </a-option>
      </a-select>
    </div>
    <div class="f-mid">
      <a-select
        v-model="model.app_number"
        placeholder="应用"
        allow-clear
        allow-search
        @change="emit('change', 'app_number')"
      >
        <a-option v-for="option in appOptions" :key="option.value" :value="option.value">
          {{ option.label }}
        </a-option>
      </a-select>
    </div>
    <div class="f-wide">
      <a-select
        v-model="model.form_number"
        placeholder="表单"
        allow-clear
        allow-search
        :loading="loading.form"
        @change="emit('change', 'form_number')"
        @search="emit('formSearch', $event)"
      >
        <a-option v-for="option in formOptions" :key="option.value" :value="option.value">
          {{ option.label }}
        </a-option>
      </a-select>
    </div>
    <div class="f-mid">
      <a-select
        v-model="model.verdict"
        placeholder="测试结论"
        @change="emit('change', 'verdict')"
      >
        <a-option v-for="option in verdictOptions" :key="option.value" :value="option.value">
          {{ option.label }}
        </a-option>
      </a-select>
    </div>
    <div class="f-wide">
      <a-input
        v-model="model.keyword"
        placeholder="表单编码 / 名称"
        allow-clear
        @press-enter="emit('search')"
        @clear="emit('search')"
      />
    </div>
    <a-button type="primary" @click="emit('search')">
      查询
    </a-button>
    <a-button @click="emit('reset')">
      重置
    </a-button>
  </div>
</template>

<style scoped>
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.f-mid {
  width: 140px;
}

.f-wide {
  width: 200px;
}

/* Arco 的 Input / Select 是 inheritAttrs: false，宽度必须落在包裹 div 上 */
.filter-bar > div :deep(.arco-select),
.filter-bar > div :deep(.arco-input-wrapper) {
  width: 100%;
}
</style>
