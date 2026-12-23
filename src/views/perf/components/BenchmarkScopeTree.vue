<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { ApiPerfBenchmark } from '@/api/perfApis'
import { useGet } from '@/hooks'

interface BenchmarkScope {
  product_line: string
  title?: string
  cloud?: string
  app?: string
  menu_key?: string
  project_group_name?: string
  business_area?: string
  domain_code?: string
}

interface ApiScopeNode {
  key: string
  code: string
  title: string
  level: string
  count: number
  is_leaf: boolean
  children: ApiScopeNode[]
}

interface ScopeNode extends ApiScopeNode {
  scope: BenchmarkScope
  children: ScopeNode[]
}

interface Props {
  source: 'baseline' | 'report'
  productLine: string
  filters?: Record<string, unknown>
}

const props = withDefaults(defineProps<Props>(), {
  filters: () => ({}),
})
const emit = defineEmits<{
  change: [scope: BenchmarkScope]
}>()

type ScopeMode = 'menu' | 'project_group' | 'business_area' | 'product_domain'
const ROOT_KEY = 'root:all'

const mode = ref<ScopeMode>('menu')
const keyword = ref('')
const showCode = ref(false)
const selectedKeys = ref<string[]>([ROOT_KEY])
const expandedKeys = ref<string[]>([ROOT_KEY])
const treeData = ref<ScopeNode[]>([])
const loading = ref(false)

const treePayload = ref<Record<string, unknown>>({})
const { execute: fetchTree, data: treeResp } = useGet<ApiScopeNode[]>(
  ApiPerfBenchmark.scopeTree,
  treePayload,
  { immediate: false },
)

function cleanFilters(filters: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && String(value).trim() !== '')
      result[key] = value
  }
  return result
}

function scopeFor(level: string, code: string, parentScope: BenchmarkScope): BenchmarkScope {
  const scope: BenchmarkScope = { ...parentScope, title: undefined }
  if (level === 'cloud')
    scope.cloud = code
  if (level === 'app')
    scope.app = code
  if (level === 'menu')
    scope.menu_key = code
  if (level === 'project_group')
    scope.project_group_name = code
  if (level === 'business_area')
    scope.business_area = code
  if (level === 'product_domain')
    scope.domain_code = code
  return scope
}

function normalizeNode(item: ApiScopeNode, parentScope: BenchmarkScope): ScopeNode {
  const code = String(item.code || '')
  const scope = scopeFor(item.level, code, parentScope)
  const children = Array.isArray(item.children)
    ? item.children.map(child => normalizeNode(child, scope))
    : []
  return {
    ...item,
    key: item.key || `${item.level}:${code}`,
    code,
    title: item.title || code,
    count: Number(item.count || 0),
    is_leaf: Boolean(item.is_leaf),
    children,
    scope: { ...scope, title: item.title || code },
  }
}

function createRoot(children: ScopeNode[]): ScopeNode {
  return {
    key: ROOT_KEY,
    code: '',
    title: '全部',
    level: 'root',
    count: children.reduce((sum, child) => sum + child.count, 0),
    is_leaf: children.length === 0,
    children,
    scope: { product_line: props.productLine, title: '全部' },
  }
}

function findNode(nodes: ScopeNode[], key: string): ScopeNode | null {
  for (const node of nodes) {
    if (node.key === key)
      return node
    const found = node.children.length ? findNode(node.children, key) : null
    if (found)
      return found
  }
  return null
}

let seq = 0
async function reloadTree(resetSelection: boolean, emitReset = true) {
  const currentSeq = ++seq
  const keepKey = resetSelection ? ROOT_KEY : (selectedKeys.value[0] || ROOT_KEY)
  treePayload.value = {
    source: props.source,
    mode: mode.value,
    product_line: props.productLine,
    ...cleanFilters(props.filters),
  }
  loading.value = true
  try {
    await fetchTree()
    if (currentSeq !== seq)
      return
    const items = Array.isArray(treeResp.value) ? treeResp.value : []
    const children = items.map(item => normalizeNode(item, { product_line: props.productLine }))
    treeData.value = children.length ? [createRoot(children)] : []
    if (resetSelection) {
      selectedKeys.value = [ROOT_KEY]
      expandedKeys.value = [ROOT_KEY]
      if (emitReset)
        emit('change', { product_line: props.productLine, title: '全部' })
      return
    }
    if (findNode(treeData.value, keepKey)) {
      selectedKeys.value = [keepKey]
      return
    }
    selectedKeys.value = [ROOT_KEY]
    emit('change', { product_line: props.productLine, title: '全部' })
  }
  finally {
    if (currentSeq === seq)
      loading.value = false
  }
}

