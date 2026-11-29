<script setup lang="ts">
import type { SuiteScopeDimension } from '../../composables/suiteScope'
/**
 * 回归套件范围选择器：单维度 + 多值。
 *
 * 只负责产生 scope JSON（suite_scope + 高级参数）；case_pool/form_ids 由后端
 * 在套件触发时按各绑定环境解析。旧版 scope 不含 suite_scope 时原样保留。
 */
import { Message } from '@arco-design/web-vue'

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ApiMetadataEntityMeta } from '@/api/metadataApis'
import { getAction } from '@/hooks'
import { FORM_SCOPE_TEST_TYPES } from '../../composables/scanTaskMeta'
import {
  advancedHasKey,
  buildSuiteScope,
  parseSuiteScope,
  SUITE_SCOPE_DIMENSIONS,

} from '../../composables/suiteScope'

interface ScopeOption {
  value: string
  label: string
}

const props = withDefaults(defineProps<{
  scope?: string
  productLine: string
  testTypes: string[]
  /** 发版回归套件：范围由发版检查维护 */
  readonly?: boolean
}>(), { scope: '', readonly: false })

const dimension = ref<SuiteScopeDimension | ''>('')
const values = ref<string[]>([])
const advancedText = ref('')
const legacyRaw = ref('')
const scopeError = ref('')
const advancedKeys = ref<string[]>([])
const optionLoading = ref(false)
const options = ref<ScopeOption[]>([])

const optionLabels = new Map<string, string>()
let optionSeq = 0
let searchTimer: ReturnType<typeof setTimeout> | undefined

const displayOptions = computed<ScopeOption[]>(() => {
  const merged = new Map<string, ScopeOption>()
  for (const option of options.value) {
    merged.set(option.value, option)
  }
  for (const value of values.value) {
    if (!merged.has(value) && optionLabels.has(value)) {
      merged.set(value, { value, label: optionLabels.get(value) || value })
    }
  }
  return [...merged.values()]
})

const hasFormTests = computed(() => props.testTypes.some(type => FORM_SCOPE_TEST_TYPES.includes(type)))
const hasApiCases = computed(() => props.testTypes.some(type => type === 'api' || type === 'script'))
const hasFormIds = computed(() => Boolean(legacyRaw.value) || advancedHasKey(advancedText.value, 'form_ids'))
const hasCasePool = computed(() => advancedHasKey(advancedText.value, 'case_pool'))
const showFormWarning = computed(() => hasFormTests.value && !dimension.value && !hasFormIds.value)
const showCasePoolWarning = computed(() => hasApiCases.value && !dimension.value && !hasCasePool.value)
const showApiHint = computed(() => hasApiCases.value && Boolean(dimension.value))

function syncFromScope(raw?: string | null) {
  const parsed = parseSuiteScope(raw)
  dimension.value = parsed.dimension
  values.value = parsed.values
  advancedText.value = parsed.advancedText
  legacyRaw.value = parsed.legacyRaw
  scopeError.value = ''
  advancedKeys.value = parsed.advancedText || parsed.legacyRaw ? ['advanced'] : []
  optionLabels.clear()
  options.value = []
  if (parsed.dimension) {
    void loadOptions()
  }
}

watch(
  () => props.scope,
  value => syncFromScope(value),
  { immediate: true },
)

watch(
  () => props.productLine,
  () => {
    if (!dimension.value) {
      return
    }
    clearTimeout(searchTimer)
    if (values.value.length) {
      Message.info('产品线已切换，请重新选择范围值')
    }
    values.value = []
    options.value = []
    optionLabels.clear()
    void loadOptions()
  },
)

async function loadOptions(keyword = '') {
  const level = dimension.value
  if (!level || props.readonly) {
    return
  }
  const ticket = ++optionSeq
  optionLoading.value = true
  try {
    const res = await getAction<ScopeOption[]>(ApiMetadataEntityMeta.options, {
      level,
      product_line: props.productLine || undefined,
      keyword: level === 'form' ? keyword.trim() || undefined : undefined,
      limit: level === 'form' ? 200 : undefined,
    })
    if (ticket !== optionSeq) {
      return
    }
    const list = Array.isArray(res) ? res : []
    options.value = list
    for (const option of list) {
      optionLabels.set(option.value, option.label)
    }
  }
  finally {
    if (ticket === optionSeq) {
      optionLoading.value = false
    }
  }
}

function handleDimensionChange() {
  clearTimeout(searchTimer)
  values.value = []
  options.value = []
  optionLabels.clear()
  scopeError.value = ''
  if (dimension.value) {
    void loadOptions()
  }
}

