<script setup lang="ts">
/**
 * 反编译源码库：模块 ↔ ZIP 包映射配置。
 *
 * 一条映射把一个模块（perf_module.id）与一个源下的 ZIP 包关联，列表同时带出：
 * - 模块当前主数据：产品线 / 项目组 / 业务领域 / 产品领域；
 * - ZIP 包清单归属：应用编码与应用名 / 包项目组 / 反编译状态。
 * 任务启动自动同步源码时会按映射找到候选应用对应的 ZIP 包。
 */
import type { DecompilePackageOption, ModuleOption } from '../services/decompileModuleMapService'
import type { ModulePackageMapRow } from '@/types/decompile'
import { Message } from '@arco-design/web-vue'
import { useDebounceFn } from '@vueuse/core'
import { computed, onMounted, reactive, ref } from 'vue'
import {
  deleteModulePackageMap,
  fetchDecompilePackageOptions,
  fetchModulePackageMaps,
  saveModulePackageMap,
  searchModuleOptions,
} from '../services/decompileModuleMapService'

interface SourceItem {
  source: {
    id: string
    name: string
    code: string
  }
}

const props = defineProps<{
  sources: SourceItem[]
}>()

const query = reactive({
  keyword: '',
  source_id: '',
  product_line: '',
  page_num: 1,
  page_size: 10,
})
const rows = ref<ModulePackageMapRow[]>([])
const total = ref(0)
const loading = ref(false)

const sourceOptions = computed(() => (props.sources || []).map(item => ({
  value: String(item.source.id).trim(),
  label: `${item.source.name}（${item.source.code}）`,
})))

async function reload() {
  loading.value = true
  try {
    const data = await fetchModulePackageMaps({
      keyword: query.keyword.trim() || undefined,
      source_id: query.source_id || undefined,
      product_line: query.product_line || undefined,
      page_num: query.page_num,
      page_size: query.page_size,
    })
    if (!data)
      return
    rows.value = data.list
    total.value = data.total
  }
  finally {
    loading.value = false
  }
}

function search() {
  query.page_num = 1
  void reload()
}

function reset() {
  query.keyword = ''
  query.source_id = ''
  query.product_line = ''
  query.page_num = 1
  void reload()
}

function changePage(page: number) {
  query.page_num = page
  void reload()
}

function moduleRelation(row: ModulePackageMapRow) {
  const parts: string[] = []
  if (row.project_group_name || row.project_group_code)
    parts.push(`${row.project_group_code || ''} ${row.project_group_name || ''}`.trim())
  if (row.product_domain)
    parts.push(row.product_domain)
  if (row.business_area)
    parts.push(row.business_area)
  return parts.join(' / ') || '—'
}

function packageLabel(pkg: DecompilePackageOption) {
  const app = pkg.app_number ? `${pkg.app_number}/${pkg.app_name || ''}` : '未归类应用'
  return `${pkg.package_name} · ${app} · ${pkg.status || 'unknown'}`
}

// ── 新增映射 ─────────────────────────────────────────
const modalVisible = ref(false)
const saving = ref(false)
const form = reactive({
  module_id: '',
  source_id: '',
  package_name: '',
  remark: '',
})

const moduleOptions = ref<ModuleOption[]>([])
const moduleLoading = ref(false)
const selectedModule = ref<ModuleOption | null>(null)
const moduleSelectOptions = computed(() => {
  const list = moduleOptions.value
  const picked = selectedModule.value
  if (picked && !list.some(item => item.id === picked.id))
    return [picked, ...list]
  return list
})

function moduleLabel(m: ModuleOption) {
  const parts = [m.name || m.id]
  if (m.module_code)
    parts.push(`(${m.module_code})`)
  if (m.product_line)
    parts.push(`· ${m.product_line}`)
  return parts.join(' ')
}

async function loadModules(keyword = '') {
  moduleLoading.value = true
  try {
    moduleOptions.value = await searchModuleOptions(keyword)
  }
  finally {
    moduleLoading.value = false
  }
}

