<script setup lang="ts">
/**
 * 表单范围选择器：从 scope-tree 勾选业务领域/项目组/表单，输出 form_ids。
 *
 * scope 只消费 form_ids，因此 API 叶子不展示（include_apis=false）；
 * 勾选项目组/业务领域时 Arco 树会级联选中后代表单，提交时只收集表单编码。
 * 搜索重拉时已选但不在当前结果里的表单会保留。
 */
import { Message } from '@arco-design/web-vue'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { ApiSecScan } from '@/api/sechubApis'
import { getAction } from '@/hooks'

interface ScopeNode {
  key: string
  title: string
  node_type: 'business_area' | 'project_group' | 'form' | 'api'
  entity_number?: string | null
  children?: ScopeNode[]
}

interface TreeOption {
  key: string
  title: string
  isLeaf?: boolean
  disableCheckbox?: boolean
  children?: TreeOption[]
}

const props = withDefaults(defineProps<{
  modelValue: string[]
  visible: boolean
  envId?: string
}>(), { envId: '' })

const emit = defineEmits<{
  (e: 'update:modelValue', ids: string[]): void
  (e: 'update:visible', visible: boolean): void
}>()

const loading = ref(false)
const keyword = ref('')
const treeData = ref<TreeOption[]>([])
const checkedKeys = ref<string[]>([])
const expandedKeys = ref<string[]>([])
const selectedIds = ref<string[]>([])

const keyToId = new Map<string, string>()
const idToKeys = new Map<string, string[]>()
const titleById = new Map<string, string>()

const selectedTitles = computed(() =>
  selectedIds.value.slice(0, 3).map(id => titleById.get(id) || id),
)
const moreCount = computed(() => Math.max(0, selectedIds.value.length - 3))

function toTreeOptions(nodes: ScopeNode[]): TreeOption[] {
  const options: TreeOption[] = []
  for (const node of nodes) {
    if (node.node_type === 'form' || node.node_type === 'api') {
      options.push({
        key: node.key,
        title: node.title,
        isLeaf: true,
        disableCheckbox: node.node_type === 'api',
      })
      continue
    }
    const children = node.children?.length ? toTreeOptions(node.children) : []
    // 表单范围选择器不需要没有后代表单的项目组/业务领域
    if (children.length) {
      options.push({
        key: node.key,
        title: node.title,
        children,
      })
    }
  }
  return options
}

function collectMaps(nodes: ScopeNode[]) {
  for (const node of nodes) {
    if (node.node_type === 'form' && node.entity_number) {
      keyToId.set(node.key, node.entity_number)
      const keys = idToKeys.get(node.entity_number) || []
      keys.push(node.key)
      idToKeys.set(node.entity_number, keys)
      titleById.set(node.entity_number, node.title)
    }
    if (node.children?.length) {
      collectMaps(node.children)
    }
  }
}

function collectExpandKeys(nodes: ScopeNode[], deep: boolean, out: string[]) {
  for (const node of nodes) {
    if (node.node_type === 'form' || node.node_type === 'api') {
      continue
    }
    out.push(node.key)
    if (deep && node.children?.length) {
      collectExpandKeys(node.children, true, out)
    }
  }
}

function resetCheckedFromSelected() {
  const keys: string[] = []
  for (const id of selectedIds.value) {
    const matched = idToKeys.get(id)
    if (matched?.length) {
      keys.push(...matched)
    }
  }
  checkedKeys.value = [...new Set(keys)]
}

let fetchSeq = 0

async function fetchTree() {
  const ticket = ++fetchSeq
  loading.value = true
  keyToId.clear()
  idToKeys.clear()
  try {
    const res = await getAction<ScopeNode[]>(ApiSecScan.scopeTree, {
      env_id: props.envId || undefined,
      include_apis: false,
      keyword: keyword.value.trim() || undefined,
    })
    if (ticket !== fetchSeq) {
      return
    }
    const nodes = Array.isArray(res) ? res : []
    collectMaps(nodes)
    treeData.value = toTreeOptions(nodes)
    const expanded: string[] = []
    collectExpandKeys(nodes, Boolean(keyword.value.trim()), expanded)
    expandedKeys.value = expanded
    resetCheckedFromSelected()
  }
  finally {
    if (ticket === fetchSeq) {
      loading.value = false
    }
  }
}

