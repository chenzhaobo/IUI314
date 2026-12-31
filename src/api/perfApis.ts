/**
 * @description: 性能测试平台 API
 */

// ── 环境管理 ──────────────────────────────────────
export enum ApiPerfEnv {
  getList = '/perf/env/list',
  /** 业务页面下拉：只返回选择字段（不暴露连接配置）；不登记菜单权限 */
  options = '/perf/env/options',
  getById = '/perf/env/get_by_id',
  add = '/perf/env/add',
  edit = '/perf/env/edit',
  delete = '/perf/env/delete',
  healthCheck = '/perf/env/health_check',
}

// ── 迭代管理 ──────────────────────────────────────
export enum ApiPerfIteration {
  getList = '/perf/iteration/list',
  getById = '/perf/iteration/get_by_id',
  add = '/perf/iteration/add',
  edit = '/perf/iteration/edit',
  delete = '/perf/iteration/delete',
  setCurrent = '/perf/iteration/set_current',
  current = '/perf/iteration/current',
}

// ── 云目录 ──────────────────────────────────────
export enum ApiPerfCloud {
  getList = '/perf/cloud/list',
}

// ── 应用目录 ──────────────────────────────────────
export enum ApiPerfApp {
  getList = '/perf/app/list',
  /** 业务页面下拉：只返回 app_number/app_name 等选择字段；不登记菜单权限 */
  options = '/perf/app/options',
  bindDomain = '/perf/app/bind_domain',
}

// ── 菜单目录 ──────────────────────────────────────
export enum ApiPerfMenu {
  getList = '/perf/menu/list',
  tree = '/perf/menu/tree',
  stats = '/perf/menu/stats',
  scope = '/perf/menu/scope',
  sync = '/perf/menu/sync',
  syncPreview = '/perf/menu/sync/preview',
  buttons = '/perf/menu/buttons',
  markButtons = '/perf/menu/buttons/mark',
  tableInfo = '/perf/menu/table-info',
  autoMatchPg = '/perf/menu/auto_match_pg',
  createModules = '/perf/menu/create_modules',
}

// ── 脚本-菜单绑定 ──────────────────────────────────────
export enum ApiPerfScriptMenu {
  getList = '/perf/script-menu/list',
  bind = '/perf/script-menu/bind',
  unbind = '/perf/script-menu/unbind',
  menuIds = '/perf/script-menu/menu_ids',
  scriptIds = '/perf/script-menu/script_ids',
  txnButtons = '/perf/script-menu/txn_buttons',
}

// ── 性能脚本管理 ──────────────────────────────────
export enum ApiPerfScript {
  getList = '/perf/script/list',
  getById = '/perf/script/get_by_id',
  add = '/perf/script/add',
  edit = '/perf/script/edit',
  delete = '/perf/script/delete',
  upload = '/perf/script/upload',
  batchUpload = '/perf/script/batch_upload',
  reparse = '/perf/script/reparse',
  autoBind = '/perf/script/auto_bind',
  updateParams = '/perf/script/update_params',
  updateTxnDetail = '/perf/script/update_txn_detail',
  txnButtons = '/perf/script/txn_buttons',
  versionHistory = '/perf/script/version_history',
  saveVersion = '/perf/script/save_version',
  batchSetOwner = '/perf/script/batch_set_owner',
  domainList = '/perf/script/domain_list',
  downloadJmx = '/perf/script/download_jmx',
  checkCode = '/perf/script/check_code',
}

// ── 测试执行 ──────────────────────────────────
export enum ApiPerfRun {
  getList = '/perf/run/list',
  getById = '/perf/run/get_by_id',
  trigger = '/perf/run/trigger',
  cancel = '/perf/run/cancel',
  log = '/perf/run/log',
  sseLog = '/perf/run/sse_log',
  retry = '/perf/run/retry',
  downloadJmx = '/perf/run/download_jmx',
}

// ── 聚合报告 ──────────────────────────────────
export enum ApiPerfReport {
  list = '/perf/report/list',
  detail = '/perf/report/detail',
  summary = '/perf/report/summary',
  preview = '/perf/report/preview',
  export = '/perf/report/export',
  trend = '/perf/report/trend',
}

