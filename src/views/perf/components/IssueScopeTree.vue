<script setup lang="ts">
import { Message } from '@arco-design/web-vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { ApiPerfIssue, ApiPerfPatternLedger } from '@/api/perfApis'
import { rateColor, useGet } from '@/hooks'

interface IssueScopeFilter {
  product_line: string
  project_group_code?: string
  cloud_number?: string
  business_area?: string
  product_domain?: string
  app_number?: string
  form_id?: string
  /** 按钮（仅台账：表单节点下再展开一层，开发据此找「提交」有哪些问题） */
  control_name?: string
  /** 客户（tenant_code 优先，customer_name 兜底） */
  customer_key?: string
  customer_name?: string
  /** 下载时记录的客户产品版本 */
  product_version?: string
}

interface Props {
  source: 'issue' | 'pattern'
  filters?: Record<string, unknown>
  /**
   * 首次加载时定位的范围（如达标率看板「联查问题」带来的 云/应用/表单）。
   * 只在挂载后的第一次建树时生效；之后换产品线/模式仍回到「全部」。
   */
  initialScope?: IssueScopeFilter | null
}

type ScopeMode = 'menu' | 'project_group' | 'business_area' | 'product_domain' | 'customer' | 'version' | 'customer_form' | 'version_form'

const props = withDefaults(defineProps<Props>(), {
  filters: () => ({}),
  initialScope: null,
})
const emit = defineEmits<{
  change: [scope: IssueScopeFilter]
}>()
const ROOT_KEY = 'root:all'

/**
 * 两条源（问题列表 / 问题台账）走同一套接口形状与同一套建树（后端 report::scope_tree）：
 * 一次取回「结构 + 计数 + 当月 3 秒达标率」，表单级展开时再拉。
 *
 * 旧的问题列表路径是聚合千万行的达标率快照视图 + 逐节点 count（最多 500 次），
 * 实测 15 秒级 —— 这是这次合并的由来：快的是取数方式，不是前端。
 */
const isPattern = computed(() => props.source === 'pattern')
const treeEndpoint = computed(() => (isPattern.value ? ApiPerfPatternLedger.scopeTree : ApiPerfIssue.scopeTree))
const drillEndpoint = computed(() => (isPattern.value ? ApiPerfPatternLedger.formDrill : ApiPerfIssue.formDrill))
const mode = ref<ScopeMode>('menu')
/** 只有台账有按钮层：问题单只有单个按钮字段，表单已足够定位 */
const leafLevel = computed(() => {
  if (!isPattern.value)
    return 'form'
  // 客户/版本、版本/客户的「客户×版本」节点也继续展开云→应用→表单→按钮；
  // 客户/表单、版本/表单直接跳过另一维，同样落到按钮级。
  return 'control'
})

const productLine = ref('星瀚')
const keyword = ref('')
const showCode = ref(false)
const selectedKeys = ref<string[]>([ROOT_KEY])
/** 树挂载时的默认展开项；外部定位后更新并通过 expandNonce 重挂树使其生效 */
const expandedKeys = ref<string[]>([ROOT_KEY])
const expandNonce = ref(0)
const treeData = ref<any[]>([])
const loading = ref(false)
/** 达标率口径月份（后端按「当月，无当月数据回退最新月」决定）；无快照数据时为空 */
const periodLabel = ref('')
const periodIsCurrentMonth = ref(false)

const treePayload = ref<any>({})
const treeRequest = useGet<any>(treeEndpoint, treePayload, { immediate: false })
const drillPayload = ref<any>({})
const drillRequest = useGet<any>(drillEndpoint, drillPayload, { immediate: false })
const controlPayload = ref<any>({})
const controlRequest = useGet<any>(ApiPerfPatternLedger.controlDrill, controlPayload, { immediate: false })

function scopeFor(level: string, code: string, parentScope: IssueScopeFilter): IssueScopeFilter {
  const scope = { ...parentScope }
  if (level === 'cloud')
    scope.cloud_number = code
  if (level === 'project_group')
    scope.project_group_code = code
  if (level === 'business_area')
    scope.business_area = code
  if (level === 'product_domain')
    scope.product_domain = code
  if (level === 'app')
    scope.app_number = code
  if (level === 'form')
    scope.form_id = code
  if (level === 'control')
    scope.control_name = code
  if (level === 'customer') {
    scope.customer_key = code
    scope.customer_name = undefined
  }
  if (level === 'version')
    scope.product_version = code
  return scope
}

function createRoot(children: any[]) {
  return {
    key: ROOT_KEY,
    code: '',
    title: '全部',
    level: 'root',
    is_leaf: false,
    children,
    scope: { product_line: productLine.value },
    record_count: null,
  }
}