function handleCheck(keys: unknown) {
  const nextKeys = Array.isArray(keys) ? keys.map(String) : []
  checkedKeys.value = nextKeys

  const visibleIds = new Set(keyToId.values())
  const checkedVisible = new Set<string>()
  for (const key of nextKeys) {
    const id = keyToId.get(key)
    if (id) {
      checkedVisible.add(id)
    }
  }
  // 当前搜索结果里没出现的已选表单保留下来
  const kept = selectedIds.value.filter(id => !visibleIds.has(id))
  selectedIds.value = [...new Set([...kept, ...checkedVisible])]
}

function clearAll() {
  selectedIds.value = []
  checkedKeys.value = []
}

function applyAndClose() {
  if (selectedIds.value.length > 50) {
    Message.info('已选超过 50 个表单：表单权限/URL 各最多执行 50 个，注入默认执行 3 个（可在高级参数调整）')
  }
  emit('update:modelValue', [...selectedIds.value])
  emit('update:visible', false)
}

function close() {
  emit('update:visible', false)
}

let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(keyword, () => {
  if (!props.visible) {
    return
  }
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    void fetchTree()
  }, 300)
})

watch(
  () => props.visible,
  (visible) => {
    if (visible) {
      selectedIds.value = [...new Set(props.modelValue.map(value => value.trim()).filter(Boolean))]
      keyword.value = ''
      keyToId.clear()
      idToKeys.clear()
      void fetchTree()
    }
  },
)

watch(
  () => props.envId,
  () => {
    if (props.visible) {
      selectedIds.value = []
      checkedKeys.value = []
      void fetchTree()
    }
  },
)

onBeforeUnmount(() => clearTimeout(searchTimer))
</script>

<template>
  <a-drawer
    :visible="visible"
    :width="560"
    title="选择表单范围"
    unmount-on-close
    @update:visible="emit('update:visible', $event)"
  >
    <div class="scope-picker">
      <a-alert type="info" :show-icon="true">
        勾选业务领域/项目组会选中其全部表单；表单权限/URL 各最多执行 50 个，注入默认 3 个（可在高级参数调整）。
      </a-alert>
      <a-alert v-if="!envId" type="warning" :show-icon="true">
        未选择目标环境：当前展示所有环境采集的表单，建议先在任务里选择环境再选范围。
      </a-alert>
      <a-input
        v-model="keyword"
        placeholder="搜索表单编码 / 名称"
        allow-clear
      />
      <a-spin :loading="loading" style="display: block">
        <a-tree
          v-model:expanded-keys="expandedKeys"
          :data="treeData"
          :checked-keys="checkedKeys"
          checkable
          block-node
          @check="handleCheck"
        />
        <a-empty v-if="!loading && !treeData.length" description="该环境暂无已采集的表单" />
      </a-spin>
      <div class="selected-preview">
        已选 {{ selectedIds.length }} 个表单
        <template v-if="selectedTitles.length">
          ：{{ selectedTitles.join('、') }}<span v-if="moreCount"> 等 {{ moreCount }} 个</span>
        </template>
      </div>
    </div>
    <template #footer>
      <div class="picker-footer">
        <a-button @click="clearAll">
          清空
        </a-button>
        <a-space>
          <a-button @click="close">
            取消
          </a-button>
          <a-button type="primary" @click="applyAndClose">
            确定
          </a-button>
        </a-space>
      </div>
    </template>
  </a-drawer>
</template>

<style scoped>
.scope-picker {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.scope-picker :deep(.arco-tree-node-title) {
  word-break: break-all;
}

.selected-preview {
  color: var(--color-text-3);
  font-size: 12px;
  line-height: 1.5;
}

.picker-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
</style>
