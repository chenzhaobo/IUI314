/**
 * 缺陷草稿的批量 / 单行动作：提交灵基、验证、认领、不处理。
 *
 * 统一走 `POST /sechub/release/defects/batch/*`（单行也传 `[id]`），完成后刷新列表与左树；
 * 结果用 `DefectBatchSummary` 汇总，失败项由汇总弹窗展示。
 */
import type { DefectBatchSummary } from './defectDraftRules'
import type { DefectBatchResult } from '@/types/sechub-release'
import { Message } from '@arco-design/web-vue'
import { computed, ref } from 'vue'

import {
  batchClaimDefects,
  batchNofixDefects,
  batchSubmitLingee,
  batchVerifyDefects,
} from '../services/defectDraftService'
import { defectBatchSummary } from './defectDraftRules'

export type DefectBatchKind = 'submit-lingee' | 'verify' | 'claim' | 'nofix'

const KIND_LABEL: Record<DefectBatchKind, string> = {
  'submit-lingee': '提交灵基',
  'verify': '验证',
  'claim': '认领',
  'nofix': '不处理',
}

const KIND_SUCCESS: Record<DefectBatchKind, string> = {
  'submit-lingee': '已提交灵基',
  'verify': '已验证',
  'claim': '已认领',
  'nofix': '已标记不处理',
}

export interface UseDefectBatchActionsOptions {
  reload: () => Promise<void> | void
}

export function useDefectBatchActions(options: UseDefectBatchActionsOptions) {
  const actionLoading = ref(false)
  const summaryVisible = ref(false)
  const summary = ref<DefectBatchSummary | null>(null)
  const summaryTitle = ref('')
  const nofixVisible = ref(false)
  const nofixIds = ref<string[]>([])
  const nofixCount = computed(() => nofixIds.value.length)

  async function request(kind: DefectBatchKind, ids: string[], reason: string): Promise<DefectBatchResult | null> {
    if (kind === 'submit-lingee')
      return batchSubmitLingee(ids)
    if (kind === 'verify')
      return batchVerifyDefects(ids)
    if (kind === 'claim')
      return batchClaimDefects(ids)
    return batchNofixDefects(ids, reason)
  }

  async function execute(
    kind: DefectBatchKind,
    rawIds: string[],
    reason = '',
    showSummary = true,
  ): Promise<DefectBatchResult | null> {
    const ids = rawIds.map(id => id.trim()).filter(Boolean)
    if (!ids.length || actionLoading.value)
      return null
    if (kind === 'nofix' && !reason.trim()) {
      Message.warning('请填写不处理原因')
      return null
    }
    actionLoading.value = true
    try {
      const result = await request(kind, ids, reason.trim())
      if (!result)
        return null
      await options.reload()
      const data = defectBatchSummary(result)
      if (showSummary || data.failed > 0 || data.success === 0) {
        summary.value = data
        summaryTitle.value = `${KIND_LABEL[kind]}结果`
        summaryVisible.value = true
      }
      else {
        Message.success(`${KIND_SUCCESS[kind]}（${data.success} 条）`)
      }
      return result
    }
    finally {
      actionLoading.value = false
    }
  }

  function submitLingee(ids: string[], showSummary = true) {
    return execute('submit-lingee', ids, '', showSummary)
  }

  function verify(ids: string[], showSummary = true) {
    return execute('verify', ids, '', showSummary)
  }

  function claim(ids: string[], showSummary = true) {
    return execute('claim', ids, '', showSummary)
  }

  function openNofix(ids: string[]) {
    const targets = ids.map(id => id.trim()).filter(Boolean)
    if (!targets.length)
      return
    nofixIds.value = targets
    nofixVisible.value = true
  }

  async function confirmNofix(reason: string) {
    const ids = [...nofixIds.value]
    if (!ids.length)
      return
    const result = await execute('nofix', ids, reason, ids.length > 1)
    if (result)
      nofixVisible.value = false
  }

  return {
    actionLoading,
    summaryVisible,
    summary,
    summaryTitle,
    nofixVisible,
    nofixCount,
    submitLingee,
    verify,
    claim,
    openNofix,
    confirmNofix,
  }
}
