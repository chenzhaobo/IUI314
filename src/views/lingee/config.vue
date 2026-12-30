<script setup lang="ts">
import type { LingeeCredentialView } from '@/api/lingeeApis'
import { computed, ref } from 'vue'
import { ApiLingee } from '@/api/lingeeApis'
import { useGet } from '@/hooks'
import CredentialPanel from './components/CredentialPanel.vue'
import UserBindingPanel from './components/UserBindingPanel.vue'
import WorkspaceBindingPanel from './components/WorkspaceBindingPanel.vue'

// eslint-disable-next-line vue/component-definition-name-casing
defineOptions({ name: 'lingee-config' })

const activeTab = ref('credential')
const { data: credentialRaw, isFetching: credentialLoading, execute: reloadCredentials } = useGet<LingeeCredentialView[]>(
  ApiLingee.credentialStatus,
  undefined,
  { immediate: true },
)
const credentials = computed(() => credentialRaw.value || [])
</script>

<template>
  <div class="lingee-config">
    <a-card :bordered="false">
      <a-tabs v-model:active-key="activeTab">
        <a-tab-pane key="credential" title="凭证配置">
          <CredentialPanel :credentials="credentials" :loading="credentialLoading" @changed="reloadCredentials" />
        </a-tab-pane>
        <a-tab-pane key="workspace" title="项目组映射">
          <WorkspaceBindingPanel :credentials="credentials" />
        </a-tab-pane>
        <a-tab-pane key="user" title="人员映射">
          <UserBindingPanel :credentials="credentials" />
        </a-tab-pane>
      </a-tabs>
    </a-card>
  </div>
</template>

<style scoped>
.lingee-config {
  min-height: 200px;
}
</style>