/** 节点 → 组件内部形状：计数与达标率随结构返回，children 递归归一。 */
function normalizeNode(item: any, parentScope: IssueScopeFilter): any {
  const level = item.level
  const code = String(item.code || '')
  const scope = scopeFor(level, code, parentScope)
  // 客户/版本节点由后端显式带归属，避免用 code 猜名称、用 title 猜编码
  if (item.customer_key)
    scope.customer_key = String(item.customer_key)
  if (item.customer_name)
    scope.customer_name = String(item.customer_name)
  if (item.product_version)
    scope.product_version = String(item.product_version)
  return {
    ...item,
    key: item.key || `${level}:${code}`,
    code,
    title: item.title || item.name || code,
    is_leaf: level === leafLevel.value,
    children: Array.isArray(item.children) ? item.children.map((child: any) => normalizeNode(child, scope)) : [],
    scope,
    record_count: Number(item.count || 0),
  }
}

function findNode(nodes: any[], key: string): any {
  for (const node of nodes) {
    if (node.key === key)
      return node
    const child = node.children?.length ? findNode(node.children, key) : null
    if (child)
      return child
  }
  return null
}

/**
 * 重建：一次取回「范围 → 应用」两级（含计数与达标率），表单级展开时再拉。
 *
 * `resetSelection=true`（换模式/产品线）时回到「全部」并通知右表清范围；
 * false（右表筛选变化）时尽量保住当前选中节点，节点被筛没了才回退到「全部」。
 */
async function reloadTree(resetSelection: boolean, emitReset = true) {
  const keepKey = resetSelection ? ROOT_KEY : (selectedKeys.value[0] || ROOT_KEY)
  treePayload.value = {
    mode: mode.value,
    product_line: productLine.value,
    ...props.filters,
  }
  loading.value = true
  try {
    await treeRequest.execute()
    const resp = treeRequest.data.value || {}
    const items = Array.isArray(resp.nodes) ? resp.nodes : []
    periodLabel.value = resp.period?.label || ''
    periodIsCurrentMonth.value = Boolean(resp.period?.is_current_month)
    const children = items.map((item: any) => normalizeNode(item, { product_line: productLine.value }))
    if (children.length) {
      const root: any = createRoot(children)
      root.record_count = resp.total_count !== null && resp.total_count !== undefined
        ? Number(resp.total_count)
        : children.reduce((sum: number, child: any) => sum + Number(child.record_count || 0), 0)
      // 「全部」取整条产品线的达标率（子节点只覆盖有问题/台账的应用，所以整体可以大于子项之和）
      root.compliance_rate = resp.overall?.compliance_rate ?? null
      root.total_count = resp.overall?.total_count ?? null
      root.over_3s_count = resp.overall?.over_3s_count ?? null
      treeData.value = [root]
    }
    else {
      treeData.value = []
    }
    if (resetSelection) {
      selectedKeys.value = [ROOT_KEY]
      expandedKeys.value = [ROOT_KEY]
      if (emitReset)
        emit('change', { product_line: productLine.value })
    }
    else if (findNode(treeData.value, keepKey)) {
      selectedKeys.value = [keepKey]
    }
    else {
      selectedKeys.value = [ROOT_KEY]
      emit('change', { product_line: productLine.value })
    }
    // 客户/版本树只有两级，且状态徽标在子节点上；默认展开一级节点，
    // 不让用户以为「版本没显示」。菜单/项目组等模式仍保持默认收起。
    // 必须放在 resetSelection 之后：换模式时上面会先把 expandedKeys 清成根节点。
    if (mode.value === 'customer' || mode.value === 'version') {
      const topChildren = treeData.value[0]?.children || []
      if (topChildren.length) {
        expandedKeys.value = [ROOT_KEY, ...topChildren.map((child: any) => child.key)]
        expandNonce.value += 1
      }
    }
  }
  finally {
    loading.value = false
  }
}