// ── 性能基线 ──────────────────────────────────
export enum ApiPerfBaseline {
  getList = '/perf/baseline/list',
  getById = '/perf/baseline/get_by_id',
  add = '/perf/baseline/add',
  edit = '/perf/baseline/edit',
  delete = '/perf/baseline/delete',
  compare = '/perf/baseline/compare',
  significanceTest = '/perf/baseline/significance_test',
  recommend = '/perf/baseline/recommend',
}

// ── 执行任务 ──────────────────────────────────
export enum ApiPerfTask {
  getList = '/perf/task/list',
  getById = '/perf/task/get_by_id',
  trigger = '/perf/task/trigger',
  retryFailed = '/perf/task/retry_failed',
  cancel = '/perf/task/cancel',
  delete = '/perf/task/delete',
  updatePriority = '/perf/task/update_priority',
  queueList = '/perf/task/queue_list',
  estimateTime = '/perf/task/estimate_time',
  progress = '/perf/task/progress',
}

// ── 模块管理 ──────────────────────────────────
export enum ApiPerfModule {
  // 字段语义: product_group=产品领域(domain_name), parent_cloud=所属云名称(cloud_name)
  getList = '/perf/module/list',
  /** 业务页面下拉：只返回 id/name/code/module_code 等选择字段；不登记菜单权限 */
  options = '/perf/module/options',
  getById = '/perf/module/get_by_id',
  add = '/perf/module/add',
  edit = '/perf/module/edit',
  delete = '/perf/module/delete',
  import = '/perf/module/import',
  syncCloud = '/perf/module/sync_cloud',
  cloudOptions = '/perf/module/cloud_options',
}

// ── 参数模板 ──────────────────────────────────
export enum ApiPerfParamTemplate {
  getList = '/perf/param-template/list',
  getById = '/perf/param-template/get_by_id',
  add = '/perf/param-template/add',
  edit = '/perf/param-template/edit',
  delete = '/perf/param-template/delete',
}

// ── 表统计 ──────────────────────────────────
export enum ApiPerfTableStats {
  sync = '/perf/table-stats/sync',
  syncPreview = '/perf/table-stats/sync/preview',
  cancel = '/perf/table-stats/cancel',
  status = '/perf/table-stats/status',
  list = '/perf/table-stats/list',
  entityList = '/perf/table-stats/entity/list',
  dbSizes = '/perf/table-stats/db-sizes',
}

// ── 迭代汇总 ──────────────────────────────────
export enum ApiPerfSummary {
  getList = '/perf/summary/list',
  getById = '/perf/summary/get_by_id',
  generate = '/perf/summary/generate',
}

// ── 跨迭代比对 ──────────────────────────────────
export enum ApiPerfComparison {
  getList = '/perf/comparison/list',
  getById = '/perf/comparison/get_by_id',
  compare = '/perf/comparison/compare',
  details = '/perf/comparison/details',
  updateAnalysis = '/perf/comparison/update_analysis',
  delete = '/perf/comparison/delete',
}

// ── 基准测试比对 ──────────────────────────────────
export enum ApiPerfBenchmark {
  report = '/perf/benchmark/report',
  reportStats = '/perf/benchmark/report_stats',
  scopeTree = '/perf/benchmark/scope_tree',
  trend = '/perf/benchmark/trend',
  targetList = '/perf/benchmark/target_list',
  txnStats = '/perf/benchmark/txn_stats',
  updateTarget = '/perf/benchmark/update_target',
  updateTxnInfo = '/perf/benchmark/update_txn_info',
  manualPass = '/perf/benchmark/manual_pass',
  rebuildHistory = '/perf/benchmark/rebuild_history',
  txnScripts = '/perf/benchmark/txn_scripts',
  scriptTxnDiff = '/perf/benchmark/script_txn_diff',
  importTxn = '/perf/benchmark/import_txn',
  importHistory = '/perf/benchmark/import_history',
  rerun = '/perf/benchmark/rerun',
  rerunStatus = '/perf/benchmark/rerun_status',
}

// ── 平台配置 ──────────────────────────────────────
export enum ApiPerfConfig {
  list = '/perf/config/list',
  save = '/perf/config/save',
}

