<script setup lang="ts">
import type { McpConnection } from '@/api/mcpCatalogApis'
import { computed } from 'vue'

defineOptions({ name: 'McpConnectionDrawer' })

const props = defineProps<{
  visible: boolean
  connection: McpConnection | null
}>()

const emit = defineEmits<{
  'update:visible': [value: boolean]
  copy: [text: string, label: string]
}>()

const visibleProxy = computed({
  get: () => props.visible,
  set: (value: boolean) => emit('update:visible', value),
})
</script>

<template>
  <a-drawer v-model:visible="visibleProxy" :width="700" title="MCP 接入方式" :footer="false">
    <template v-if="connection">
      <div class="connection-grid">
        <div class="connection-card highlight">
          <div class="connection-label">HTTP MCP 入口</div>
          <div class="connection-value-row">
            <code>{{ connection.http_method }} {{ connection.http_endpoint }}</code>
            <a-button size="mini" @click="emit('copy', connection.http_endpoint, 'HTTP 入口')">复制路径</a-button>
          </div>
          <p class="connection-hint">统一 JSON-RPC 2.0 / MCP 入口，按令牌自动分派能力中台工具及扫描/分析工具。</p>
        </div>
        <div class="connection-card">
          <div class="connection-label">Stdio 启动命令</div>
          <div class="connection-value-row">
            <code>{{ connection.stdio_command }}</code>
            <a-button size="mini" @click="emit('copy', connection.stdio_command, 'Stdio 命令')">复制命令</a-button>
          </div>
          <p class="connection-hint">设置 PLATFORM_BASE_URL 与 PLATFORM_API_TOKEN 环境变量即可连接当前平台。</p>
        </div>
        <div class="connection-card">
          <div class="connection-label">服务标识 / 协议</div>
          <div class="connection-value-row"><code>{{ connection.server_name }} · {{ connection.protocol }}</code></div>
        </div>
      </div>
      <a-alert type="info" style="margin: 16px 0">{{ connection.auth_hint }}</a-alert>
      <div class="tools-title">默认 MCP 工具 <span>{{ connection.default_tools.length }} 个</span></div>
      <div class="tool-list">
        <div v-for="tool in connection.default_tools" :key="tool.name" class="tool-item">
          <div class="tool-head">
            <code>{{ tool.name }}</code>
            <a-button size="mini" type="text" @click="emit('copy', tool.name, '工具名')">复制</a-button>
          </div>
          <p>{{ tool.description }}</p>
        </div>
      </div>
    </template>
    <a-empty v-else description="暂无接入信息" />
  </a-drawer>
</template>

<style scoped>
.connection-grid { display: grid; gap: 12px; }
.connection-card { padding: 14px 16px; border: 1px solid #e5e7eb; border-radius: 10px; background: #fafafa; }
.connection-card.highlight { border-color: #c7d2fe; background: linear-gradient(135deg, #eef2ff, #faf5ff); }
.connection-label { font-size: 12px; color: #6b7280; margin-bottom: 7px; }
.connection-value-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.connection-value-row code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; color: #1f2937; word-break: break-all; }
.connection-hint { margin: 8px 0 0; color: #6b7280; font-size: 12px; line-height: 1.5; }
.tools-title { display: flex; align-items: center; gap: 8px; margin: 18px 0 10px; font-size: 14px; font-weight: 600; color: #1f2937; }
.tools-title span { font-size: 12px; font-weight: 400; color: #9ca3af; }
.tool-list { display: grid; gap: 8px; }
.tool-item { padding: 10px 12px; border: 1px solid #eef0f3; border-radius: 8px; }
.tool-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.tool-head code { font-size: 12.5px; color: #4338ca; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.tool-item p { margin: 4px 0 0; color: #6b7280; font-size: 12.5px; line-height: 1.55; }
</style>
