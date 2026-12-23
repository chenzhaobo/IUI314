<script lang="ts" setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { Message } from '@arco-design/web-vue'
import { formatTime, getAction, remoteTableQueryPatch, type RemoteTableChange, useGet, useTableAutoHeight, useToken, withTableDefaults } from '@/hooks'
import { ApiPerfReport, ApiPerfScript, ApiPerfIteration, ApiPerfRun } from '@/api/apis'
import ConcPromoteButton from './conc/ConcPromoteButton.vue'
import ProfileTab from './report/ProfileTab.vue'
import ResourceTab from './report/ResourceTab.vue'

// 组件名必须与路由 name（= sys_menu.path 'report'）逐字一致，keep-alive :include 才能缓存本页
// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'report' })
const route = useRoute()

// ── 页签控制 ──────────────────────────────────
const activeTab = ref('list')

// ── 报告列表 ──────────────────────────────────
const queryParams = ref({ page_num: 1, page_size: 10, script_id: '', iteration_id: '', keyword: '', trigger_type: '', domain_code: '', filters: undefined as string | undefined, sort_by: undefined as string | undefined, sort_order: undefined as string | undefined })
const { isFetching: isLoading, data: rawListData, execute: getList } = useGet<any>(ApiPerfReport.list, queryParams, { immediate: true })
const dataList = computed(() => rawListData.value?.list || [])
const total = computed(() => rawListData.value?.total || 0)

function handleSearch() { queryParams.value.page_num = 1; getList() }
function handlePageChange(page: number) { queryParams.value.page_num = page; getList() }
// 改每页条数必须同时回到第 1 页：原本停在第 5 页、条数从 10 改成 50 时，
// 第 5 页往往已超出新的总页数，后端返回空列表，看起来像"数据没了"。
function handlePageSizeChange(size: number) { queryParams.value.page_size = size; queryParams.value.page_num = 1; getList() }
function handleRemoteChange(change: RemoteTableChange) {
  Object.assign(queryParams.value, remoteTableQueryPatch(change))
  getList()
}

// 脚本筛选下拉
const { data: scriptData } = useGet<any>(ApiPerfScript.getList, { page_num: 1, page_size: 100 }, { immediate: true })
const scriptOptions = computed(() => (scriptData.value?.list || []).map((s: any) => ({ label: s.name, value: s.id })))

// 迭代筛选下拉
const { data: iterData } = useGet<any>(ApiPerfIteration.getList, { page_num: 1, page_size: 100, status: '1' }, { immediate: true })
const iterOptions = computed(() => (iterData.value?.list || []).map((i: any) => ({ label: i.name, value: i.id })))
const iterMap = computed(() => {
  const m: Record<string, any> = {}
  for (const i of (iterData.value?.list || [])) m[i.id] = i
  return m
})

const columns = withTableDefaults([
  { title: '脚本名称', dataIndex: 'script_name', width: 200, fixed: 'left' as const },
  { title: '迭代', dataIndex: 'iteration_name', width: 140, slotName: 'iteration' },
  { title: '触发方式', dataIndex: 'trigger_type', width: 80, slotName: 'trigger_type' },
  { title: '样本数', dataIndex: 'summary_json.sample_count', width: 80, slotName: 'sample_count' },
  { title: '平均(ms)', dataIndex: 'summary_json.average_ms', width: 90, slotName: 'avg_ms' },
  { title: 'P90(ms)', dataIndex: 'summary_json.pct90_ms', width: 90, slotName: 'p90_ms' },
  { title: 'P95(ms)', dataIndex: 'summary_json.pct95_ms', width: 90, slotName: 'p95_ms' },
  { title: 'P99(ms)', dataIndex: 'summary_json.pct99_ms', width: 90, slotName: 'p99_ms' },
  { title: '错误率', dataIndex: 'summary_json.error_pct', width: 80, slotName: 'error_pct' },
  { title: '吞吐量(req/s)', dataIndex: 'summary_json.throughput', width: 110, slotName: 'throughput' },
  { title: '开始时间', dataIndex: 'started_at', width: 160, slotName: 'started_at' },
  { title: '结束时间', dataIndex: 'finished_at', width: 160, slotName: 'finished_at' },
  { title: '耗时(秒)', dataIndex: 'duration_ms', width: 90, slotName: 'duration' },
  { title: '操作', dataIndex: 'operations', slotName: 'operations', width: 280, fixed: 'right' as const },
])

