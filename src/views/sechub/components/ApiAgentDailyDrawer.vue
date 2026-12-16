<script setup lang="ts">
/**
 * 每日任务配置抽屉：总开关 / 新增发现 / 每日环境 / 流水线 / 单轮上限。
 * 逻辑自 api-agent-tasks.vue 迁入；保存成功 emit('saved')。
 */
import { Message } from '@arco-design/web-vue'
import { ref } from 'vue'
import { ApiSecTestEnv } from '@/api/apis'
import { ApiSecScan } from '@/api/sechubApis'
import { getAction, postAction } from '@/hooks'
import { PIPELINE_MODE_OPTIONS } from './apiAgentShared'

interface SecEnv {
  id: string
  env_name?: string | null
}

interface DailyConfig {
  api_agent_daily_enabled?: boolean | string
  api_agent_daily_discover?: boolean | string
  api_agent_daily_sec_env_id?: string
  api_agent_daily_max_apis?: number
  api_agent_pipeline_mode?: string
  api_agent_auto_source_sync?: boolean | string
  api_agent_source_sync_wait_secs?: number
}

const emit = defineEmits<{
  (e: 'saved'): void
}>()

function asBool(value: unknown): boolean {
  return value === true || String(value).toLowerCase() === 'true'
}

const visible = ref(false)
const loading = ref(false)
const saving = ref(false)
const envs = ref<SecEnv[]>([])
const cfg = ref<DailyConfig>({})

async function loadEnvs() {
  const data = await getAction<{ list?: SecEnv[] }>(ApiSecTestEnv.getList, { page_num: 1, page_size: 200 })
  if (data)
    envs.value = Array.isArray(data.list) ? data.list : []
}

async function loadConfig() {
  loading.value = true
  try {
    const data = await getAction<DailyConfig>(ApiSecScan.apiAgentConfig)
    if (data) {
      cfg.value = {
        ...data,
        api_agent_daily_enabled: asBool(data.api_agent_daily_enabled),
        api_agent_daily_discover: asBool(data.api_agent_daily_discover),
        api_agent_auto_source_sync: asBool(data.api_agent_auto_source_sync),
        api_agent_daily_max_apis: Number(data.api_agent_daily_max_apis || 10),
        api_agent_source_sync_wait_secs: Number(data.api_agent_source_sync_wait_secs || 1800),
      }
    }
  }
  finally {
    loading.value = false
  }
}

async function save() {
  saving.value = true
  try {
    const res = await postAction<string>(ApiSecScan.apiAgentConfig, {
      daily_enabled: !!cfg.value.api_agent_daily_enabled,
      daily_discover: !!cfg.value.api_agent_daily_discover,
      daily_sec_env_id: cfg.value.api_agent_daily_sec_env_id || '',
      daily_max_apis: Number(cfg.value.api_agent_daily_max_apis || 10),
      pipeline_mode: cfg.value.api_agent_pipeline_mode || 'hybrid',
      auto_source_sync: !!cfg.value.api_agent_auto_source_sync,
      source_sync_wait_secs: Number(cfg.value.api_agent_source_sync_wait_secs || 1800),
    })
    if (res === null)
      return
    Message.success('每日配置已保存')
    emit('saved')
    await loadConfig()
  }
  finally {
    saving.value = false
  }
}

function open() {
  visible.value = true
  void Promise.all([loadEnvs(), loadConfig()])
}

defineExpose({ open })
</script>

<template>
  <a-drawer
    v-model:visible="visible"
    title="每日任务配置"
    :width="420"
    :ok-loading="saving"
    ok-text="保存"
    cancel-text="关闭"
    unmount-on-close
    @ok="save"
    @cancel="visible = false"
  >
    <a-spin :loading="loading" style="width: 100%">
      <a-form layout="vertical" :model="cfg">
        <a-form-item label="总开关">
          <a-switch v-model="cfg.api_agent_daily_enabled" />
          <template #extra>
            关闭时每日 scheduler 空跑。
          </template>
        </a-form-item>
        <a-form-item label="新增 API 发现">
          <a-switch v-model="cfg.api_agent_daily_discover" />
          <template #extra>
            只做回归不开发现时，新 API 不会自动生成用例。
          </template>
        </a-form-item>
        <a-form-item label="每日环境">
          <a-select v-model="cfg.api_agent_daily_sec_env_id" allow-clear placeholder="默认全部已有任务">
            <a-option v-for="e in envs" :key="e.id" :value="e.id">
              {{ e.env_name || e.id }}
            </a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="流水线模式">
          <a-select v-model="cfg.api_agent_pipeline_mode">
            <a-option v-for="m in PIPELINE_MODE_OPTIONS" :key="m.value" :value="m.value">
              {{ m.label.split('（')[0] }}
            </a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="单轮 API 上限">
          <a-input-number v-model="cfg.api_agent_daily_max_apis" :min="1" :max="50" style="width: 160px" />
        </a-form-item>
        <a-form-item label="启动前自动同步源码">
          <a-switch v-model="cfg.api_agent_auto_source_sync" />
          <template #extra>
            各启动入口默认按候选应用/模块↔ZIP包映射拉取并反编译源码；入口弹窗可单独覆盖。
          </template>
        </a-form-item>
        <a-form-item label="源码同步等待超时（秒）">
          <a-input-number v-model="cfg.api_agent_source_sync_wait_secs" :min="30" :max="7200" :step="30" style="width: 160px" />
          <template #extra>
            等待反编译完成的最长时间（30~7200，默认 1800）；超时降级使用现有源码并写工作日志。
          </template>
        </a-form-item>
      </a-form>
    </a-spin>
  </a-drawer>
</template>