// ── 测试计划 ──────────────────────────────────────
export enum ApiPerfTestPlan {
  getList = '/perf/test-plan/list',
  getById = '/perf/test-plan/get_by_id',
  add = '/perf/test-plan/add',
  edit = '/perf/test-plan/edit',
  delete = '/perf/test-plan/delete',
  preview = '/perf/test-plan/preview',
  dimensionOptions = '/perf/test-plan/dimension_options',
  trigger = '/perf/test-plan/trigger',
  estimateTime = '/perf/test-plan/estimate_time',
}

// ── 业务领域选项 ──────────────────────────────────────
export enum ApiPerfDomain {
  domainOptions = '/perf/module/domain_options',
}

// ── 压测机管理 ──────────────────────────────────────
export enum ApiPerfLoadNode {
  getList = '/perf/loadnode/list',
  getById = '/perf/loadnode/get_by_id',
  add = '/perf/loadnode/add',
  edit = '/perf/loadnode/edit',
  delete = '/perf/loadnode/delete',
  testConnection = '/perf/loadnode/test',
  onlineList = '/perf/loadnode/online',
}

// ── 脚本附件管理 ──────────────────────────────────────
export enum ApiPerfAttachment {
  upload = '/perf/script/attachment_upload',
  list = '/perf/script/attachment_list',
  delete = '/perf/script/attachment_delete',
  download = '/perf/script/attachment_download',
}

// ── 客户管理 ──────────────────────────────────────
export enum ApiPerfCustomer {
  getList = '/perf/customer/list',
  getById = '/perf/customer/get_by_id',
  add = '/perf/customer/add',
  edit = '/perf/customer/edit',
  delete = '/perf/customer/delete',
  batchNeedsProcessing = '/perf/customer/batch-needs-processing',
}

// ── 达标率管理 ──────────────────────────────────────
export enum ApiPerfCompliance {
  overview = '/perf/compliance/overview',
  drill = '/perf/compliance/drill',
  trend = '/perf/compliance/trend',
  batches = '/perf/compliance/batches',
  batchesInfo = '/perf/compliance/batches-info',
  tree = '/perf/compliance/tree',
  dimensionOptions = '/perf/compliance/dimension-options',
  periodOptions = '/perf/compliance/period-options',
  sync = '/perf/compliance/sync',
  syncStatus = '/perf/compliance/sync/status',
  // M6 增强
  traces = '/perf/compliance/traces',
  export = '/perf/compliance/export',
  trendExport = '/perf/compliance/trend/export',
  // 二开表单白名单
  syncStandardForms = '/perf/compliance/sync-standard-forms',
  standardForms = '/perf/compliance/standard-forms',
  // 查看慢日志（报告任务已下载的原始天梯日志）
  slowLogs = '/perf/compliance/slow-logs',
  slowLogDownload = '/perf/compliance/slow-logs/download',
  slowLogZip = '/perf/compliance/slow-logs/zip',
  // 日志耗时分析
  logSpanTree = '/perf/compliance/slow-log-span/tree',
  logSpanList = '/perf/compliance/slow-log-span/list',
  logSpanStats = '/perf/compliance/slow-log-span/stats',
  logSpanForms = '/perf/compliance/slow-log-span/forms',
  logSpanBackfill = '/perf/compliance/slow-log-span/backfill',
}

/** 维度选项（产品领域/客户/版本等下拉） */
export interface DimensionOption {
  code: string
  name: string
}

export interface MetricRate {
  total_count: number
  over_3s_count: number
  compliance_rate: number
}

export interface MetricRates {
  all: MetricRate
  exclude_custom: MetricRate
  exclude_cosmic: MetricRate
}

/**
 * 达标率树节点。
 *
 * `context_key` / `context_value` 只在客户/版本维度树的 app 节点上出现：
 * 同一应用可能出现在多个客户分支，展开表单、穿透明细时必须把这层过滤带上，
 * 否则会把其他客户的数据一起算进来。
 */
export interface ComplianceTreeNode {
  key: string
  code: string
  title: string
  /** 次要信息：客户维度显示该客户的产品版本 */
  subtitle?: string
  level: string
  total_count: number
  over_3s_count: number
  compliance_rate: number
  is_leaf: boolean
  context_key?: string
  context_value?: string
  /** 表单节点所属应用：同一表单编码可能被多个应用复用，展开按钮时必须带上 */
  app_number?: string
  /** 三口径汇总（全部/除二开/除苍穹） */
  metrics?: MetricRates
  children?: ComplianceTreeNode[]
}

