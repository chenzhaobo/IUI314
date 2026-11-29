<script setup lang="ts">
/** 表单概览 → 元数据扫描明细抽屉（权限 1 项 + 敏感操作日志检测点） */
import type { TableColumnData } from '@arco-design/web-vue'
import { computed, ref, watch } from 'vue'

import { ApiSecFormTest } from '@/api/sechubApis'
import { getAction } from '@/hooks'

interface ScanPoint {
  oper_key: string
  oper_name?: string | null
  exists?: boolean
  log_enable?: boolean
  permission_bound?: boolean
  state?: string
}

interface ScanDetail {
  form_number: string
  form_name?: string | null
  app_name?: string | null
  perm_state: string
  fail_total: number
  na_total: number
  check_total: number
  synced_at?: string | null
  detail?: ScanPoint[]
}

const props = withDefaults(defineProps<{
  formNumber: string
  productLine?: string
}>(), { productLine: '' })

const visible = defineModel<boolean>('visible', { required: true })

const loading = ref(false)
const detail = ref<ScanDetail | null>(null)

const POINT_LABEL: Record<string, string> = {
  pass: '通过',
  fail: '不通过',
  na: '不涉及',
}
const POINT_COLOR: Record<string, string> = { pass: 'green', fail: 'red', na: 'gray' }

const detailPoints = computed(() => {
  const current = detail.value
  if (!current) {
    return []
  }
  const points: Array<{ key: string, name: string, state: string, note: string }> = [
    {
      key: '__perm__',
      name: '权限配置检查',
      state: current.perm_state,
      note: current.perm_state === 'fail'
        ? '开了功能权限控制（ControlFunction=true）但未配置权限项（PermissionItems）'
        : (current.perm_state === 'na' ? '元数据未开启权限控制开关（不涉及）' : '已配置权限项'),
    },
  ]
  for (const point of current.detail || []) {
    const state = point.state || (point.exists === false ? 'na' : (point.log_enable ? 'pass' : 'fail'))
    points.push({
      key: point.oper_key,
      name: point.oper_name || point.oper_key,
      state,
      note: point.exists === false
        ? '该表单没有此操作（不涉及）'
        : (point.log_enable ? '已开启操作日志' : '未开启操作日志（logEnable != true）'),
    })
  }
  return points
})

const columns: TableColumnData[] = [
  { title: '检测点', dataIndex: 'name', width: 160 },
  { title: '状态', dataIndex: 'state', width: 90, slotName: 'state' },
  { title: '说明', dataIndex: 'note' },
]

async function loadDetail() {
  const formNumber = props.formNumber.trim()
  if (!formNumber) {
    return
  }
  loading.value = true
  detail.value = null
  try {
    const res = await getAction<ScanDetail>(ApiSecFormTest.formDetail, {
      form_number: formNumber,
      product_line: props.productLine || undefined,
    })
    detail.value = res || null
  }
  finally {
    loading.value = false
  }
}

watch(
  () => [visible.value, props.formNumber],
  () => {
    if (visible.value) {
      void loadDetail()
    }
  },
)
</script>

<template>
  <a-drawer
    v-model:visible="visible"
    :width="620"
    :title="`元数据扫描明细：${formNumber}`"
    unmount-on-close
  >
    <a-spin :loading="loading" style="display: block">
      <template v-if="detail">
        <a-descriptions :column="2" size="small" bordered style="margin-bottom: 12px">
          <a-descriptions-item label="表单名称">
            {{ detail.form_name || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="应用">
            {{ detail.app_name || '--' }}
          </a-descriptions-item>
          <a-descriptions-item label="不通过">
            {{ detail.fail_total }}
          </a-descriptions-item>
          <a-descriptions-item label="不涉及">
            {{ detail.na_total }}
          </a-descriptions-item>
          <a-descriptions-item label="检测点总数">
            {{ detail.check_total }}
          </a-descriptions-item>
          <a-descriptions-item label="扫描时间">
            {{ detail.synced_at || '--' }}
          </a-descriptions-item>
        </a-descriptions>
        <a-table :data="detailPoints" :columns="columns" :pagination="false" row-key="key" size="small">
          <template #state="{ record }">
            <a-tag :color="POINT_COLOR[record.state] || 'gray'" size="small">
              {{ POINT_LABEL[record.state] || record.state }}
            </a-tag>
          </template>
        </a-table>
      </template>
      <a-empty v-else-if="!loading" description="该表单暂无元数据扫描记录（先执行一次包含静态扫描的测试任务）" />
    </a-spin>
  </a-drawer>
</template>
