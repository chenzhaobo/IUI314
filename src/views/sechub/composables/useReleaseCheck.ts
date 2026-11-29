/**
 * 发版检查页状态：产品线筛选、套件与最近 5 次运行、一键触发、回归后 AI 复核（D20b）轮询。
 *
 * 复核状态按 run_id 缓存；running 时每 10 秒拉一次，套件运行中时状态页也定时刷新，
 * 离开页面（unmount / keep-alive deactivate）全部停表，避免后台空转。
 */
import type {
  ReleaseCheckQuery,
  ReleaseCheckRunResult,
  ReleaseCheckStatusResponse,
  ReleaseRunReview,
  ReleaseRunReviewStartResult,
  ReleaseSnapshotGenerateResult,
  ReleaseSuiteRun,
} from '@/types/sechub-release'
import { computed, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'

import {
  fetchReleaseCheckStatus,
  fetchRunReview,
  generateReleaseSnapshot,
  runReleaseCheck,
  startRunReview,
} from '../services/releaseDashboardService'
import { locateProjectGroup } from './releaseScopeRules'
import { useReleaseCheckMatrix } from './useReleaseCheckMatrix'
import { useReleaseCheckPlan } from './useReleaseCheckPlan'
import { useReleaseScope } from './useReleaseScope'

const POLL_INTERVAL_MS = 10_000

const RUNNING_STATUSES = new Set(['pending', 'running'])

export function useReleaseCheck() {
  const scope = useReleaseScope()
  const loading = ref(false)
  const checking = ref(false)
  const generating = ref(false)
  const data = ref<ReleaseCheckStatusResponse | null>(null)
  /** run_id → 复核状态；null 表示从未复核 */
  const reviews = ref<Record<string, ReleaseRunReview | null>>({})
  /** 正在触发复核的 run_id（按钮 loading） */
  const reviewStarting = ref('')
  const timers = new Map<string, ReturnType<typeof setInterval>>()

  const {
    productLine,
    productLineOptions,
    iterationId,
    roundId,
    rounds,
    roundLoading,
    setRound,
    productDomain,
    businessArea,
    projectGroup,
    options: scopeOptions,
    effectiveDomains,
    summaryText,
    loading: scopeLoading,
    version: scopeVersion,
    syncEffectiveDomains,
    selectProjectGroup,
    init: initScope,
    handleChange: handleScopeChange,
    toQuery,
  } = scope
  const planState = useReleaseCheckPlan(() => toQuery())
  const matrix = useReleaseCheckMatrix(() => toQuery())

  const suite = computed(() => data.value?.suite ?? null)
  const suiteCode = computed(() => suite.value?.suite_code ?? data.value?.suite_code ?? '')
  const runs = computed<ReleaseSuiteRun[]>(() => data.value?.latest_runs ?? [])
  const latestSnapshot = computed(() => data.value?.latest_snapshot ?? null)
  /** 任一运行未结束：禁用「立即执行发版检查」 */
  const isRunning = computed(() => runs.value.some(run => RUNNING_STATUSES.has(run.status)))

  function lineQuery(): ReleaseCheckQuery {
    return productLine.value ? { product_line: productLine.value } : {}
  }

  function stopTimer(key: string) {
    const timer = timers.get(key)
    if (timer !== undefined) {
      clearInterval(timer)
      timers.delete(key)
    }
  }

  function stopAllTimers() {
    for (const key of [...timers.keys()])
      stopTimer(key)
  }

  /** 复核 running 时挂轮询；其他状态停表 */
  function ensureReviewPolling(runId: string) {
    if (timers.has(`review:${runId}`))
      return
    const timer = setInterval(() => {
      void loadReview(runId)
    }, POLL_INTERVAL_MS)
    timers.set(`review:${runId}`, timer)
  }

  async function loadReview(runId: string): Promise<ReleaseRunReview | null> {
    const review = await fetchRunReview(runId)
    reviews.value = { ...reviews.value, [runId]: review }
    if (review?.status === 'running')
      ensureReviewPolling(runId)
    else
      stopTimer(`review:${runId}`)
    return review
  }

  async function loadStatus() {
    loading.value = true
    try {
      const result = await fetchReleaseCheckStatus(lineQuery())
      if (result)
        data.value = result
    }
    finally {
      loading.value = false
    }
  }

  /** 套件运行中时定时刷新状态页，结束后自动停表 */
  function syncStatusPolling() {
    if (!isRunning.value) {
      stopTimer('status')
      return
    }
    if (timers.has('status'))
      return
    const timer = setInterval(() => {
      void pollStatus()
    }, POLL_INTERVAL_MS)
    timers.set('status', timer)
  }

  /** 补齐尚未取过复核状态的运行 */
  function loadMissingReviews() {
    for (const run of runs.value) {
      if (!(run.id in reviews.value))
        void loadReview(run.id)
    }
  }

  async function refresh() {
    await Promise.all([loadStatus(), planState.load(), matrix.refresh()])
    syncEffectiveDomains(matrix.effectiveDomains.value)
    syncStatusPolling()
    loadMissingReviews()
  }

  /**
   * 项目组矩阵点选：就地设置范围项目组（本页已有范围条）。能定位时补齐上级领域；
   * 定位不到时只按项目组过滤。
   */
  function selectGroup(code: string) {
    if (!code)
      return
    if (locateProjectGroup(scopeOptions.value, code)) {
      selectProjectGroup(code)
      return
    }
    productDomain.value = ''
    businessArea.value = ''
    projectGroup.value = code
    scopeVersion.value += 1
  }

  /** 轮询只刷状态；运行结束后再补一次计划（上次执行与预计耗时会变） */
  async function pollStatus() {
    const wasRunning = isRunning.value
    await loadStatus()
    if (wasRunning && !isRunning.value)
      await planState.load()
    syncStatusPolling()
    loadMissingReviews()
  }

  /** keep-alive 切回页面时恢复复核轮询（停表期间落下的 running 状态重新挂上） */
  function resumeReviewPolling() {
    for (const run of runs.value) {
      if (reviews.value[run.id]?.status === 'running')
        ensureReviewPolling(run.id)
    }
  }

  async function triggerCheck(): Promise<ReleaseCheckRunResult | null> {
    if (checking.value || isRunning.value)
      return null
    checking.value = true
    try {
      const result = await runReleaseCheck(lineQuery())
      if (result)
        await refresh()
      return result
    }
    finally {
      checking.value = false
    }
  }

  async function triggerReview(run: ReleaseSuiteRun): Promise<ReleaseRunReviewStartResult | null> {
    if (reviewStarting.value)
      return null
    reviewStarting.value = run.id
    try {
      const result = await startRunReview(run.id)
      if (result?.status === 'running') {
        reviews.value = { ...reviews.value, [run.id]: { status: 'running' } }
        ensureReviewPolling(run.id)
      }
      else {
        await loadReview(run.id)
      }
      return result
    }
    finally {
      reviewStarting.value = ''
    }
  }

  async function generateReport(): Promise<ReleaseSnapshotGenerateResult | null> {
    if (generating.value)
      return null
    generating.value = true
    try {
      const result = await generateReleaseSnapshot(toQuery())
      if (result) {
        await loadStatus()
        void matrix.refresh()
      }
      return result
    }
    finally {
      generating.value = false
    }
  }

  /** 产品线下拉：切换后回到该产品线的检查状态 */
  function handleProductLineChange(value: unknown) {
    void handleScopeChange('productLine', typeof value === 'string' ? value : '')
  }

  /** 产品线切换：旧运行的复核轮询与缓存全部失效 */
  watch(scopeVersion, () => {
    stopAllTimers()
    reviews.value = {}
    data.value = null
    planState.clear()
    void refresh()
  })

  /** 首次取数完成前不响应 onActivated，避免 keep-alive 首次挂载时重复请求 */
  let initialized = false

  onMounted(() => {
    void (async () => {
      await initScope()
      await refresh()
      initialized = true
      resumeReviewPolling()
    })()
  })
  onActivated(() => {
    if (initialized)
      void refresh().then(resumeReviewPolling)
  })
  onDeactivated(stopAllTimers)
  onBeforeUnmount(stopAllTimers)

  return {
    loading,
    scopeLoading,
    checking,
    generating,
    data,
    checkPlan: planState.plan,
    planLoading: planState.loading,
    suite,
    suiteCode,
    runs,
    latestSnapshot,
    reviews,
    reviewStarting,
    isRunning,
    productLine,
    productLineOptions,
    iterationId,
    roundId,
    rounds,
    roundLoading,
    productDomain,
    businessArea,
    projectGroup,
    scopeOptions,
    effectiveDomains,
    summaryText,
    handleProductLineChange,
    handleScopeChange,
    selectGroup,
    setRound,
    matrixLoading: matrix.loading,
    matrixGroups: matrix.groups,
    matrixIterationId: matrix.iterationId,
    refresh,
    triggerCheck,
    triggerReview,
    generateReport,
  }
}
