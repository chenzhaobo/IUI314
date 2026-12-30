import type { LingeeMetaListResult, LingeeSubmitPayload, LingeeSubmitResult } from '@/api/lingeeApis'
import { Message } from '@arco-design/web-vue'
import { computed, reactive, ref } from 'vue'
import { ApiLingee } from '@/api/lingeeApis'
import { getAction, isRequestFailed, usePost } from '@/hooks'

export interface LingeeSubmitTarget {
  defectId: string
  reportId?: string
  code?: string
  title?: string
  appName?: string
}

export interface LingeeModuleOption {
  id: string
  name: string
  code: string
}

interface SubmitFormState {
  title: string
  description: string
  module_id: string
  module_name: string
  assignee_no: string
  creator_no: string
  modifier_no: string
  iteration: string
  dataenv: string
  discoverystage: string
  bugsource: string
  bugtype: string
  priority: string
}

function emptyForm(): SubmitFormState {
  return {
    title: '',
    description: '',
    module_id: '',
    module_name: '',
    assignee_no: '',
    creator_no: '',
    modifier_no: '',
    iteration: '',
    dataenv: '',
    discoverystage: '',
    bugsource: '',
    bugtype: '',
    priority: '',
  }
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message)
    return error.message
  return fallback
}

function readText(item: Record<string, unknown>, key: string): string {
  const value = item[key]
  return value === null || value === undefined ? '' : String(value)
}

export function useLingeeSubmitModal(onSubmitted: (result: LingeeSubmitResult) => void) {
  const visible = ref(false)
  const loading = ref(false)
  const submitting = ref(false)
  const searchingModules = ref(false)
  const failed = ref(false)
  const previewError = ref('')
  const submitError = ref('')
  const current = ref<LingeeSubmitTarget | null>(null)
  const preview = ref<LingeeSubmitResult | null>(null)
  const moduleKeyword = ref('')
  const moduleOptions = ref<LingeeModuleOption[]>([])
  const form = reactive<SubmitFormState>(emptyForm())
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

  function fieldText(key: string): string {
    const fields = preview.value?.mapped_fields
    if (!fields)
      return ''
    const value = fields[key]
    return value === null || value === undefined ? '' : String(value)
  }

  function populateForm(target: LingeeSubmitTarget) {
    const result = preview.value
    form.title = fieldText('name') || target.title || ''
    form.description = fieldText('description')
    form.module_id = result?.module_id || fieldText('module')
    form.module_name = result?.module_name || ''
    form.assignee_no = result?.assignee_no || fieldText('assignee')
    form.creator_no = fieldText('creator')
    form.modifier_no = fieldText('modifier')
    form.iteration = fieldText('iteration')
    form.dataenv = fieldText('dataenv')
    form.discoverystage = fieldText('discoverystage')
    form.bugsource = fieldText('bugsource')
    form.bugtype = fieldText('bugtype')
    form.priority = fieldText('priority')
    moduleKeyword.value = target.appName || form.module_name || ''
    moduleOptions.value = form.module_id
      ? [{ id: form.module_id, name: form.module_name, code: '' }]
      : []
  }

  function buildPreviewPayload(target: LingeeSubmitTarget): LingeeSubmitPayload {
    return {
      source_type: 'sec_defect',
      source_id: target.defectId,
      report_id: target.reportId || undefined,
      dry_run: true,
    }
  }

  function buildConfirmPayload(target: LingeeSubmitTarget): LingeeSubmitPayload {
    return {
      source_type: 'sec_defect',
      source_id: target.defectId,
      report_id: target.reportId || undefined,
      env_code: preview.value?.env_code,
      dry_run: false,
      title: form.title.trim(),
      description: form.description.trim(),
      module_id: form.module_id.trim() || undefined,
      module_name: form.module_name.trim() || undefined,
      assignee_no: form.assignee_no.trim() || undefined,
      creator_no: form.creator_no.trim() || undefined,
      modifier_no: form.modifier_no.trim() || undefined,
      iteration: form.iteration.trim(),
      dataenv: form.dataenv.trim(),
      discoverystage: form.discoverystage.trim(),
      bugsource: form.bugsource.trim(),
      bugtype: form.bugtype.trim(),
      priority: form.priority.trim(),
    }
  }

  async function searchModules(silent = false) {
    if (!preview.value?.env_code) {
      if (!silent)
        Message.warning('缺少目标环境，无法查询灵基模块')
      return
    }
    searchingModules.value = true
    try {
      const data = await getAction<LingeeMetaListResult>(ApiLingee.metaModules, {
        env_code: preview.value.env_code,
        keyword: moduleKeyword.value.trim() || undefined,
      })
      if (!data)
        return
      const options = (data.items || [])
        .map(item => ({
          id: readText(item, 'id'),
          name: readText(item, 'name'),
          code: readText(item, 'code'),
        }))
        .filter(item => item.id)
      if (form.module_id && !options.some(item => item.id === form.module_id))
        options.unshift({ id: form.module_id, name: form.module_name, code: '' })
      moduleOptions.value = options
      if (!silent && !options.length)
        Message.warning('未查询到灵基模块，请调整关键字')
    }
    finally {
      searchingModules.value = false
    }
  }

  function onModuleChange(value: unknown) {
    const option = moduleOptions.value.find(item => item.id === String(value || ''))
    form.module_id = option?.id || ''
    form.module_name = option?.name || ''
  }

  async function open(target: LingeeSubmitTarget) {
    current.value = target
    preview.value = null
    failed.value = false
    previewError.value = ''
    submitError.value = ''
    moduleKeyword.value = target.appName || ''
    moduleOptions.value = []
    Object.assign(form, emptyForm())
    visible.value = true
    loading.value = true
    try {
      payload.value = buildPreviewPayload(target)
      await executeSubmit()
      if (isRequestFailed(submitData.value)) {
        failed.value = true
        previewError.value = errorMessage(submitRequestError.value, '预检失败，请检查灵基对接配置（凭证、项目组工作区映射、人员工号映射）')
        return
      }
      preview.value = submitData.value as LingeeSubmitResult
      populateForm(target)
      if (preview.value.status !== 'already_submitted')
        void searchModules(true)
    }
    finally {
      loading.value = false
    }
  }

  async function confirmSubmit() {
    const target = current.value
    if (!target || !preview.value || preview.value.status === 'already_submitted')
      return
    if (!form.title.trim()) {
      Message.warning('缺陷标题不能为空')
      return
    }
    if (!form.description.trim()) {
      Message.warning('缺陷内容不能为空')
      return
    }
    if (!form.module_id.trim()) {
      Message.warning('请选择灵基模块')
      return
    }
    submitting.value = true
    try {
      payload.value = buildConfirmPayload(target)
      await executeSubmit()
      if (isRequestFailed(submitData.value)) {
        submitError.value = errorMessage(submitRequestError.value, '提交灵基失败')
        return
      }
      const result = submitData.value as LingeeSubmitResult
      Message.success(result.dmp_number ? `已提交灵基：${result.dmp_number}` : '已提交灵基')
      visible.value = false
      onSubmitted(result)
    }
    finally {
      submitting.value = false
    }
  }

  return {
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
  }
}
