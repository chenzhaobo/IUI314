/**
 * 发版质量「接口覆盖」取数（View → Composable → Service → Api 的 service 层）。
 *
 * 查询失败统一返回 null / 空数组（拦截器已提示），由 composable 决定是否保留旧数据。
 */
import type {
  AgentRunResult,
  CoverageQuery,
  CoverageResponse,
  ReleaseIterationsResponse,
  ReleaseScopeTreeResponse,
  ReleaseSecEnv,
} from '@/types/sechub-release'
import { ApiSecRelease, ApiSecScan, ApiSecTestEnv } from '@/api/sechubApis'
import { getAction, postAction } from '@/hooks'

/** 安全测试环境列表的响应形状（只取下拉需要的字段） */
interface SecEnvListResponse {
  list: ReleaseSecEnv[]
}

/** 迭代下拉（最多 24 条，含 current_id）；失败返回 null */
export function fetchIterations(): Promise<ReleaseIterationsResponse | null> {
  return getAction<ReleaseIterationsResponse>(ApiSecRelease.iterations)
}

/** 覆盖看板（汇总 / 项目组 / 分页列表）；失败返回 null */
export function fetchCoverage(query: CoverageQuery): Promise<CoverageResponse | null> {
  return getAction<CoverageResponse>(ApiSecRelease.coverage, query)
}

/** 接口覆盖左树（维度由 query.mode 决定）；失败返回 null */
export function fetchCoverageScopeTree(
  query: Record<string, string | number | boolean>,
): Promise<ReleaseScopeTreeResponse | null> {
  return getAction<ReleaseScopeTreeResponse>(ApiSecRelease.coverageScopeTree, query)
}

/** 安全测试环境下拉；失败返回空数组 */
export async function fetchSecEnvs(): Promise<ReleaseSecEnv[]> {
  const data = await getAction<SecEnvListResponse>(ApiSecTestEnv.getList, { page_num: 1, page_size: 200 })
  return Array.isArray(data?.list) ? data.list : []
}

/** 一键测试派发参数；`run_id` 为空表示后端没有可派发接口，原因在 `message` */
export interface AgentDispatchOptions {
  secEnvId: string
  apiPaths: string[]
  /** 留空取 perf_config.api_agent_code */
  agentCode?: string
  /** 留空取 Agent 默认模型 */
  model?: string
  /** 留空按账号匹配规则 / 全局默认解析 */
  accountCode?: string
  /** 启动前自动同步源码（留空跟随平台配置） */
  autoSyncSource?: boolean
  /** 自动同步时强制重新下载并反编译 */
  sourceSyncForce?: boolean
}

/**
 * 一键测试：整批选中接口一次派发（不再按项目组拆成多次调用）。
 * 候选 >1 时后端会拆成单 API 任务入队，返回 batch_id + run_ids。
 */
export function startAgentRun(options: AgentDispatchOptions): Promise<AgentRunResult | null> {
  return postAction<AgentRunResult>(ApiSecScan.apiAgentRun, {
    sec_env_id: options.secEnvId,
    dimension: 'all',
    code: '',
    api_paths: options.apiPaths,
    max_apis: options.apiPaths.length,
    include_internal: true,
    agent_code: options.agentCode || undefined,
    model: options.model || undefined,
    account_code: options.accountCode || undefined,
    auto_sync_source: options.autoSyncSource,
    source_sync_force: options.sourceSyncForce,
  })
}
