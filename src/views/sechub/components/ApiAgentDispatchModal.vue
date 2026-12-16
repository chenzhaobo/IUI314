<script setup lang="ts">
import type { AiAgentOption } from '@/api/aiApis'
/**
 * 新建 Agent 派发弹窗：左树选范围 + 环境/配额/流水线/需求 → 预览待测 API → 一键派发。
 * 逻辑自 api-agent-tasks.vue 迁入；派发成功 emit('started', runId) 由页面刷新列表并打开详情。
 */
import { Message } from '@arco-design/web-vue'
import { computed, ref, watch } from 'vue'
import { ApiAiAgent } from '@/api/aiApis'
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
  list?: PreviewApi[]
}

interface PreviewApi {
  api_path: string
  http_method?: string | null
  name?: string | null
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
/** 平台 AI 网关端点（/kapi/ai/）默认排除，部分业务应用（如 som 共享机器人）需要显式纳入 */
const includePlatformInternal = ref(false)
/** 启动前自动同步源码：''=跟随平台配置，'true'=开启，'false'=关闭 */
const autoSyncSource = ref<'' | 'true' | 'false'>('')
const sourceSyncForce = ref(false)
const previewing = ref(false)
const preview = ref<PreviewData | null>(null)
const running = ref(false)
const agents = ref<AiAgentOption[]>([])
const agentCode = ref('')
const selectedPaths = ref<string[]>([])
/** 用户显式选过范围后，忽略树 refetch 的自动 emit(all)，避免选择被静默重置 */
const userSelected = ref(false)

const modelOptions = computed<string[]>(() => {
  const agent = agents.value.find(a => a.agent_code === agentCode.value)
  if (!agent?.supported_models_json)
    return []
  try {
    const parsed = JSON.parse(agent.supported_models_json)
    return Array.isArray(parsed) ? parsed.filter((v: unknown): v is string => typeof v === 'string' && v.length > 0) : []
  }
  catch {
    return []
  }
})

watch(agents, (list) => {
  if (agentCode.value || !list.length)
    return
  const preferred = list.find(a => a.agent_code === 'qoder-cli')
  agentCode.value = preferred?.agent_code || list[0].agent_code
}, { immediate: true })

watch(agentCode, (code) => {
  const agent = agents.value.find(a => a.agent_code === code)
  if (model.value && !modelOptions.value.includes(model.value))
    model.value = agent?.default_model || ''
})

// 维度/环境变化才重置范围；其余树 refetch 不覆盖用户选择
watch([dimension, activeEnvId], () => {
  userSelected.value = false
  selectedPaths.value = []
  scope.value = { dimension: dimension.value, kind: 'all', code: '', label: '全部接口', appNumber: '' }
})

async function loadAgents() {
  const data = await getAction<AiAgentOption[]>(ApiAiAgent.options)
  agents.value = Array.isArray(data) ? data : []
}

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
  if (s.kind === 'all') {
    // 树 refetch 会自动 emit(all)；用户已显式选过时忽略，防止范围被静默重置
    if (userSelected.value)
      return
  }
  else {
    userSelected.value = true
  }
  scope.value = s
  selectedPaths.value = []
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
      include_platform_internal: includePlatformInternal.value,
    })
    if (data) {
      preview.value = data
      selectedPaths.value = []
    }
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
  const usePaths = selectedPaths.value.length > 0
  // 勾选项按「行」计数：同一 path 可能对应多个意图（如 /kapi/ai/do 的多条清单行），
  // 去重后传路径，但配额按勾选行数发放，保证每行都能拆成独立任务。
  const pickedPaths = usePaths ? [...new Set(selectedPaths.value.map(value => value.split('#')[0]))] : []
  running.value = true
  try {
    const res = await postAction<{ message?: string, run_id?: string, batch_id?: string, run_ids?: string[], candidate_total?: number }>(ApiSecScan.apiAgentRun, {
      sec_env_id: activeEnvId.value,
      dimension: dim,
      code,
      api_paths: usePaths ? pickedPaths : undefined,
      model: model.value || undefined,
      max_apis: usePaths ? selectedPaths.value.length : maxApis.value,
      pipeline_mode: pipelineMode.value,
      include_internal: includeInternal.value,
      include_platform_internal: includePlatformInternal.value,
      auto_sync_source: autoSyncSource.value === '' ? undefined : autoSyncSource.value === 'true',
      source_sync_force: autoSyncSource.value === 'false' ? undefined : (sourceSyncForce.value || undefined),
      requirement_text: requirementText.value.trim() || undefined,
    })
    if (res === null)
      return
    Message.success(res.message || '已派发给 Agent')
    visible.value = false
    emit('started', res.run_ids?.[0] || res.run_id || '')
  }
  finally {
    running.value = false
  }
}

