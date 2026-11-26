/**
 * 新建自定义API测试任务：从 API 资产选择（默认）/ 粘贴导入，两模式互斥。
 *
 * 资产选择：环境必选 + 左树（depth=app）筛选 + 资产表受控多选；
 * 勾选跨页/跨筛选保留（只随环境切换清空），提交传 inventory_ids + env_id。
 * 粘贴导入：每行一个调用路径，后端在资产里精确匹配（自动补 /kapi），提交传 text。
 * 列表刷新由左树 select 事件驱动（与 ApiInventoryView 同范式），避免树/表重复请求。
 */
import type { ImportResult } from './customApiTaskTypes'
import { Message } from '@arco-design/web-vue'
import { computed, ref } from 'vue'

import { ApiMetadataInventory } from '@/api/metadataApis'
import { ApiPerfEnv } from '@/api/perfApis'
import { ApiSecCustomApiTask } from '@/api/sechubApis'
import { getAction, postAction, useGet } from '@/hooks'

export type CreateMode = 'inventory' | 'text'

export interface EnvOption {
  id: string
  env_name: string
  env_code?: string | null
}

/** API 资产行（/metadata/api-inventory/list，勾选提交只用 id） */
export interface InventoryRow {
  id: string
  call_path: string
  http_method: string | null
  name: string | null
  number: string | null
  app_number: string | null
  app_name: string | null
  api_version: string | null
  dev_mode_label: string | null
}

/** 左树选中节点（与 ApiInventoryTree 的 select 事件同形） */
export interface InventoryTreeScope {
  dimension: string
  kind: 'all' | 'group' | 'app' | 'api'
  code: string
  label: string
  appNumber: string
}

interface InventoryListData {
  list: InventoryRow[]
  total: number
}

interface EnvListData {
  list: EnvOption[]
}

/** 「未分类」哨兵：与后端 UNCLASSIFIED_FILTER 一致 */
const UNCLASSIFIED_FILTER = '__unclassified__'

function allScope(dimension: string): InventoryTreeScope {
  return { dimension, kind: 'all', code: '', label: '全部接口', appNumber: '' }
}

