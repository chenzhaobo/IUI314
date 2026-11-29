/**
 * 表单概览筛选状态与级联选项。
 *
 * 两条独立链路：
 *   产品领域 → 业务领域 → 项目组
 *   云 → 应用 → 表单（远程搜索）
 * 选项全部来自实体元数据（/metadata/entity-meta/options），与表单宇宙同源。
 */
import { computed, reactive, ref } from 'vue'

import { ApiSysDictData } from '@/api/apis'
import { ApiMetadataEntityMeta } from '@/api/metadataApis'
import { getAction } from '@/hooks'

export interface FormOverviewFilterValues {
  product_line: string
  product_domain: string
  business_area: string
  project_group: string
  cloud: string
  app_number: string
  form_number: string
  verdict: string
  keyword: string
}

export interface SelectOption {
  value: string
  label: string
}

export const VERDICT_OPTIONS: SelectOption[] = [
  { value: '', label: '全部' },
  { value: 'pass', label: '通过' },
  { value: 'fail', label: '不通过' },
  { value: 'untested', label: '未测' },
]

const EMPTY_FILTERS: FormOverviewFilterValues = {
  product_line: '',
  product_domain: '',
  business_area: '',
  project_group: '',
  cloud: '',
  app_number: '',
  form_number: '',
  verdict: '',
  keyword: '',
}

type OptionLevel = 'product_domain' | 'business_area' | 'project_group' | 'cloud' | 'app' | 'form'
type LoadingKey = 'domain' | 'area' | 'group' | 'cloud' | 'app' | 'form'

export function useFormOverviewFilters() {
  const filters = ref<FormOverviewFilterValues>({ ...EMPTY_FILTERS })
  const productLineOptions = ref<SelectOption[]>([])
  const productDomainOptions = ref<SelectOption[]>([])
  const businessAreaOptions = ref<SelectOption[]>([])
  const projectGroupOptions = ref<SelectOption[]>([])
  const cloudOptions = ref<SelectOption[]>([])
  const appOptions = ref<SelectOption[]>([])
  const formOptions = ref<SelectOption[]>([])
  const loading = reactive<Record<LoadingKey, boolean>>({
    domain: false,
    area: false,
    group: false,
    cloud: false,
    app: false,
    form: false,
  })

  const seq: Record<LoadingKey, number> = { domain: 0, area: 0, group: 0, cloud: 0, app: 0, form: 0 }

  async function fetchOptions(level: OptionLevel, extra: Record<string, string | undefined>, keyword?: string): Promise<SelectOption[]> {
    const res = await getAction<SelectOption[]>(ApiMetadataEntityMeta.options, {
      level,
      product_line: filters.value.product_line || undefined,
      ...extra,
      keyword: keyword || undefined,
      limit: level === 'form' ? 200 : undefined,
    })
    return Array.isArray(res) ? res : []
  }

  async function loadOptions(key: LoadingKey, level: OptionLevel, extra: Record<string, string | undefined>, target: { value: SelectOption[] }, keyword?: string) {
    const ticket = ++seq[key]
    loading[key] = true
    try {
      const options = await fetchOptions(level, extra, keyword)
      if (seq[key] === ticket) {
        target.value = options
      }
    }
    finally {
      if (seq[key] === ticket) {
        loading[key] = false
      }
    }
  }

  function loadProductLines() {
    void getAction<Array<Record<string, string>>>(ApiSysDictData.getByType, { dict_type: 'perf_product_line' }).then((rows) => {
      productLineOptions.value = (Array.isArray(rows) ? rows : []).map(row => ({ value: row.dict_value, label: row.dict_label }))
    })
  }

  function domainExtra() {
    return {
      product_domain: filters.value.product_domain || undefined,
      business_area: filters.value.business_area || undefined,
      project_group: filters.value.project_group || undefined,
    }
  }

  function loadDomains() {
    return loadOptions('domain', 'product_domain', {}, productDomainOptions)
  }

  function loadAreas() {
    return loadOptions('area', 'business_area', { product_domain: filters.value.product_domain || undefined }, businessAreaOptions)
  }

  function loadGroups() {
    return loadOptions('group', 'project_group', {
      product_domain: filters.value.product_domain || undefined,
      business_area: filters.value.business_area || undefined,
    }, projectGroupOptions)
  }

  function loadClouds() {
    return loadOptions('cloud', 'cloud', domainExtra(), cloudOptions)
  }

  function loadApps() {
    return loadOptions('app', 'app', {
      ...domainExtra(),
      cloud: filters.value.cloud || undefined,
    }, appOptions)
  }

  function loadForms(keyword?: string) {
    return loadOptions('form', 'form', {
      ...domainExtra(),
      cloud: filters.value.cloud || undefined,
      app_number: filters.value.app_number || undefined,
    }, formOptions, keyword)
  }

  /** 下拉变更：清空下游字段并重拉对应选项；列表刷新由左树 extraParams 变化触发 */
  function handleChange(field: keyof FormOverviewFilterValues) {
    switch (field) {
      case 'product_line':
        filters.value.product_domain = ''
        filters.value.business_area = ''
        filters.value.project_group = ''
        filters.value.cloud = ''
        filters.value.app_number = ''
        filters.value.form_number = ''
        businessAreaOptions.value = []
        projectGroupOptions.value = []
        appOptions.value = []
        formOptions.value = []
        void loadDomains()
        void loadClouds()
        void loadForms()
        break
      case 'product_domain':
        filters.value.business_area = ''
        filters.value.project_group = ''
        projectGroupOptions.value = []
        void loadAreas()
        void loadGroups()
        void loadClouds()
        void loadApps()
        void loadForms()
        break
      case 'business_area':
        filters.value.project_group = ''
        void loadGroups()
        void loadClouds()
        void loadApps()
        void loadForms()
        break
      case 'project_group':
        void loadClouds()
        void loadApps()
        void loadForms()
        break
      case 'cloud':
        filters.value.app_number = ''
        filters.value.form_number = ''
        formOptions.value = []
        void loadApps()
        void loadForms()
        break
      case 'app_number':
        filters.value.form_number = ''
        void loadForms()
        break
      default:
        break
    }
  }

  function searchForms(keyword: string) {
    void loadForms(keyword)
  }

  function resetFilters() {
    filters.value = { ...EMPTY_FILTERS }
    businessAreaOptions.value = []
    projectGroupOptions.value = []
    appOptions.value = []
    formOptions.value = []
    void loadDomains()
    void loadClouds()
    void loadForms()
  }

  /** 左树跟随的查询条件：只含下拉维度，不含 verdict/keyword（避免逐字重拉树） */
  const treeExtraParams = computed<Record<string, string | undefined>>(() => ({
    product_domain: filters.value.product_domain || undefined,
    business_area: filters.value.business_area || undefined,
    project_group: filters.value.project_group || undefined,
    cloud: filters.value.cloud || undefined,
    app_number: filters.value.app_number || undefined,
    form_number: filters.value.form_number || undefined,
  }))

  loadProductLines()
  void loadDomains()
  void loadClouds()
  void loadForms()

  return {
    filters,
    productLineOptions,
    productDomainOptions,
    businessAreaOptions,
    projectGroupOptions,
    cloudOptions,
    appOptions,
    formOptions,
    loading,
    verdictOptions: VERDICT_OPTIONS,
    treeExtraParams,
    handleChange,
    searchForms,
    resetFilters,
  }
}