/** 懒加载：应用展开出表单；台账的表单再展开出按钮。 */
async function fetchChildren(node: any): Promise<any[] | null> {
  const customerFormMode = mode.value === 'customer_form' || mode.value === 'version_form'
  // 「客户×版本」叶子节点继续展开云→应用→表单；客户/表单、版本/表单则从客户或版本直接展开
  const pairLeaf = (mode.value === 'customer' && node.level === 'version') || (mode.value === 'version' && node.level === 'customer')
  if ((customerFormMode || pairLeaf) && (node.level === 'customer' || node.level === 'version')) {
    drillPayload.value = {
      product_line: productLine.value,
      ...props.filters,
      customer_key: node.scope?.customer_key,
      customer_name: node.scope?.customer_name,
      product_version: node.scope?.product_version,
    }
    await drillRequest.execute()
    return Array.isArray(drillRequest.data.value) ? drillRequest.data.value : []
  }
  if (node.level === 'app') {
    drillPayload.value = { app_number: node.code, product_line: productLine.value, ...props.filters }
    await drillRequest.execute()
    return Array.isArray(drillRequest.data.value) ? drillRequest.data.value : []
  }
  if (node.level === 'form' && isPattern.value) {
    controlPayload.value = {
      app_number: node.scope?.app_number,
      form_id: node.code,
      product_line: productLine.value,
      ...props.filters,
      customer_key: node.scope?.customer_key,
      customer_name: node.scope?.customer_name,
      product_version: node.scope?.product_version,
    }
    await controlRequest.execute()
    return Array.isArray(controlRequest.data.value) ? controlRequest.data.value : []
  }
  return null
}

async function loadChildren(node: any) {
  const items = await fetchChildren(node)
  if (!items)
    return
  node.children = items.map((item: any) => normalizeNode(item, node.scope))
  if (!node.children.length)
    node.is_leaf = true
  const origin = findNode(treeData.value, node.key)
  if (origin && origin !== node) {
    origin.children = node.children
    origin.is_leaf = node.is_leaf
  }
}

function handleSelect(keys: (string | number)[]) {
  const normalizedKeys = keys.map(String)
  selectedKeys.value = normalizedKeys
  const node = normalizedKeys.length ? findNode(treeData.value, normalizedKeys[0]) : null
  emit('change', node?.scope || { product_line: productLine.value })
}

/** 根到目标节点的路径（含目标）；找不到返回空 */
function findPath(nodes: any[], key: string, trail: any[] = []): any[] {
  for (const node of nodes) {
    const path = [...trail, node]
    if (node.key === key)
      return path
    const found = node.children?.length ? findPath(node.children, key, path) : []
    if (found.length)
      return found
  }
  return []
}

/**
 * 按外部带入的范围定位节点：逐级（云 → 应用 → 表单）查找，表单级需要先懒加载所属应用。
 * 定位到最深一级后展开其祖先并选中；请求的表单在树里不存在（该表单暂无记录）时，
 * 仍按请求的完整范围过滤右表，左树停在能找到的最深一级。
 */
async function locateScope(scope: IssueScopeFilter) {
  const wanted: string[] = []
  if (scope.cloud_number)
    wanted.push(`cloud:${scope.cloud_number}`)
  if (scope.app_number)
    wanted.push(`app:${scope.app_number}`)
  if (scope.form_id)
    wanted.push(`form:${scope.form_id}`)
  if (scope.form_id && scope.control_name && isPattern.value)
    wanted.push(`control:${scope.form_id}:${scope.control_name}`)
  let hit: any = null
  let complete = true
  for (const key of wanted) {
    let node = findNode(treeData.value, key)
    // 表单 / 按钮在懒加载层：先展开上一级再找
    const parentKey = key.startsWith('form:') && scope.app_number
      ? `app:${scope.app_number}`
      : (key.startsWith('control:') ? `form:${scope.form_id}` : '')
    if (!node && parentKey) {
      const parent = findNode(treeData.value, parentKey)
      if (parent && !parent.children?.length && !parent.is_leaf) {
        await loadChildren(parent)
        node = findNode(treeData.value, key)
      }
    }
    if (!node) {
      // 菜单模式下云节点可能不在（如应用目录未归云），继续按下一级找
      if (key.startsWith('cloud:'))
        continue
      complete = false
      break
    }
    hit = node
  }
  if (hit) {
    const path = findPath(treeData.value, hit.key)
    expandedKeys.value = [ROOT_KEY, ...path.slice(0, -1).map((n: any) => n.key)]
    selectedKeys.value = [hit.key]
    expandNonce.value += 1
  }
  if (!complete)
    Message.info('左树未找到该范围（暂无记录），列表已按所选范围筛选')
  emit('change', hit && complete ? hit.scope : { ...scope, product_line: productLine.value })
}

function handleProductLineChange() {
  void reloadTree(true)
}

function handleModeChange() {
  void reloadTree(true)
}

function nodeTitle(node: any) {
  if (!showCode.value || !node.code || node.title === node.code)
    return node.title
  return `${node.title} (${node.code})`
}

function formatCount(value: unknown) {
  if (value === null || value === undefined)
    return '--'
  return Number(value || 0).toLocaleString('zh-CN')
}