export function useCustomApiCreate(onCreated: (res: ImportResult) => void) {
  const visible = ref(false)
  const mode = ref<CreateMode>('inventory')
  const name = ref('')
  const submitting = ref(false)

  // ── 资产选择：环境 / 左树 / 资产表 ─────────────────
  const envId = ref('')
  const envOptions = ref<EnvOption[]>([])
  const envLoading = ref(false)
  const dimension = ref('app')
  const scope = ref<InventoryTreeScope>(allScope('app'))
  const keyword = ref('')
  const pageNum = ref(1)
  const pageSize = ref(20)
  /** 跨页保留的勾选行；selectedKeys 由它派生（受控多选） */
  const selectedRows = ref<InventoryRow[]>([])
  const selectedKeys = computed(() => selectedRows.value.map(row => row.id))

  /** 树节点 → 查询参数（应用优先；「未分类」走哨兵值，与 ApiInventoryView 同口径） */
  const scopeParams = computed(() => {
    const s = scope.value
    if (s.kind === 'app')
      return { app_number: s.code }
    if (s.kind === 'group') {
      if (s.code === UNCLASSIFIED_FILTER) {
        if (dimension.value === 'project_group')
          return { project_group: UNCLASSIFIED_FILTER }
        if (dimension.value === 'business_area')
          return { business_area: UNCLASSIFIED_FILTER }
        if (dimension.value === 'product_domain')
          return { product_domain: UNCLASSIFIED_FILTER }
        return {}
      }
      if (dimension.value === 'project_group')
        return { project_group: s.code }
      if (dimension.value === 'business_area')
        return { business_area: s.code }
      if (dimension.value === 'product_domain')
        return { product_domain: s.code }
      return { cloud: s.code }
    }
    return {}
  })

  const queryParams = computed(() => ({
    ...scopeParams.value,
    env_id: envId.value || undefined,
    page_num: pageNum.value,
    page_size: pageSize.value,
    keyword: keyword.value || undefined,
  }))
  const { isFetching: listLoading, data: listData, execute: fetchList } = useGet<InventoryListData>(
    ApiMetadataInventory.list,
    queryParams,
    { immediate: false },
  )
  const rows = computed(() => listData.value?.list ?? [])
  const pagination = computed(() => ({
    current: pageNum.value,
    pageSize: pageSize.value,
    total: listData.value?.total ?? 0,
    showTotal: true,
    showPageSize: true,
  }))

  // ── 粘贴导入 ───────────────────────────────────────
  const text = ref('')
  const inputLineCount = computed(() => text.value.split(/\r?\n/).filter(line => line.trim()).length)

  async function open() {
    mode.value = 'inventory'
    name.value = ''
    text.value = ''
    keyword.value = ''
    pageNum.value = 1
    selectedRows.value = []
    envId.value = ''
    scope.value = allScope(dimension.value)
    visible.value = true
    envLoading.value = true
    try {
      const res = await getAction<EnvListData>(ApiPerfEnv.getList, { page_num: 1, page_size: 100 })
      envOptions.value = res?.list ?? []
      if (envOptions.value.length)
        envId.value = envOptions.value[0].id
    }
    finally {
      envLoading.value = false
    }
  }

  /** 换环境：清空勾选与筛选；树随 envId 重拉后 emit select('all') 刷新列表 */
  function handleEnvChange() {
    selectedRows.value = []
    keyword.value = ''
    pageNum.value = 1
    scope.value = allScope(dimension.value)
  }

  function handleTreeSelect(s: InventoryTreeScope) {
    scope.value = s
    pageNum.value = 1
    fetchList()
  }

  function handleSearch() {
    pageNum.value = 1
    fetchList()
  }

  function handlePageChange(page: number) {
    pageNum.value = page
    fetchList()
  }

  function handlePageSizeChange(size: number) {
    pageSize.value = size
    pageNum.value = 1
    fetchList()
  }

  /** 跨页勾选：页外已选行原样保留，当前页按勾选事件增删 */
  function handleSelectionChange(keys: (string | number)[]) {
    const keySet = new Set(keys.map(String))
    const pageIds = new Set(rows.value.map(row => row.id))
    const kept = selectedRows.value.filter(row => !pageIds.has(row.id))
    const added = rows.value.filter(row => keySet.has(row.id))
    selectedRows.value = [...kept, ...added]
  }

  function clearSelection() {
    selectedRows.value = []
  }

  async function handleSubmit(): Promise<boolean> {
    if (mode.value === 'inventory') {
      if (!envId.value) {
        Message.warning('请选择测试环境')
        return false
      }
      if (!selectedRows.value.length) {
        Message.warning('请至少勾选一个 API')
        return false
      }
    }
    else if (!text.value.trim()) {
      Message.warning('请输入要测试的 API 调用路径（每行一个）')
      return false
    }
    submitting.value = true
    try {
      const payload = mode.value === 'inventory'
        ? { inventory_ids: selectedRows.value.map(row => row.id), env_id: envId.value, name: name.value.trim() || undefined }
        : { text: text.value, name: name.value.trim() || undefined }
      const res = await postAction<ImportResult>(ApiSecCustomApiTask.import, payload)
      if (res === null)
        return false
      visible.value = false
      onCreated(res)
      return true
    }
    finally {
      submitting.value = false
    }
  }

  return {
    visible,
    mode,
    name,
    submitting,
    envId,
    envOptions,
    envLoading,
    dimension,
    keyword,
    rows,
    listLoading,
    pagination,
    selectedRows,
    selectedKeys,
    text,
    inputLineCount,
    open,
    handleEnvChange,
    handleTreeSelect,
    handleSearch,
    handlePageChange,
    handlePageSizeChange,
    handleSelectionChange,
    clearSelection,
    handleSubmit,
  }
}
