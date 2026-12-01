import type { RouteLocationRaw } from 'vue-router'
import type { DrillScopeQuery } from './secNavigation'
/**
 * 项目组矩阵单元格 → 下钻跳转的纯映射（质量看板 / 发版检查共用）。
 *
 * 口径：普通行带 project_group；「未分类」行（__unclassified__）只存在于表单侧，
 * 表单下钻改带 unclassified=true，API 侧无对应过滤、不可下钻（返回 null）。
 * 不依赖 Vue / 请求，便于 node:test 覆盖（见 __tests__/groupMatrixLinks.spec.ts）。
 */
import type { ReleaseGroupRow } from '@/types/sechub-release'
import { toApiResults, toFormResults, toReleaseCoverage } from './secNavigation'

/** 与后端 form_facts::UNCLASSIFIED_GROUP 一致 */
export const UNCLASSIFIED_GROUP = '__unclassified__'

export interface MatrixScope {
  productLine: string
  iterationId: string
  roundId?: string
  productDomain?: string
  businessArea?: string
}

export function isUnclassifiedRow(row: ReleaseGroupRow): boolean {
  return row.project_group_code === UNCLASSIFIED_GROUP
}

function baseScope(row: ReleaseGroupRow, scope: MatrixScope): DrillScopeQuery {
  return {
    product_line: scope.productLine,
    iteration_id: scope.iterationId,
    round_id: scope.roundId,
    product_domain: scope.productDomain,
    business_area: scope.businessArea,
    project_group: row.project_group_code,
  }
}

/** API 覆盖率 → 接口覆盖页；未分类行无 API 口径，不可跳 */
export function coverageLink(row: ReleaseGroupRow, scope: MatrixScope): RouteLocationRaw | null {
  if (isUnclassifiedRow(row))
    return null
  return toReleaseCoverage(baseScope(row, scope))
}

/** 新增覆盖率 → 接口覆盖页「本迭代新增」明细 */
export function newCoverageLink(row: ReleaseGroupRow, scope: MatrixScope): RouteLocationRaw | null {
  if (isUnclassifiedRow(row))
    return null
  return toReleaseCoverage({ ...baseScope(row, scope), tag: 'new' })
}

/** API 执行 / 通过率 / FAIL → API 测试结果页（FAIL 单元格附带判定筛选） */
export function apiResultsLink(row: ReleaseGroupRow, scope: MatrixScope, verdict?: string): RouteLocationRaw | null {
  if (isUnclassifiedRow(row))
    return null
  return toApiResults({ ...baseScope(row, scope), verdict })
}

/** 表单各数 → 表单测试结果页；未分类行带 unclassified=true 而非项目组 */
export function formResultsLink(row: ReleaseGroupRow, scope: MatrixScope, verdict?: string): RouteLocationRaw {
  const base = baseScope(row, scope)
  if (isUnclassifiedRow(row))
    return toFormResults({ product_line: base.product_line, iteration_id: base.iteration_id, unclassified: true, verdict })
  return toFormResults({ ...base, verdict })
}