/** 达标率穿透明细行（客户/版本列展示当前过滤值，不是行上真实分组） */
export interface ComplianceDrillItem {
  code: string
  name: string
  level: string
  total_count: number
  over_3s_count: number
  compliance_rate: number
  over_1s_count?: number | null
  over_2s_count?: number | null
  over_10s_count?: number | null
  rate_1s?: number | null
  rate_2s?: number | null
  rate_10s?: number | null
  avg_cost: number
  max_cost: number
  project_group_code?: string | null
  customer?: string | null
  product_version?: string | null
  cosmic_version?: string | null
  /** 名称 tooltip：客户维度显示产品/苍穹版本；产品版本维度显示 Top20 客户名称 */
  subtitle?: string | null
  /** 三口径汇总（全部/除二开/除苍穹） */
  metrics?: MetricRates
}

/** 分页请求参数 */
export interface PageParams {
  page_num: number
  page_size: number
}

// ── 同步任务管理 ──────────────────────────────────────
export enum ApiPerfSyncTask {
  list = '/perf/sync-task/list',
  getById = '/perf/sync-task/get_by_id',
  add = '/perf/sync-task/add',
  edit = '/perf/sync-task/edit',
  delete = '/perf/sync-task/delete',
  trigger = '/perf/sync-task/trigger',
  retry = '/perf/sync-task/retry',
  records = '/perf/sync-task/records',
}

// ── 数据源元数据留存 ──────────────────────────────────────
export enum ApiPerfDatasource {
  list = '/perf/datasource/list',
  getById = '/perf/datasource/get_by_id',
}

// ── 周期报告任务配置（T2.1） ──────────────────────────────────────
export enum ApiPerfReportTask {
  list = '/perf/periodic-report/task/list',
  save = '/perf/periodic-report/task/save',
  delete = '/perf/periodic-report/task/delete',
  trigger = '/perf/periodic-report/task/trigger',
  cancel = '/perf/periodic-report/task/cancel',
  runs = '/perf/periodic-report/task/runs',
  /** 采集范围内每个已提取日期的归因状态（触发弹窗展示「哪些分析过」） */
  attrDays = '/perf/periodic-report/task/attr-days',
  /** 维度级归因进度（运维视角，走 JWT；remaining==0 才算该日归因完成） */
  dimensionProgress = '/perf/periodic-report/task/dimension-progress',
}

// ── 性能诊断分析 ──────────────────────────────────────
export enum ApiPerfDiagnosis {
  domain = '/perf/diagnosis/domain',
  app = '/perf/diagnosis/app',
  report = '/perf/diagnosis/report',
  guide = '/perf/diagnosis/guide',
}

// ── 性能问题追踪 ──────────────────────────────────────
export enum ApiPerfIssue {
  getList = '/perf/issue/list',
  /** 业务页面下拉：只返回 id/issue_no/title；不登记菜单权限 */
  options = '/perf/issue/options',
  scopeCounts = '/perf/issue/scope-counts',
  // 左树（与问题台账同一套建树）：结构 + 问题数 + 当月 3 秒达标率一次取回；
  // 表单级懒加载按 perf_issue.form_id 聚合。
  scopeTree = '/perf/issue/scope-tree',
  formDrill = '/perf/issue/form-drill',
  getById = '/perf/issue/get_by_id',
  add = '/perf/issue/add',
  edit = '/perf/issue/edit',
  changeStatus = '/perf/issue/change_status',
  dmpCode = '/perf/issue/dmp-code',
  processTransition = '/perf/issue/process-transition',
  // 流转记录：替代原来只显示当前状态，能看出经手链条
  processLogs = '/perf/issue/process-logs',
  /** 撤销转缺陷：问题单作废、台账退回转缺陷前的状态（原因必填） */
  revoke = '/perf/issue/revoke',
  delete = '/perf/issue/delete',
  stats = '/perf/issue/stats',
  export = '/perf/issue/export',
  batchImport = '/perf/issue/batch_import',
  // 问题智能同步
  syncFromDiagnosis = '/perf/issue/sync-from-diagnosis',
  related = '/perf/issue/related',
  backfillFingerprint = '/perf/issue/backfill-fingerprint',
}

