<script setup lang="ts">
import type { McpCapabilityView, McpCatalogResponse, McpDomain, McpSkillView } from '@/api/mcpCatalogApis'
import { Message } from '@arco-design/web-vue'
import { computed, ref } from 'vue'
import { ApiMcpCatalog } from '@/api/mcpCatalogApis'
import { useGet } from '@/hooks'
import CapabilityTable from './components/CapabilityTable.vue'
import ConnectionDrawer from './components/ConnectionDrawer.vue'
import SkillPanel from './components/SkillPanel.vue'

defineOptions({ name: 'ai-mcp-catalog' })

const { data: catalogRaw, isFetching: loading, execute: refresh } = useGet<McpCatalogResponse>(ApiMcpCatalog.catalog, undefined, { immediate: true })
const catalog = computed<McpCatalogResponse | null>(() => {
  const value = catalogRaw.value
  return value && typeof value === 'object' ? value as McpCatalogResponse : null
})
const domains = computed<McpDomain[]>(() => catalog.value?.domains ?? [])
const summary = computed(() => catalog.value?.summary ?? {
  domain_total: 0, capability_total: 0, query_total: 0, action_total: 0, skill_total: 0,
})
const connection = computed(() => catalog.value?.connection ?? null)
const isWildcard = computed(() => catalog.value?.permission_mode === 'wildcard')

const activeDomain = ref('all')
const activeTab = ref<'capabilities' | 'skills'>('capabilities')
const keyword = ref('')
const kind = ref<'all' | 'query' | 'action'>('all')
const connectionVisible = ref(false)

const allCapabilities = computed<McpCapabilityView[]>(() => domains.value.flatMap(domain => domain.capabilities.map(item => ({
  ...item,
  domain_key: domain.key,
  domain_name: domain.name,
}))))
const allSkills = computed<McpSkillView[]>(() => domains.value.flatMap(domain => domain.skills.map(item => ({
  ...item,
  domain_key: domain.key,
  domain_name: domain.name,
}))))
const selectedDomainName = computed(() => activeDomain.value === 'all' ? '全部领域' : domains.value.find(item => item.key === activeDomain.value)?.name || activeDomain.value)

const visibleCapabilities = computed(() => {
  const needle = keyword.value.trim().toLowerCase()
  return allCapabilities.value.filter((item) => {
    if (activeDomain.value !== 'all' && item.domain_key !== activeDomain.value)
      return false
    if (kind.value !== 'all' && item.kind !== kind.value)
      return false
    if (!needle)
      return true
    return item.id.toLowerCase().includes(needle) || item.name.toLowerCase().includes(needle) || item.description.toLowerCase().includes(needle)
  })
})

const visibleSkills = computed(() => {
  const needle = keyword.value.trim().toLowerCase()
  return allSkills.value.filter((item) => {
    if (activeDomain.value !== 'all' && item.domain_key !== activeDomain.value)
      return false
    if (!needle)
      return true
    return item.skill_code.toLowerCase().includes(needle) || item.skill_name.toLowerCase().includes(needle) || (item.description || '').toLowerCase().includes(needle)
  })
})

function selectDomain(key: string) {
  activeDomain.value = key
}

async function copyText(text: string, label: string) {
  if (!text) {
    Message.warning(`没有可复制的${label}`)
    return
  }
  try {
    await navigator.clipboard.writeText(text)
    Message.success(`已复制${label}`)
  } catch {
    Message.info('复制失败，请手动选择内容复制')
  }
}
</script>