const countLabel = computed(() => (isPattern.value ? '台账数' : '问题数'))
const countUnit = computed(() => (isPattern.value ? '条台账' : '个问题'))
const scopeSourceText = computed(() => (isPattern.value ? '台账全量' : '问题全量'))
const selectedNode = computed(() => {
  const key = selectedKeys.value[0] || ROOT_KEY
  return findNode(treeData.value, key) || treeData.value[0] || null
})
const selectedCount = computed(() => selectedNode.value?.record_count ?? null)
const selectedRate = computed<number | null>(() => selectedNode.value?.compliance_rate ?? null)

function rateText(rate: number | null | undefined) {
  if (rate === null || rate === undefined)
    return '--'
  return `${Number(rate).toFixed(2)}%`
}

const displayTree = computed(() => {
  const search = keyword.value.trim().toLowerCase()
  const filter = (nodes: any[]): any[] => nodes.reduce((result: any[], node: any) => {
    // 计数已按右侧非范围条件统计；明确为 0 的节点没有可展示数据，
    // 不再让用户展开后看到空表。null 表示计数仍在加载，先保留以避免闪烁。
    if (node.record_count !== null && node.record_count !== undefined && Number(node.record_count) <= 0)
      return result
    const matched = !search || `${node.title} ${node.code}`.toLowerCase().includes(search)
    // 节点自己命中搜索时保留全部子节点：搜「客户名」必须能看到它的所有版本，
    // 否则父节点命中、子节点因不含关键词被过滤掉，看起来像版本不存在。
    const children = matched
      ? (node.children || [])
      : (node.children?.length ? filter(node.children) : [])
    if (matched || children.length)
      result.push({ ...node, children })
    return result
  }, [])
  return filter(treeData.value)
})

const treeRenderKey = computed(() => `${productLine.value}:${mode.value}:${expandNonce.value}`)

// 右表筛选变化会重载整棵树（后端每次要跑一次月度达标率聚合），加个防抖。
// 用序列化后的值做 watch：筛选对象引用变了但内容没变时不重载。
let reloadTimer: ReturnType<typeof setTimeout> | null = null
watch(
  () => JSON.stringify(props.filters ?? {}),
  () => {
    if (reloadTimer)
      clearTimeout(reloadTimer)
    reloadTimer = setTimeout(() => void reloadTree(false), 300)
  },
)

onMounted(async () => {
  const initial = props.initialScope
  if (!initial) {
    void reloadTree(true)
    return
  }
  if (initial.product_line)
    productLine.value = initial.product_line
  await reloadTree(true, false)
  await locateScope(initial)
})

onUnmounted(() => {
  if (reloadTimer)
    clearTimeout(reloadTimer)
})
</script>

