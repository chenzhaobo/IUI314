<script setup lang="ts">
/**
 * API 清单维度树（左树）
 *
 * 数据：GET /metadata/api-inventory/tree?dimension=&env_id=&product_line=&depth=&source=
 *   · 两层（depth=app，默认）：维度值（云/项目组/业务领域/产品领域）→ 应用
 *   · 三层（depth=api）：维度值 → 应用 → **API 叶子**（{code: call_path, name, api_count}），
 *     供「API测试用例 / API测试结果」按 API 过滤；source=cases 计数=用例数、results=结果数
 *
 * 只负责渲染与选中；选中结果用 `select` 事件抛出规范化描述，查询参数由页面自己拼 ——
 * 各页的 scope 语义不同（清单页按应用过滤、用例页按 api_path 过滤）。
 */
import { computed, ref, watch } from 'vue'

import { ApiMetadataInventory } from '@/api/metadataApis'
import { getAction } from '@/hooks'

/** 选中节点的规范化描述 */
interface TreeScope {
  dimension: string
  kind: 'all' | 'group' | 'app' | 'api'
  /** 维度值 / 应用编码 / 调用路径（按 kind 取义） */
  code: string
  /** 展示名（面包屑/提示用） */
  label: string
  /** API 叶子所属应用编码（kind=api/case 时有值） */
  appNumber: string
}

/** 用例叶子选中（仅测试结果树会下发 cases） */
interface CaseTreeScope {
  dimension: string
  kind: 'case'
  caseId: string
  apiPath: string
  appNumber: string
  label: string
}

const props = withDefaults(defineProps<{
  /** app / project_group / business_area / product_domain */
  dimension: string
  depth?: 'app' | 'api'
  /** depth=api 时的计数口径：cases / results */
  source?: string
  /** 已同步的测试环境；缺省由后端挑「已有数据的环境」 */
  envId?: string
  productLine?: string
  /** 产品领域筛选（与右表同口径） */
  productDomain?: string
  /** 业务领域筛选（与右表同口径） */
  businessArea?: string
  /** 覆盖口径：只统计可访问接口并按路径+方法去重（API 资产与接口覆盖一致） */
  coverageScope?: boolean
  /** 换数据源：返回结构须与 /metadata/api-inventory/tree 一致（如自定义API测试的任务树）；缺省 = 清单树 */
  endpoint?: string
  /** 附加查询参数（如 { task_id }），变化时重新拉取 */
  extraParams?: Record<string, string | undefined>
  /** 空闲：不请求、清空树，只显示 emptyText（如「未选任务」） */
  idle?: boolean
  emptyText?: string
  /** 根节点标题（默认「全部接口」）；任务内树传「任务内接口」以区分全局口径 */
  rootLabel?: string
  /** API 叶子标题附带调用路径（测试结果页要求「名称 + URI」） */
  showApiUri?: boolean
}>(), { depth: 'app', source: '', envId: '', productLine: '', productDomain: '', businessArea: '', coverageScope: false, endpoint: '', extraParams: () => ({}), idle: false, emptyText: '暂无数据', rootLabel: '全部接口', showApiUri: false })

const emit = defineEmits<{
  (e: 'select', scope: TreeScope): void
  (e: 'selectCase', scope: CaseTreeScope): void
}>()

/** 「未分类」哨兵：库里没有归属（如应用没绑定项目组）的接口归到这一组。
 *  值必须与后端 `service::metadata::api_inventory::UNCLASSIFIED_FILTER` 一致。 */
const UNCLASSIFIED_FILTER = '__unclassified__'

const loading = ref(false)
const envName = ref('')
const groups = ref<any[]>([])
const unclassified = ref<any[]>([])
const totalApis = ref(0)
const selectedKeys = ref<string[]>(['all'])
// 根节点默认展开：否则页面只看到「全部接口（N）」，会误以为左树没有数据。
// 只展开根，维度分组仍由用户按需展开，避免一屏灌入上百个应用。
const expandedKeys = ref<(string | number)[]>(['all'])

function handleExpand(keys: (string | number)[]) {
  expandedKeys.value = keys
}

/** 应用节点下的 API 叶子；字段名以后端为准，多写几个兜底避免树空白 */
function apiLeavesOf(app: any): any[] {
  const raw = app.apis || app.api_list || app.children || []
  return Array.isArray(raw) ? raw : []
}

function buildAppNode(a: any, prefix: string) {
  const node: any = {
    key: `${prefix}${a.app_number}`,
    title: `${a.app_number || '未归属'} ${a.app_name || ''}（${a.api_count || 0}）`,
    appNumber: a.app_number || '',
  }
  const leaves = apiLeavesOf(a)
  if (leaves.length) {
    node.children = leaves.map((api: any) => {
      const label = props.showApiUri && api.name && api.name !== api.code
        ? `${api.name} ${api.code}`
        : (api.name || api.code)
      const apiNode: any = {
        key: `p:${api.code}`,
        title: `${label}（${api.api_count || 0}）`,
        appNumber: a.app_number || '',
      }
      const cases = Array.isArray(api.cases) ? api.cases : []
      if (cases.length) {
        apiNode.children = cases.map((item: any) => ({
          key: `c:${item.id}`,
          title: `${item.case_code || item.title || item.id}${item.needs_revalidation ? ' [需重验]' : ''}`,
          isLeaf: true,
          appNumber: a.app_number || '',
          apiPath: api.code,
          caseId: item.id,
        }))
      }
      else {
        apiNode.isLeaf = true
      }
      return apiNode
    })
  }
  else {
    node.isLeaf = true
  }
  return node
}