// ── 聚合报告明细（页签展示） ──────────────────────────────────
const detailLoading = ref(false)
const detailList = ref<any[]>([])
const detailScriptName = ref('')
const detailScope = ref<'key' | 'all'>('key')
const keyDetailCount = computed(() => detailList.value.filter((r: any) => r.is_key_txn === '1').length)
const allDetailCount = computed(() => detailList.value.length)
const detailDisplayList = computed(() =>
  detailScope.value === 'key' ? detailList.value.filter((r: any) => r.is_key_txn === '1') : detailList.value,
)
// 「资源数据」页签按当前明细的 run_id 懒加载（切到该页签才挂载组件）
const detailRunId = ref('')
const highlightTxnCode = ref('')

function detailRowClass(record: any): string {
  const classes: string[] = []
  if (record.is_total === '1')
    classes.push('total-row')
  const code = highlightTxnCode.value
  if (code && (record.txn_code === code || String(record.label || '').includes(`(${code})`)))
    classes.push('highlight-row')
  return classes.join(' ')
}

const detailColumns = withTableDefaults([
  { title: 'Label', dataIndex: 'label', width: 250, fixed: 'left' as const },
  { title: '# Samples', dataIndex: 'sample_count', width: 90 },
  { title: 'Average(ms)', dataIndex: 'average_ms', width: 100, slotName: 'd_avg' },
  { title: 'Median(ms)', dataIndex: 'median_ms', width: 100, slotName: 'd_median' },
  { title: '90% Line', dataIndex: 'pct90_ms', width: 90, slotName: 'd_p90' },
  { title: '95% Line', dataIndex: 'pct95_ms', width: 90, slotName: 'd_p95' },
  { title: '99% Line', dataIndex: 'pct99_ms', width: 90, slotName: 'd_p99' },
  { title: 'Min(ms)', dataIndex: 'min_ms', width: 80 },
  { title: 'Max(ms)', dataIndex: 'max_ms', width: 80 },
  { title: 'Error%', dataIndex: 'error_pct', width: 80, slotName: 'd_err' },
  { title: 'Throughput', dataIndex: 'throughput', width: 100, slotName: 'd_thr' },
  { title: 'Received KB/s', dataIndex: 'received_kbps', width: 110, slotName: 'd_rcv' },
  { title: 'Sent KB/s', dataIndex: 'sent_kbps', width: 100, slotName: 'd_snt' },
])

// ── 表格高度自适应（滚动条在表格内，表头固定）──────────
// 列表页与明细页在不同 tab-pane，各用一个容器 ref 独立测算
const listWrap = ref<HTMLElement>()
const { tableHeight: listTableHeight } = useTableAutoHeight(listWrap)
const detailWrap = ref<HTMLElement>()
const { tableHeight: detailTableHeight } = useTableAutoHeight(detailWrap)

async function handleViewDetail(record: any, highlightCode = '') {
  detailScriptName.value = record.script_name || ''
  detailRunId.value = record.id || ''
  activeTab.value = 'detail'
  detailLoading.value = true
  detailList.value = []
  detailScope.value = 'key'
  highlightTxnCode.value = highlightCode

  const res = await getAction<any>(ApiPerfReport.detail, { run_id: record.id })
  if (!res) {
    detailLoading.value = false
    return
  }
  detailList.value = res || []
  if (highlightCode && !detailList.value.some((row: any) => row.txn_code === highlightCode || String(row.label || '').includes(`(${highlightCode})`)))
    detailScope.value = 'all'
  detailLoading.value = false
}

// ── 从 URL 参数自动过滤/打开明细（从执行页跳转） ──────────────────────────────────
onMounted(async () => {
  // 从执行页“历史”按钮跳转：按 script_id 过滤
  const sid = route.query.script_id as string
  if (sid) {
    queryParams.value.script_id = sid
    await getList()
  }

  // 从执行页“报告”按钮跳转：直接打开明细
  const rid = route.query.run_id as string
  if (rid) {
    const txnCode = typeof route.query.txn_code === 'string' ? route.query.txn_code.trim() : ''
    setTimeout(() => {
      const record = dataList.value.find((r: any) => r.id.trim() === rid.trim())
      if (record) {
        handleViewDetail(record, txnCode)
      } else {
        handleViewDetail({ id: rid, script_name: '从执行页跳转' }, txnCode)
      }
    }, 500)
  }
})

// ── HTML报告预览 ──────────────────────────────────
const previewVisible = ref(false)
const previewRunId = ref('')
const previewUrl = ref('')
const previewLoading = ref(false)

async function handlePreview(record: any) {
  previewRunId.value = record.id
  previewVisible.value = true
  previewLoading.value = false
  const base = import.meta.env.VITE_API_BASE_URL || ''
  previewUrl.value = `${base}/perf/report/html/${encodeURIComponent(record.id)}/html_report/index.html`
}

