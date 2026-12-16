<script setup lang="ts">
/**
 * 「一键测试」派发弹窗：选安全测试环境 / Agent / 模型 / 账号 → 整批接口一次派发。
 *
 * 打开方式：页面通过 ref 调 `open(paths)`，接口列表按值快照后展示。
 */
import { Message } from '@arco-design/web-vue'
import { useRouter } from 'vue-router'

import { useAgentBatchRun } from '../../composables/useAgentBatchRun'

defineOptions({ name: 'AgentBatchRunModal' })

const router = useRouter()
const {
  visible,
  envId,
  envLoading,
  running,
  envOptions,
  totalApis,
  results,
  successCount,
  failedCount,
  hasSuccess,
  agentCode,
  agentOptions,
  model,
  modelOptions,
  accountCode,
  accountOptions,
  autoSyncSource,
  sourceSyncForce,
  open,
  close,
  dispatch,
} = useAgentBatchRun()

async function handleDispatch() {
  const collected = await dispatch()
  if (!collected)
    return
  const item = collected[0]
  if (!item)
    return
  if (!item.ok)
    Message.error(`派发失败：${item.message}`)
  else if (item.runIds.length)
    Message.success(`已拆成 ${item.runIds.length} 个单 API 任务入队`)
  else
    Message.success('已派发')
}

function handleCancel() {
  if (!running.value)
    close()
}

function goTasks() {
  close()
  void router.push('/sechub/api-test/api-agent-tasks')
}

defineExpose({ open })
</script>

<template>
  <a-modal
    v-model:visible="visible"
    :closable="!running"
    :mask-closable="!running"
    :width="680"
    title="一键测试（派发 Agent）"
    @cancel="handleCancel"
  >
    <div v-if="!results.length" class="batch-body">
      <div class="batch-line">
        将派发 <b>{{ totalApis }}</b> 个接口给 Agent
      </div>
      <a-form :model="{}" layout="vertical">
        <a-form-item label="安全测试环境">
          <a-select
            v-model="envId"
            :loading="envLoading"
            :options="envOptions"
            allow-search
            placeholder="请选择安全测试环境"
          />
        </a-form-item>
        <a-form-item label="Agent">
          <a-select
            v-model="agentCode"
            :options="agentOptions"
            allow-clear
            placeholder="留空取平台配置的默认 Agent"
          />
        </a-form-item>
        <a-form-item label="模型">
          <a-select
            v-model="model"
            :options="modelOptions"
            allow-clear
            allow-search
            placeholder="留空取 Agent 默认模型"
          />
        </a-form-item>
        <a-form-item label="账号">
          <a-select
            v-model="accountCode"
            :options="accountOptions"
            allow-clear
            placeholder="留空按账号匹配规则 / 全局默认解析"
          />
          <template v-if="!accountOptions.length" #extra>
            {{ agentCode ? '该 Agent 没有可绑定的账号' : '先选 Agent 才会列出它能绑定的账号' }}
          </template>
        </a-form-item>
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
        <a-form-item>
          <a-checkbox v-model="sourceSyncForce" :disabled="autoSyncSource === 'false'">
            强制重新下载并反编译（忽略源包未变化判断）
          </a-checkbox>
        </a-form-item>
      </a-form>
    </div>

    <div v-else class="batch-body">
      <a-alert :type="failedCount ? 'error' : 'success'">
        {{ failedCount ? `派发失败（${totalApis} 个接口）` : `已派发 ${totalApis} 个接口` }}
      </a-alert>
      <div v-for="(item, index) in results" :key="index" class="result-row">
        <a-tag :color="item.ok ? 'green' : 'red'" size="small">
          {{ item.ok ? '已派发' : '失败' }}
        </a-tag>
        <span class="result-msg">{{ item.message }}</span>
      </div>
      <div v-if="successCount" class="result-meta">
        <span v-if="results[0].batchId">批次 {{ results[0].batchId }} · {{ results[0].runIds.length }} 个单 API 任务</span>
        <span v-else-if="results[0].runId">run_id {{ results[0].runId }}</span>
      </div>
    </div>

    <template #footer>
      <a-space>
        <a-button v-if="hasSuccess" @click="goTasks">
          前往 Agent 任务
        </a-button>
        <a-button :disabled="running" @click="close">
          关闭
        </a-button>
        <a-button
          v-if="!results.length"
          :disabled="!envId"
          :loading="running"
          type="primary"
          @click="handleDispatch"
        >
          开始派发
        </a-button>
      </a-space>
    </template>
  </a-modal>
</template>

<style scoped>
.batch-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.batch-line {
  color: var(--color-text-1);
  font-size: 14px;
}
.result-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 0;
  border-bottom: 1px dashed var(--color-border-2);
}
.result-msg {
  flex: 1;
  color: var(--color-text-2);
  font-size: 12px;
  word-break: break-all;
}
.result-meta {
  color: var(--color-text-3);
  font-size: 12px;
}
</style>
