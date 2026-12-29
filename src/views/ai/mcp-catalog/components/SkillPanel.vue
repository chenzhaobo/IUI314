<script setup lang="ts">
import type { McpSkillContent, McpSkillView } from '@/api/mcpCatalogApis'
import { Message } from '@arco-design/web-vue'
import { ref } from 'vue'
import { ApiMcpSkill } from '@/api/mcpCatalogApis'
import { formatTime, getAction } from '@/hooks'

defineOptions({ name: 'McpSkillPanel' })

defineProps<{
  skills: McpSkillView[]
  loading: boolean
}>()

const emit = defineEmits<{
  copy: [text: string, label: string]
}>()

const drawerVisible = ref(false)
const loadingContent = ref(false)
const selected = ref<McpSkillView | null>(null)
const content = ref('')

async function openSkill(skill: McpSkillView) {
  selected.value = skill
  content.value = ''
  drawerVisible.value = true
  loadingContent.value = true
  try {
    const data = await getAction<McpSkillContent>(ApiMcpSkill.get, { skill_code: skill.skill_code, include_files: false })
    if (!data)
      return
    content.value = data.content || '（该技能暂无文本正文，可能只包含附件）'
  } finally {
    loadingContent.value = false
  }
}

function copyContent() {
  if (!content.value) {
    Message.warning('暂无正文可复制')
    return
  }
  emit('copy', content.value, '技能正文')
}
</script>

<template>
  <div class="skill-panel">
    <a-empty v-if="!loading && !skills.length" description="当前筛选条件下暂无领域技能" />
    <div v-else class="skill-grid">
      <article v-for="skill in skills" :key="skill.skill_code" class="skill-card">
        <div class="skill-head">
          <div class="skill-icon">MCP</div>
          <div class="skill-heading">
            <div class="skill-name">{{ skill.skill_name }}</div>
            <code class="skill-code">{{ skill.skill_code }}</code>
          </div>
          <a-tag color="purple" size="small">v{{ skill.version }}</a-tag>
        </div>
        <div class="skill-domain-row">
          <a-tag color="blue" size="small">{{ skill.domain_name }}</a-tag>
          <span class="skill-time">{{ skill.updated_at ? formatTime(skill.updated_at) : '-' }}</span>
        </div>
        <p class="skill-desc">{{ skill.description || '暂无描述' }}</p>
        <div class="skill-footer">
          <div class="skill-tags">
            <a-tag v-for="tag in (skill.tags || []).slice(0, 3)" :key="tag" size="small">{{ tag }}</a-tag>
          </div>
          <a-link @click="openSkill(skill)">查看正文</a-link>
        </div>
      </article>
    </div>

    <a-drawer v-model:visible="drawerVisible" :width="760" :title="selected?.skill_name || '技能正文'" :footer="false">
      <template v-if="selected">
        <div class="skill-detail-head">
          <div class="skill-detail-title">
            <h3>{{ selected.skill_name }}</h3>
            <a-tag color="purple" size="small">v{{ selected.version }}</a-tag>
            <a-tag color="blue" size="small">{{ selected.domain_name }}</a-tag>
          </div>
          <code class="skill-detail-code">{{ selected.skill_code }}</code>
          <p class="skill-detail-desc">{{ selected.description || '暂无描述' }}</p>
          <a-button size="small" :disabled="!content" @click="copyContent">复制正文</a-button>
        </div>
        <a-divider />
        <a-spin :loading="loadingContent" style="width: 100%">
          <pre class="skill-content">{{ content }}</pre>
        </a-spin>
      </template>
    </a-drawer>
  </div>
</template>

<style scoped>
.skill-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
.skill-card { display: flex; flex-direction: column; gap: 10px; padding: 16px; border: 1px solid #e5e7eb; border-radius: 12px; background: #fff; transition: box-shadow .18s ease, transform .18s ease, border-color .18s ease; }
.skill-card:hover { border-color: #c7d2fe; box-shadow: 0 8px 24px rgba(79, 70, 229, .09); transform: translateY(-1px); }
.skill-head { display: flex; align-items: flex-start; gap: 10px; }
.skill-icon { flex: none; width: 34px; height: 34px; border-radius: 9px; display: grid; place-items: center; font-size: 10px; font-weight: 700; color: #4338ca; background: linear-gradient(135deg, #eef2ff, #e0e7ff); letter-spacing: -.3px; }
.skill-heading { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.skill-name { font-size: 14px; font-weight: 600; color: #111827; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.skill-code { font-size: 11px; color: #6b7280; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.skill-domain-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.skill-time { font-size: 12px; color: #9ca3af; }
.skill-desc { margin: 0; min-height: 42px; color: #4b5563; font-size: 13px; line-height: 1.6; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.skill-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: auto; }
.skill-tags { display: flex; gap: 4px; flex-wrap: wrap; }
.skill-detail-head { display: flex; flex-direction: column; gap: 10px; }
.skill-detail-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.skill-detail-title h3 { margin: 0; font-size: 18px; color: #111827; }
.skill-detail-code { align-self: flex-start; font-size: 12px; color: #4f46e5; background: #f5f3ff; border-radius: 6px; padding: 4px 8px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.skill-detail-desc { margin: 0; color: #4b5563; line-height: 1.7; }
.skill-content { margin: 0; padding: 16px 18px; background: #111827; color: #e5e7eb; border-radius: 10px; font-size: 12.5px; line-height: 1.75; white-space: pre-wrap; word-break: break-word; overflow: auto; max-height: 560px; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
</style>