const treeData = computed(() => {
  const root: any = {
    key: 'all',
    title: `${props.rootLabel}（${totalApis.value}）`,
    children: [] as any[],
  }
  for (const g of groups.value) {
    root.children.push({
      key: `g:${g.code}`,
      title: `${g.name || g.code}（${g.api_count || 0}）`,
      children: (g.apps || []).map((a: any) => buildAppNode(a, 'a:')),
    })
  }
  if (unclassified.value.length) {
    const count = unclassified.value.reduce((s: number, u: any) => s + (u.api_count || 0), 0)
    root.children.push({
      key: `g:${UNCLASSIFIED_FILTER}`,
      title: `未分类（${count}）`,
      children: unclassified.value.map((a: any) => buildAppNode(a, 'a:')),
    })
  }
  return [root]
})

function findApiNode(callPath: string) {
  for (const g of [...groups.value, ...unclassified.value]) {
    for (const a of g.apps || []) {
      const hit = apiLeavesOf(a).find((api: any) => api.code === callPath)
      if (hit)
        return { api: hit, app: a, group: g }
    }
  }
  return null
}

function findCaseNode(caseId: string) {
  for (const g of [...groups.value, ...unclassified.value]) {
    for (const a of g.apps || []) {
      for (const api of apiLeavesOf(a)) {
        const hit = (Array.isArray(api.cases) ? api.cases : []).find((item: any) => item.id === caseId)
        if (hit)
          return { item: hit, api, app: a, group: g }
      }
    }
  }
  return null
}

function scopeOf(key: string): TreeScope {
  const dimension = props.dimension
  if (key.startsWith('p:')) {
    const code = key.slice(2)
    const hit = findApiNode(code)
    return {
      dimension,
      kind: 'api',
      code,
      label: hit?.api?.name || code,
      appNumber: hit?.app?.app_number || '',
    }
  }
  if (key.startsWith('a:'))
    return { dimension, kind: 'app', code: key.slice(2), label: key.slice(2), appNumber: key.slice(2) }
  if (key.startsWith('g:'))
    return { dimension, kind: 'group', code: key.slice(2), label: key.slice(2), appNumber: '' }
  return { dimension, kind: 'all', code: '', label: '全部接口', appNumber: '' }
}

function handleSelect(keys: any) {
  const list = Array.isArray(keys) ? keys : [keys]
  selectedKeys.value = list.length ? list : ['all']
  const key = String(selectedKeys.value[0] || 'all')
  if (key.startsWith('c:')) {
    const caseId = key.slice(2)
    const hit = findCaseNode(caseId)
    emit('selectCase', {
      dimension: props.dimension,
      kind: 'case',
      caseId,
      apiPath: hit?.api?.code || '',
      appNumber: hit?.app?.app_number || '',
      label: hit?.item?.title || hit?.item?.case_code || caseId,
    })
    return
  }
  emit('select', scopeOf(key))
}

async function fetchTree(emitSelect = true) {
  if (props.idle) {
    envName.value = ''
    totalApis.value = 0
    groups.value = []
    unclassified.value = []
    selectedKeys.value = ['all']
    return
  }
  loading.value = true
  try {
    const res = await getAction<any>(props.endpoint || ApiMetadataInventory.tree, {
      dimension: props.dimension,
      env_id: props.envId || undefined,
      product_line: props.productLine || undefined,
      product_domain: props.productDomain || undefined,
      business_area: props.businessArea || undefined,
      coverage_scope: props.coverageScope || undefined,
      depth: props.depth,
      source: props.source || undefined,
      ...props.extraParams,
    })
    if (res) {
      envName.value = res.env?.name || ''
      totalApis.value = res.total || 0
      groups.value = res.groups || []
      unclassified.value = res.unclassified || []
      expandedKeys.value = ['all']
    }
  }
  finally {
    loading.value = false
    // 维度/产品线切换后旧选中可能已不存在，回到「全部接口」；
    // 无条件 emit：树拉失败时页面也要把列表拉一次（否则右表永远空白）
    selectedKeys.value = ['all']
    if (emitSelect)
      emit('select', scopeOf('all'))
  }
}

/** 供父级在同步完成后刷新；reloadSilent 只刷新树，不重置右表筛选 */
defineExpose({ reload: fetchTree, reloadSilent: () => fetchTree(false), envName, totalApis })

watch(
  () => [props.dimension, props.envId, props.productLine, props.productDomain, props.businessArea, props.coverageScope, props.depth, props.source, props.endpoint, props.idle, JSON.stringify(props.extraParams)],
  () => {
    selectedKeys.value = ['all']
    void fetchTree()
  },
  { immediate: true },
)
</script>

<template>
  <div class="api-scope-tree">
    <a-spin :loading="loading" style="display: block">
      <a-tree
        v-if="!idle"
        :data="treeData"
        :selected-keys="selectedKeys"
        :expanded-keys="expandedKeys"
        block-node
        @select="handleSelect"
        @expand="handleExpand"
      />
      <a-empty v-if="!loading && !groups.length && !unclassified.length" :description="emptyText" />
    </a-spin>
  </div>
</template>

<style scoped>
/* 树节点标题很长（应用编码 + 名称），允许折行而不是撑出横向滚动 */
.api-scope-tree :deep(.arco-tree-node-title) {
  word-break: break-all;
}
</style>