function open() {
  preview.value = null
  requirementText.value = ''
  selectedPaths.value = []
  includePlatformInternal.value = false
  autoSyncSource.value = ''
  sourceSyncForce.value = false
  userSelected.value = false
  scope.value = { dimension: dimension.value, kind: 'all', code: '', label: '全部接口', appNumber: '' }
  visible.value = true
  void loadEnvs()
  void loadAgents()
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
              <a-form-item label="Agent">
                <a-select v-model="agentCode" placeholder="选择 Agent" allow-clear>
                  <a-option v-for="a in agents" :key="a.agent_code" :value="a.agent_code">
                    {{ a.agent_name || a.agent_code }}
                  </a-option>
                </a-select>
              </a-form-item>
            </a-col>
            <a-col :span="6">
              <a-form-item label="模型">
                <a-select v-model="model" placeholder="默认模型" allow-clear>
                  <a-option v-for="m in modelOptions" :key="m" :value="m">
                    {{ m }}
                  </a-option>
                </a-select>
              </a-form-item>
            </a-col>
            <a-col :span="6">
              <a-form-item label="单轮 API 上限">
                <a-input-number v-model="maxApis" :min="1" :max="50" style="width: 100%" />
              </a-form-item>
            </a-col>
            <a-col :span="18">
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
                <a-checkbox v-model="includePlatformInternal">
                  包含平台 AI 网关接口（/kapi/ai/）
                </a-checkbox>
                <span class="tip">默认只取已发布 C/enabled 且排除 /kapi/ai/ 网关；业务应用确需测试时勾选后纳入。</span>
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="启动前自动同步源码">
                <a-select v-model="autoSyncSource">
                  <a-option value="">
                    跟随平台配置
                  </a-option>
                  <a-option value="true">
                    开启（按候选应用同步 ZIP 包并反编译）
                  </a-option>
                  <a-option value="false">
                    关闭
                  </a-option>
                </a-select>
                <template #extra>
                  按候选 API 关联的应用/模块↔ZIP包映射拉取并反编译，完成后才拉起 Agent；失败/超时降级继续。
                </template>
              </a-form-item>
            </a-col>
            <a-col :span="12">
              <a-form-item label="源码同步选项">
                <a-checkbox v-model="sourceSyncForce" :disabled="autoSyncSource === 'false'">
                  强制重新下载并反编译（忽略源包未变化判断）
                </a-checkbox>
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
            勾选具体 API 则按「一 API 一任务」拆分批派发，不勾选按范围整体派发。
          </a-alert>
          <div v-if="preview?.list?.length" class="api-pick">
            <a-checkbox-group v-model="selectedPaths" direction="vertical">
              <!-- 同一 path 可能有多条清单行（不同意图/名称），值带行下标避免互相勾选 -->
              <a-checkbox v-for="(api, index) in preview.list" :key="`${api.api_path}#${index}`" :value="`${api.api_path}#${index}`">
                {{ api.api_path }}<span v-if="api.name" class="tip">{{ api.name }}</span>
              </a-checkbox>
            </a-checkbox-group>
          </div>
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
.api-pick { margin-top: 8px; max-height: 200px; overflow: auto; border: 1px solid var(--color-border-2); border-radius: 4px; padding: 8px; }
.tip { margin-left: 8px; color: var(--color-text-3); font-size: 12px; }
</style>
