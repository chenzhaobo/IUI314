/**
 * 发版质量「缺陷草稿」取数与操作（View → Composable → Service → Api 的 service 层）。
 *
 * 查询 / 操作失败统一返回 null（拦截器已提示），由 composable 决定是否保留旧数据。
 */
import type { DefectReport } from '@/types/api-agent'
import type {
  ConfirmDefectPayload,
  ConfirmDefectResult,
  DefectBatchNofixPayload,
  DefectBatchPayload,
  DefectBatchResult,
  DefectListResponse,
  DefectQuery,
  DefectStatusPayload,
  DefectStatusResult,
  DefectUpdatePayload,
  ReleaseDefectDetail,
  ReleaseScopeTreeResponse,
} from '@/types/sechub-release'
import { ApiSecDefect, ApiSecRelease, resolveStaticScanApi } from '@/api/sechubApis'
import { getAction, postAction, putAction } from '@/hooks'

/** 缺陷列表（分页 + 筛选）；失败返回 null */
export function fetchDefects(query: DefectQuery): Promise<DefectListResponse | null> {
  return getAction<DefectListResponse>(ApiSecRelease.defects, query)
}

/** 缺陷左树（维度由 query.mode 决定）；失败返回 null */
export function fetchDefectScopeTree(
  query: Record<string, string | number | boolean>,
): Promise<ReleaseScopeTreeResponse | null> {
  return getAction<ReleaseScopeTreeResponse>(ApiSecRelease.defectScopeTree, query)
}

/** 缺陷详情（列表字段 + 请求证据 / 完整地址 / curl）；失败返回 null */
export function fetchDefectDetail(id: string): Promise<ReleaseDefectDetail | null> {
  return getAction<ReleaseDefectDetail>(resolveStaticScanApi(ApiSecRelease.defectDetail, { id }))
}

/** 缺陷 AI 报告轮次列表（含 Markdown 正文） */
export async function fetchDefectReports(defectId: string): Promise<DefectReport[]> {
  const data = await getAction<{ reports?: DefectReport[] }>(ApiSecDefect.reports, { defect_id: defectId })
  return data?.reports ?? []
}

/** 一键验证脚本下载路径（鉴权下载，返回 Python 文件） */
export function verifyScriptPath(id: string): string {
  return resolveStaticScanApi(ApiSecRelease.defectVerifyScript, { id })
}

/** 状态流转（标记已提交 / 已修复 / 退回草稿 / 关闭）；失败返回 null */
export function updateDefectStatus(id: string, payload: DefectStatusPayload): Promise<DefectStatusResult | null> {
  return postAction<DefectStatusResult>(resolveStaticScanApi(ApiSecRelease.defectStatus, { id }), payload)
}

/** 编辑单条缺陷（标题 / 内容 / 优先级 / 项目组 / 处理人 / 备注）；失败返回 false */
export async function updateDefect(id: string, payload: DefectUpdatePayload): Promise<boolean> {
  const result = await putAction<unknown>(resolveStaticScanApi(ApiSecRelease.defectDetail, { id }), payload)
  return result !== null
}

/** 批量提交灵基；单条失败体现在 items 中，整体失败返回 null */
export function batchSubmitLingee(ids: string[], envCode?: string): Promise<DefectBatchResult | null> {
  const body: DefectBatchPayload = { ids }
  const trimmed = envCode?.trim()
  if (trimmed)
    body.env_code = trimmed
  return postAction<DefectBatchResult>(ApiSecRelease.defectBatchSubmitLingee, body)
}

/** 批量验证；单条失败体现在 items 中，整体失败返回 null */
export function batchVerifyDefects(ids: string[]): Promise<DefectBatchResult | null> {
  const body: DefectBatchPayload = { ids }
  return postAction<DefectBatchResult>(ApiSecRelease.defectBatchVerify, body)
}

/** 批量认领；单条失败体现在 items 中，整体失败返回 null */
export function batchClaimDefects(ids: string[]): Promise<DefectBatchResult | null> {
  const body: DefectBatchPayload = { ids }
  return postAction<DefectBatchResult>(ApiSecRelease.defectBatchClaim, body)
}

/** 批量标记不处理；单条失败体现在 items 中，整体失败返回 null */
export function batchNofixDefects(ids: string[], reason: string): Promise<DefectBatchResult | null> {
  const body: DefectBatchNofixPayload = { ids, reason: reason.trim() }
  return postAction<DefectBatchResult>(ApiSecRelease.defectBatchNofix, body)
}

/** 运行结果确认缺陷：复核置 true_positive 并生成 / 更新草稿；失败返回 null */
export function confirmDefect(resultId: string, comment?: string): Promise<ConfirmDefectResult | null> {
  const body: ConfirmDefectPayload = {}
  const trimmed = comment?.trim()
  if (trimmed)
    body.comment = trimmed
  return postAction<ConfirmDefectResult>(resolveStaticScanApi(ApiSecRelease.confirmDefect, { result_id: resultId }), body)
}