<template>
  <div class="mcp-page">
    <div class="hero-card">
      <div class="hero-main">
        <div class="hero-eyebrow">AI CENTER · MCP INVENTORY</div>
        <div class="hero-title-row">
          <h1>MCP 能力清单</h1>
          <span class="mode-pill" :class="{ wildcard: isWildcard }">
            {{ isWildcard ? '管理员 · 全部能力' : '按当前账号权限自动识别' }}
          </span>
        </div>
        <p class="hero-desc">自动聚合当前可用的业务域、MCP 能力与领域技能，只展示你有权限使用的部分。</p>
        <div class="hero-actions">
          <a-button type="primary" @click="connectionVisible = true">查看接入方式</a-button>
          <a-button :loading="loading" @click="() => refresh()">刷新清单</a-button>
        </div>
      </div>
      <div class="endpoint-card">
        <div class="endpoint-label">HTTP MCP 入口</div>
        <div class="endpoint-value">
          <code>{{ connection?.http_method || 'POST' }} {{ connection?.http_endpoint || '/api/mcp' }}</code>
          <a-button size="mini" @click="copyText(connection?.http_endpoint || '/api/mcp', 'MCP 入口')">复制</a-button>
        </div>
        <div class="endpoint-tools">默认工具 {{ connection?.default_tools?.length || 0 }} 个 · stdio 可直接运行 <code>platform-mcp</code></div>
      </div>
    </div>

    <div class="stat-grid">
      <div class="stat-card">
        <div class="stat-icon blue">能</div>
        <div><div class="stat-value">{{ summary.capability_total }}</div><div class="stat-label">可用能力</div></div>
      </div>
      <div class="stat-card">
        <div class="stat-icon violet">域</div>
        <div><div class="stat-value">{{ summary.domain_total }}</div><div class="stat-label">业务域</div></div>
      </div>
      <div class="stat-card">
        <div class="stat-icon cyan">查</div>
        <div><div class="stat-value">{{ summary.query_total }}</div><div class="stat-label">只读查询</div></div>
      </div>
      <div class="stat-card">
        <div class="stat-icon orange">执</div>
        <div><div class="stat-value">{{ summary.action_total }}</div><div class="stat-label">执行操作</div></div>
      </div>
      <div class="stat-card">
        <div class="stat-icon green">技</div>
        <div><div class="stat-value">{{ summary.skill_total }}</div><div class="stat-label">领域技能</div></div>
      </div>
    </div>

    <div class="panel domain-panel">
      <div class="panel-head">
        <div><h2>业务域</h2><span>点击任意领域筛选下方清单</span></div>
        <span class="panel-note">仅显示当前账号有可见能力的领域</span>
      </div>
      <div v-if="loading && !domains.length" class="loading-block"><a-spin /></div>
      <a-empty v-else-if="!domains.length" description="当前账号暂无 MCP 能力权限，请联系管理员分配菜单或接口权限" />
      <div v-else class="domain-grid">
        <button class="domain-card all-card" :class="{ active: activeDomain === 'all' }" @click="selectDomain('all')">
          <div class="domain-top"><span class="domain-name">全部领域</span><span class="domain-badge">{{ summary.capability_total }}</span></div>
          <p class="domain-desc">查看当前账号所有已授权的 MCP 能力与技能</p>
          <div class="domain-meta"><span>查询 {{ summary.query_total }}</span><span>操作 {{ summary.action_total }}</span><span>技能 {{ summary.skill_total }}</span></div>
        </button>
        <button v-for="domain in domains" :key="domain.key" class="domain-card" :class="{ active: activeDomain === domain.key }" @click="selectDomain(domain.key)">
          <div class="domain-top"><span class="domain-name">{{ domain.name }}</span><span class="domain-badge">{{ domain.capability_count }}</span></div>
          <p class="domain-desc">{{ domain.description }}</p>
          <div class="domain-meta">
            <span>查询 {{ domain.query_count }}</span><span>操作 {{ domain.action_count }}</span><span>技能 {{ domain.skill_count }}</span>
          </div>
        </button>
      </div>
    </div>

    <div v-if="domains.length" class="panel content-panel">
      <div class="content-toolbar">
        <div class="tab-switch">
          <button :class="{ active: activeTab === 'capabilities' }" @click="activeTab = 'capabilities'">能力清单 <b>{{ visibleCapabilities.length }}</b></button>
          <button :class="{ active: activeTab === 'skills' }" @click="activeTab = 'skills'">领域技能 <b>{{ visibleSkills.length }}</b></button>
        </div>
        <div class="toolbar-filters">
          <span class="current-domain">{{ selectedDomainName }}</span>
          <a-input-search v-model="keyword" placeholder="搜索能力 ID / 名称 / 技能" allow-clear style="width: 250px" />
          <a-radio-group v-if="activeTab === 'capabilities'" v-model="kind" type="button" size="small">
            <a-radio value="all">全部</a-radio>
            <a-radio value="query">只读查询</a-radio>
            <a-radio value="action">执行操作</a-radio>
          </a-radio-group>
        </div>
      </div>
      <CapabilityTable v-if="activeTab === 'capabilities'" :capabilities="visibleCapabilities" :loading="loading" @copy="copyText" />
      <SkillPanel v-else :skills="visibleSkills" :loading="loading" @copy="copyText" />
    </div>

    <ConnectionDrawer v-model:visible="connectionVisible" :connection="connection" @copy="copyText" />
  </div>
</template>

