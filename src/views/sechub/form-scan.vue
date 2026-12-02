<script setup lang="ts">
/**
 * 表单自动化回归（原「表单安全遍历」）：表单测试运行记录列表。
 * 单表单/批量表单测试都在这里留运行记录；结果进「表单测试结果」。
 */
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'

import { formatTime } from '@/hooks'
import FormAutomationRunModal from './components/FormAutomationRunModal.vue'
import { fetchFormRuns } from './services/formTestService'

// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'form-scan' })

const router = useRouter()
const loading = ref(false)
const createVisible = ref(false)
const rows = ref<any[]>([])
const total = ref(0)
const pageNum = ref(1)
const pageSize = ref(20)

const pagination = computed(() => ({
  current: pageNum.value,
  pageSize: pageSize.value,
  total: total.value,
  showTotal: true,
  showPageSize: true,
}))

const STATUS: Record<string, { label: string, color: string }> = {
  pending: { label: '待执行', color: 'gray' },
  running: { label: '运行中', color: 'blue' },
  success: { label: 'PASS', color: 'green' },
  failed: { label: 'FAIL', color: 'red' },
  partial: { label: '部分通过', color: 'orange' },
}
function statusMeta(value?: string | null) {
  return STATUS[value || ''] ?? { label: value || '--', color: 'gray' }
}

async function load() {
  loading.value = true
  try {
    const res = await fetchFormRuns({ page_num: pageNum.value, page_size: pageSize.value })
    rows.value = res?.list || []
    total.value = Number(res?.total || 0)
  }
  finally {
    loading.value = false
  }
}
void load()

function onCreated() {
  void load()
}

function openResults(record: any) {
  if (!record?.id)
    return
  void router.push({ name: 'form-results', query: { run_id: record.id } })
}
</script>

<template>
  <div class="form-scan">
    <a-card :bordered="false">
      <div class="head">
        <div>
          <div class="title">
            表单自动化回归
          </div>
          <div class="hint">
            单表单/批量表单测试运行记录；F1/F2/F4 结果进「表单测试结果」，F3 元数据检查进「配置检查」。
          </div>
        </div>
        <a-space>
          <a-button :loading="loading" @click="load">
            刷新
          </a-button>
          <a-button type="primary" @click="createVisible = true">
            新建测试
          </a-button>
        </a-space>
      </div>
      <a-table
        :data="rows"
        :loading="loading"
        :pagination="pagination"
        row-key="id"
        size="small"
        @page-change="(page: number) => { pageNum = page; load() }"
        @page-size-change="(size: number) => { pageSize = size; pageNum = 1; load() }"
      >
        <template #columns>
          <a-table-column title="运行名称" data-index="name" :width="280" ellipsis tooltip />
          <a-table-column title="状态" :width="90">
            <template #cell="{ record }">
              <a-tag :color="statusMeta(record.status).color">
                {{ statusMeta(record.status).label }}
              </a-tag>
            </template>
          </a-table-column>
          <a-table-column title="通过/失败" :width="100">
            <template #cell="{ record }">
              <span class="pass">{{ record.pass_cnt }}</span> / <span class="fail">{{ record.fail_cnt }}</span>
            </template>
          </a-table-column>
          <a-table-column title="结果数" data-index="total_cases" :width="80" />
          <a-table-column title="创建时间" :width="170">
            <template #cell="{ record }">
              {{ formatTime(record.created_at) }}
            </template>
          </a-table-column>
          <a-table-column title="操作" :width="100" fixed="right">
            <template #cell="{ record }">
              <a-link @click="openResults(record)">
                查看结果
              </a-link>
            </template>
          </a-table-column>
        </template>
        <template #empty>
          <a-empty description="暂无表单测试运行：在表单概览/结果页点「测试此表单」发起" />
        </template>
      </a-table>
    </a-card>
    <FormAutomationRunModal v-model:visible="createVisible" @completed="onCreated" />
  </div>
</template>

<style scoped>
.form-scan { padding: 0; }
.head { display: flex; align-items: flex-start; justify-content: space-between; margin-bottom: 12px; }
.title { font-size: 16px; font-weight: 600; }
.hint { color: var(--color-text-3); font-size: 12px; margin-top: 4px; }
.pass { color: var(--color-success-6); }
.fail { color: var(--color-danger-6); }
</style>
