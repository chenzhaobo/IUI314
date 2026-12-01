<script setup lang="ts">
/**
 * 项目组矩阵：API（覆盖 / 执行 / 通过率 / FAIL / 缺陷 / 高危配置）+ 表单（宇宙 / 覆盖 / 执行 / 通过率 / FAIL）双域结论。
 *
 * 行序沿用后端（Blocked → 未覆盖多 → 编码，未分类桶最后）；点项目组名交给页面按组设置范围。
 * 数字单元格可下钻：API 覆盖 → 接口覆盖页，API 执行 / FAIL → API 测试结果页，
 * 表单各数 → 表单测试结果页（映射见 groupMatrixLinks）；form 缺失（旧快照）显示 '--'。
 */
import type { ReleaseGroupRow } from '@/types/sechub-release'
import { computed } from 'vue'

import {
  apiResultsLink,
  coverageLink,
  formResultsLink,
  newCoverageLink,
} from '../../../composables/groupMatrixLinks'
import { conclusionMeta, rateText } from '../../../composables/releaseDashboardRules'

const props = defineProps<{
  rows: ReleaseGroupRow[]
  productLine: string
  iterationId: string
  roundId?: string
  productDomain?: string
  businessArea?: string
}>()

const emit = defineEmits<{
  (e: 'selectGroup', code: string): void
}>()

const tableData = computed(() => props.rows)
const scope = computed(() => ({
  productLine: props.productLine,
  iterationId: props.iterationId,
  roundId: props.roundId,
  productDomain: props.productDomain,
  businessArea: props.businessArea,
}))
</script>

<template>
  <a-table
    :data="tableData"
    :pagination="false"
    :scroll="{ minWidth: 1450 }"
    row-key="project_group_code"
    size="small"
  >
    <template #columns>
      <a-table-column title="项目组" :width="220" ellipsis tooltip>
        <template #cell="{ record }">
          <a-link @click="emit('selectGroup', record.project_group_code || '')">
            {{ record.project_group_name || record.project_group_code || '未分类' }}
          </a-link>
          <router-link
            v-if="coverageLink(record, scope)"
            class="api-link"
            :to="coverageLink(record, scope)!"
          >
            看接口
          </router-link>
          <div class="group-code">
            {{ record.project_group_code || '-' }}
          </div>
        </template>
      </a-table-column>
      <a-table-column title="API">
        <a-table-column title="覆盖率" :width="86">
          <template #cell="{ record }">
            <router-link v-if="coverageLink(record, scope)" class="cell-link" :to="coverageLink(record, scope)!">
              {{ rateText(record.coverage.coverage_rate) }}
            </router-link>
            <span v-else>{{ rateText(record.coverage.coverage_rate) }}</span>
          </template>
        </a-table-column>
        <a-table-column title="新增覆盖率" :width="96">
          <template #cell="{ record }">
            <router-link v-if="newCoverageLink(record, scope)" class="cell-link" :to="newCoverageLink(record, scope)!">
              {{ rateText(record.coverage.new_coverage_rate) }}
            </router-link>
            <span v-else>{{ rateText(record.coverage.new_coverage_rate) }}</span>
          </template>
        </a-table-column>
        <a-table-column title="执行率" :width="86">
          <template #cell="{ record }">
            <router-link v-if="apiResultsLink(record, scope)" class="cell-link" :to="apiResultsLink(record, scope)!">
              {{ rateText(record.execution.exec_rate) }}
            </router-link>
            <span v-else>{{ rateText(record.execution.exec_rate) }}</span>
          </template>
        </a-table-column>
        <a-table-column title="通过率" :width="86">
          <template #cell="{ record }">
            <router-link v-if="apiResultsLink(record, scope)" class="cell-link" :to="apiResultsLink(record, scope)!">
              {{ rateText(record.execution.pass_rate) }}
            </router-link>
            <span v-else>{{ rateText(record.execution.pass_rate) }}</span>
          </template>
        </a-table-column>
        <a-table-column title="FAIL" :width="64">
          <template #cell="{ record }">
            <router-link
              v-if="apiResultsLink(record, scope, 'FAIL')"
              class="cell-link"
              :class="{ 'cell-fail': record.execution.verdicts.fail > 0 }"
              :to="apiResultsLink(record, scope, 'FAIL')!"
            >
              {{ record.execution.verdicts.fail }}
            </router-link>
            <span v-else :class="{ 'cell-fail': record.execution.verdicts.fail > 0 }">{{ record.execution.verdicts.fail }}</span>
          </template>
        </a-table-column>
        <a-table-column title="未处理高危缺陷" :width="120">
          <template #cell="{ record }">
            {{ record.issues.open_high_defects }}
          </template>
        </a-table-column>
        <a-table-column title="高危配置（新增 / 存量）" :width="140">
          <template #cell="{ record }">
            {{ record.issues.new_high_config_open }} / {{ record.issues.legacy_high_config_open }}
          </template>
        </a-table-column>
      </a-table-column>
      <a-table-column title="表单">
        <a-table-column title="表单数" :width="76">
          <template #cell="{ record }">
            <router-link v-if="record.form" class="cell-link" :to="formResultsLink(record, scope)">
              {{ record.form.universe }}
            </router-link>
            <span v-else>--</span>
          </template>
        </a-table-column>
        <a-table-column title="覆盖" :width="70">
          <template #cell="{ record }">
            <router-link v-if="record.form" class="cell-link" :to="formResultsLink(record, scope)">
              {{ record.form.covered }}
            </router-link>
            <span v-else>--</span>
          </template>
        </a-table-column>
        <a-table-column title="执行" :width="70">
          <template #cell="{ record }">
            <router-link v-if="record.form" class="cell-link" :to="formResultsLink(record, scope)">
              {{ record.form.executed }}
            </router-link>
            <span v-else>--</span>
          </template>
        </a-table-column>
        <a-table-column title="通过率" :width="86">
          <template #cell="{ record }">
            <router-link v-if="record.form" class="cell-link" :to="formResultsLink(record, scope)">
              {{ rateText(record.form.pass_rate) }}
            </router-link>
            <span v-else>--</span>
          </template>
        </a-table-column>
        <a-table-column title="FAIL" :width="64">
          <template #cell="{ record }">
            <router-link
              v-if="record.form"
              class="cell-link"
              :class="{ 'cell-fail': record.form.fail > 0 }"
              :to="formResultsLink(record, scope, 'FAIL')"
            >
              {{ record.form.fail }}
            </router-link>
            <span v-else>--</span>
          </template>
        </a-table-column>
        <a-table-column title="未复核FAIL" :width="96">
          <template #cell="{ record }">
            <router-link
              v-if="record.form"
              class="cell-link"
              :class="{ 'cell-fail': record.form.unreviewed_fail > 0 }"
              :to="formResultsLink(record, scope)"
            >
              {{ record.form.unreviewed_fail }}
            </router-link>
            <span v-else>--</span>
          </template>
        </a-table-column>
      </a-table-column>
      <a-table-column title="结论" :width="90">
        <template #cell="{ record }">
          <a-tag :color="conclusionMeta(record.conclusion).color" size="small">
            {{ conclusionMeta(record.conclusion).label }}
          </a-tag>
        </template>
      </a-table-column>
    </template>
  </a-table>
</template>

<style scoped>
.group-code {
  color: var(--color-text-3);
  font-size: 12px;
}
.api-link {
  margin-left: 8px;
  font-size: 12px;
}
.cell-link {
  color: rgb(var(--link-6));
}
.cell-link:hover {
  text-decoration: underline;
}
.cell-fail {
  color: rgb(var(--danger-6));
}
</style>
