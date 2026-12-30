/**
 * 缺陷草稿页交互状态：详情抽屉、状态流转弹窗、编辑弹窗与复制 / 下载脚本。
 *
 * 具体请求由 `useDefectDrafts` 暴露的 applyAction / saveDefect / downloadVerifyScript 完成，
 * 成功后由页面传入的 `reloadTree` 刷新左树。
 */
import type { DefectAction } from './defectDraftRules'
import type { DefectUpdatePayload, ReleaseDefect } from '@/types/sechub-release'
import { ref } from 'vue'

import { copyDefectText } from './defectClipboard'
import { defectContentText, defectTitleText } from './defectDraftRules'

export interface UseDefectInteractionsOptions {
  applyAction: (defect: ReleaseDefect, action: DefectAction, externalNo?: string) => Promise<boolean>
  saveDefect: (id: string, payload: DefectUpdatePayload) => Promise<boolean>
  downloadVerifyScript: (defect: Pick<ReleaseDefect, 'id' | 'defect_code'>) => Promise<boolean>
  reloadTree: () => void
}

export function useDefectInteractions(options: UseDefectInteractionsOptions) {
  const detailVisible = ref(false)
  const detailDefect = ref<ReleaseDefect | null>(null)
  const statusVisible = ref(false)
  const statusDefect = ref<ReleaseDefect | null>(null)
  const statusAction = ref<DefectAction | null>(null)
  const statusLoading = ref(false)
  const editVisible = ref(false)
  const editDefect = ref<ReleaseDefect | null>(null)
  const editLoading = ref(false)

  function openDetail(defect: ReleaseDefect) {
    detailDefect.value = defect
    detailVisible.value = true
  }

  function copyTitle(defect: ReleaseDefect) {
    void copyDefectText(defectTitleText(defect), '标题')
  }

  function copyContent(defect: ReleaseDefect) {
    void copyDefectText(defectContentText(defect), '内容')
  }

  function downloadScript(defect: ReleaseDefect) {
    void options.downloadVerifyScript(defect)
  }

  function downloadDetailScript() {
    if (detailDefect.value)
      void options.downloadVerifyScript(detailDefect.value)
  }

  function openAction(defect: ReleaseDefect, action: DefectAction) {
    statusDefect.value = defect
    statusAction.value = action
    statusVisible.value = true
  }

  async function confirmAction(externalNo: string) {
    if (!statusDefect.value || !statusAction.value)
      return
    statusLoading.value = true
    try {
      const ok = await options.applyAction(statusDefect.value, statusAction.value, externalNo)
      if (ok) {
        statusVisible.value = false
        options.reloadTree()
      }
    }
    finally {
      statusLoading.value = false
    }
  }

  function openEdit(defect: ReleaseDefect) {
    editDefect.value = defect
    editVisible.value = true
  }

  async function confirmEdit(payload: DefectUpdatePayload) {
    if (!editDefect.value)
      return
    editLoading.value = true
    try {
      const ok = await options.saveDefect(editDefect.value.id, payload)
      if (ok) {
        editVisible.value = false
        options.reloadTree()
      }
    }
    finally {
      editLoading.value = false
    }
  }

  return {
    detailVisible,
    detailDefect,
    statusVisible,
    statusDefect,
    statusAction,
    statusLoading,
    editVisible,
    editDefect,
    editLoading,
    openDetail,
    copyTitle,
    copyContent,
    downloadScript,
    downloadDetailScript,
    openAction,
    confirmAction,
    openEdit,
    confirmEdit,
  }
}
