<script setup lang="ts">
/**
 * 自动化回归 → 回归套件面板
 *
 * 一个套件 = 一套回归配置（test_types/scope/cron）+ N 个环境绑定；
 * 触发时后端按环境复用/创建单环境任务并建 run。
 */
import type { SecRegressionSuite, SecRegressionSuiteTriggerResult } from '@/api/sechubApis'
import { Message, Modal } from '@arco-design/web-vue'
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'

import { ApiSecRegressionSuite, resolveStaticScanApi } from '@/api/sechubApis'
import ListPage from '@/components/common/ListPage.vue'
import { postAction, useGet } from '@/hooks'
import { toSuiteRuns } from '../../composables/secNavigation'
import RegressionSuiteEnvs from '../RegressionSuiteEnvs.vue'
import RegressionSuiteForm from '../RegressionSuiteForm.vue'
import RegressionSuiteTable from '../RegressionSuiteTable.vue'

const props = withDefaults(defineProps<{
  /** 测试结果详情「套件」跳转时按编码过滤 */
  initialSuiteCode?: string
}>(), { initialSuiteCode: '' })

const router = useRouter()

const searchForm = reactive({
  keyword: props.initialSuiteCode,
  product_line: '',
  status: '',
})
const pageNum = ref(1)
const pageSize = ref(20)

const { isFetching: loading, data: rawData, execute: fetchData } = useGet<{ list: SecRegressionSuite[], total: number }>(
  ApiSecRegressionSuite.list,
  computed(() => ({
    page_num: pageNum.value,
    page_size: pageSize.value,
    keyword: searchForm.keyword || undefined,
    product_line: searchForm.product_line || undefined,
    status: searchForm.status || undefined,
  })),
  { immediate: true },
)

const tableData = computed(() => rawData.value?.list || [])
const pagination = computed(() => ({
  current: pageNum.value,
  pageSize: pageSize.value,
  total: rawData.value?.total || 0,
  showTotal: true,
  showPageSize: true,
}))

const formVisible = ref(false)
const editingSuite = ref<SecRegressionSuite | null>(null)
const envsVisible = ref(false)
const envsSuite = ref<SecRegressionSuite | null>(null)

function openAdd() {
  editingSuite.value = null
  formVisible.value = true
}

function openEdit(record: SecRegressionSuite) {
  editingSuite.value = record
  formVisible.value = true
}

function openEnvs(record: SecRegressionSuite) {
  envsSuite.value = record
  envsVisible.value = true
}

/** 套件运行只认「所属任务 ∈ 该套件」，runs 接口原生支持 suite_id 过滤 */
function openRuns(record: SecRegressionSuite) {
  router.push(toSuiteRuns(record.id, record.name))
}

function handleSaved() {
  fetchData()
}

function handleDelete(record: SecRegressionSuite) {
  Modal.confirm({
    title: '删除套件',
    content: `确认删除「${record.name}」？删除后不再调度，已产生的任务与运行记录保留。`,
    okText: '删除',
    cancelText: '取消',
    onOk: async () => {
      const res = await postAction<string>(resolveStaticScanApi(ApiSecRegressionSuite.delete, { id: record.id }))
      if (res === null)
        return
      Message.success('删除成功')
      await fetchData()
    },
  })
}

function handleTrigger(record: SecRegressionSuite) {
  Modal.confirm({
    title: '手动触发套件',
    content: `确认触发「${record.name}」？将为每个启用环境各建一条运行记录，已有未结束运行的环境会被跳过。`,
    okText: '触发',
    cancelText: '取消',
    onOk: async () => {
      const res = await postAction<SecRegressionSuiteTriggerResult>(
        resolveStaticScanApi(ApiSecRegressionSuite.run, { id: record.id }),
      )
      if (res === null)
        return
      if (res.skipped)
        Message.warning(`已触发 ${res.triggered} 个环境，跳过 ${res.skipped} 个`)
      else
        Message.success(`已触发 ${res.triggered} 个环境`)
      if (res.skipped_envs.length) {
        Modal.info({
          title: '跳过的环境',
          content: res.skipped_envs.map(item => `${item.env_id}：${item.reason}`).join('；'),
        })
      }
      await fetchData()
    },
  })
}

function handleSearch() {
  pageNum.value = 1
  fetchData()
}

function handleReset() {
  searchForm.keyword = ''
  searchForm.product_line = ''
  searchForm.status = ''
  handleSearch()
}

function handlePageChange(page: number) {
  pageNum.value = page
  fetchData()
}

function handlePageSizeChange(size: number) {
  pageSize.value = size
  pageNum.value = 1
  fetchData()
}
</script>

<template>
  <div class="automation-panel">
    <ListPage>
      <template #filter>
        <div class="filter-bar">
          <div class="f-wide">
            <a-input
              v-model="searchForm.keyword"
              placeholder="套件名称 / 编码"
              allow-clear
              @press-enter="handleSearch"
              @clear="handleSearch"
            />
          </div>
          <div class="f-mid">
            <a-select v-model="searchForm.product_line" placeholder="产品线" allow-clear @change="handleSearch">
              <a-option value="星瀚">
                星瀚
              </a-option>
              <a-option value="星空">
                星空
              </a-option>
            </a-select>
          </div>
          <div class="f-mid">
            <a-select v-model="searchForm.status" placeholder="状态" allow-clear @change="handleSearch">
              <a-option value="active">
                启用
              </a-option>
              <a-option value="archived">
                已归档
              </a-option>
            </a-select>
          </div>
          <a-button type="primary" @click="handleSearch">
            查询
          </a-button>
          <a-button @click="handleReset">
            重置
          </a-button>
        </div>
      </template>

      <template #toolbar>
        <div class="toolbar-spacer" />
        <a-button type="primary" @click="openAdd">
          新建套件
        </a-button>
      </template>

      <template #default="{ tableHeight }">
        <RegressionSuiteTable
          :rows="tableData"
          :loading="loading"
          :pagination="pagination"
          :table-height="tableHeight"
          @page-change="handlePageChange"
          @page-size-change="handlePageSizeChange"
          @open-envs="openEnvs"
          @open-runs="openRuns"
          @edit="openEdit"
          @trigger="handleTrigger"
          @delete="handleDelete"
        />
      </template>
    </ListPage>

    <RegressionSuiteForm
      v-model:visible="formVisible"
      :suite="editingSuite"
      @saved="handleSaved"
    />
    <RegressionSuiteEnvs
      v-model:visible="envsVisible"
      :suite="envsSuite"
      @changed="handleSaved"
    />
  </div>
</template>

<style scoped>
.automation-panel {
  height: 100%;
  min-height: 0;
}

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.f-wide {
  width: 240px;
}
.f-mid {
  width: 150px;
}

/* Arco 的 Input / Select 是 inheritAttrs: false，宽度必须落在包裹 div 上 */
.filter-bar > div :deep(.arco-select),
.filter-bar > div :deep(.arco-input-wrapper) {
  width: 100%;
}

.toolbar-spacer {
  flex: 1;
}
</style>
