<script setup lang="ts">
/**
 * 自定义API测试运行弹窗：选 Agent / 模型，并按应用各选一个代码库。
 * 从 custom-api-test.vue 迁出；页面只调 open(record)，运行发起后 emit('ran') 由页面刷新列表。
 * 默认选中各应用上次所选 / 反编译源码库；后端在各库里定位 API 实现代码后逐库 AI 扫描。
 */
import type { AiAgentOption } from '@/api/aiApis'
import type { ModuleWithRepository } from '@/types/static-scan'
import type { AppRepoOption, AppRepoRow, CustomApiTaskRow, TaskDetail } from '@/views/sechub/composables/customApiTaskTypes'
import { Message } from '@arco-design/web-vue'
import { computed, reactive, ref, watch } from 'vue'

import { ApiSecCustomApiTask } from '@/api/sechubApis'
import { getAction, postAction } from '@/hooks'
import { fetchAgents, fetchRepositories } from '@/views/sechub/static-scan/new-scan/service'

const emit = defineEmits<{
  (e: 'ran'): void
}>()

const visible = ref(false)
const submitting = ref(false)
const task = ref<CustomApiTaskRow | null>(null)
const form = reactive({ agentCode: '', model: '' })
const appRepoRows = ref<AppRepoRow[]>([])
const detailLoading = ref(false)
const lookupsLoading = ref(false)
const agentList = ref<AiAgentOption[]>([])
const repoList = ref<ModuleWithRepository[]>([])
const unassignedApiCount = computed(() => appRepoRows.value.filter(row => !row.repositoryId).reduce((sum, row) => sum + row.apiCount, 0))

/** 同一仓库可能绑在多个模块下：按仓库去重 */
const repoOptions = computed(() => {
  const seen = new Set<string>()
  const out: { value: string, label: string }[] = []
  for (const repo of repoList.value) {
    const id = String(repo.repository_id || '').trim()
    if (!id || seen.has(id))
      continue
    seen.add(id)
    out.push({ value: id, label: `${repo.repository_name || repo.repository_code}（${repo.default_branch || '-'}）` })
  }
  return out
})

const modelOptions = computed(() => {
  const agent = agentList.value.find(a => a.agent_code === form.agentCode)
  const defaultLabel = `Agent 默认模型（${agent?.default_model || 'auto'}）`
  const options = [{ label: defaultLabel, value: '' }]
  try {
    const models: string[] = agent?.supported_models_json ? JSON.parse(agent.supported_models_json) : []
    for (const model of models) {
      if (model && model !== 'auto')
        options.push({ label: model, value: model })
    }
  }
  catch { /* 配置串损坏时只留默认模型 */ }
  return options
})

watch(() => form.agentCode, () => {
  if (!modelOptions.value.some(option => option.value === form.model))
    form.model = ''
})

/** Agent 列表缓存；代码库每次打开都重新拉（刚反编译、刚登记的库要能马上选到） */
async function ensureLookups() {
  lookupsLoading.value = true
  try {
    const [agents, repos] = await Promise.all([agentList.value.length ? Promise.resolve(null) : fetchAgents(), fetchRepositories()])
    if (agents)
      agentList.value = agents
    if (repos)
      repoList.value = repos
  }
  finally {
    lookupsLoading.value = false
  }
}

function appLabel(app: AppRepoOption): string {
  if (!app.app_number)
    return '未归属应用'
  return app.app_name ? `${app.app_number} ${app.app_name}` : app.app_number
}

async function open(record: CustomApiTaskRow) {
  task.value = record
  appRepoRows.value = []
  visible.value = true
  detailLoading.value = true
  try {
    await ensureLookups()
    const detail = await getAction<TaskDetail>(ApiSecCustomApiTask.detail, { task_id: String(record.id).trim() })
    const agents = agentList.value.map(a => a.agent_code)
    form.agentCode = [record.agent_code, 'qoder-cli-scan', agents[0]].find(code => code && agents.includes(code)) || ''
    form.model = record.model && modelOptions.value.some(option => option.value === record.model) ? record.model : ''
    const repoIds = repoOptions.value.map(option => option.value)
    // 每个应用：上次所选 > 该应用的反编译源码库；都不在可选列表里就留空
    appRepoRows.value = (detail?.apps || []).map((app) => {
      const selected = String(app.selected_repository_id || '').trim()
      const suggested = String(app.suggested_repository_id || '').trim()
      const repositoryId = [selected, suggested].find(id => id && repoIds.includes(id)) || ''
      return {
        appNumber: app.app_number,
        label: appLabel(app),
        apiCount: app.api_count,
        suggested: !!suggested && repositoryId === suggested,
        repositoryId,
      }
    })
  }
  finally {
    detailLoading.value = false
  }
}