<template>
  <div class="issue-scope-tree">
    <div class="tree-toolbar">
      <a-select v-model="productLine" size="small" @change="handleProductLineChange">
        <a-option value="星瀚">
          星瀚
        </a-option>
        <a-option value="星空">
          星空
        </a-option>
      </a-select>
      <a-select v-model="mode" size="small" @change="handleModeChange">
        <a-option value="menu">
          菜单
        </a-option>
        <a-option value="project_group">
          项目组
        </a-option>
        <a-option value="business_area">
          业务领域
        </a-option>
        <a-option value="product_domain">
          产品领域
        </a-option>
        <template v-if="isPattern">
          <a-option value="customer">
            客户 / 版本
          </a-option>
          <a-option value="version">
            版本 / 客户
          </a-option>
          <a-option value="customer_form">
            客户 / 表单
          </a-option>
          <a-option value="version_form">
            版本 / 表单
          </a-option>
        </template>
      </a-select>
    </div>
    <div class="period-tip">
      范围：{{ scopeSourceText }} · 达标率口径：{{ periodLabel || '—' }}{{ periodLabel && !periodIsCurrentMonth ? '（最近数据月）' : '' }} · 当前：{{ selectedNode?.title || '全部' }}
    </div>
    <div class="scope-stats">
      <span>{{ countLabel }}</span>
      <strong>{{ formatCount(selectedCount) }}</strong>
      <span class="scope-rate" :style="{ color: rateColor(selectedRate) }">3秒达标率 {{ rateText(selectedRate) }}</span>
      <small>与右侧筛选一致</small>
    </div>
    <div class="tree-search">
      <a-input-search v-model="keyword" size="small" :placeholder="isPattern ? '搜索范围/应用/表单/按钮' : '搜索范围/应用/表单'" allow-clear />
      <a-switch v-model="showCode" size="small" />
      <span>编码</span>
    </div>
    <div class="tree-content">
      <a-spin :loading="loading" style="width: 100%">
        <a-tree
          v-if="displayTree.length"
          :key="treeRenderKey"
          :data="displayTree"
          :default-expanded-keys="expandedKeys"
          :field-names="{ key: 'key', title: 'title', children: 'children', isLeaf: 'is_leaf' }"
          :load-more="loadChildren"
          :selected-keys="selectedKeys"
          block-node
          show-line
          @select="handleSelect"
        >
          <template #title="node">
            <span class="tree-node-title">
              <span class="node-name">{{ nodeTitle(node) }}</span>
              <a-tooltip :content="`${countLabel}：${formatCount(node.record_count)} ${countUnit}`">
                <span class="node-count">{{ formatCount(node.record_count) }}</span>
              </a-tooltip>
              <!-- 客户/版本节点：版本汇总状态计数（同一台账可在不同版本处于不同状态） -->
              <a-tooltip v-if="node.observed_count" content="已观测到该根因">
                <span class="node-state node-state-observed">观测 {{ node.observed_count }}</span>
              </a-tooltip>
              <a-tooltip v-if="node.inherited_count" content="客户升级后尚未在新版本观测到复现，需验证">
                <span class="node-state node-state-inherited">继承 {{ node.inherited_count }}</span>
              </a-tooltip>
              <a-tooltip v-if="node.not_observed_count" content="有足够成功样本且未命中，不等于人工确认已修复">
                <span class="node-state node-state-clear">未命中 {{ node.not_observed_count }}</span>
              </a-tooltip>
              <!-- 当月 3 秒达标率：项目组判断「先改哪个」的判断基准，与达标率看板同阈值配色 -->
              <a-tooltip>
                <template #content>
                  <div>3 秒达标率：{{ rateText(node.compliance_rate) }}{{ periodLabel ? `（${periodLabel}）` : '' }}</div>
                  <div v-if="node.compliance_rate !== null && node.compliance_rate !== undefined">
                    超3秒 {{ formatCount(node.over_3s_count) }} / 总请求 {{ formatCount(node.total_count) }}
                  </div>
                  <div v-else>
                    暂无当月达标率数据
                  </div>
                </template>
                <span class="node-rate" :style="{ color: rateColor(node.compliance_rate) }">{{ rateText(node.compliance_rate) }}</span>
              </a-tooltip>
            </span>
          </template>
        </a-tree>
        <a-empty v-else description="暂无范围数据" />
      </a-spin>
    </div>
  </div>
</template>

<style scoped>
.issue-scope-tree { height: 100%; display: flex; flex-direction: column; min-height: 420px; }
.tree-toolbar { display: grid; grid-template-columns: 92px 1fr; gap: 8px; }
.period-tip { margin: 8px 0 6px; color: var(--color-text-3); font-size: 12px; }
.scope-stats { display: grid; grid-template-columns: auto auto 1fr auto; gap: 8px; align-items: baseline; margin-bottom: 8px; padding: 8px 10px; border-radius: 4px; background: var(--color-fill-2); color: var(--color-text-3); font-size: 12px; }
.scope-stats strong { color: rgb(var(--primary-6)); font-size: 18px; }
.scope-stats small { font-size: 11px; }
.scope-rate { font-variant-numeric: tabular-nums; }
.tree-search { display: flex; gap: 6px; align-items: center; margin-bottom: 8px; color: var(--color-text-3); font-size: 12px; }
.tree-search :deep(.arco-input-wrapper) { flex: 1; }
.tree-content { flex: 1; min-height: 0; overflow: auto; }
.tree-content :deep(.arco-tree-node-title-text) { flex: 1; min-width: 0; }
.tree-node-title { display: flex; align-items: center; justify-content: space-between; gap: 6px; width: 100%; min-width: 0; }
.node-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.node-count { min-width: 20px; flex-shrink: 0; padding: 0 5px; border-radius: 8px; background: var(--color-fill-3); color: var(--color-text-2); font-size: 11px; line-height: 18px; text-align: center; }
.node-state { flex-shrink: 0; padding: 0 4px; border-radius: 3px; font-size: 10px; line-height: 16px; white-space: nowrap; }
.node-state-observed { color: rgb(var(--primary-6)); background: rgba(var(--primary-1), 0.6); }
.node-state-inherited { color: rgb(var(--orange-6)); background: rgba(var(--orange-1), 0.6); }
.node-state-clear { color: rgb(var(--green-6)); background: rgba(var(--green-1), 0.6); }
.node-rate { min-width: 46px; flex-shrink: 0; font-size: 11px; line-height: 18px; text-align: right; font-variant-numeric: tabular-nums; }
</style>
