<script setup lang="ts">
/**
 * 新建 Agent 派发弹窗：左树选范围 + 环境/配额/流水线/需求 → 预览待测 API → 一键派发。
 * 逻辑自 api-agent-tasks.vue 迁入；派发成功 emit('started', runId) 由页面刷新列表并打开详情。
 */
import { Message } from '@arco-design/web-vue'
import { computed, ref } from 'vue'
import { ApiSecTestEnv } from '@/api/apis'
import { ApiSecScan } from '@/api/sechubApis'
import { getAction, postAction } from '@/hooks'
import ApiInventoryTree from '@/views/metadata/components/ApiInventoryTree.vue'
import { PIPELINE_MODE_OPTIONS } from './apiAgentShared'

interface SecEnv {
  id: string
  env_name?: string | null
  env_type?: string | null
  meta_env_id?: string | null
}

interface TreeScope {
  dimension: string
  kind: 'all' | 'group' | 'app' | 'api'
  code: string
  label: string
  appNumber: string
}

interface PreviewData {
  total: number
  passed: number
  untested: number
  list?: unknown[]
}

const emit = defineEmits<{
  (e: 'started', runId: string): void
}>()

const DIMENSION_OPTIONS = [
  { value: 'product_domain', label: '按产品领域' },
  { value: 'project_group', label: '按项目组' },
  { value: 'business_area', label: '按业务领域' },
  { value: 'app', label: '按应用' },
]

const visible = ref(false)
const dimension = ref('product_domain')
const scope = ref<TreeScope>({ dimension: 'product_domain', kind: 'all', code: '', label: '全部接口', appNumber: '' })
const envs = ref<SecEnv[]>([])
const activeEnvId = ref('')
const model = ref('')
const maxApis = ref(10)
const pipelineMode = ref('hybrid')
const requirementText = ref('')
const includeInternal = ref(false)
const previewing = ref(false)
const preview = ref<PreviewData | null>(null)
const running = ref(false)

const activeEnv = computed(() => envs.value.find(e => e.id === activeEnvId.value))
const scopeText = computed(() => {
  const s = scope.value
  if (s.kind === 'all')
    return '全部接口'
  if (s.kind === 'api')
    return `API ${s.code}`
  if (s.kind === 'app')
    return `应用 ${s.appNumber || s.code}`
  return `${DIMENSION_OPTIONS.find(d => d.value === dimension.value)?.label || dimension.value} · ${s.label || s.code}`
})

function scopeParams(): { dimension: string, code: string } {
  const s = scope.value
  if (s.kind === 'all')
    return { dimension: 'all', code: '' }
  if (s.kind === 'app' || s.kind === 'api')
    return { dimension: 'app', code: s.appNumber || s.code }
  return { dimension: dimension.value, code: s.code }
}

async function loadEnvs() {
  const data = await getAction<{ list?: SecEnv[] }>(ApiSecTestEnv.getList, { page_num: 1, page_size: 200 })
  if (!data)
    return
  envs.value = Array.isArray(data.list) ? data.list : []
  if (!activeEnvId.value && envs.value.length)
    activeEnvId.value = envs.value[0].id
}

function handleTreeSelect(s: TreeScope) {
  scope.value = s
  preview.value = null
}

async function doPreview() {
  if (!activeEnvId.value) {
    Message.warning('请先选择安全测试环境')
    return
  }
  const { dimension: dim, code } = scopeParams()
  previewing.value = true
  try {
    const data = await getAction<PreviewData>(ApiSecScan.apiUntested, {
      env_id: activeEnv.value?.meta_env_id || undefined,
      dimension: dim,
      code,
      only_untested: true,
      limit: 50,
      include_internal: includeInternal.value,
    })
    if (data)
      preview.value = data
  }
  finally {
    previewing.value = false
  }
}

async function startAgent() {
  if (!activeEnvId.value) {
    Message.warning('请先选择安全测试环境')
    return
  }
  const { dimension: dim, code } = scopeParams()
  running.value = true
  try {
    const res = await postAction<{ message?: string, run_id?: string }>(ApiSecScan.apiAgentRun, {
      sec_env_id: activeEnvId.value,
      dimension: dim,
      code,
      model: model.value || undefined,
      max_apis: maxApis.value,
      pipeline_mode: pipelineMode.value,
      include_internal: includeInternal.value,
      requirement_text: requirementText.value.trim() || undefined,
    })
    if (res === null)
      return
    Message.success(res.message || '已派发给 Agent')
    visible.value = false
    emit('started', res.run_id || '')
  }
  finally {
    running.value = false
  }
}