async function handleSubmit(): Promise<boolean> {
  if (!appRepoRows.value.some(row => row.repositoryId)) {
    Message.warning('请至少为一个应用选择代码库')
    return false
  }
  if (!form.agentCode) {
    Message.warning('请选择 Agent')
    return false
  }
  submitting.value = true
  try {
    const res = await postAction<unknown>(ApiSecCustomApiTask.run, {
      task_id: String(task.value?.id || '').trim(),
      repositories: appRepoRows.value.map(row => ({ app_number: row.appNumber, repository_id: row.repositoryId || undefined })),
      agent_code: form.agentCode,
      model: form.model || undefined,
    })
    if (res === null)
      return false
    Message.success('已开始运行：先在代码库中定位 API 代码，再由 AI 扫描，完成后可在「扫描结果」查看报告')
    visible.value = false
    emit('ran')
    return true
  }
  finally {
    submitting.value = false
  }
}

defineExpose({ open })
</script>

<template>
  <a-modal
    v-model:visible="visible"
    :title="`运行：${task?.name || ''}`"
    :width="680"
    :ok-loading="submitting"
    ok-text="开始运行"
    :on-before-ok="handleSubmit"
  >
    <a-spin :loading="lookupsLoading || detailLoading" style="display: block">
      <a-form :model="form" layout="vertical">
        <a-form-item label="代码库（按应用选择）" required>
          <div class="app-repo-list">
            <div v-for="row in appRepoRows" :key="row.appNumber" class="app-repo-row">
              <div class="app-repo-label">
                <span>{{ row.label }}</span>
                <span class="muted">{{ row.apiCount }} 个 API</span>
              </div>
              <div class="app-repo-select">
                <a-select v-model="row.repositoryId" :options="repoOptions" placeholder="未选择（该应用的 API 判为未找到API）" allow-search allow-clear />
              </div>
              <a-tag v-if="row.suggested" size="small" color="green">
                反编译源码库
              </a-tag>
            </div>
            <a-empty v-if="!appRepoRows.length && !detailLoading" description="任务里没有 API" />
          </div>
          <template #extra>
            默认选中各应用的反编译源码库。平台在每个应用的代码库里按 API 定义登记的实现类定位代码，找不到的判为「未找到API」；
            每个代码库各调用一次 AI，依次执行。
            <span v-if="unassignedApiCount" class="warn-text">当前有 {{ unassignedApiCount }} 个 API 所属应用未选择代码库。</span>
          </template>
        </a-form-item>
        <a-form-item label="Agent" required>
          <a-select v-model="form.agentCode" placeholder="选择 AI Agent">
            <a-option v-for="agent in agentList" :key="agent.agent_code" :value="agent.agent_code">
              {{ agent.agent_name || agent.agent_code }}（{{ agent.agent_code }}）
            </a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="模型">
          <a-select v-model="form.model" :options="modelOptions" allow-search />
        </a-form-item>
      </a-form>
    </a-spin>
  </a-modal>
</template>

<style scoped>
.app-repo-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}

.app-repo-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.app-repo-label {
  display: flex;
  flex-direction: column;
  width: 180px;
  flex: none;
  word-break: break-all;
}

/* 宽度落在包裹 div 上：Arco 的 Select 是 inheritAttrs: false */
.app-repo-select {
  flex: 1;
  min-width: 0;
}

.muted {
  color: var(--color-text-3);
  font-size: 12px;
}

.warn-text {
  color: rgb(var(--orangered-6));
}
</style>