// ── 分析报告 ──────────────────────────────────────
export enum ApiPerfReportV2 {
  getList = '/perf/report-v2/list',
  getById = '/perf/report-v2/get_by_id',
  add = '/perf/report-v2/add',
  edit = '/perf/report-v2/edit',
  publish = '/perf/report-v2/publish',
  delete = '/perf/report-v2/delete',
  dailyExport = '/perf/periodic-report/daily/export',
  /** 报告 HTML（浏览器可直接打印成 PDF；不生成 PDF 是因为中文要嵌字体，10~20MB 不适合进制品） */
  reportHtml = '/perf/periodic-report/report/html',
  /** 手动补历史区间的周报/月报（常规出报由调度器自动完成） */
  periodGenerate = '/perf/periodic-report/period/generate',
  artifacts = '/perf/report-v2/artifacts',
  artifact = '/perf/report-v2/artifact',
  artifactDownload = '/perf/report-v2/artifact/download',
  /** 月度达标率变化报告图表版文件（HTML/PNG/SVG/JSON） */
  monthlyDeltaDownload = '/perf/periodic-report/monthly-delta/download',
}

// ── 分析任务定义 ────────────────────────────────────
export enum ApiPerfAnalysisJob {
  getList = '/perf/analysis-job/list',
  getById = '/perf/analysis-job/get_by_id',
  save = '/perf/analysis-job/save',
  delete = '/perf/analysis-job/delete',
  run = '/perf/analysis-job/run',
  reanalyze = '/perf/analysis-job/reanalyze',
}

// ── 分析任务运行 ──────────────────────────────────────
export enum ApiPerfAnalysisTask {
  getList = '/perf/analysis-task/list',
  getById = '/perf/analysis-task/get_by_id',
  trigger = '/perf/analysis-task/trigger',
  cancel = '/perf/analysis-task/cancel',
}

// ── Ops分析 ──────────────────────────────────────
export enum ApiPerfOps {
  analyze = '/perf/ops/analyze',
  download = '/perf/ops/download',
  result = '/perf/ops/result',
  list = '/perf/ops/list',
  collectTraces = '/perf/ops/collect-traces',
  collectedTraces = '/perf/ops/collected-traces',
  triggerAnalysis = '/perf/ops/trigger-analysis',
}

// ── 性能覆盖率 ──────────────────────────────────────
export enum ApiPerfCoverage {
  overview = '/perf/coverage/overview',
  detail = '/perf/coverage/detail',
  export = '/perf/coverage/export',
  sync = '/perf/coverage/sync',
  tree = '/perf/coverage/tree',
}

// ── 测试场景 ──────────────────────────────────────
export enum ApiPerfScenario {
  getList = '/perf/scenario/list',
  getById = '/perf/scenario/get_by_id',
  add = '/perf/scenario/add',
  edit = '/perf/scenario/edit',
  confirm = '/perf/scenario/confirm',
  delete = '/perf/scenario/delete',
  recommend = '/perf/scenario/recommend',
}

// ── 治理排序：选范围 → 读台账 → AI 给批次与顺序 ──────────────
export enum ApiPerfTreatment {
  // 预览不调 AI，只返回条数与聚类；改筛选条件时用它
  preview = '/perf/periodic-report/treatment/preview',
  plan = '/perf/periodic-report/treatment/plan',
  // 生成后按 report_id 读正文（复用报告详情）
  reportDetail = '/perf/report/detail',
}