// ── CSV导出 ──────────────────────────────────
async function handleExport(record: any) {
  const { token } = useToken()
  const base = import.meta.env.VITE_API_BASE_URL || ''
  try {
    const resp = await fetch(`${base}/perf/report/export?run_id=${encodeURIComponent(record.id)}`, {
      headers: { Authorization: token },
    })
    const blob = await resp.blob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `report_${record.id.substring(0, 8)}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  } catch {
    Message.error('导出失败')
  }
}


function fmt(n: number | undefined | null, digits = 2): string {
  if (n === undefined || n === null) return '-'
  return Number(n).toFixed(digits)
}

async function handleDownloadJmx(record: any) {
  const { token } = useToken()
  const base = import.meta.env.VITE_API_BASE_URL || ''
  try {
    const resp = await fetch(`${base}${ApiPerfRun.downloadJmx}?id=${encodeURIComponent(record.id)}&source=run`, {
      headers: { Authorization: token },
    })
    const contentType = resp.headers.get('content-type') || ''
    if (contentType.includes('application/json')) {
      const data = await resp.json()
      Message.error(data.msg || '下载失败')
      return
    }
    if (!resp.ok) { Message.error('下载失败'); return }
    const blob = await resp.blob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${record.script_name || record.id.substring(0, 8)}.jmx`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  } catch {
    Message.error('下载失败')
  }
}
</script>

<template>
  <div class="perf-report">
    <a-tabs v-model:active-key="activeTab">
      <!-- 报告列表 -->
      <a-tab-pane key="list" title="报告列表">
        <!-- 查询栏 -->
        <a-card :bordered="false" class="m-b-8px">
          <a-row :gutter="16">
            <a-col :span="6">
              <a-input-search v-model="queryParams.keyword" placeholder="搜索脚本名称" allow-clear @search="handleSearch" @press-enter="handleSearch" />
            </a-col>
            <a-col :span="5">
              <a-select v-model="queryParams.script_id" :options="scriptOptions" placeholder="按脚本筛选" allow-clear allow-search @change="handleSearch" />
            </a-col>
            <a-col :span="4">
              <a-select v-model="queryParams.iteration_id" :options="iterOptions" placeholder="按迭代筛选" allow-clear @change="handleSearch" />
            </a-col>
            <a-col :span="4">
              <a-select v-model="queryParams.trigger_type" placeholder="触发方式" allow-clear @change="handleSearch">
                <a-option value="task">task</a-option>
                <a-option value="retry">retry</a-option>
                <a-option value="manual">manual</a-option>
                <a-option value="import">import</a-option>
              </a-select>
            </a-col>
            <a-col :span="5">
              <a-button type="primary" @click="handleSearch">搜索</a-button>
            </a-col>
          </a-row>
        </a-card>

        <!-- 报告列表 -->
        <div ref="listWrap">
        <a-card :bordered="false" title="压测报告列表">
<data-table
  column-resizable
            :loading="isLoading"
            :data="dataList"
            :columns="columns"
            row-key="id"
            :scroll="{ minWidth: 1900, y: listTableHeight }"
            :pagination="{ total, current: queryParams.page_num, pageSize: queryParams.page_size, showTotal: true, showPageSize: true }"
            @page-change="handlePageChange"
            @page-size-change="handlePageSizeChange"
            @remote-change="handleRemoteChange"
            remote
          >
            <template #started_at="{ record }">{{ formatTime(record.started_at) }}</template>
            <template #finished_at="{ record }">{{ formatTime(record.finished_at) }}</template>
            <template #iteration="{ record }">{{ record.iteration_name || (record.iteration_id ? (iterMap[record.iteration_id]?.name || record.iteration_id.substring(0, 8)) : '-') }}</template>
            <template #trigger_type="{ record }">
              <a-tag :color="record.trigger_type === 'task' ? 'blue' : (record.trigger_type === 'retry' ? 'orange' : 'gray')">{{ record.trigger_type }}</a-tag>
            </template>
            <template #sample_count="{ record }">{{ record.summary_json?.sample_count ?? '-' }}</template>
            <template #avg_ms="{ record }">{{ record.summary_json ? fmt(record.summary_json.average_ms, 0) : '-' }}</template>
            <template #p90_ms="{ record }">{{ record.summary_json ? fmt(record.summary_json.pct90_ms, 0) : '-' }}</template>
            <template #p95_ms="{ record }">{{ record.summary_json ? fmt(record.summary_json.pct95_ms, 0) : '-' }}</template>
            <template #p99_ms="{ record }">{{ record.summary_json ? fmt(record.summary_json.pct99_ms, 0) : '-' }}</template>
            <template #error_pct="{ record }">
              <span :style="{ color: record.summary_json && record.summary_json.error_pct > 5 ? 'red' : 'inherit' }">
                {{ record.summary_json ? fmt(record.summary_json.error_pct) + '%' : '-' }}
              </span>
            </template>
            <template #throughput="{ record }">{{ record.summary_json ? fmt(record.summary_json.throughput) : '-' }}</template>
            <template #duration="{ record }">{{ record.duration_ms ? fmt(record.duration_ms / 1000, 1) + 's' : '-' }}</template>

            <template #operations="{ record }">
              <a-space>
                <a-button type="text" size="small" @click="handleViewDetail(record)">查看明细</a-button>
                <a-button type="text" size="small" @click="handlePreview(record)">HTML预览</a-button>
                <a-button type="text" size="small" @click="handleExport(record)">导出CSV</a-button>
                <a-button type="text" size="small" @click="handleDownloadJmx(record)">下载JMX</a-button>
              </a-space>
            </template>
          </data-table>
        </a-card>
        </div>
      </a-tab-pane>

      <!-- 聚合报告明细 -->
      <a-tab-pane key="detail" :title="`聚合报告明细${detailScriptName ? ' — ' + detailScriptName : ''}`">
        <div ref="detailWrap">
          <div style="margin-bottom: 8px; display: flex; align-items: center; gap: 12px; flex-wrap: wrap">
            <ConcPromoteButton :run-id="detailRunId" />
            <a-radio-group v-model="detailScope" type="button" size="small">
              <a-radio value="key">关键事务 {{ keyDetailCount }}</a-radio>
              <a-radio value="all">全部 Label {{ allDetailCount }}</a-radio>
            </a-radio-group>
            <span v-if="highlightTxnCode" class="detail-scope-hint">已定位事务：{{ highlightTxnCode }}</span>
            <span class="detail-scope-hint">关键事务为 [A] 标注事务；全部 Label 还包含 loaddata、waitprocess、进度条轮询等脚本辅助采样</span>
          </div>
        <a-card :bordered="false">