function open() {
  preview.value = null
  requirementText.value = ''
  scope.value = { dimension: dimension.value, kind: 'all', code: '', label: '全部接口', appNumber: '' }
  visible.value = true
  void loadEnvs()
}

defineExpose({ open })
</script>

<template>
  <a-modal
    v-model:visible="visible"
    title="新建 Agent 派发"
    :width="960"
    :footer="false"
    unmount-on-close
  >
    <div class="dispatch">
      <div class="dispatch-tree">
        <div class="dimension-row">
          <span>维度</span>
          <a-select v-model="dimension" size="small" style="width: 150px">
            <a-option v-for="d in DIMENSION_OPTIONS" :key="d.value" :value="d.value">
              {{ d.label }}
            </a-option>
          </a-select>
        </div>
        <div class="tree-wrap">
          <ApiInventoryTree :dimension="dimension" :env-id="activeEnv?.meta_env_id || ''" :idle="!visible" @select="handleTreeSelect" />
        </div>
      </div>
      <div class="dispatch-form">
        <a-form layout="vertical" :model="{}">
          <a-row :gutter="12">
            <a-col :span="12">
              <a-form-item label="安全测试环境" required>
                <a-select v-model="activeEnvId" placeholder="选择环境">
                  <a-option v-for="e in envs" :key="e.id" :value="e.id">
                    {{ e.env_name || e.id }}（{{ e.env_type || '--' }}）
                  </a-option>
                </a-select>
                <template #extra>
                  <span v-if="!envs.length">还没有环境，请先到「环境与账号」新增。</span>
                  <span v-else>真实请求由平台执行，Agent 不接触账号密码。</span>
                </template>
              </a-form-item>
            </a-col>
            <a-col :span="6">
              <a-form-item label="模型">
                <a-input v-model="model" placeholder="留空用默认模型" />
              </a-form-item>
            </a-col>
            <a-col :span="6">
              <a-form-item label="单轮 API 上限">
                <a-input-number v-model="maxApis" :min="1" :max="50" style="width: 100%" />
              </a-form-item>
            </a-col>
            <a-col :span="24">
              <a-form-item label="流水线模式">
                <a-select v-model="pipelineMode">
                  <a-option v-for="m in PIPELINE_MODE_OPTIONS" :key="m.value" :value="m.value">
                    {{ m.label }}
                  </a-option>
                </a-select>
              </a-form-item>
            </a-col>
            <a-col :span="24">
              <a-form-item label="范围选项">
                <a-checkbox v-model="includeInternal">
                  包含内测接口（status=A）
                </a-checkbox>
                <span class="tip">默认只取已发布 C/enabled；勾选后再纳入 A 档。</span>
              </a-form-item>
            </a-col>
            <a-col :span="24">
              <a-form-item label="需求文档 / 说明（可选）">
                <a-textarea
                  v-model="requirementText"
                  placeholder="粘贴需求文档/接口说明。留空则 Agent 自主从源码和 meta 调研；填写后以文档为主、源码核对。梳理结果会回写到 API 资产背景需求。"
                  :auto-size="{ minRows: 2, maxRows: 6 }"
                />
              </a-form-item>
            </a-col>
          </a-row>
          <a-space wrap>
            <a-tag color="arcoblue">
              {{ scopeText }}
            </a-tag>
            <a-button :loading="previewing" @click="doPreview">
              预览待测 API
            </a-button>
            <a-button type="primary" :loading="running" @click="startAgent">
              开始 Agent 测试
            </a-button>
          </a-space>
          <a-alert v-if="preview" type="info" style="margin-top: 12px">
            范围内已发布 {{ preview.total }} 个，已通过 {{ preview.passed }} 个，待测 {{ preview.untested }} 个；
            本次最多派发 {{ Math.min(maxApis, preview.list?.length || 0) }} 个。
          </a-alert>
        </a-form>
      </div>
    </div>
  </a-modal>
</template>

<style scoped>
.dispatch { display: flex; gap: 12px; align-items: flex-start; }
.dispatch-tree { width: 240px; flex: none; }
.dispatch-form { flex: 1; min-width: 0; }
.dimension-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; color: var(--color-text-2); }
.tree-wrap { height: 360px; overflow: auto; }
.tip { margin-left: 8px; color: var(--color-text-3); font-size: 12px; }
</style>