function handleOptionSearch(keyword: string) {
  if (dimension.value !== 'form') {
    return
  }
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    void loadOptions(keyword)
  }, 300)
}

function validateAdvanced() {
  const result = buildSuiteScope({
    dimension: dimension.value,
    values: values.value,
    advancedText: advancedText.value,
    legacyRaw: legacyRaw.value,
  })
  scopeError.value = result.error || ''
}

function buildScope() {
  if (props.readonly) {
    return { value: props.scope?.trim() || null, error: null }
  }
  const result = buildSuiteScope({
    dimension: dimension.value,
    values: values.value,
    advancedText: advancedText.value,
    legacyRaw: legacyRaw.value,
  })
  scopeError.value = result.error || ''
  return result
}

defineExpose({ buildScope })

onBeforeUnmount(() => clearTimeout(searchTimer))
</script>

<template>
  <div class="suite-scope">
    <template v-if="readonly">
      <a-alert type="warning" :show-icon="true">
        发版回归套件（RELEASE-*）的范围由发版检查维护，此处只读；修改可能影响发版计划。
      </a-alert>
      <a-textarea :model-value="scope || ''" readonly :auto-size="{ minRows: 2, maxRows: 4 }" />
    </template>

    <template v-else>
      <a-form-item label="范围维度">
        <a-select v-model="dimension" @change="handleDimensionChange">
          <a-option value="">
            不限定（沿用高级参数）
          </a-option>
          <a-option v-for="item in SUITE_SCOPE_DIMENSIONS" :key="item.value" :value="item.value">
            {{ item.label }}
          </a-option>
        </a-select>
      </a-form-item>

      <a-form-item v-if="dimension" label="范围值" required>
        <a-select
          v-model="values"
          multiple
          allow-search
          :loading="optionLoading"
          :max-tag-count="4"
          @search="handleOptionSearch"
        >
          <a-option v-for="option in displayOptions" :key="option.value" :value="option.value">
            {{ option.label }}
          </a-option>
        </a-select>
        <template #extra>
          选项按产品线当前已同步环境生成；触发套件时按各绑定环境解析范围，表单类测试每环境最多解析 50 个表单（注入默认 3 个）。
        </template>
      </a-form-item>

      <a-alert v-if="showFormWarning" type="warning" :show-icon="true" class="scope-alert">
        已选表单类测试但未设置范围：表单测试不会执行。请选择范围维度，或在高级参数里配置 form_ids。
      </a-alert>
      <a-alert v-if="showCasePoolWarning" type="warning" :show-icon="true" class="scope-alert">
        已选 API/脚本测试但未设置范围：套件任务自身没有用例，用例池可能为空。请选择范围维度或高级参数配置 case_pool。
      </a-alert>
      <a-alert v-if="showApiHint" type="info" :show-icon="true" class="scope-alert">
        API/脚本用例会按所选范围收敛；选云/应用/表单时，API 用例按对应归属精确过滤。
      </a-alert>

      <a-collapse v-model:active-key="advancedKeys" class="scope-advanced">
        <a-collapse-item key="advanced" header="高级参数（并发 / 上限 / 旧版范围）">
          <a-textarea
            v-if="legacyRaw && !dimension"
            :model-value="legacyRaw"
            readonly
            :auto-size="{ minRows: 2, maxRows: 5 }"
          />
          <a-textarea
            v-else
            v-model="advancedText"
            placeholder="如 {&quot;api_anon_limit&quot;: 500, &quot;form_concurrency&quot;: 3}"
            :auto-size="{ minRows: 3, maxRows: 8 }"
            @blur="validateAdvanced"
          />
          <div class="scope-hint">
            <template v-if="legacyRaw && !dimension">
              旧版 scope 不是 JSON，保存时原样保留；选择范围维度后会替换旧范围。
            </template>
            <template v-else-if="dimension">
              选定维度后，case_pool / form_ids 由后端按环境生成，这里不需要填写。
            </template>
            <template v-else>
              不选维度时，范围完全由这里的旧版/自定义 JSON 决定。
            </template>
          </div>
        </a-collapse-item>
      </a-collapse>

      <div v-if="scopeError" class="scope-error">
        {{ scopeError }}
      </div>
    </template>
  </div>
</template>

<style scoped>
.suite-scope {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.scope-alert {
  margin-bottom: 2px;
}

.scope-advanced {
  margin-top: 2px;
}

.scope-hint {
  margin-top: 6px;
  color: var(--color-text-3);
  font-size: 12px;
}

.scope-error {
  color: rgb(var(--red-6));
  font-size: 12px;
}
</style>