const onModuleSearch = useDebounceFn((keyword: string) => {
  void loadModules((keyword ?? '').trim())
}, 300)

function onModuleChange(value: unknown) {
  const id = value == null ? '' : String(value)
  selectedModule.value = moduleOptions.value.find(item => item.id === id) ?? selectedModule.value
}

const packageOptions = ref<DecompilePackageOption[]>([])
const packagesLoading = ref(false)

async function loadPackages(sourceId: string) {
  if (!sourceId) {
    packageOptions.value = []
    return
  }
  packagesLoading.value = true
  try {
    packageOptions.value = await fetchDecompilePackageOptions(sourceId)
  }
  finally {
    packagesLoading.value = false
  }
}

function onSourceChange(value: unknown) {
  const sourceId = value == null ? '' : String(value)
  form.package_name = ''
  void loadPackages(sourceId)
}

function openAdd() {
  form.module_id = ''
  form.source_id = sourceOptions.value[0]?.value || ''
  form.package_name = ''
  form.remark = ''
  selectedModule.value = null
  modalVisible.value = true
  void loadModules('')
  void loadPackages(form.source_id)
}

async function submit() {
  if (!form.module_id) {
    Message.warning('请选择模块')
    return
  }
  if (!form.source_id) {
    Message.warning('请选择反编译源')
    return
  }
  if (!form.package_name.trim()) {
    Message.warning('请选择或输入 ZIP 包名')
    return
  }
  saving.value = true
  try {
    const id = await saveModulePackageMap({
      module_id: form.module_id,
      source_id: form.source_id,
      package_name: form.package_name.trim(),
      remark: form.remark.trim() || undefined,
    })
    if (!id)
      return
    Message.success('映射已保存')
    modalVisible.value = false
    await reload()
  }
  finally {
    saving.value = false
  }
}

async function removeMapping(row: ModulePackageMapRow) {
  const ok = await deleteModulePackageMap(row.id)
  if (!ok)
    return
  Message.success('映射已删除')
  await reload()
}

onMounted(() => {
  void reload()
})

defineExpose({ reload })
</script>