<style scoped>
.mcp-page { display: flex; flex-direction: column; gap: 16px; }
.hero-card { display: flex; justify-content: space-between; gap: 24px; padding: 24px 28px; border-radius: 16px; color: #fff; background: radial-gradient(circle at 88% -20%, rgba(255,255,255,.28), transparent 38%), linear-gradient(135deg, #1e3a8a 0%, #4f46e5 52%, #7c3aed 100%); box-shadow: 0 12px 30px rgba(79, 70, 229, .22); }
.hero-main { min-width: 0; }
.hero-eyebrow { font-size: 11px; letter-spacing: 1.8px; opacity: .72; margin-bottom: 8px; }
.hero-title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.hero-title-row h1 { margin: 0; font-size: 24px; font-weight: 700; letter-spacing: .5px; }
.mode-pill { padding: 3px 10px; border-radius: 999px; background: rgba(255,255,255,.18); border: 1px solid rgba(255,255,255,.26); font-size: 12px; }
.mode-pill.wildcard { background: rgba(253, 230, 138, .2); border-color: rgba(253, 230, 138, .5); }
.hero-desc { margin: 10px 0 16px; font-size: 13.5px; line-height: 1.65; opacity: .86; max-width: 660px; }
.hero-actions { display: flex; gap: 8px; }
.endpoint-card { align-self: center; min-width: 270px; max-width: 360px; padding: 14px 16px; border-radius: 12px; background: rgba(15, 23, 42, .32); border: 1px solid rgba(255,255,255,.18); backdrop-filter: blur(8px); }
.endpoint-label { font-size: 11px; opacity: .7; margin-bottom: 7px; }
.endpoint-value { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.endpoint-value code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; color: #fff; }
.endpoint-tools { margin-top: 8px; font-size: 11.5px; opacity: .72; line-height: 1.5; }
.endpoint-tools code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.stat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
.stat-card { display: flex; align-items: center; gap: 12px; padding: 16px 18px; background: #fff; border: 1px solid #edf0f5; border-radius: 12px; box-shadow: 0 2px 8px rgba(15, 23, 42, .03); }
.stat-icon { width: 38px; height: 38px; border-radius: 11px; display: grid; place-items: center; font-size: 14px; font-weight: 700; }
.stat-icon.blue { color: #2563eb; background: #eff6ff; }
.stat-icon.violet { color: #7c3aed; background: #f5f3ff; }
.stat-icon.cyan { color: #0891b2; background: #ecfeff; }
.stat-icon.orange { color: #ea580c; background: #fff7ed; }
.stat-icon.green { color: #16a34a; background: #f0fdf4; }
.stat-value { font-size: 22px; font-weight: 700; color: #111827; line-height: 1.1; }
.stat-label { margin-top: 3px; font-size: 12px; color: #6b7280; }
.panel { background: #fff; border: 1px solid #edf0f5; border-radius: 14px; padding: 18px 20px; box-shadow: 0 2px 10px rgba(15, 23, 42, .025); }
.panel-head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 14px; }
.panel-head h2 { display: inline; margin: 0 8px 0 0; font-size: 15px; color: #111827; }
.panel-head span { font-size: 12px; color: #9ca3af; }
.panel-note { white-space: nowrap; }
.loading-block { display: grid; place-items: center; padding: 24px; }
.domain-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
.domain-card { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border: 1px solid #e5e7eb; border-radius: 10px; background: #fff; text-align: left; cursor: pointer; transition: all .18s ease; font-family: inherit; }
.domain-card:hover { border-color: #a5b4fc; background: #fafaff; }
.domain-card.active { border-color: #6366f1; background: linear-gradient(135deg, #eef2ff, #f5f3ff); box-shadow: 0 4px 14px rgba(99, 102, 241, .13); }
.domain-card.all-card { border-style: dashed; }
.domain-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.domain-name { font-size: 13.5px; font-weight: 600; color: #1f2937; }
.domain-badge { min-width: 24px; padding: 1px 7px; border-radius: 999px; background: #eef2ff; color: #4f46e5; font-size: 11px; text-align: center; }
.domain-desc { margin: 0; color: #6b7280; font-size: 12px; line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 36px; }
.domain-meta { display: flex; gap: 8px; flex-wrap: wrap; color: #9ca3af; font-size: 11px; }
.content-panel { padding-bottom: 12px; }
.content-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 14px; flex-wrap: wrap; margin-bottom: 14px; }
.tab-switch { display: inline-flex; padding: 3px; border-radius: 10px; background: #f3f4f6; }
.tab-switch button { border: 0; background: transparent; padding: 7px 14px; border-radius: 8px; color: #6b7280; cursor: pointer; font-size: 13px; font-family: inherit; transition: all .15s ease; }
.tab-switch button b { font-weight: 600; margin-left: 2px; opacity: .75; }
.tab-switch button.active { background: #fff; color: #4338ca; box-shadow: 0 1px 4px rgba(15, 23, 42, .1); }
.toolbar-filters { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.current-domain { font-size: 12px; color: #4f46e5; background: #eef2ff; padding: 4px 10px; border-radius: 999px; }
@media (max-width: 900px) { .hero-card { flex-direction: column; } .endpoint-card { max-width: none; align-self: stretch; } }
</style>