function handleSelect(keys: (string | number)[]) {
  const normalized = keys.map(String)
  selectedKeys.value = normalized
  const node = normalized.length ? findNode(treeData.value, normalized[0]) : null
  emit('change', node?.scope || { product_line: props.productLine, title: '全部' })
}

function handleModeChange() {
  void reloadTree(true)
}

function nodeTitle(node: ScopeNode) {
  if (!showCode.value || !node.code || node.title === node.code)
    return node.title
  return `${node.title} (${node.code})`
}

function formatCount(value: number) {
  return Number(value || 0).toLocaleString('zh-CN')
}

const selectedNode = computed(() => {
  const key = selectedKeys.value[0] || ROOT_KEY
  return findNode(treeData.value, key) || treeData.value[0] || null
})

const displayTree = computed(() => {
  const search = keyword.value.trim().toLowerCase()
  const filter = (nodes: ScopeNode[]): ScopeNode[] => nodes.reduce((result: ScopeNode[], node) => {
    if (node.count <= 0)
      return result
    const matched = !search || `${node.title} ${node.code}`.toLowerCase().includes(search)
    const children = matched
      ? node.children
      : (node.children.length ? filter(node.children) : [])
    if (matched || children.length)
      result.push({ ...node, children })
    return result
  }, [])
  return filter(treeData.value)
})

let reloadTimer: ReturnType<typeof setTimeout> | null = null
watch(
  () => JSON.stringify(props.filters ?? {}),
  () => {
    if (reloadTimer)
      clearTimeout(reloadTimer)
    reloadTimer = setTimeout(() => void reloadTree(false), 300)
  },
)

watch(
  () => props.productLine,
  (val) => {
    if (val)
      void reloadTree(true, false)
  },
)

onMounted(() => {
  if (props.productLine)
    void reloadTree(true, false)
})

onUnmounted(() => {
  if (reloadTimer)
    clearTimeout(reloadTimer)
})
</script>

<template>
  <div class="benchmark-scope-tree">
    <div class="tree-toolbar">
      <span class="toolbar-label">维度</span>
      <a-select v-model="mode" class="dimension-select" size="mini" @change="handleModeChange">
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
      </a-select>
      <a-switch v-model="showCode" size="small" />
      <span class="toolbar-label">编码</span>
    </div>
    <div class="tree-search">
      <a-input-search v-model="keyword" size="mini" placeholder="搜索范围/应用/菜单" allow-clear />
    </div>
    <div class="scope-tip">
      当前：{{ selectedNode?.title || '全部' }}
    </div>
    <div class="tree-content">
      <a-spin :loading="loading" style="width: 100%">
        <a-tree
          v-if="displayTree.length"
          :key="`${productLine}:${mode}`"
          :data="displayTree"
          :default-expanded-keys="expandedKeys"
          :field-names="{ key: 'key', title: 'title', children: 'children', isLeaf: 'is_leaf' }"
          :selected-keys="selectedKeys"
          block-node
          show-line
          @select="handleSelect"
        >
          <template #title="node">
            <span class="tree-node-title">
              <span class="node-name">{{ nodeTitle(node) }}</span>
              <a-tooltip :content="`事务数：${formatCount(node.count)}`">
                <span class="node-count">{{ formatCount(node.count) }}</span>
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
.benchmark-scope-tree { height: 100%; display: flex; flex-direction: column; min-height: 0; }
.tree-toolbar { display: flex; gap: 4px; align-items: center; margin-bottom: 4px; }
.tree-toolbar :deep(.arco-select-view) { height: 24px; font-size: 12px; }
.tree-toolbar .dimension-select { flex: 1; min-width: 0; }
.toolbar-label { color: var(--color-text-3); font-size: 12px; line-height: 24px; white-space: nowrap; }
.tree-toolbar :deep(.arco-switch) { flex-shrink: 0; }
.scope-tip { margin-bottom: 4px; color: var(--color-text-3); font-size: 11px; line-height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tree-search { display: flex; gap: 4px; align-items: center; margin-bottom: 4px; color: var(--color-text-3); font-size: 12px; }
.tree-search :deep(.arco-input-wrapper) { flex: 1; height: 24px; font-size: 12px; }
.tree-content { flex: 1; min-height: 0; overflow: auto; }
.tree-content :deep(.arco-tree-node-title-text) { flex: 1; min-width: 0; }
.tree-node-title { display: flex; align-items: center; justify-content: space-between; gap: 6px; width: 100%; min-width: 0; }
.node-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.node-count { min-width: 20px; flex-shrink: 0; padding: 0 5px; border-radius: 8px; background: var(--color-fill-3); color: var(--color-text-2); font-size: 11px; line-height: 18px; text-align: center; }
</style>