<template>
  <a-card :bordered="false" title="模块 ↔ ZIP 包映射" class="module-map-card">
    <a-alert type="info" class="m-b-12px">
      把模块与反编译源里的 ZIP 包显式关联，可直接按模块/应用查找「ZIP 包 ↔ 应用、项目组、业务/产品领域」关系；
      任务启动自动同步源码时也会按该映射定位需要更新的包。包名按逻辑关联，重新反编译后映射不丢失。
    </a-alert>
    <a-row :gutter="12" class="m-b-12px">
      <a-col :span="5">
        <a-input v-model="query.keyword" placeholder="搜索模块/包/应用/项目组/领域" allow-clear @press-enter="search()" />
      </a-col>
      <a-col :span="4">
        <a-select v-model="query.source_id" placeholder="反编译源" allow-clear>
          <a-option v-for="opt in sourceOptions" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </a-option>
        </a-select>
      </a-col>
      <a-col :span="3">
        <a-select v-model="query.product_line" placeholder="产品线" allow-clear>
          <a-option value="星瀚">
            星瀚
          </a-option>
          <a-option value="星空">
            星空
          </a-option>
        </a-select>
      </a-col>
      <a-col :span="12">
        <a-space>
          <a-button type="primary" @click="search()">
            查询
          </a-button>
          <a-button @click="reset()">
            重置
          </a-button>
          <a-button type="primary" status="success" @click="openAdd()">
            新增映射
          </a-button>
          <a-button @click="reload()">
            刷新
          </a-button>
        </a-space>
      </a-col>
    </a-row>
    <a-table
      :data="rows"
      :loading="loading"
      :pagination="{ current: query.page_num, pageSize: query.page_size, total, showTotal: true }"
      row-key="id"
      :scroll="{ x: 1400 }"
      @page-change="changePage"
    >
      <template #columns>
        <a-table-column title="模块" :width="210" ellipsis tooltip>
          <template #cell="{ record }">
            <div>{{ record.module_name || '—' }}</div>
            <div class="sub">
              {{ record.module_code || '—' }} · {{ record.product_line || '—' }}
            </div>
          </template>
        </a-table-column>
        <a-table-column title="项目组 / 领域" :width="260" ellipsis tooltip>
          <template #cell="{ record }">
            {{ moduleRelation(record) }}
            <div v-if="record.cloud_name" class="sub">
              {{ record.cloud_name }}
            </div>
          </template>
        </a-table-column>
        <a-table-column title="ZIP 包" :width="240" ellipsis tooltip>
          <template #cell="{ record }">
            <div>{{ record.package_name }}</div>
            <div class="sub">
              {{ record.source_name || record.source_code || record.source_id }}
              <a-tag v-if="!record.package_exists" color="orange" size="small" style="margin-left: 6px">
                包清单暂无
              </a-tag>
              <a-tag v-else-if="record.package_status && record.package_status !== 'ok'" color="gray" size="small" style="margin-left: 6px">
                {{ record.package_status }}
              </a-tag>
            </div>
          </template>
        </a-table-column>
        <a-table-column title="应用" :width="180" ellipsis tooltip>
          <template #cell="{ record }">
            <span v-if="record.app_number">{{ record.app_number }} / {{ record.app_name || '—' }}</span>
            <a-tag v-else color="orange">
              未归类
            </a-tag>
          </template>
        </a-table-column>
        <a-table-column title="包项目组" :width="180" ellipsis tooltip>
          <template #cell="{ record }">
            <span v-if="record.package_project_group_code">
              {{ record.package_project_group_code }} / {{ record.package_project_group_name || '—' }}
            </span>
            <span v-else class="sub">—</span>
          </template>
        </a-table-column>
        <a-table-column title="更新时间" :width="170" ellipsis tooltip>
          <template #cell="{ record }">
            {{ record.updated_at || record.created_at || '—' }}
          </template>
        </a-table-column>
        <a-table-column title="备注" :width="160" ellipsis tooltip>
          <template #cell="{ record }">
            {{ record.remark || '—' }}
          </template>
        </a-table-column>
        <a-table-column title="操作" :width="90" fixed="right">
          <template #cell="{ record }">
            <a-popconfirm content="确认删除该映射？" type="warning" @ok="removeMapping(record)">
              <a-button size="small" type="text" status="danger">
                删除
              </a-button>
            </a-popconfirm>
          </template>
        </a-table-column>
      </template>
    </a-table>

    <a-modal v-model:visible="modalVisible" title="新增模块 ↔ ZIP 包映射" :ok-loading="saving" @ok="submit">
      <a-form :model="{}" layout="vertical">
        <a-form-item label="模块" required>
          <a-select
            v-model="form.module_id"
            :loading="moduleLoading"
            allow-search
            placeholder="输入模块名称/编码搜索"
            @search="onModuleSearch"
            @change="onModuleChange"
          >
            <a-option v-for="m in moduleSelectOptions" :key="m.id" :value="m.id">
              {{ moduleLabel(m) }}
            </a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="反编译源" required>
          <a-select v-model="form.source_id" placeholder="选择反编译源" @change="onSourceChange">
            <a-option v-for="opt in sourceOptions" :key="opt.value" :value="opt.value">
              {{ opt.label }}
            </a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="ZIP 包" required help="从包清单选择，或直接输入包名（可先配置映射，后续同步时再下载）">
          <a-select
            v-model="form.package_name"
            :loading="packagesLoading"
            allow-search
            allow-create
            placeholder="选择或输入 ZIP 包名"
          >
            <a-option v-for="pkg in packageOptions" :key="pkg.package_name" :value="pkg.package_name">
              {{ packageLabel(pkg) }}
            </a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="备注">
          <a-textarea v-model="form.remark" :auto-size="{ minRows: 2 }" placeholder="可选" />
        </a-form-item>
      </a-form>
    </a-modal>
  </a-card>
</template>

<style scoped>
.module-map-card { margin-top: 16px; }
.sub { color: var(--color-text-3); font-size: 12px; }
</style>