// ── 问题模式台账（§11.2） ──────────────────────────────────────
export enum ApiPerfPatternLedger {
  list = '/perf/periodic-report/pattern/list',
  scopeCounts = '/perf/periodic-report/pattern/scope-counts',
  // 台账左树（台账驱动）：范围→应用两级、计数随结构返回，表单级懒加载。
  // 不走 scopeCounts 的原因：那套结构与计数打在达标率快照上（生产 500 万行，
  // 实测 15 秒级且受 500 节点上限约束），台账自身字段分组又快又只出现有数据的节点。
  scopeTree = '/perf/periodic-report/pattern/scope-tree',
  /** 详情：客户×版本汇总 + 最近 N 天出现事实 */
  scope = '/perf/periodic-report/pattern/scope',
  /** 历史台账客户×版本事实回填（幂等） */
  scopeBackfill = '/perf/periodic-report/pattern/scope-backfill',
  formDrill = '/perf/periodic-report/pattern/form-drill',
  /** 表单节点展开出的按钮（台账 form_keys 里该表单的按钮聚合） */
  controlDrill = '/perf/periodic-report/pattern/control-drill',
  export = '/perf/periodic-report/pattern/export',
  logs = '/perf/periodic-report/pattern/logs',
  /** 按版本矩阵缺口创建补样本批次（队列异步执行） */
  backfill = '/perf/periodic-report/pattern/backfill',
  backfillProgress = '/perf/periodic-report/pattern/backfill/progress',
  backfillCancel = '/perf/periodic-report/pattern/backfill/cancel',
  reportMd = '/perf/periodic-report/pattern/report-md',
  /** 单独下载缺陷报告 md 完整原文（不截断、不含原始日志） */
  reportMdDownload = '/perf/periodic-report/pattern/report-md/download',
  save = '/perf/periodic-report/pattern/save',
  /** 批量人工标记二开：is_custom=true/false，null=恢复自动判定 */
  setCustom = '/perf/periodic-report/pattern/set-custom',
  createIssue = '/perf/periodic-report/pattern/create-issue',
  // 追加分析：人工给方向或质疑，AI 复核后判 update / create / reject
  reanalysis = '/perf/periodic-report/pattern/reanalysis',
  reanalysisHistory = '/perf/periodic-report/pattern/reanalysis/history',
  // 归属三字段批量编辑（项目组/应用/业务领域）。只改归属不动分析结论
  editAttribution = '/perf/periodic-report/pattern/edit-attribution',
  // 批量废弃低质量台账：软删除后不再参与列表、报告、影响面与指纹匹配
  discard = '/perf/periodic-report/pattern/discard',
  // 人工处置留痕：不处理（必填原因）/ 观察 / 撤回待处置。
  // 与 discard 是两回事：废弃说的是「这条分析不该存在」，处置说的是「这个问题不修」
  triage = '/perf/periodic-report/pattern/triage',
  // 影响面重算：触发即返回，实算在后台（357 条同步跑必然网关超时）
  recomputeImpact = '/perf/periodic-report/pattern/recompute-impact',
  /** 台账谱系：关联台账（同族/修复后残留/拆分/重复）与结论变更记录 */
  lineage = '/perf/periodic-report/pattern/lineage',
  /** 人工标记重复（master 为空 = 取消） */
  markDuplicate = '/perf/periodic-report/pattern/mark-duplicate',
  /** 流转记录：台账事件 + 关联缺陷流转（pattern_id 或 issue 给其一） */
  flow = '/perf/periodic-report/pattern/flow',
  /** 补报告：只读分类（A 可重绑 / B 同族引用 / C 路径失效 / D 真缺失） */
  supplementClassify = '/perf/periodic-report/pattern/supplement/classify',
  /** 补报告：创建手动批次（不做定时任务） */
  supplement = '/perf/periodic-report/pattern/supplement',
  supplementProgress = '/perf/periodic-report/pattern/supplement/progress',
  supplementCancel = '/perf/periodic-report/pattern/supplement/cancel',
}

// ── 达标治理（项目组治理看板 / 方案初稿 / 周报推送） ──────────────
export enum ApiPerfGovernance {
  board = '/perf/governance/board',
  plan = '/perf/governance/plan',
  /** 方案初稿 markdown 下载 */
  planDownload = '/perf/governance/plan/download',
  /** 周报预览（不发送） */
  pushPreview = '/perf/governance/push-preview',
  /** 立即推给指定的一个项目组 */
  pushSend = '/perf/governance/push-send',
}

// ── Agent 自主诊断 ──────────────────────────────────────
export enum ApiPerfDiagnosisAgent {
  tasks = '/perf/diagnosis-agent/task',
  remaining = '/perf/diagnosis-agent/remaining',
  markBatch = '/perf/diagnosis-agent/mark-batch',
  issueFile = '/perf/diagnosis-agent/issue-file',
  reportSave = '/perf/diagnosis-agent/report-save',
  progress = '/perf/diagnosis-agent/progress',
  complete = '/perf/diagnosis-agent/complete',
}
