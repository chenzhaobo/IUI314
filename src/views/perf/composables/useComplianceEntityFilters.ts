/**
 * 达标率看板的云 / 应用 / 表单三级过滤。
 *
 * 选项按当前产品线与周期从后端维度接口取：
 *   level=cloud → 云
 *   level=app&cloud_number=… → 该云下应用（不带云则回退应用目录全量）
 *   level=form&app_number=… → 该应用下表单
 * 表单选项走远程搜索（limit 500），应用/云量级小，客户端搜索即可。
 */
import { computed, onUnmounted, ref, watch, type Ref } from 'vue'
import { ApiPerfCompliance, type DimensionOption } from '@/api/perfApis'
import { useGet } from '@/hooks'

const FORM_OPTION_LIMIT = 500
const SEARCH_DEBOUNCE_MS = 300

interface UseComplianceEntityFiltersOptions {
  productLine: Ref<string>
  periodType: Ref<string>
  selectedPeriod: Ref<string>
  /** 与看板同口径的维度过滤（产品领域/客户/版本/需要处理等），用于收窄选项 */
  filters?: () => Record<string, string>
  /** 任一实体过滤变化后触发页面重载 */
  onChange?: () => void
}

export function useComplianceEntityFilters(options: UseComplianceEntityFiltersOptions) {
  const { productLine, periodType, selectedPeriod, filters, onChange } = options

  const cloudNumber = ref('')
  const appNumber = ref('')
  const formId = ref('')

  const cloudOptions = ref<DimensionOption[]>([])
  const appOptions = ref<DimensionOption[]>([])
  const formOptions = ref<DimensionOption[]>([])

  const toOptions = (data: DimensionOption[] | undefined): DimensionOption[] => (Array.isArray(data) ? data : [])
  const periodParams = () => (selectedPeriod.value ? { period_type: periodType.value, period: selectedPeriod.value } : {})

  const cloudPayload = ref<Record<string, unknown>>({})
  const cloudFetch = useGet<DimensionOption[]>(ApiPerfCompliance.dimensionOptions, cloudPayload, {
    immediate: false,
    onSuccess(d) { cloudOptions.value = toOptions(d) },
  })
  const fetchClouds = cloudFetch.execute
  const cloudLoading = cloudFetch.isFetching

  const appPayload = ref<Record<string, unknown>>({})
  const appFetch = useGet<DimensionOption[]>(ApiPerfCompliance.dimensionOptions, appPayload, {
    immediate: false,
    onSuccess(d) { appOptions.value = toOptions(d) },
  })
  const fetchApps = appFetch.execute
  const appLoading = appFetch.isFetching

  const formPayload = ref<Record<string, unknown>>({})
  const formFetch = useGet<DimensionOption[]>(ApiPerfCompliance.dimensionOptions, formPayload, {
    immediate: false,
    onSuccess(d) { formOptions.value = toOptions(d) },
  })
  const fetchForms = formFetch.execute
  const formLoading = formFetch.isFetching

  function loadClouds() {
    if (!selectedPeriod.value)
      return
    // 连续切换时取消旧请求，避免慢的初始结果覆盖新筛选
    cloudFetch.abort()
    cloudPayload.value = { level: 'cloud', product_line: productLine.value, ...periodParams(), ...filters?.() }
    fetchClouds()
  }

  function loadApps() {
    if (!selectedPeriod.value)
      return
    appFetch.abort()
    appPayload.value = {
      level: 'app',
      product_line: productLine.value,
      ...periodParams(),
      ...filters?.(),
      ...(cloudNumber.value ? { cloud_number: cloudNumber.value } : {}),
    }
    fetchApps()
  }

  function loadForms(keyword = '') {
    if (!selectedPeriod.value) {
      formOptions.value = []
      return
    }
    // 表单全量查询较慢；搜索时取消上一条，防止初始列表晚到覆盖搜索结果
    formFetch.abort()
    formPayload.value = {
      level: 'form',
      product_line: productLine.value,
      ...periodParams(),
      ...filters?.(),
      ...(cloudNumber.value ? { cloud_number: cloudNumber.value } : {}),
      ...(appNumber.value ? { app_number: appNumber.value } : {}),
      keyword: keyword.trim(),
      limit: FORM_OPTION_LIMIT,
    }
    fetchForms()
  }

  // 产品线/周期切换：实体筛选项和选项都重新来，避免旧周期/旧产品线的值残留
  watch([productLine, selectedPeriod], () => {
    cloudNumber.value = ''
    appNumber.value = ''
    formId.value = ''
    appOptions.value = []
    formOptions.value = []
    cloudOptions.value = []
    // 云/表单选项改为打开下拉时再查：空条件查全部表单要扫整个周期，
    // 放在首屏会和 tree/drill 抢连接，正是“繁忙”的主要来源。
    loadApps()
  }, { immediate: true })

  function onCloudPopupVisible(visible: boolean) {
    if (visible && cloudOptions.value.length === 0)
      loadClouds()
  }

  function onFormPopupVisible(visible: boolean) {
    if (visible && formOptions.value.length === 0)
      loadForms()
  }

  function onCloudChange() {
    appNumber.value = ''
    formId.value = ''
    appOptions.value = []
    formOptions.value = []
    loadApps()
    onChange?.()
  }

  function onAppChange() {
    formId.value = ''
    formOptions.value = []
    loadForms()
    onChange?.()
  }

  function onFormChange() {
    onChange?.()
  }

  let formTimer: ReturnType<typeof setTimeout> | null = null
  function searchFormOptions(keyword: string) {
    if (formTimer)
      clearTimeout(formTimer)
    formTimer = setTimeout(() => loadForms(keyword), SEARCH_DEBOUNCE_MS)
  }

  onUnmounted(() => {
    if (formTimer)
      clearTimeout(formTimer)
  })

  function reset() {
    cloudNumber.value = ''
    appNumber.value = ''
    formId.value = ''
    appOptions.value = []
    formOptions.value = []
  }

  /** 维度过滤变化后按同口径重载三级选项（保留当前选择） */
  function reloadOptions() {
    // 下拉还没打开过就不必为它扫周期
    if (cloudOptions.value.length)
      loadClouds()
    loadApps()
    if (appNumber.value)
      loadForms()
  }

  function params(): Record<string, string> {
    const out: Record<string, string> = {}
    if (cloudNumber.value)
      out.cloud_number = cloudNumber.value
    if (appNumber.value)
      out.app_number = appNumber.value
    if (formId.value)
      out.form_id = formId.value
    return out
  }

  const loading = computed(() => cloudLoading.value || appLoading.value || formLoading.value)

  return {
    cloudNumber,
    appNumber,
    formId,
    cloudOptions,
    appOptions,
    formOptions,
    cloudLoading,
    appLoading,
    formLoading,
    loading,
    onCloudChange,
    onAppChange,
    onFormChange,
    onCloudPopupVisible,
    onFormPopupVisible,
    searchFormOptions,
    reset,
    reloadOptions,
    params,
  }
}