<data-table
  column-resizable
            :loading="detailLoading"
            :data="detailDisplayList"
            :columns="detailColumns"
            row-key="id"
            :scroll="{ minWidth: 1700, y: detailTableHeight }"
            :pagination="false"
            :row-class="detailRowClass"
          >
            <template #d_avg="{ record }">{{ fmt(record.average_ms, 0) }}</template>
            <template #d_median="{ record }">{{ fmt(record.median_ms, 0) }}</template>
            <template #d_p90="{ record }">{{ fmt(record.pct90_ms, 0) }}</template>
            <template #d_p95="{ record }">{{ fmt(record.pct95_ms, 0) }}</template>
            <template #d_p99="{ record }">{{ fmt(record.pct99_ms, 0) }}</template>
            <template #d_err="{ record }">
              <span :style="{ color: record.error_pct > 5 ? 'red' : 'inherit' }">{{ fmt(record.error_pct) }}%</span>
            </template>
            <template #d_thr="{ record }">{{ fmt(record.throughput) }}</template>
            <template #d_rcv="{ record }">{{ fmt(record.received_kbps) }}</template>
            <template #d_snt="{ record }">{{ fmt(record.sent_kbps) }}</template>
          </data-table>
        </a-card>
        </div>
      </a-tab-pane>

      <!-- 资源数据（101e）：按当前明细的 run_id 取 run/metrics 与快照 -->
      <a-tab-pane key="resource" title="资源数据">
        <a-card :bordered="false">
          <ResourceTab v-if="activeTab === 'resource'" :run-id="detailRunId" />
        </a-card>
      </a-tab-pane>

      <!-- 性能剖析（101e-fe2）：按当前明细的 run_id 取火焰图台账与差分 -->
      <a-tab-pane key="profile" title="性能剖析">
        <a-card :bordered="false">
          <ProfileTab v-if="activeTab === 'profile'" :run-id="detailRunId" />
        </a-card>
      </a-tab-pane>
    </a-tabs>

    <!-- HTML报告预览弹窗 -->
    <a-modal v-model:visible="previewVisible" :title="`HTML报告预览 — ${previewRunId.substring(0, 8)}`" :width="1200" :footer="false" :body-style="{ padding: '0', height: '80vh' }">
      <iframe v-if="previewUrl" :src="previewUrl" style="width: 100%; height: 80vh; border: none;" />
      <a-empty v-else description="报告不存在" style="padding-top: 200px" />
    </a-modal>
  </div>
</template>

<style scoped>
.perf-report { padding: 0; }
.detail-scope-hint { color: var(--color-text-3); font-size: 12px; }
:deep(.total-row) {
  background-color: var(--color-fill-2);
  font-weight: 600;
}
:deep(.highlight-row) {
  background-color: var(--color-primary-light-1);
}
</style>
