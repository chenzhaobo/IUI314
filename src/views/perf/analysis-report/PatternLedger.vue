<template>
  <div class="page-container">
    <a-card :bordered="false">
      <!-- 搜索栏 -->
      <a-row :gutter="16" style="margin-bottom: 16px">
        <a-col :span="3">
          <a-input v-model="searchForm.keyword" placeholder="标题/编号" allow-clear @press-enter="handleSearch" />
        </a-col>
        <a-col :span="3">
          <a-select v-model="searchForm.product_line" placeholder="产品线" @change="handleProductLineFilterChange">
            <a-option v-for="o in productLineOptions" :key="o.value" :value="o.value">
              {{ o.label }}
            </a-option>
          </a-select>
        </a-col>
        <a-col :span="4">
          <!-- 客户过滤读客户×版本事实表；选项与达标率看板同一接口（customer_name） -->
          <a-select
            v-model="customer"
            placeholder="客户（可多选）"
            multiple
            :max-tag-count="2"
            allow-clear
            allow-search
            :loading="customerLoading"
            @search="searchCustomerOptions"
            @change="handleCustomerFilterChange"
          >
            <a-option v-for="o in customerSelectOptions" :key="o.code" :value="o.code">{{ o.name }}</a-option>
          </a-select>
        </a-col>
        <a-col :span="3">
          <a-select
            v-model="productVersion"
            placeholder="产品版本（可多选）"
            multiple
            :max-tag-count="2"
            allow-clear
            allow-search
            :loading="versionLoading"
            @search="searchProductVersionOptions"
            @change="handleVersionFilterChange"
          >
            <a-option v-for="o in productVersionSelectOptions" :key="o.code" :value="o.code">{{ o.name }}</a-option>
          </a-select>
        </a-col>
        <a-col :span="3">
          <a-select v-model="searchForm.version_state" placeholder="版本状态" allow-clear>
            <a-option value="observed">已观测</a-option>
            <a-option value="inherited_unverified">升级继承未验证</a-option>
            <a-option value="not_observed">足够样本未命中</a-option>
            <a-option value="resolved">已解决</a-option>
          </a-select>
        </a-col>
        <a-col :span="3">
          <!-- 项目组：生产上有 9 个取值，是真正有区分度的维度。
               原来这里是「维度类型 + 维度值」，但台账 364 条的 dimension_type
               全是 product_domain、dimension_value 全是「集团财务」——
               只有一个取值，填对返回全部、填错返回 0，等于没有筛选作用。 -->
          <a-select
            v-model="searchForm.project_group_code"
            placeholder="项目组"
            allow-clear
            allow-search
            @change="handleTopScopeFilterChange('project_group_code')"
          >
            <a-option v-for="g in groupOptions" :key="g.value" :value="g.value">
              {{ g.label }}
            </a-option>
          </a-select>
        </a-col>
        <a-col :span="3">
          <a-select
            v-model="searchForm.business_area"
            placeholder="业务领域"
            allow-clear
            allow-search
            @change="handleTopScopeFilterChange('business_area')"
          >
            <a-option v-for="a in areaOptions" :key="a" :value="a">{{ a }}</a-option>
          </a-select>
        </a-col>
        <a-col :span="3">
          <!-- 归因标签：下拉选字典值，同时允许手动输入（allow-create）。
               字典 perf_attr_tag 有 23 条且带判定说明；手动输入是为了查
               字典外的历史值（生产上有 11 条产生于标签校验上线前）。 -->
          <a-select
            v-model="searchForm.attribution_tag"
            placeholder="归因标签"
            allow-clear
            allow-search
            allow-create
          >
            <a-option v-for="t in tagOptions" :key="t.value" :value="t.value">
              {{ t.label }}
            </a-option>
          </a-select>
        </a-col>
        <a-col :span="3">
          <a-select v-model="searchForm.regression_type" placeholder="回归分类" allow-clear>
            <a-option v-for="o in regressionOptions" :key="o.value" :value="o.value">{{ o.label }}</a-option>
          </a-select>
        </a-col>
        <a-col :span="3">
          <a-select v-model="searchForm.status" placeholder="状态" allow-clear>
            <a-option value="new">待处置</a-option>
            <a-option value="issued">已提单</a-option>
            <a-option value="wont_fix">不处理</a-option>
            <a-option value="observing">观察</a-option>
            <a-option value="duplicate">重复</a-option>
          </a-select>
        </a-col>
        <a-col :span="3">
          <a-select v-model="searchForm.report_status" placeholder="报告状态" allow-clear>
            <a-option value="missing">缺报告</a-option>
            <a-option value="stale">报告待更新</a-option>
            <a-option value="current">报告当前</a-option>
            <a-option value="referenced">引用同族</a-option>
          </a-select>
        </a-col>
        <a-col :span="3">
          <!-- 二开口径与表格「二开」列、报告二开占比同一列 is_custom；
               「非二开」包含历史上未标记（NULL）的行。 -->
          <a-select v-model="searchForm.is_custom" placeholder="是否二开" allow-clear>
            <a-option value="true">二开</a-option>
            <a-option value="false">非二开</a-option>
          </a-select>
        </a-col>
        <a-col :span="3">
          <!-- 搜索区只留查询/重置：业务按钮与筛选不是一个语义，混在一行里
               按钮一多就把整排挤出画面（按钮还在，但窄窗口下点不到）。 -->
          <a-space>
            <a-button type="primary" @click="handleSearch">查询</a-button>
            <a-button @click="handleReset">重置</a-button>
          </a-space>
        </a-col>
      </a-row>

      <!--
        业务操作工具行（容器样式与 ListPage 的 .lp-toolbar 一致：flex + wrap，
        放不下时换行而不是横向溢出画面）。两个关键点：

        1. 计数与禁用看**可操作行数**，不是勾选数 —— 选中集合里混着已提单的行时，
           按钮上是它真能动的那几条（如「观察 (3)」），点下去也只提交这几条，
           其余在结果里报"跳过 N 条"。原来只看勾选数，一点就是整批被后端拒绝。
        2. 规则表在 ledgerActions.ts，与行内「更多」菜单共用同一份 —— 不再一处按
           状态 v-if、另一处完全不判断。
      -->
      <div class="ledger-toolbar">
        <a-tooltip :content="batchHint('convert')" :disabled="toolbarCount('convert') > 0">
          <span class="toolbar-btn">
            <a-button type="outline" status="success" :loading="converting" :disabled="toolbarCount('convert') === 0" @click="handleCreateIssueBatch">
              转缺陷{{ countSuffix(toolbarCount('convert')) }}
            </a-button>
          </span>
        </a-tooltip>
        <a-tooltip :content="batchHint('edit')" :disabled="toolbarCount('edit') > 0">
          <span class="toolbar-btn">
            <a-button type="outline" :disabled="toolbarCount('edit') === 0" @click="openEditAttribution">
              修改{{ countSuffix(toolbarCount('edit')) }}
            </a-button>
          </span>
        </a-tooltip>
        <!-- 二开标记是分类元数据，不受状态机限制：已提单的台账也允许纠正分类 -->
        <a-dropdown :disabled="selectedKeys.length === 0" @select="(key: any) => handleCustomMarkBatch(String(key))">
          <a-button :loading="customMarking" :disabled="selectedKeys.length === 0">
            二开标记{{ countSuffix(selectedKeys.length) }}
            <template #icon><icon-down /></template>
          </a-button>
          <template #content>
            <a-doption value="true">标记二开</a-doption>
            <a-doption value="false">取消标记</a-doption>
            <a-doption value="auto">恢复自动判定</a-doption>
          </template>
        </a-dropdown>
        <!-- 「不处理」与「废弃」分开放，措辞也刻意不同：
             不处理 = 这个问题判断不修（仍进报告与统计）；
             废弃   = 这条分析不该存在（从指纹匹配里移除）。 -->
        <a-tooltip :content="batchHint('wontFix')" :disabled="toolbarCount('wontFix') > 0">
          <span class="toolbar-btn">
            <a-button type="outline" status="warning" :loading="triaging" :disabled="toolbarCount('wontFix') === 0" @click="openTriageBatch('wont_fix')">
              不处理{{ countSuffix(toolbarCount('wontFix')) }}
            </a-button>
          </span>
        </a-tooltip>
        <a-tooltip :content="batchHint('observe')" :disabled="toolbarCount('observe') > 0">
          <span class="toolbar-btn">
            <a-button type="outline" :loading="triaging" :disabled="toolbarCount('observe') === 0" @click="handleObserveSelected">
              观察{{ countSuffix(toolbarCount('observe')) }}
            </a-button>
          </span>
        </a-tooltip>
        <!-- 撤回：把「不处理 / 观察」的判断撤掉（连处置人一起清）。
             中性样式 —— 它是撤销，不是又一次判断。 -->
        <a-tooltip :content="batchHint('restore')" :disabled="toolbarCount('restore') > 0">
          <span class="toolbar-btn">
            <a-button :loading="triaging" :disabled="toolbarCount('restore') === 0" @click="handleRestoreSelected">
              撤回待处置{{ countSuffix(toolbarCount('restore')) }}
            </a-button>
          </span>
        </a-tooltip>
        <a-tooltip :content="batchHint('discard')" :disabled="toolbarCount('discard') > 0">
          <span class="toolbar-btn">
            <a-button status="danger" :loading="discarding" :disabled="toolbarCount('discard') === 0" @click="handleDiscardSelected">
              废弃{{ countSuffix(toolbarCount('discard')) }}
            </a-button>
          </span>
        </a-tooltip>
        <a-button type="outline" :loading="supplementing" :disabled="selectedKeys.length === 0" @click="openSupplementSelected">
          补报告{{ countSuffix(selectedKeys.length) }}
        </a-button>
        <a-button :loading="supplementing" @click="openSupplementFiltered">
          按筛选补报告
        </a-button>
        <a-button status="warning" :loading="impactRecomputing" @click="handleRecomputeImpact">
          重算影响面
        </a-button>
        <a-button status="success" @click="handleExport">导出 Excel</a-button>
      </div>

      <!--
        布局行必须有**确定高度**，不能只给 min-height：
        IssueScopeTree 内部是 `flex:1; min-height:0; overflow:auto`（自己滚），
        但那要求父级高度确定 —— 只有 min-height 时父级仍是 auto，
        树会一路把页面撑长（反馈：左树太长导致出现页面滚动条）。
        高度用实测而非写死 calc(100vh - N)：写死值只要与实际顶边不符就会超出视口。
      -->
      <div ref="layoutRow" class="scope-layout" :style="{ height: layoutRowH + 'px' }">
        <aside class="scope-panel">
          <IssueScopeTree :key="scopeTreeKey" :filters="treeFilters" :initial-scope="routeScope" source="pattern" @change="handleScopeChange" />
        </aside>
        <div class="scope-content">
          <!-- 状态统计 -->
          <!--
            统计标签改用 flex 换行，不再用 a-row/a-col。

            `<a-col>` **不写 span 时默认 span=24**（占满 24 格 = 一整行），
            所以原写法每个标签独占一行 —— 状态一多整块就撑得很高
            （反馈："新发现：5 这一行……会换行，都显示到一行吧"）。
            flex + wrap 是标签这种不定宽内容的正确容器：按内容宽度排布、放不下才换行。
          -->
          <div v-if="statsData" class="stats-line">
            <a-tag v-for="(val, key) in statsData" :key="key" :color="statusColor(String(key))">
              {{ statusText(String(key)) }}: {{ val }}
            </a-tag>
          </div>

          <!-- 表格 -->
          <div ref="tableWrap" class="table-fill">
          <data-table :data="tableData" :loading="loading" :pagination="pagination" @page-change="handlePageChange"
 @page-size-change="handlePageSizeChange" row-key="id" column-resizable :scroll="{ minWidth: 2140, y: tableHeight }"
 v-model:selected-keys="selectedKeys" :row-selection="rowSelection" remote @remote-change="handleRemoteChange"
 @filter-change="onEnumFilterChange">
            <template #columns>
              <a-table-column title="编号" data-index="pattern_no" :width="100" ellipsis tooltip :filterable="filterableOf('pattern_no')" />
              <a-table-column title="标题" data-index="title" :width="250" ellipsis tooltip :filterable="filterableOf('title')" />
              <!-- 影响面放在标题后面：排期时先看它。
                   分数本身说明不了什么，所以悬停给出六项输入和它们怎么合成 ——
                   看到「78 分」没用，看到「4331 人次 / 3 个客户 / 平均 1.7 秒」才能判断。 -->
              <!-- 影响面/分析权重用共用单元格（ImpactCell / AnalysisWeightCell）：
                   问题列表也要显示同样两个分数，口径只能有一份。 -->
              <a-table-column title="影响面" :width="110" :sortable="{ sortDirections: ['descend', 'ascend'] }" data-index="impact_score" :filterable="filterableOf('impact_score')">
                <template #cell="{ record }">
                  <ImpactCell :record="record" />
                </template>
              </a-table-column>
              <!-- 分析层权重与系统层分开显示：口径不同（全量统计 vs 那轮抽样），
                   两者不一致本身是信息 —— 系统层低而这里高说明低频但高度集中。 -->
              <a-table-column title="分析权重" :width="96" data-index="analysis_weight" :sortable="{ sortDirections: ['descend', 'ascend'] }" :filterable="filterableOf('analysis_weight')">
                <template #cell="{ record }">
                  <AnalysisWeightCell :record="record" />
                </template>
              </a-table-column>
              <a-table-column title="归因标签" data-index="attribution_tag" :width="150" :filterable="filterableOf('attribution_tag')">
                <template #cell="{ record }">
                  <template v-if="record.attribution_tag">
                    <a-tag v-for="(tag, idx) in splitTag(record.attribution_tag)" :key="idx" :color="idx === 0 ? 'arcoblue' : 'cyan'" size="small" style="margin-right: 4px">{{ tag }}</a-tag>
                  </template>
                  <span v-else>--</span>
                </template>
              </a-table-column>
              <a-table-column title="回归分类" data-index="regression_type" :width="120" :filterable="enumFilterable(regressionOptions, searchForm.regression_type)">
                <template #cell="{ record }">
                  <a-tooltip v-if="record.regression_type" placement="top">
                    <template #content>
                      <div v-if="record.version_matrix?.classification?.reason">
                        分类依据：{{ record.version_matrix.classification.reason }}
                        （{{ regressionReasonText(record.version_matrix.classification.reason) }}）
                      </div>
                      <div v-else>
                        分类依据：未记录
                      </div>
                      <div v-if="record.regression_type === 'insufficient'" style="margin-top: 4px">
                        证据不足表示平台无法确定版本/客户范围，不参与版本结论；不代表报告缺失或归因失败。
                      </div>
                    </template>
                    <a-tag :color="regressionColor(record.regression_type)" size="small">{{ regressionText(record.regression_type) }}</a-tag>
                  </a-tooltip>
                  <a-tooltip v-else content="尚未完成回归分类；不代表报告缺失或归因失败">
                    <span style="color: #86909c">未分类</span>
                  </a-tooltip>
                </template>
              </a-table-column>
              <!-- 客户×版本摘要：一条台账可能跨多个客户/版本，列表只给汇总；详情展开每日事实 -->
              <a-table-column title="客户 / 版本" :width="170">
                <template #cell="{ record }">
                  <template v-if="record.scope_summary">
                    <a-tooltip>
                      <template #content>
                        <div v-for="(item, idx) in record.scope_summary.top || []" :key="idx">
                          {{ item.customer_name || '未知客户' }} / {{ item.product_version }} · {{ versionStateText(item.state) }}
                        </div>
                      </template>
                      <span>{{ record.scope_summary.customer_count }} 客户 / {{ record.scope_summary.version_count }} 版本</span>
                    </a-tooltip>
                    <a-tag v-if="record.scope_summary.inherited" color="orange" size="small" style="margin-left: 4px" title="客户升级后尚未在新版本观测到复现">
                      继承 {{ record.scope_summary.inherited }}
                    </a-tag>
                    <a-tag v-if="record.scope_summary.not_observed" color="green" size="small" style="margin-left: 4px" title="有足够成功样本且未命中，不等于人工确认已修复">
                      未命中 {{ record.scope_summary.not_observed }}
                    </a-tag>
                  </template>
                  <span v-else class="muted">--</span>
                </template>
              </a-table-column>
              <a-table-column title="维度" data-index="dimension_value" :width="150" :filterable="filterableOf('dimension_value')">
                <template #cell="{ record }">
                  <span>{{ dimensionTypeText(record.dimension_type) }} / {{ record.dimension_value }}</span>
                </template>
              </a-table-column>
              <!-- 归属三列：台账原来只有任务自身的维度（如 product_domain/集团财务），
                   那表示「由哪个任务产出」而不是「归哪个项目组」，问题因此派不出去。
                   现在按 form_id 从达标率快照反查填上。查不到显示 --，
                   空值本身是「映射数据缺这个表单」的信号，不要当成 bug。 -->
              <!-- 显示名称、编码放 tooltip：列宽有限，而名称才是人认得的 -->
              <a-table-column title="项目组" data-index="project_group_code" :width="120" :filterable="filterableOf('project_group_code')">
                <template #cell="{ record }">
                  <a-tag v-if="record.project_group_code" color="arcoblue" size="small" :title="record.project_group_code">
                    {{ record.project_group_name || record.project_group_code }}
                  </a-tag>
                  <span v-else class="muted">--</span>
                </template>
              </a-table-column>
              <a-table-column title="业务领域" data-index="business_area" :width="100" :filterable="filterableOf('business_area')">
                <template #cell="{ record }">
                  {{ record.business_area || '--' }}
                </template>
              </a-table-column>
              <a-table-column title="应用" data-index="app_number" :width="90" :filterable="filterableOf('app_number')">
                <template #cell="{ record }">
                  {{ record.app_number || '--' }}
                </template>
              </a-table-column>
              <a-table-column title="产品线" data-index="product_line" :width="80" ellipsis tooltip :filterable="enumFilterable(productLineOptions, searchForm.product_line)" />
              <a-table-column title="修改人" data-index="last_modified_by" :width="110" ellipsis tooltip :filterable="filterableOf('last_modified_by')">
                <template #cell="{ record }">
                  <a-tooltip v-if="record.last_modified_by" :content="`修改时间 ${formatTime(record.last_modified_at)}`">
                    <span>{{ record.last_modified_by }}</span>
                  </a-tooltip>
                  <span v-else style="color: var(--color-text-4)">—</span>
                </template>
              </a-table-column>
              <a-table-column title="首次出现" data-index="first_found_week" :width="100" ellipsis tooltip :filterable="filterableOf('first_found_week')" />
              <a-table-column title="最近出现" data-index="last_found_week" :width="100" ellipsis tooltip :filterable="filterableOf('last_found_week')" />
              <a-table-column title="周趋势" :width="160">
                <template #cell="{ record }">
                  <span v-if="record.weekly_stats" class="weekly-bar">
                    <span v-for="(cnt, week) in recentWeeks(record.weekly_stats)" :key="week" :title="`${week}: ${cnt}次`" class="bar-item" :style="{ height: barHeight(cnt as number) + 'px' }" />
                  </span>
                  <span v-else>--</span>
                </template>
              </a-table-column>
              <a-table-column title="状态" data-index="status" :width="90" :filterable="enumFilterable(statusFilterOptions, searchForm.status)">
                <template #cell="{ record }">
                  <a-tag :color="statusColor(record.status)">{{ statusText(record.status) }}</a-tag>
                </template>
              </a-table-column>
              <!-- 缺陷进度：台账是结论、缺陷是承诺，不合并；这里只带出关联缺陷的处理人 / 计划日期 / 逾期 -->
              <a-table-column title="报告" data-index="report_status" :width="100">
                <template #cell="{ record }">
                  <a-tag :color="reportStatusColor(record.report_status)" size="small">
                    {{ reportStatusText(record.report_status) }}
                  </a-tag>
                </template>
              </a-table-column>
              <a-table-column title="缺陷进度" :width="170">
                <template #cell="{ record }">
                  <IssueProgressCell :progress="record.issue_progress" @open="gotoIssue" />
                </template>
              </a-table-column>
              <a-table-column title="二开" data-index="is_custom" :width="96" :filterable="enumFilterable(isCustomFilterOptions, searchForm.is_custom)">
                <template #cell="{ record }">
                  <a-tag v-if="record.is_custom" color="orange" size="small">是</a-tag>
                  <span v-else class="muted">否</span>
                  <a-tooltip v-if="record.is_custom_manual != null" content="人工标记，后续自动归因不会覆盖">
                    <a-tag size="small" style="margin-left: 4px">人工</a-tag>
                  </a-tooltip>
                </template>
              </a-table-column>
              <!-- 「豁免」列去掉了：它和状态里的「不处理」是同一件事（is_exempted 由
                   处置动作维护），两列并排显示等于让人自己核对是否一致。
                   换成处置留痕 —— 这两列回答的是「这条有没有人看过、谁看的」，
                   而在此之前那个问题在界面上根本无从回答（生产 61 条全部无人处置）。 -->
              <a-table-column title="处置人" data-index="triaged_by" :width="90" :filterable="filterableOf('triaged_by')">
                <template #cell="{ record }">
                  <a-tag v-if="record.triaged_by" size="small">{{ record.triaged_by }}</a-tag>
                  <a-tooltip v-else content="还没有人对这条下过判断">
                    <span style="color: #f53f3f">待处置</span>
                  </a-tooltip>
                </template>
              </a-table-column>
              <a-table-column title="处置时间" data-index="triaged_at" :width="150" ellipsis tooltip :filterable="filterableOf('triaged_at')">
                <template #cell="{ record }">{{ record.triaged_at ? formatTime(record.triaged_at) : '--' }}</template>
              </a-table-column>
              <!-- 时间列放最后：排查「这条台账是什么时候建的、最近一次命中是什么时候」
                   靠周趋势看不出来，而回填/合并过的台账更需要看 updated_at。 -->
              <!-- 时间统一走 formatTime 转本地时区。直接绑字段会把后端的
                   UTC 字符串原样显示（差 8 小时），看起来像数据错了。 -->
              <a-table-column title="创建时间" :width="150" ellipsis tooltip data-index="created_at" :sortable="{ sortDirections: ['descend', 'ascend'] }" :filterable="filterableOf('created_at')">
                <template #cell="{ record }">{{ formatTime(record.created_at) }}</template>
              </a-table-column>
              <a-table-column title="更新时间" :width="150" ellipsis tooltip data-index="updated_at" :sortable="{ sortDirections: ['descend', 'ascend'] }" :filterable="filterableOf('updated_at')">
                <template #cell="{ record }">{{ formatTime(record.updated_at) }}</template>
              </a-table-column>
              <a-table-column title="操作" :width="150" fixed="right">
                <template #cell="{ record }">
                  <a-space>
                    <a-link @click="handleDetail(record)">详情</a-link>
                    <!--
                      动作全部收进「更多」：入口显隐由 ledgerActions.ts 的规则表决定，
                      与工具栏用同一份判断（此前内联按钮一套 v-if、工具栏另一套）。
                      已提单的行只剩「查看问题 / 下载关联文件」—— 它的生命周期
                      已经交给问题跟踪，台账侧完全只读。
                    -->
                    <a-dropdown @select="(key: any) => handleMoreAction(String(key), record)">
                      <a-link>更多<icon-down /></a-link>
                      <template #content>
                        <a-doption v-if="ledgerStateOf(record) === 'issued'" value="viewIssue">查看问题</a-doption>
                        <a-doption v-if="canLedgerAction('convert', record)" value="createIssue" :disabled="!hasDefectReport(record)">
                          <!-- 提示挂在内部 span 上：禁用的 doption 本身不派发鼠标事件 -->
                          <a-tooltip :content="createIssueTip(record)">
                            <span style="display: inline-block; width: 100%">转缺陷…</span>
                          </a-tooltip>
                        </a-doption>
                        <a-doption v-if="canLedgerAction('link', record)" value="linkIssue">关联已有问题</a-doption>
                        <!-- 人工纠正二开分类：自动判定可能误判，人工值优先于后续归因 -->
                        <a-doption v-if="!record.is_custom" value="markCustom">标记二开</a-doption>
                        <a-doption v-else value="unmarkCustom">取消二开标记</a-doption>
                        <a-doption v-if="record.is_custom_manual != null" value="autoCustom">恢复自动判定</a-doption>
                        <!-- 处置：看完之后"不修"或"再观察"要有落点，否则「没人看过」与
                             「看过并决定不处理」在数据上完全一样。 -->
                        <a-doption v-if="canLedgerAction('wontFix', record)" value="wontFix">标记不处理…</a-doption>
                        <a-doption v-if="canLedgerAction('observe', record)" value="observing">标记观察</a-doption>
                        <a-doption v-if="canLedgerAction('restore', record)" value="restore">撤回待处置</a-doption>
                        <a-doption v-if="canLedgerAction('supplement', record)" value="supplement">
                          补报告 / 追加复核报告…
                        </a-doption>
                        <a-doption value="flow">流转记录</a-doption>
                        <a-doption value="logs" :disabled="!hasBundle(record)">
                          <a-tooltip :content="bundleTip(record)">
                            <span style="display: inline-block; width: 100%">下载关联文件</span>
                          </a-tooltip>
                        </a-doption>
                          <a-doption value="reportMd" :disabled="!hasReportMd(record)">
                            <a-tooltip :content="hasReportMd(record) ? '只下载缺陷报告 md（不含原始日志）' : '该台账没有关联的缺陷报告 md'">
                              <span style="display: inline-block; width: 100%">下载报告 md</span>
                            </a-tooltip>
                          </a-doption>
                      </template>
                    </a-dropdown>
                  </a-space>
                </template>
              </a-table-column>
            </template>
            <!-- 表头自由文本/数字/日期过滤（服务端）：固定候选值的枚举列用 Arco 原生
                 filterable，其余列走这个面板。两种入口都落到同一套查询参数。 -->
            <template #filter-pattern_no>
              <ColumnFilterPanel v-model="columnFilters.pattern_no" @change="onColumnFilterChange" />
            </template>
            <template #filter-title>
              <ColumnFilterPanel v-model="columnFilters.title" @change="onColumnFilterChange" />
            </template>
            <template #filter-impact_score>
              <ColumnFilterPanel v-model="columnFilters.impact_score" @change="onColumnFilterChange" />
            </template>
            <template #filter-analysis_weight>
              <ColumnFilterPanel v-model="columnFilters.analysis_weight" @change="onColumnFilterChange" />
            </template>
            <template #filter-attribution_tag>
              <ColumnFilterPanel v-model="columnFilters.attribution_tag" @change="onColumnFilterChange" />
            </template>
            <template #filter-dimension_value>
              <ColumnFilterPanel v-model="columnFilters.dimension_value" @change="onColumnFilterChange" />
            </template>
            <template #filter-project_group_code>
              <ColumnFilterPanel v-model="columnFilters.project_group_code" @change="onColumnFilterChange" />
            </template>
            <template #filter-business_area>
              <ColumnFilterPanel v-model="columnFilters.business_area" @change="onColumnFilterChange" />
            </template>
            <template #filter-app_number>
              <ColumnFilterPanel v-model="columnFilters.app_number" @change="onColumnFilterChange" />
            </template>
            <template #filter-last_modified_by>
              <ColumnFilterPanel v-model="columnFilters.last_modified_by" @change="onColumnFilterChange" />
            </template>
            <template #filter-first_found_week>
              <ColumnFilterPanel v-model="columnFilters.first_found_week" @change="onColumnFilterChange" />
            </template>
            <template #filter-last_found_week>
              <ColumnFilterPanel v-model="columnFilters.last_found_week" @change="onColumnFilterChange" />
            </template>
            <template #filter-triaged_by>
              <ColumnFilterPanel v-model="columnFilters.triaged_by" @change="onColumnFilterChange" />
            </template>
            <template #filter-triaged_at>
              <ColumnFilterPanel v-model="columnFilters.triaged_at" @change="onColumnFilterChange" />
            </template>
            <template #filter-created_at>
              <ColumnFilterPanel v-model="columnFilters.created_at" @change="onColumnFilterChange" />
            </template>
            <template #filter-updated_at>
              <ColumnFilterPanel v-model="columnFilters.updated_at" @change="onColumnFilterChange" />
            </template>
          </data-table>
          </div>
        </div>
      </div>
    </a-card>

    <!-- 详情抽屉 -->
    <a-drawer
      v-model:visible="drawerVisible"
      :width="'82vw'"
      :title="currentRecord?.title || '问题详情'"
      :body-style="{ maxHeight: 'calc(100vh - 120px)', overflow: 'auto' }"
    >
      <a-descriptions :column="2" bordered size="small" style="margin-bottom: 16px">
        <a-descriptions-item label="编号">{{ currentRecord?.pattern_no }}</a-descriptions-item>
        <a-descriptions-item label="状态">
          <a-tag :color="statusColor(currentRecord?.status)">{{ statusText(currentRecord?.status) }}</a-tag>
        </a-descriptions-item>
        <!-- 处置留痕：把"谁在什么时候下了这个判断"和判断本身放在一起。
             原因复用 exempt_reason，不处理时必填。 -->
        <a-descriptions-item label="处置">
          <template v-if="currentRecord?.triaged_by || currentRecord?.triaged_at">
            <a-tag v-if="currentRecord?.triaged_by" size="small">{{ currentRecord.triaged_by }}</a-tag>
            <span style="color: #86909c; font-size: 12px">{{ formatTime(currentRecord?.triaged_at) }}</span>
          </template>
          <span v-else style="color: #f53f3f">还没有人对这条下过判断</span>
        </a-descriptions-item>
        <a-descriptions-item v-if="currentRecord?.exempt_reason" label="不处理原因" :span="2">
          {{ currentRecord.exempt_reason }}
        </a-descriptions-item>
        <a-descriptions-item label="归因标签" :span="2">
          <template v-if="currentRecord?.attribution_tag">
            <a-tag v-for="(tag, idx) in splitTag(currentRecord.attribution_tag)" :key="idx" :color="idx === 0 ? 'arcoblue' : 'cyan'" size="small" style="margin-right: 4px">{{ tag }}</a-tag>
          </template>
          <span v-else>--</span>
        </a-descriptions-item>
        <a-descriptions-item label="回归分类">
          <a-tag v-if="currentRecord?.regression_type" :color="regressionColor(currentRecord.regression_type)" size="small">{{ regressionText(currentRecord.regression_type) }}</a-tag>
          <span v-else>未分类</span>
          <span v-if="currentRecord?.version_matrix?.classification?.reason" style="margin-left: 8px; color: #86909c; font-size: 12px">{{ currentRecord.version_matrix.classification.reason }}</span>
        </a-descriptions-item>
        <a-descriptions-item label="影响面">
          <ImpactCell :record="currentRecord || {}" />
        </a-descriptions-item>
        <a-descriptions-item label="分析权重">
          <AnalysisWeightCell :record="currentRecord || {}" />
        </a-descriptions-item>
        <a-descriptions-item label="分析维度">{{ currentRecord?.analysis_dimension || '--' }}</a-descriptions-item>
        <!-- 构成明细按来源分段（见 ImpactBreakdown）：617ms 与 5.2s 不是一个口径的东西，
             平铺成一行行数字时会被读成互相矛盾 -->
        <a-descriptions-item label="影响面构成" :span="2">
          <ImpactBreakdown :record="currentRecord || {}" />
        </a-descriptions-item>
        <a-descriptions-item label="维度">{{ dimensionTypeText(currentRecord?.dimension_type) }} / {{ currentRecord?.dimension_value }}</a-descriptions-item>
        <a-descriptions-item label="产品线">{{ currentRecord?.product_line || '--' }}</a-descriptions-item>
        <a-descriptions-item label="报告状态">
          <a-tag :color="reportStatusColor(currentRecord?.report_status)" size="small">
            {{ reportStatusText(currentRecord?.report_status) }}
          </a-tag>
          <span v-if="currentRecord?.report_run_date" style="margin-left: 6px; color: #86909c; font-size: 12px">
            {{ currentRecord.report_run_date }}
          </span>
        </a-descriptions-item>
        <a-descriptions-item label="首次出现">{{ currentRecord?.first_found_week || '--' }}</a-descriptions-item>
        <a-descriptions-item label="最近出现">{{ currentRecord?.last_found_week || '--' }}</a-descriptions-item>
        <a-descriptions-item label="是否二开">
          {{ currentRecord?.is_custom ? '是' : '否' }}
          <span style="color: #86909c; font-size: 12px">
            {{ currentRecord?.is_custom_manual != null ? '（人工标记）' : '（自动判定）' }}
          </span>
        </a-descriptions-item>
        <a-descriptions-item label="是否豁免">{{ currentRecord?.is_exempted ? '是' : '否' }}</a-descriptions-item>
        <a-descriptions-item v-if="currentRecord?.exempt_reason" label="豁免原因" :span="2">{{ currentRecord.exempt_reason }}</a-descriptions-item>
        <a-descriptions-item v-if="currentRecord?.issue_id" label="关联问题单" :span="2">
          <a-link @click="gotoIssue(currentRecord.issue_id)">{{ currentRecord.issue_id }}</a-link>
        </a-descriptions-item>
      </a-descriptions>

      <!-- 缺陷报告直接渲染 md 原文。
           原来把 md 内容拆成十几个「框」（精确位置/复现步骤/期望实际/根因/
           修复建议/验证建议…），两个毛病：md 里的耗时分解表格与代码块渲染不出来，
           而那恰是报告最有用的部分；归因提示词一改章节，前端拆框就得跟着改。 -->
      <a-divider>缺陷报告</a-divider>
      <a-spin :loading="mdLoading" style="display: block; min-height: 60px">
        <MdPreview v-if="mdContent" :modelValue="mdContent" />
        <a-alert v-else-if="mdReason" type="info">{{ mdReason }}</a-alert>
        <a-empty v-else description="暂无缺陷报告" />
      </a-spin>
      <div v-if="mdMeta" style="margin-top: 6px; color: #86909c; font-size: 12px">
        来源：{{ mdMeta.run_date }} / {{ mdMeta.file }}（{{ Math.round((mdMeta.bytes || 0) / 1024) }} KB{{ mdMeta.truncated ? '，已截断' : '' }}）
      </div>

      <!-- 追加分析放在缺陷报告后面：质疑通常是看完报告才提的，
           放在前面等于让人先写意见再看内容。
           与问题列表详情共用同一个组件，两处行为必须一致。 -->
      <PatternReanalysis :pattern-id="currentRecord?.id" :active="drawerVisible" />
      <!-- 谱系与变更：关联台账、结论变更记录、旧版报告；台账页可人工标记重复 -->
      <PatternLineage :pattern-id="currentRecord?.id" :active="drawerVisible" editable @changed="fetchData(); flowRefresh += 1" />
      <!-- 流转记录：台账事件与关联缺陷的流转合成一条时间线（与问题列表的「流转记录」同一组件） -->
      <a-divider>流转记录</a-divider>
      <FlowTimeline :pattern-id="currentRecord?.id" :active="drawerVisible" :refresh-key="flowRefresh" />

      <a-divider>涉及对象 (involved_object)</a-divider>
      <div class="content-block">{{ currentRecord?.involved_object || '暂无' }}</div>

      <a-divider>证据 (evidence)</a-divider>
      <div v-if="currentRecord?.evidence && typeof currentRecord.evidence === 'object'" class="content-block">
        <template v-for="(val, key) in currentRecord.evidence" :key="key">
          <div style="margin-bottom: 8px">
            <strong>{{ key }}：</strong>
            <pre style="white-space: pre-wrap; margin: 4px 0">{{ typeof val === 'string' ? val : JSON.stringify(val, null, 2) }}</pre>
          </div>
        </template>
      </div>
      <div v-else class="content-block">暂无</div>

      <!-- 证据不足的台账没有自己的报告，读报告时会提示“见已查/缺失证据”。
           这两段必须显示出来，否则提示指向一个界面上不存在的字段。 -->
      <a-divider>已查证据 (checked_evidence)</a-divider>
      <div v-if="Array.isArray(currentRecord?.checked_evidence) && currentRecord.checked_evidence.length" class="content-block">
        <div v-for="(item, idx) in currentRecord.checked_evidence" :key="idx" style="margin-bottom: 6px">· {{ item }}</div>
      </div>
      <div v-else class="content-block">暂无</div>

      <a-divider>缺失证据 (missing_evidence)</a-divider>
      <div v-if="Array.isArray(currentRecord?.missing_evidence) && currentRecord.missing_evidence.length" class="content-block">
        <div v-for="(item, idx) in currentRecord.missing_evidence" :key="idx" style="margin-bottom: 6px">· {{ item }}</div>
      </div>
      <div v-else class="content-block">暂无</div>

      <a-divider>客户×版本演进（事实表）</a-divider>
      <a-spin :loading="scopeLoading" style="display: block">
        <data-table v-if="scopeVersions.length" :data="scopeVersions" size="small" :pagination="false" row-key="id" style="margin-bottom: 12px">
          <template #columns>
            <a-table-column title="客户" data-index="customer_name" :width="220" ellipsis tooltip />
            <a-table-column title="版本" data-index="product_version" :width="140" />
            <a-table-column data-index="state" title="状态" :width="130">
              <template #cell="{ record }">
                <a-tag :color="versionStateColor(record.state)" size="small">{{ versionStateText(record.state) }}</a-tag>
              </template>
            </a-table-column>
            <a-table-column title="首次出现" data-index="first_seen_date" :width="110" />
            <a-table-column title="最近观测" data-index="last_observed_run_date" :width="110" />
            <a-table-column title="最近慢请求" data-index="last_slow_count" :width="100" />
            <a-table-column title="来源" data-index="source" :width="110" />
          </template>
        </data-table>
        <div v-else class="content-block">暂无客户×版本记录；历史台账可执行一次 scope 回填。</div>
        <template v-if="scopeFacts.length">
          <div style="margin: 8px 0; color: #86909c; font-size: 12px">
            最近 90 天出现事实（{{ scopeSince }} 起，共 {{ scopeFacts.length }} 条；按日保留）
          </div>
          <data-table :data="scopeFacts.slice(0, 80)" size="mini" :pagination="false" row-key="id">
            <template #columns>
              <a-table-column title="日期" data-index="run_date" :width="100" />
              <a-table-column title="客户" data-index="customer_name" :width="180" ellipsis tooltip />
              <a-table-column title="版本" data-index="product_version" :width="130" />
              <a-table-column data-index="form_id" title="表单/按钮" :width="180" ellipsis tooltip>
                <template #cell="{ record }">{{ record.form_id }} / {{ record.control_name || '未归因操作' }}</template>
              </a-table-column>
              <a-table-column title="慢请求" data-index="slow_count" :width="80" />
              <a-table-column data-index="selected_count" title="选中/成功" :width="90">
                <template #cell="{ record }">{{ record.selected_count }} / {{ record.ok_count }}</template>
              </a-table-column>
              <a-table-column title="来源" data-index="source" :width="110" />
            </template>
          </data-table>
        </template>
      </a-spin>

      <a-divider>版本 / 客户矩阵</a-divider>
      <data-table v-if="versionMatrixRows().length" :data="versionMatrixRows()" size="small" :pagination="false" row-key="key" style="margin-bottom: 12px">
        <template #columns>
          <a-table-column title="客户" data-index="customer" :width="220" ellipsis tooltip />
          <a-table-column title="影响" data-index="affected" :width="60" />
          <a-table-column title="版本" data-index="version" :width="140" />
          <a-table-column title="超3秒" data-index="slow" :width="80" />
          <a-table-column title="总请求" data-index="total" :width="90" />
          <a-table-column title="样本" data-index="sample" :width="70" />
          <a-table-column title="成功" data-index="ok" :width="70" />
          <a-table-column title="失败/无数据" data-index="failed" :width="100" />
          <a-table-column title="来源" data-index="source" :width="130" />
        </template>
      </data-table>
      <div v-else class="content-block">暂无版本矩阵（旧台账或尚无版本证据）</div>

      <a-divider>影响客户 (customer_names)</a-divider>
      <div v-if="currentRecord?.customer_names && Array.isArray(currentRecord.customer_names)" class="content-block">
        <a-tag v-for="(name, idx) in currentRecord.customer_names" :key="idx" style="margin: 2px">{{ name }}</a-tag>
      </div>
      <div v-else class="content-block">暂无</div>

      <a-divider>影响表单 (form_keys)</a-divider>
      <div v-if="currentRecord?.form_keys && Array.isArray(currentRecord.form_keys)" class="content-block">
        <a-tag v-for="(fk, idx) in currentRecord.form_keys" :key="idx" size="small" style="margin: 2px">{{ fk }}</a-tag>
      </div>
      <div v-else class="content-block">暂无</div>

      <a-divider>样本 Trace IDs</a-divider>
      <div v-if="currentRecord?.sample_trace_ids" class="content-block">
        <div v-for="tid in traceIdList(currentRecord.sample_trace_ids)" :key="tid" style="margin-bottom: 4px">
          <a-typography-paragraph copyable style="margin: 0">{{ tid }}</a-typography-paragraph>
        </div>
      </div>
      <div v-else class="content-block">暂无</div>

      <template #footer>
        <a-space>
          <a-button @click="drawerVisible = false">关闭</a-button>
          <a-checkbox v-model="includeContrast">含同桶对照样本</a-checkbox>
          <!-- tooltip 必须包在 span 上：Arco 的 disabled 按钮不派发鼠标事件，
               直接把 a-tooltip 套在 a-button 外面时，禁用态下浮动提示不会弹 ——
               而"为什么不能点"恰恰是禁用态最需要说明的。 -->
          <a-button
            v-if="currentRecord?.regression_type === 'insufficient' || currentRecord?.version_matrix?.universe?.missing_strata?.length"
            :loading="backfillLoading"
            @click="handleBackfillSamples()"
          >补样本</a-button>
          <a-tooltip :content="bundleTip(currentRecord)">
            <span style="display: inline-block">
              <a-button
                type="primary"
                status="success"
                :loading="logsDownloading"
                :disabled="!hasBundle(currentRecord)"
                @click="handleLogsDownload()"
              >下载关联文件</a-button>
            </span>
          </a-tooltip>
          <!-- 只要报告时不必打包几十 MB 的原始日志；详情里看到的是截断版，下载拿完整原文 -->
          <a-button :loading="mdDownloading" :disabled="!mdMeta" @click="downloadCurrentMd()">
            下载报告 md
          </a-button>
        </a-space>
        <div v-if="backfillBatch" class="backfill-progress">
          <span>
            补样本 {{ backfillBatch.batch_no }}：完成 {{ backfillBatch.done }}/{{ backfillBatch.total_items }}
            <template v-if="backfillBatch.running">，执行中 {{ backfillBatch.running }}</template>
            <template v-if="backfillBatch.failed">，失败 {{ backfillBatch.failed }}</template>
            <template v-if="backfillBatch.cancelled">，已取消 {{ backfillBatch.cancelled }}</template>
            <template v-if="backfillBatch.cancel_requested && !isBackfillTerminal(backfillBatch.status)">（取消请求已提交）</template>
          </span>
          <a-button
            v-if="!backfillBatch.cancel_requested && !isBackfillTerminal(backfillBatch.status)"
            size="mini"
            :loading="backfillCancelling"
            @click="cancelBackfill"
          >取消</a-button>
        </div>
      </template>
    </a-drawer>
    <!-- 行内「更多 → 流转记录」：与详情底部同一个时间线组件，不用打开整个详情 -->
    <a-drawer v-model:visible="flowVisible" :width="560" :title="`流转记录 · ${flowRecordNo}`" :footer="false">
      <FlowTimeline :pattern-id="flowRecordId" :active="flowVisible" :refresh-key="flowRefresh" />
    </a-drawer>

    <a-modal v-model:visible="linkIssueVisible" title="关联已有问题跟踪" :width="560" @ok="handleLinkIssue">
      <!-- 原来要求手填 perf_issue.id（一串 scru128）：人记不住，只能先去问题列表
           复制 id 再回来粘贴。改成按编号/标题远程搜索后选择，id 由选项带过来。 -->
      <a-select
        v-model="linkIssueId"
        placeholder="输入问题编号或标题搜索"
        allow-search
        allow-clear
        :filter-option="false"
        :loading="linkIssueLoading"
        style="width: 100%"
        @search="onLinkIssueSearch"
        @change="onLinkIssueChange"
      >
        <a-option v-for="i in linkIssueSelectOptions" :key="i.id" :value="i.id">
          {{ issueOptionLabel(i) }}
        </a-option>
        <template #empty>
          <div style="padding: 8px; color: var(--color-text-3)">
            {{ linkIssueLoading ? '搜索中…' : '无匹配问题，换个编号或标题片段试试' }}
          </div>
        </template>
      </a-select>
      <div style="margin-top: 8px; color: var(--color-text-3); font-size: 12px">
        关联后台账状态变为「已提单」，后续进度到问题跟踪里看。
      </div>
    </a-modal>
    <a-modal v-model:visible="editVisible" title="修改归属" :width="520" @ok="handleEditSubmit">
      <a-alert type="normal" style="margin-bottom: 12px">
        本次修改 {{ toolbarCount('edit') }} 条{{ editSkipped > 0 ? `（已提单的 ${editSkipped} 条不改）` : '' }}。
        只修改归属，不改标签与分析结论 —— 标签参与指纹计算，改了会让跨天判重失效。
        <br />留空的字段保持原值；要清空某个字段请填一个空格。
      </a-alert>
      <a-form :model="editForm" layout="vertical">
        <a-form-item label="项目组">
          <a-select
            v-model="editForm.project_group_code"
            placeholder="不修改"
            allow-clear
            allow-search
            @change="onEditGroupChange"
          >
            <a-option v-for="g in groupOptions" :key="g.value" :value="g.value">{{ g.label }}</a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="应用">
          <a-select v-model="editForm.app_number" placeholder="不修改" allow-clear allow-search>
            <a-option v-for="a in appOptions" :key="a.value" :value="a.value">{{ a.label }}</a-option>
          </a-select>
        </a-form-item>
        <a-form-item label="业务领域">
          <!-- 选了项目组会自动带出，因为两者是固定关系（库里 314 个组对应 4 个领域）。
               仍可手改：历史数据里有和项目组表不一致的组合。 -->
          <a-select v-model="editForm.business_area" placeholder="选项目组后自动带出" allow-clear allow-search>
            <a-option v-for="a in areaOptions" :key="a" :value="a">{{ a }}</a-option>
          </a-select>
        </a-form-item>
        <!-- 归属决定问题分给哪个团队，改了要能追到为什么（进流转记录） -->
        <a-form-item label="修改原因" required>
          <a-input v-model="editForm.reason" placeholder="例：公共服务被归到调用方，实际归属基础平台组" allow-clear :max-length="200" />
        </a-form-item>
      </a-form>
    </a-modal>

    <!-- 标记不处理：原因必填。
         这是唯一能回答"当初为什么放过它"的东西 —— 缺了它，下一轮归因判出同一指纹时
         只能重新调研一遍，正是这套治理想省掉的成本。 -->
    <a-modal
      v-model:visible="triageVisible"
      :title="`${triageMeta.title}（${triageIds.length} 条）`"
      :width="560"
      :ok-loading="triaging"
      :ok-text="triageMeta.okText"
      @ok="submitTriageWithReason"
    >
      <a-alert type="normal" style="margin-bottom: 12px">
        {{ triageMeta.hint }}
      </a-alert>
      <a-textarea
        v-model="triageReason"
        :auto-size="{ minRows: 3, maxRows: 6 }"
        :placeholder="triageMeta.placeholder"
        :max-length="200"
        show-word-limit
      />
    </a-modal>

    <!-- 废弃 / 人工标记二开：同样要写依据（见 ReasonModal） -->
    <ReasonModal
      v-model:visible="reasonDialog.visible"
      :title="reasonDialog.title"
      :hint="reasonDialog.hint"
      :placeholder="reasonDialog.placeholder"
      :ok-text="reasonDialog.okText"
      :danger="reasonDialog.danger"
      :submit="reasonDialog.submit"
    />

    <!-- 转缺陷：必填计划完成时间（缺陷要有治理计划） -->
    <CreateIssueModal
      v-model:visible="createIssueDialog.visible"
      :title="createIssueDialog.title"
      :lines="createIssueDialog.lines"
      :ok-text="createIssueDialog.okText"
      :group-options="groupOptions"
      :default-group="createIssueDialog.defaultGroup"
      :submit="submitCreateIssue"
    />
  </div>
</template>

<script setup lang="ts">
import type { LedgerAction } from '@/views/perf/analysis-report/ledgerActions'
import { ref, reactive, computed, watch, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { Message, Modal } from '@arco-design/web-vue'
import { useDebounceFn } from '@vueuse/core'
import { ApiPerfApp, ApiPerfIssue, ApiPerfPatternLedger } from '@/api/perfApis'
import { ApiSecProjectGroup } from '@/api/sechubApis'
import ColumnFilterPanel from '@/components/common/ColumnFilterPanel.vue'
import type { ColumnFilterState } from '@/hooks'
import { emptyFilter, formatTime, isFilterActive, isRequestFailed, mergeServerFilters, toServerFilters, type RemoteTableChange, useAutoHeight, useDicts, useDownload, useGet, usePost, useTableAutoHeight } from '@/hooks'
import { batchActionHint, canLedgerAction, filterActionable, ledgerStateOf } from '@/views/perf/analysis-report/ledgerActions'
import { MdPreview } from 'md-editor-v3'
// 必须导入样式，否则 MdPreview 渲染出来没有任何格式（表格无边框、标题不分级）
import 'md-editor-v3/lib/style.css'
import type { CreateIssueChoice } from '@/views/perf/analysis-report/CreateIssueModal.vue'
import CreateIssueModal from '@/views/perf/analysis-report/CreateIssueModal.vue'
import { splitTag } from '@/views/perf/components/analysisFields'
import AnalysisWeightCell from '@/views/perf/components/AnalysisWeightCell.vue'
import FlowTimeline from '@/views/perf/components/FlowTimeline.vue'
import ReasonModal from '@/views/perf/components/ReasonModal.vue'
import ImpactBreakdown from '@/views/perf/components/ImpactBreakdown.vue'
import ImpactCell from '@/views/perf/components/ImpactCell.vue'
import IssueProgressCell from '@/views/perf/components/IssueProgressCell.vue'
import IssueScopeTree from '@/views/perf/components/IssueScopeTree.vue'
import PatternLineage from '@/views/perf/components/PatternLineage.vue'
import PatternReanalysis from '@/views/perf/components/PatternReanalysis.vue'
import { useReportMdDownload } from '@/views/perf/composables/useReportMdDownload'
import { useRouteScope } from '@/views/perf/composables/useRouteScope'
import { useCustomerVersionOptions } from '@/views/perf/composables/useCustomerVersionOptions'

defineOptions({ name: 'pattern-ledger' })

// 布局行高度实测（左树靠它才能内部滚动，见模板处说明）
const layoutRow = ref<HTMLElement>()
const { height: layoutRowH } = useAutoHeight(layoutRow)

const router = useRouter()
const pageNum = ref(1)
const pageSize = ref(20)
const scopeTreeKey = ref(0)
const searchForm = reactive({
  keyword: '',
  product_line: '星瀚',
  dimension_type: '',
  dimension_value: '',
  attribution_tag: '',
  regression_type: '',
  // 默认只看待处置：这个页面的用途是"决定这些问题要不要修"，而生产实测 61 条里
  // 60 条从来没人下过判断。默认列全部等于把待办埋在已处置的行里 ——
  // 筛选框会显示「待处置」，想看全部清掉它即可。
  status: 'new',
  report_status: '',
  project_group_code: '',
  cloud_number: '',
  business_area: '',
  product_domain: '',
  app_number: '',
  form_id: '',
  // 左树表单下的按钮层（未归因操作为哨兵 __unattributed__）
  control_name: '',
  // 客户×版本事实过滤（scope 表）；左树客户/版本节点会写入这里
  customer_key: '',
  customer_name: '',
  product_version: '',
  version_state: '',
  // 是否二开：true=二开 / false=非二开（含历史未标记的 NULL）
  is_custom: '',
  // 排序在后端做：影响面与分析权重要按**全量**排序，
  // 表格自带的 sortable 只排当页 20 条，排出的第一名不是真正的第一名。
  sort_by: '',
  sort_order: '',
})

// 客户/版本下拉与达标率看板共用同一套远程搜索与级联。
const {
  customer,
  productVersion,
  customerOptions,
  productVersionOptions,
  customerLoading,
  versionLoading,
  onCustomerFilterChange,
  onVersionFilterChange,
  searchCustomerOptions,
  searchProductVersionOptions,
  reloadOptions: reloadCustomerVersionOptions,
  reset: resetCustomerVersion,
} = useCustomerVersionOptions(computed(() => searchForm.product_line))

function splitCsv(value: string | null | undefined): string[] {
  return [...new Set(String(value || '').split(',').map(item => item.trim()).filter(Boolean))]
}

function mergeSelectedOptions(options: Array<{ code: string, name: string }>, selected: string[]): Array<{ code: string, name: string }> {
  const present = new Set(options.map(option => option.code))
  const extra = selected.filter(value => value && !present.has(value)).map(value => ({ code: value, name: value }))
  return extra.length ? [...options, ...extra] : options
}

const customerSelectOptions = computed(() => mergeSelectedOptions(customerOptions.value, customer.value))
const productVersionSelectOptions = computed(() => mergeSelectedOptions(productVersionOptions.value, productVersion.value))

// 表头列过滤：服务端分页下必须交后端，前端筛只会筛当前页（用户搜第 3 页的记录会搜不到）。
const columnFilters = reactive<Record<string, ColumnFilterState>>({
  pattern_no: emptyFilter('text'),
  title: emptyFilter('text'),
  impact_score: emptyFilter('number'),
  analysis_weight: emptyFilter('number'),
  attribution_tag: emptyFilter('text'),
  dimension_value: emptyFilter('text'),
  project_group_code: emptyFilter('text'),
  business_area: emptyFilter('text'),
  app_number: emptyFilter('text'),
  product_line: emptyFilter('text'),
  last_modified_by: emptyFilter('text'),
  first_found_week: emptyFilter('text'),
  last_found_week: emptyFilter('text'),
  triaged_by: emptyFilter('text'),
  triaged_at: emptyFilter('date'),
  created_at: emptyFilter('date'),
  updated_at: emptyFilter('date'),
})
const autoFilters = ref<string | undefined>(undefined)
const activeColumnFilters = computed(() => mergeServerFilters(toServerFilters(columnFilters), autoFilters.value))
function filterableOf(key: string) {
  return {
    slotName: `filter-${key}`,
    filteredValue: isFilterActive(columnFilters[key]) ? ['1'] : [],
    filter: () => true,
    hideButton: true,
  }
}
function enumFilterable(options: Array<{ label: string, value: string }>, value: string) {
  return {
    filters: options.map(option => ({ text: option.label, value: option.value })),
    filteredValue: value ? [value] : [],
    filter: () => true,
    multiple: false,
  }
}
function onColumnFilterChange() {
  pageNum.value = 1
  applyTreeFilters()
  fetchData()
}
function onEnumFilterChange(dataIndex: string, filteredValues: string[]) {
  const value = filteredValues?.[0] ?? ''
  if (dataIndex === 'status')
    searchForm.status = value
  else if (dataIndex === 'is_custom')
    searchForm.is_custom = value
  else if (dataIndex === 'regression_type')
    searchForm.regression_type = value
  else if (dataIndex === 'product_line')
    searchForm.product_line = value
  pageNum.value = 1
  applyTreeFilters()
  fetchData()
}
function resetColumnFilters() {
  for (const key of Object.keys(columnFilters))
    columnFilters[key] = emptyFilter(columnFilters[key].kind)
}

// 顶部查询条件与树选中范围分开：
// - treeFilters 只在「查询」/列头筛选时更新，树节点点击不会把它自己过滤塌；
// - treeScopeKeys 记录树节点写入的字段，这些字段不参与 treeFilters。
const treeScopeKeys = ref<string[]>([])
const treeFilters = ref<Record<string, unknown>>({})
const TREE_SCOPE_FIELDS = ['project_group_code', 'cloud_number', 'business_area', 'product_domain', 'app_number', 'form_id', 'control_name', 'customer_key', 'customer_name', 'product_version'] as const

function markTreeScope(scope: object) {
  const keys: string[] = []
  for (const [key, value] of Object.entries(scope)) {
    if (key !== 'product_line' && typeof value === 'string' && value.trim())
      keys.push(key)
  }
  treeScopeKeys.value = [...new Set([...treeScopeKeys.value, ...keys])]
}
function releaseTreeScope(...keys: string[]) {
  treeScopeKeys.value = treeScopeKeys.value.filter(key => !keys.includes(key))
}
function clearTreeScopeExcept(keep: string[] = []) {
  const owned = new Set(treeScopeKeys.value)
  for (const key of TREE_SCOPE_FIELDS) {
    if (keep.includes(key))
      continue
    // 只清树节点写入的字段；顶部查询条件本身要保留
    if (owned.has(key))
      (searchForm as Record<string, string>)[key] = ''
  }
  // 树选中范围的云/应用/表单/按钮无论是否带标记都清掉，避免与新条件混用
  for (const key of ['cloud_number', 'app_number', 'form_id', 'control_name']) {
    if (!keep.includes(key))
      (searchForm as Record<string, string>)[key] = ''
  }
  treeScopeKeys.value = treeScopeKeys.value.filter(key => keep.includes(key))
}
function buildTreeFilters() {
  const owned = new Set(treeScopeKeys.value)
  const ownedCustomer = owned.has('customer_key') || owned.has('customer_name')
  return {
    keyword: searchForm.keyword,
    dimension_type: searchForm.dimension_type,
    dimension_value: searchForm.dimension_value,
    attribution_tag: searchForm.attribution_tag,
    regression_type: searchForm.regression_type,
    status: searchForm.status,
    report_status: searchForm.report_status,
    is_custom: searchForm.is_custom,
    version_state: searchForm.version_state,
    customer_key: ownedCustomer ? '' : searchForm.customer_key,
    customer_name: ownedCustomer ? '' : searchForm.customer_name,
    product_version: owned.has('product_version') ? '' : searchForm.product_version,
    project_group_code: owned.has('project_group_code') ? '' : searchForm.project_group_code,
    business_area: owned.has('business_area') ? '' : searchForm.business_area,
    filters: activeColumnFilters.value,
  }
}
function applyTreeFilters() {
  treeFilters.value = buildTreeFilters()
}

// 从达标率看板「联查问题」带入的范围：右表先按它过滤，左树挂载后定位到对应节点
const clearedScope = {
  project_group_code: '', cloud_number: '', business_area: '', product_domain: '', app_number: '', form_id: '', control_name: '',
  customer_key: '', customer_name: '', product_version: '',
}
const { initialScope: routeScope } = useRouteScope('pattern-ledger', (scope) => {
  Object.assign(searchForm, clearedScope, scope)
  markTreeScope(scope)
  treeFilters.value = buildTreeFilters()
  scopeTreeKey.value += 1
})
if (routeScope.value) {
  Object.assign(searchForm, routeScope.value)
  markTreeScope(routeScope.value)
}
customer.value = splitCsv(searchForm.customer_name || searchForm.customer_key)
productVersion.value = splitCsv(searchForm.product_version)
if (routeScope.value && (customer.value.length || productVersion.value.length))
  reloadCustomerVersionOptions()
treeFilters.value = buildTreeFilters()

// 树节点写回 searchForm 时同步下拉展示；用户改下拉时先只改 refs，查询时再落 searchForm
watch(() => [searchForm.customer_key, searchForm.customer_name], () => {
  const next = splitCsv(searchForm.customer_name || searchForm.customer_key)
  if (next.join(',') !== customer.value.join(','))
    customer.value = next
})
watch(() => searchForm.product_version, (value) => {
  const next = splitCsv(value)
  if (next.join(',') !== productVersion.value.join(','))
    productVersion.value = next
})

// ── 多选与批量操作 ──────────────────────────────────────
const selectedKeys = ref<string[]>([])
const rowSelection = { type: 'checkbox' as const, showCheckedAll: true }

const drawerVisible = ref(false)
const currentRecord = ref<any>(null)
// 详情里的客户×版本事实：版本汇总是主视图，日粒度事实用于追溯
const scopePayload = ref<any>({})
const scopeRequest = useGet<any>(ApiPerfPatternLedger.scope, scopePayload, { immediate: false })
const scopeVersions = computed<any[]>(() => scopeRequest.data.value?.versions || [])
const scopeFacts = computed<any[]>(() => scopeRequest.data.value?.facts || [])
const scopeSince = computed<string>(() => scopeRequest.data.value?.since || '')
const scopeLoading = computed(() => scopeRequest.isFetching.value)
// 单独下载报告 md（完整原文，见 useReportMdDownload）
const { mdDownloading, downloadReportMd } = useReportMdDownload()
const detailExporting = ref(false)
const logsDownloading = ref(false)
interface BackfillPayload {
  pattern_id: string
  max_samples_per_stratum: number
  dry_run?: boolean
}
interface BackfillStartResult {
  batch_id: string
  batch_no: string
  total: number
  queued: number
  skipped: number
  dry_run: boolean
}
interface BackfillItemProgress {
  pattern_id: string
  pattern_no: string
  run_date?: string
  status: string
  requested: number
  downloaded: number
  error?: string
}
interface BackfillProgress {
  batch_id: string
  batch_no: string
  total_items: number
  status: string
  cancel_requested: boolean
  pending: number
  running: number
  done: number
  failed: number
  skipped: number
  cancelled: number
  items: BackfillItemProgress[]
}
const backfillLoading = ref(false)
const backfillCancelling = ref(false)
const backfillBatch = ref<BackfillProgress | null>(null)
const backfillPayload = ref<BackfillPayload>({ pattern_id: '', max_samples_per_stratum: 3 })
const { data: startRes, execute: startBackfill } = usePost<BackfillStartResult>(ApiPerfPatternLedger.backfill, backfillPayload, { immediate: false })
const progressQuery = computed(() => ({ batch_id: backfillBatch.value?.batch_id ?? '' }))
const { data: progressRes, execute: fetchBackfillProgress } = useGet<BackfillProgress>(ApiPerfPatternLedger.backfillProgress, progressQuery, { immediate: false })
const cancelPayload = ref<{ batch_id: string }>({ batch_id: '' })
const { execute: cancelBackfillRequest } = usePost<{ batch_id: string, cancel_requested: boolean }>(ApiPerfPatternLedger.backfillCancel, cancelPayload, { immediate: false })
let backfillTimer: ReturnType<typeof setInterval> | undefined

function isBackfillTerminal(status: string | undefined) {
  return status === 'success' || status === 'partial' || status === 'failed' || status === 'cancelled'
}

function stopBackfillPolling() {
  if (backfillTimer) {
    clearInterval(backfillTimer)
    backfillTimer = undefined
  }
}

async function pollBackfill() {
  if (!backfillBatch.value?.batch_id)
    return
  await fetchBackfillProgress()
  if (progressRes.value)
    backfillBatch.value = progressRes.value
  if (isBackfillTerminal(progressRes.value?.status)) {
    stopBackfillPolling()
    if (progressRes.value?.status === 'success')
      Message.success('补样本完成')
    else if (progressRes.value?.status === 'cancelled')
      Message.info('补样本已取消')
    else
      Message.warning('补样本结束，存在失败条目')
    await fetchData()
  }
}

function startBackfillPolling() {
  stopBackfillPolling()
  void pollBackfill()
  backfillTimer = setInterval(() => { void pollBackfill() }, 2000)
}
/** 下载 zip 是否带同桶对照样本：thin_log 台账默认带上，否则只有一个坏样本。 */
const includeContrast = ref(true)

// 表格高度自适应：滚动条落在表格内，表头固定。容器必须是原生 div。
const tableWrap = ref<HTMLElement>()
// fillParent：容器是定高 flex 列里的 flex:1 子项，高度已确定。
// 从视口反推会与这块空间差出一截，表格就会溢出、把整栏顶出一条外层滚动条（表现为"新发现"那行跟着滚）。
const { tableHeight } = useTableAutoHeight(tableWrap, { fillParent: true })

// ── 映射 ──────────────────────────────────────

const linkIssueVisible = ref(false)
const linkIssueId = ref('')
const linkPattern = ref<any>(null)

// ── 关联已有问题：编号/标题远程搜索 ──────────────────
//
// 这里绝不能"拉前 N 条前端过滤"：perf_issue 是几万条量级，靠后的问题永远搜不到。
// 关键字交给后端（`/perf/issue/list` 的 keyword 对 title / issue_no / form_name
// 做 contains），前端只负责展示与回填 id。
interface LinkIssueOption {
  id: string
  issue_no: string
  title: string
}

const linkIssueLoading = ref(false)
const linkIssueOptions = ref<LinkIssueOption[]>([])
// 已选项单独留存：远程搜索会整体替换 options，不留的话选中项的回显文本会变成 id
const linkIssuePicked = ref<LinkIssueOption | null>(null)

const linkIssueSelectOptions = computed<LinkIssueOption[]>(() => {
  const picked = linkIssuePicked.value
  if (picked && !linkIssueOptions.value.some(i => i.id === picked.id))
    return [picked, ...linkIssueOptions.value]
  return linkIssueOptions.value
})

/** 编号在前、标题在后：编号是点名用的，标题用来确认是不是同一个问题。 */
function issueOptionLabel(i: LinkIssueOption) {
  return i.issue_no ? `${i.issue_no} · ${i.title}` : i.title
}

async function loadLinkIssueOptions(keyword = '') {
  linkIssueLoading.value = true
  try {
    const { data, execute } = useGet<any>(
      ApiPerfIssue.options,
      { page_num: 1, page_size: 20, keyword },
      { immediate: false },
    )
    await execute()
    const list = data.value?.list ?? []
    linkIssueOptions.value = Array.isArray(list)
      ? list.map((i: any) => ({ id: String(i.id ?? ''), issue_no: i.issue_no ?? '', title: i.title ?? '' }))
      : []
  }
  finally {
    linkIssueLoading.value = false
  }
}

const onLinkIssueSearch = useDebounceFn((keyword: string) => {
  void loadLinkIssueOptions(keyword)
}, 300)

function onLinkIssueChange(value: unknown) {
  const id = value == null ? '' : String(value)
  linkIssuePicked.value = linkIssueOptions.value.find(i => i.id === id) ?? linkIssuePicked.value
  if (!id)
    linkIssuePicked.value = null
}

const getDefectReport = (record: any) => record?.evidence?.defect_report || null
// 新链路的 evidence 是 md 报告路径数组，如 ["01_task_approve__click/defect_1.md"]。
// 旧链路把整个 DefectReport 结构内联在 evidence.defect_report 里。
// 两种都算「有完整报告」—— 只认旧结构会让所有新台账的「转缺陷」都点不了，
// 而且提示「旧台账没有完整缺陷报告」正好把话说反：报告是完整的，只是格式变了。
const getReportFiles = (record: any): string[] => {
  const ev = record?.evidence
  if (!Array.isArray(ev)) return []
  return ev.filter((x: any) => typeof x === 'string' && x.endsWith('.md'))
}
const hasDefectReport = (record: any) => !!getDefectReport(record) || getReportFiles(record).length > 0
// 单独下载 md 只认落盘的报告文件（旧链路内联在 evidence 里的报告没有 md）
const hasReportMd = (record: any) => getReportFiles(record).length > 0
const defectStatusText = (status: string) => ({ complete: '完整', evidence_insufficient: '证据不足', pending_retry: '待重试' }[status] || status || '--')
// 处置状态。人工能选的只有三个（见操作列的处置项）：
//   待处置 = 系统产出的初始态，没人下过判断
//   已提单 = 走「转缺陷」建了问题单，后续看问题跟踪
//   不处理 = 看过了判断不修（必填原因）
//   观察   = 看过了，等下一轮再看
const statusMap: Record<string, string> = {
  new: '待处置',
  issued: '已提单',
  wont_fix: '不处理',
  observing: '观察',
  duplicate: '重复',
  // ── 以下为遗留取值，生产一条都没有，保留只为历史数据能正常显示 ──
  scheduled: '已排期',
  fixing: '修复中',
  fixed: '已修复',
  verified: '已验证',
  recurrent: '复发',
  closed: '已关闭',
  exempted: '已豁免',
}
const statusText = (s: string | undefined) => (s ? statusMap[s] || s : '--')
/** 表头枚举筛选的可选值（与搜索区同源；遗留状态不进筛选项） */
const statusFilterOptions = [
  { label: '待处置', value: 'new' },
  { label: '已提单', value: 'issued' },
  { label: '不处理', value: 'wont_fix' },
  { label: '观察', value: 'observing' },
  { label: '重复', value: 'duplicate' },
]
const isCustomFilterOptions = [
  { label: '二开', value: 'true' },
  { label: '非二开', value: 'false' },
]
const statusColorMap: Record<string, string> = {
  // 待处置用 orange 不是 gray：它是"欠一个判断"，不是终态
  new: 'orange',
  issued: 'blue',
  wont_fix: 'gray',
  observing: 'purple',
  duplicate: 'gray',
  scheduled: 'purple',
  fixing: 'purple',
  fixed: 'cyan',
  verified: 'green',
  recurrent: 'red',
  closed: 'gray',
  exempted: 'gray',
}
const statusColor = (s: string | undefined) => statusColorMap[s || ''] || 'gray'
const reportStatusMap: Record<string, string> = {
  missing: '缺报告',
  referenced: '引用同族',
  current: '当前',
  stale: '待更新',
  superseded: '已替代',
}
const reportStatusText = (s: string | undefined) => reportStatusMap[s || ''] || s || '--'
const reportStatusColor = (s: string | undefined) => ({ missing: 'red', stale: 'orange', referenced: 'arcoblue', current: 'green' }[s || ''] || 'gray')
function dimensionTypeText(t: string | undefined) {
  const labels: Record<string, string> = {
    product_domain: '产品领域',
    business_area: '业务领域',
    project_group: '项目组',
    application: '应用',
  }
  return labels[t || ''] || t || '--'
}

// 周趋势工具
const recentWeeks = (stats: Record<string, number>): Record<string, number> => {
  const keys = Object.keys(stats).sort()
  const recent = keys.slice(-8)
  const result: Record<string, number> = {}
  recent.forEach(k => { result[k] = stats[k] })
  return result
}
const barHeight = (cnt: number): number => Math.min(Math.max(cnt * 4, 2), 28)

// trace id 拆分
const traceIdList = (raw: string): string[] => raw.split(/[,;\s]+/).filter(Boolean)

// ── 数据请求 ──────────────────────────────────────
const queryParams = computed(() => ({
  ...searchForm,
  filters: activeColumnFilters.value,
  page_num: pageNum.value,
  page_size: pageSize.value,
}))
const { isFetching: loading, data: rawData, execute: fetchData } = useGet<any>(ApiPerfPatternLedger.list, queryParams, { immediate: true })
const tableData = computed(() => rawData.value?.list || [])

// ── 勾选行快照 ──────────────────────────────────────
//
// Arco 的 selectedKeys **跨页累积**（翻页、换筛选都不清空），而 tableData 只有当前页，
// 直接"按当前页过滤"会静默丢掉翻页前勾的行：按钮显示 3 条、实际一条都提交不了。
// 这里按 id 累积行数据，计数与提交都从它出发；fetchData 之后行数据会跟着刷新。
const selectedRowsById = ref(new Map<string, any>())
watch([selectedKeys, tableData], () => {
  const keys = new Set(selectedKeys.value.map(String))
  const next = new Map(selectedRowsById.value)
  for (const row of tableData.value as any[]) {
    if (keys.has(String(row.id)))
      next.set(String(row.id), row)
  }
  for (const id of [...next.keys()]) {
    if (!keys.has(id))
      next.delete(id)
  }
  selectedRowsById.value = next
}, { immediate: true })

/** 已勾选的行（按勾选顺序）。缓存里没有的行不参与计数与提交。 */
const selectedRows = computed<any[]>(() => selectedKeys.value.map(id => selectedRowsById.value.get(String(id))).filter(Boolean))
/** 这个动作实际能作用到的行 —— 工具栏计数与提交集合都用它，两者必须同源。 */
const actionableRows = (action: LedgerAction) => filterActionable(selectedRows.value, action)
const toolbarCount = (action: LedgerAction) => actionableRows(action).length
const batchHint = (action: LedgerAction) => batchActionHint(action, selectedRows.value)
const countSuffix = (n: number) => (n > 0 ? ` (${n})` : '')
/** 结果提示里的跳过说明：不可操作的行不是失败，但必须让用户知道它们没被动过。 */
const skippedNote = (n: number) => (n > 0 ? `，跳过 ${n} 条（已提单或状态不支持）` : '')


// 全量影响面重算是后台任务：接口只负责启动并返回尚未计算的数量。
const impactRecomputing = ref(false)
const impactRecomputePayload = ref<Record<string, never>>({})
const { data: impactRecomputeRes, execute: doRecomputeImpact } = usePost<any>(
  ApiPerfPatternLedger.recomputeImpact,
  impactRecomputePayload,
  { immediate: false },
)
let impactRefreshTimer: ReturnType<typeof setTimeout> | null = null
const stopImpactRefresh = () => {
  if (impactRefreshTimer) {
    clearTimeout(impactRefreshTimer)
    impactRefreshTimer = null
  }
}
const handleRecomputeImpact = async () => {
  impactRecomputing.value = true
  try {
    await doRecomputeImpact()
    if (isRequestFailed(impactRecomputeRes.value)) return
    const pending = Number(impactRecomputeRes.value?.pending || 0)
    Message.success(pending > 0 ? `已开始后台重算，待计算 ${pending} 条` : '没有待计算的台账，已启动全量校准')
    stopImpactRefresh()
    impactRefreshTimer = setTimeout(() => { void fetchData() }, 3000)
  } finally {
    impactRecomputing.value = false
  }
}
onUnmounted(stopImpactRefresh)
onUnmounted(stopBackfillPolling)
/** 表头点击排序 → 转成后端参数重新查询。
 *
 * 必须走后端：表格自带的 sortable 只排当前页 20 条，
 * 影响面「第一名」按那样排出来的不是全量第一名。 */
const handleRemoteChange = (change: RemoteTableChange) => {
  autoFilters.value = change.filtersJson
  if (!change.sortBy) {
    searchForm.sort_by = ''
    searchForm.sort_order = ''
  } else {
    searchForm.sort_by = change.sortBy
    searchForm.sort_order = change.sortOrder === 'asc' ? 'asc' : 'desc'
  }
  pageNum.value = 1
  fetchData()
}
const statsData = computed(() => rawData.value?.stats || null)

const { downloadWithTip } = useDownload()

// ── 筛选选项 ──────────────────────────────────────
//
// 归因标签从数据字典 perf_attr_tag 取（23 条，每条带判定说明）。
// 不用 SELECT DISTINCT：库里有 11 条产生于标签校验上线前的不规范值
// （`外部依赖-外部接口超时` 这类把一级分类拼进标签的写法），
// 放进下拉会让人以为那是正式标签。筛选框允许手动输入，要查历史值仍然查得到。
const dicts = useDicts('perf_attr_tag')
const tagOptions = computed(() => {
  const raw: unknown = dicts.value.perf_attr_tag
  if (!Array.isArray(raw)) return []
  return raw.map((d: any) => ({ value: d.value ?? d.dict_value, label: d.label ?? d.dict_label }))
})

interface DictEntry {
  value?: string
  label?: string
  dict_value?: string
  dict_label?: string
}
const regressionDict = useDicts('perf_regression_type')
const regressionOptions = computed(() => {
  const raw: unknown = regressionDict.value.perf_regression_type
  if (!Array.isArray(raw)) return []
  return raw.map((d: DictEntry) => ({ value: d.value ?? d.dict_value ?? '', label: d.label ?? d.dict_label ?? '' }))
})
function regressionText(value: string | null | undefined) {
  return regressionOptions.value.find(o => o.value === value)?.label || value || '未分类'
}
const REGRESSION_REASON_TEXT: Record<string, string> = {
  coverage_incomplete: '受影响客户成功样本不足（少于 3 条），不能证明其他版本无慢问题',
  no_affected_customer: '版本矩阵未识别出受影响客户',
  single_version_no_comparison: '只有一个受影响版本，没有可对比版本',
  version_fallback: '历史日期没有版本快照，当前版本回落不能作为证据',
}
function regressionReasonText(reason: string | null | undefined) {
  if (!reason)
    return '未记录'
  return REGRESSION_REASON_TEXT[reason] || reason
}
function regressionColor(value: string | null | undefined) {
  return ({ cross_version: 'arcoblue', new_version: 'orangered', old_version_only: 'orange', customer_specific: 'purple', customer_customized: 'magenta', insufficient: 'gray' } as Record<string, string>)[value || ''] || 'gray'
}
const versionStateMap: Record<string, { text: string, color: string }> = {
  observed: { text: '已观测', color: 'arcoblue' },
  inherited_unverified: { text: '升级继承未验证', color: 'orange' },
  not_observed: { text: '足够样本未命中', color: 'green' },
  resolved: { text: '已解决', color: 'gray' },
}
function versionStateText(value: string | null | undefined) {
  return versionStateMap[value || '']?.text || value || '--'
}
function versionStateColor(value: string | null | undefined) {
  return versionStateMap[value || '']?.color || 'gray'
}
interface MatrixVersionStat {
  slow_count?: number
  total_count?: number
  sample_count?: number
  selected_count?: number
  ok_count?: number
  failed_count?: number
  no_data_count?: number
  source?: string
}
interface MatrixCustomer {
  tenant_code?: string
  customer_name?: string
  affected?: boolean
  versions?: Record<string, MatrixVersionStat>
}
function versionMatrixRows() {
  const customers: MatrixCustomer[] | undefined = currentRecord.value?.version_matrix?.customers
  if (!Array.isArray(customers)) return []
  return customers.flatMap(customer => Object.entries(customer.versions ?? {}).map(([version, stat]) => ({
    key: `${customer.customer_name || customer.tenant_code}|${version}`,
    customer: customer.customer_name || customer.tenant_code,
    affected: customer.affected ? '是' : '否',
    version,
    slow: stat.slow_count ?? 0,
    total: stat.total_count ?? 0,
    sample: stat.sample_count ?? stat.ok_count ?? 0,
    ok: stat.ok_count ?? 0,
    failed: (stat.failed_count ?? 0) + (stat.no_data_count ?? 0),
    source: stat.source || '',
  })))
}

// 产品线也走数据字典 perf_product_line（星瀚/星空），不要写死历史值
const productLineDict = useDicts('perf_product_line')
const productLineOptions = computed(() => {
  const raw: unknown = productLineDict.value.perf_product_line
  if (!Array.isArray(raw)) return []
  return raw
    .map((d: any) => ({ value: d.value ?? d.dict_value, label: d.label ?? d.dict_label }))
    .filter((o: { value?: string, label?: string }) => Boolean(o.value && o.label))
})

// 项目组、应用、业务领域都从**基础数据表**取，不从当前列表数据归集。
//
// 原来按当前页 20 条归集，结果下拉里只有 2 个项目组 —— 库里有 314 个。
// 归集的做法对「筛选已有数据」勉强够用，对「修改归属」是错的：
// 要把问题改到一个当前页没出现过的项目组就选不到。
const { data: allGroupsRes } = useGet<any>(ApiSecProjectGroup.getAll, computed(() => ({ product_line: searchForm.product_line || undefined })), { immediate: true })
const groupOptions = computed(() => {
  const list = allGroupsRes.value
  if (!Array.isArray(list)) return []
  return list
    .filter((g: any) => g.status === '1' || g.status === 1 || g.status === undefined)
    .map((g: any) => ({ value: g.code, label: g.name ? `${g.name}（${g.code}）` : g.code, area: g.business_area, perfHandler: g.perf_default_handler || '' }))
})

// 业务领域由项目组带出，不让人单独填 ——
// 项目组与业务领域是一对多的固定关系（库里 314 个组对应 4 个领域），
// 两边分别填会出现「PM013 + 预算」这种项目组表里不存在的组合。
const areaOptions = computed(() => {
  const s = new Set<string>()
  for (const g of groupOptions.value) if (g.area) s.add(g.area)
  return [...s]
})

// 应用取自基础配置的应用表（菜单「应用管理」那张），不是台账里出现过的值
// 应用目录接口按产品线查询；页面首次刷新时范围树尚未 emit，必须显式带默认值，
// 否则请求会在 Axum Query 反序列化阶段因缺少 product_line 直接失败。
const appQuery = ref({ product_line: '星瀚' })
const { data: allAppsRes, execute: fetchApps } = useGet<any>(ApiPerfApp.options, appQuery, { immediate: true })
const appOptions = computed(() => {
  const list = allAppsRes.value?.list || allAppsRes.value || []
  if (!Array.isArray(list)) return []
  return list.map((a: any) => ({
    value: a.app_number,
    label: a.app_name ? `${a.app_number} ${a.app_name}` : a.app_number,
  }))
})

// ── 批量修改归属 ──────────────────────────────────────
const editVisible = ref(false)
const editForm = reactive({ project_group_code: '', app_number: '', business_area: '', reason: '' })
/** 本次会跳过几条（勾选集合里已提单的行）—— 提交后一并报给用户 */
const editSkipped = ref(0)

/** 选了项目组就自动带出业务领域 —— 两者是项目组表里的固定关系，
 *  分别填会造出「PM013 + 预算」这种表里不存在的组合。 */
const onEditGroupChange = (code: unknown) => {
  const g = groupOptions.value.find(x => x.value === code)
  if (g?.area) editForm.business_area = g.area
}

const openEditAttribution = () => {
  editForm.reason = ''
  const rows = actionableRows('edit')
  // 单选时用当前值预填，批量时留空（避免把不同的值统一覆盖成第一条的值）
  if (rows.length === 1) {
    editForm.project_group_code = rows[0].project_group_code || ''
    editForm.app_number = rows[0].app_number || ''
    editForm.business_area = rows[0].business_area || ''
  } else {
    editForm.project_group_code = ''
    editForm.app_number = ''
    editForm.business_area = ''
  }
  editSkipped.value = selectedRows.value.length - rows.length
  editVisible.value = true
}

const editPayload = computed(() => {
  // 只把填了的字段发出去：后端按 null=不动 / 空串=清空 区分，
  // 批量改项目组时不该把应用和业务领域一起清掉。
  // ids 只取可操作的行：已提单的不在台账侧改归属（规则表见 ledgerActions.ts）。
  const body: Record<string, unknown> = { ids: actionableRows('edit').map((r: any) => r.id) }
  if (editForm.project_group_code.trim()) body.project_group_code = editForm.project_group_code.trim()
  if (editForm.app_number.trim()) body.app_number = editForm.app_number.trim()
  if (editForm.business_area.trim()) body.business_area = editForm.business_area.trim()
  body.reason = editForm.reason.trim()
  return body
})
const { data: editRes, execute: doEdit } = usePost<any>(
  ApiPerfPatternLedger.editAttribution,
  editPayload,
  { immediate: false },
)

const handleEditSubmit = async () => {
  if (!editForm.project_group_code.trim() && !editForm.app_number.trim() && !editForm.business_area.trim()) {
    Message.warning('请至少填写一个要修改的字段')
    return
  }
  if (!editForm.reason.trim()) {
    Message.warning('请写明修改原因 —— 归属决定问题分给哪个团队，改了要能追到为什么')
    return
  }
  await doEdit()
  // usePost 不支持 onSuccess（只有 useGet 经 withOnSuccess 包过），
  // 所以在这里手动判结果 —— 写在 onSuccess 上会静默失效。
  if (isRequestFailed(editRes.value)) return
  Message.success(`${editRes.value?.message || '修改成功'}${skippedNote(editSkipped.value)}`)
  editVisible.value = false
  selectedKeys.value = []
  await fetchData()
}

// ── 人工处置 ──────────────────────────────────────
//
// 为什么必须有这个动作：台账页原来对人只开放「生成问题」一个出口，看完之后判断
// "不该提单"或"再观察一轮"都没有落点。生产实测 61 条台账里 60 条停在待处置，
// 而 last_modified_by 全为空 —— "没人看过"和"看过并决定不处理"在数据上完全一样，
// 影响面早就排出 19 个 P0，其中 18 个未提单，却无从判断是哪一种。
//
// 与「废弃」的边界：废弃说的是「这条分析不该存在」（不再参与指纹匹配），
// 处置说的是「这个问题不修」（仍进报告与统计）。混用会让下一轮把它当新问题重做。
const triaging = ref(false)
const triagePayload = ref<{ ids: string[], status: string, reason?: string }>({ ids: [], status: 'new' })
const { data: triageRes, execute: doTriage } = usePost<any>(
  ApiPerfPatternLedger.triage,
  triagePayload,
  { immediate: false },
)

const triageVisible = ref(false)
const triageReason = ref('')
const triageIds = ref<string[]>([])
/** 本次会跳过几条（勾选集合里不可操作的行）—— 提交后一并报给用户 */
const triageSkipped = ref(0)

/** 三种处置都要写原因：不处理写为什么不修，观察写观察什么，撤回写为什么推翻原判断。 */
type TriageTarget = 'wont_fix' | 'observing' | 'new'
const triageStatus = ref<TriageTarget>('wont_fix')
const TRIAGE_META: Record<TriageTarget, { title: string, okText: string, hint: string, placeholder: string, action: LedgerAction }> = {
  wont_fix: {
    title: '标记不处理',
    okText: '确认不处理',
    hint: '「不处理」表示这条分析是对的，但这个问题判断不修；台账仍进报告与统计。如果是分析本身质量差（结论错、证据不成立），请用「废弃」—— 那会把它从后续指纹匹配里移除。',
    placeholder: '例：已确认耗时来自客户单据量（单次 12 万成员），当前版本无优化空间，已与业务确认可接受。',
    action: 'wontFix',
  },
  observing: {
    title: '标记观察',
    okText: '确认观察',
    hint: '「观察」表示看过了、等下一轮数据再决定。写清楚观察什么、看到什么结果再转缺陷或不处理 —— 否则下一轮没人知道该看什么。',
    placeholder: '例：客户本周有月结批量，下周一看月结后是否仍超 3 秒，仍超则转缺陷。',
    action: 'observe',
  },
  new: {
    title: '撤回待处置',
    okText: '确认撤回',
    hint: '撤回会清掉原处置人与处置结论，台账回到待处置队列。推翻别人的判断要留下依据。',
    placeholder: '例：原判「客户数据量」不成立，同表单其他客户也慢，需要重新评估。',
    action: 'restore',
  },
}
const triageMeta = computed(() => TRIAGE_META[triageStatus.value])

function openTriage(record: any, status: TriageTarget = 'wont_fix') {
  triageStatus.value = status
  triageIds.value = [record.id]
  triageSkipped.value = 0
  triageReason.value = ''
  triageVisible.value = true
}

/** 批量处置：只把**可操作的行**带进弹窗，其余在提交结果里报跳过。 */
function openTriageBatch(status: TriageTarget = 'wont_fix') {
  const action = TRIAGE_META[status].action
  const rows = actionableRows(action)
  if (!rows.length) {
    Message.warning(batchHint(action))
    return
  }
  triageStatus.value = status
  triageIds.value = rows.map((r: any) => r.id)
  triageSkipped.value = selectedRows.value.length - rows.length
  triageReason.value = ''
  triageVisible.value = true
}

async function submitTriage(ids: string[], status: string, reason?: string, skipped = 0) {
  if (!ids.length)
    return
  triagePayload.value = { ids, status, reason }
  triaging.value = true
  try {
    await doTriage()
    // usePost 不支持 onSuccess，必须在这里判结果
    if (isRequestFailed(triageRes.value))
      return
    Message.success(`${triageRes.value?.message || '处置已记录'}${skippedNote(skipped)}`)
    triageVisible.value = false
    selectedKeys.value = []
    await fetchData()
  }
  finally {
    triaging.value = false
  }
}

async function submitTriageWithReason() {
  const reason = triageReason.value.trim()
  if (!reason) {
    Message.warning(`请写明${triageMeta.value.title}的原因`)
    return
  }
  await submitTriage(triageIds.value, triageStatus.value, reason, triageSkipped.value)
}

/** 批量观察：同样要写观察什么（与行内「标记观察」同一个弹窗）。 */
function handleObserveSelected() {
  openTriageBatch('observing')
}

// ── 补报告：只走手动入口，不做定时任务 ──────────────────────────────
const supplementing = ref(false)
const supplementPayload = ref<any>({})
const { data: supplementRes, execute: doSupplement } = usePost<any>(
  ApiPerfPatternLedger.supplement,
  supplementPayload,
  { immediate: false },
)

function openSupplementSelected() {
  const rows = actionableRows('supplement')
  if (!rows.length) {
    Message.warning(batchHint('supplement'))
    return
  }
  openSupplement(rows.map((r: any) => r.id), `为选中的 ${rows.length} 条台账补报告？`)
}

function openSupplementFiltered() {
  openSupplement([], '按当前「待补报告」范围创建补报告批次？A/B 类会自动重绑/引用，C/D 类进入 AI 队列。')
}

function openSupplement(ids: string[], content: string) {
  Modal.confirm({
    title: '补报告',
    content,
    okText: '开始',
    cancelText: '取消',
    onOk: () => submitSupplement(ids),
  })
}

async function submitSupplement(ids: string[]) {
  supplementPayload.value = { pattern_ids: ids, missing_only: true, limit: 5000 }
  supplementing.value = true
  try {
    await doSupplement()
    if (isRequestFailed(supplementRes.value))
      return
    const d = supplementRes.value?.data || supplementRes.value || {}
    Message.success(`批次 ${d.batch_no || ''} 已创建：入队 ${d.queued ?? 0}，重绑 ${d.rebound ?? 0}，引用 ${d.referenced ?? 0}，失败 ${d.failed ?? 0}`)
    selectedKeys.value = []
    await fetchData()
  }
  finally {
    supplementing.value = false
  }
}

/** 批量撤回待处置：回到待处置队列，处置人一并清掉；撤回原因进流转记录。 */
function handleRestoreSelected() {
  openTriageBatch('new')
}

// ── 需要写依据的其它动作（废弃 / 人工标记二开）共用一个原因弹窗 ──
const reasonDialog = reactive({
  visible: false,
  title: '',
  hint: '',
  placeholder: '',
  okText: '确认',
  danger: false,
  submit: async (_reason: string): Promise<boolean> => false,
})
function openReasonDialog(opts: { title: string, hint: string, placeholder: string, okText: string, danger?: boolean, submit: (reason: string) => Promise<boolean> }) {
  Object.assign(reasonDialog, { danger: false, ...opts, visible: true })
}

// ── 批量废弃 ──────────────────────────────────────
const discarding = ref(false)
const discardPayload = ref<{ ids: string[], reason?: string }>({ ids: [] })
const { data: discardRes, execute: doDiscard } = usePost<any>(
  ApiPerfPatternLedger.discard,
  discardPayload,
  { immediate: false },
)

const handleDiscardSelected = () => {
  const rows = actionableRows('discard')
  if (!rows.length) {
    Message.warning(batchHint('discard'))
    return
  }
  const ids = rows.map((r: any) => r.id)
  const skipped = selectedRows.value.length - rows.length
  openReasonDialog({
    title: `废弃 ${ids.length} 条问题台账`,
    hint: [
      '废弃 = 这条分析结论不该存在（结论错、证据不成立）。废弃后将从列表、统计、报告和影响面计算中排除，后续归因也不会再匹配；同一根因再次出现时会重新创建台账。',
      '已生成的问题单不会随台账删除；页面不提供恢复入口。',
      '如果分析是对的、只是不修，请用「标记不处理」。',
      skippedNote(skipped).replace('，', ''),
    ].filter(Boolean).join('\n'),
    placeholder: '例：归因把框架通用方法当成根因，实际慢点在客户插件，结论不成立。',
    okText: '确认废弃',
    danger: true,
    submit: async (reason: string) => {
      discarding.value = true
      try {
        discardPayload.value = { ids, reason }
        await doDiscard()
        if (isRequestFailed(discardRes.value))
          return false
        Message.success(`${discardRes.value?.message || `已废弃 ${discardRes.value?.discarded ?? ids.length} 条台账`}${skippedNote(skipped)}`)
        selectedKeys.value = []
        await fetchData()
        return true
      }
      finally {
        discarding.value = false
      }
    },
  })
}

// ── 人工二开标记 ──────────────────────────────────
// 人工值写在 is_custom_manual，归因合并优先采用；「恢复自动判定」传 null。
const customMarking = ref(false)
const customMarkPayload = ref<{ ids: string[], is_custom: boolean | null, reason?: string }>({ ids: [], is_custom: null })
const { data: customMarkRes, execute: doCustomMark } = usePost<any>(
  ApiPerfPatternLedger.setCustom,
  customMarkPayload,
  { immediate: false },
)

async function submitCustomMark(ids: string[], isCustom: boolean | null, doneText: string, clearSelection: boolean, reason?: string): Promise<boolean> {
  customMarkPayload.value = { ids, is_custom: isCustom, reason }
  customMarking.value = true
  try {
    await doCustomMark()
    if (isRequestFailed(customMarkRes.value))
      return false
    Message.success(`${doneText} ${customMarkRes.value?.updated ?? ids.length} 条`)
    if (clearSelection)
      selectedKeys.value = []
    await fetchData()
    return true
  }
  finally {
    customMarking.value = false
  }
}

/** 人工标记 / 取消二开是推翻自动判定，要写依据；恢复自动判定直接提交。 */
function applyCustomMark(ids: string[], isCustom: boolean | null, doneText: string, clearSelection = true) {
  if (!ids.length)
    return
  if (isCustom === null) {
    void submitCustomMark(ids, null, doneText, clearSelection)
    return
  }
  openReasonDialog({
    title: `${isCustom ? '标记二开' : '取消二开标记'}（${ids.length} 条）`,
    hint: '人工标记会覆盖自动判定（标准表单目录 + AI 判断），之后的归因也以人工值为准。写清依据，方便别人复核。',
    placeholder: isCustom ? '例：慢点在客户插件 kd.cus.xxx.ExportPlugin，标品代码不慢。' : '例：慢点在标品 kd.bos.xxx，客户插件只是调用方。',
    okText: '确认',
    submit: (reason: string) => submitCustomMark(ids, isCustom, doneText, clearSelection, reason),
  })
}

function handleCustomMarkBatch(key: string) {
  const ids = selectedKeys.value.map(String)
  if (!ids.length) {
    Message.warning('请先勾选台账')
    return
  }
  if (key === 'auto')
    void applyCustomMark(ids, null, '已恢复自动判定')
  else if (key === 'true')
    void applyCustomMark(ids, true, '已标记二开')
  else
    void applyCustomMark(ids, false, '已取消二开标记')
}

const handleExport = async () => {
  syncCustomerVersionToSearchForm()
  const params = new URLSearchParams()
  Object.entries(searchForm).forEach(([key, value]) => { if (value) params.set(key, String(value)) })
  if (activeColumnFilters.value)
    params.set('filters', activeColumnFilters.value)
  await downloadWithTip(`${ApiPerfPatternLedger.export}?${params.toString()}`, '问题台账.xlsx', '问题台账导出失败')
}


/**
 * 该台账是否有可打包的内容。
 *
 * zip 里同时装原始日志与缺陷报告 md，**两者都没有**才算无内容。
 * 判据用台账自带字段，不额外发请求：有样本 trace 说明能定位日志；
 * 有 md（详情已拉到）说明至少能给报告。
 */
const hasBundle = (record: any): boolean => {
  if (!record?.id) return false
  const traces = record.sample_trace_ids
  const hasTrace = Array.isArray(traces) ? traces.length > 0 : !!traces
  const isCurrent = record.id === currentRecord.value?.id
  return hasTrace || (isCurrent && !!mdContent.value)
}

const bundleTip = (record: any): string =>
  hasBundle(record)
    ? '打包该问题的原始天梯日志与缺陷报告 md'
    : '该台账没有可打包的日志与缺陷报告（无样本 trace，也没有报告文件）'

// 下载该问题命中的原始天梯日志与缺陷报告 md（同一个 zip）。
function handleBackfillSamples() {
  const record = currentRecord.value
  if (!record)
    return
  Modal.confirm({
    title: '补样本',
    content: '按版本矩阵缺失的客户/版本层创建补样本批次，由队列串行下载少量 trace。补样本不等于重新分析，缺版本结论仍可能保持“证据不足”。',
    okText: '开始',
    cancelText: '取消',
    onOk: () => submitBackfill(record.id),
  })
}
async function submitBackfill(patternId: string) {
  backfillLoading.value = true
  try {
    backfillPayload.value = { pattern_id: patternId, max_samples_per_stratum: 3 }
    await startBackfill()
    if (isRequestFailed(startRes) || !startRes.value)
      return
    const started = startRes.value
    if (started.queued === 0) {
      Message.info(started.skipped ? '没有可补的缺失客户/版本层' : '没有可执行的补样本条目')
      return
    }
    backfillBatch.value = {
      batch_id: started.batch_id,
      batch_no: started.batch_no,
      total_items: started.total,
      status: 'pending',
      cancel_requested: false,
      pending: started.queued,
      running: 0,
      done: 0,
      failed: 0,
      skipped: started.skipped,
      cancelled: 0,
      items: [],
    }
    Message.success(`补样本批次 ${started.batch_no} 已入队`)
    startBackfillPolling()
  }
  finally {
    backfillLoading.value = false
  }
}
async function cancelBackfill() {
  const batch = backfillBatch.value
  if (!batch)
    return
  backfillCancelling.value = true
  try {
    cancelPayload.value = { batch_id: batch.batch_id }
    await cancelBackfillRequest()
    Message.info('已请求取消，当前正在下载的条目完成后停止')
    startBackfillPolling()
  }
  finally {
    backfillCancelling.value = false
  }
}

const handleLogsDownload = async (target?: any) => {
  // **必须挡掉 MouseEvent**：模板里写 `@click="handleLogsDownload"`（不带括号）时
  // Vue 会把事件对象当第一个参数传进来，于是 target 是 MouseEvent、
  // record.id 为 undefined，函数静默 return —— 表现就是「点了没反应、没有请求」。
  const fromEvent = target && typeof target === 'object' && 'preventDefault' in target
  const record = (fromEvent ? null : target) || currentRecord.value
  if (!record?.id) return
  logsDownloading.value = true
  try {
    await downloadWithTip(
      `${ApiPerfPatternLedger.logs}?id=${encodeURIComponent(record.id)}&include_contrast=${includeContrast.value ? 'true' : 'false'}`,
      `${record.pattern_no || '问题台账'}-关联文件.zip`,
      '打包失败：日志可能已过留存期被清理，或任务工作目录已变更',
    )
  } finally {
    logsDownloading.value = false
  }
}

// 「转缺陷」菜单项的禁用原因，直接写在 tooltip 里避免用户猜。
const createIssueTip = (record: any): string => {
  if (ledgerStateOf(record) === 'issued')
    return '已转缺陷，可从「更多 → 查看问题」跟进'
  if (isReportPendingRetry(record))
    return '缺陷报告仍待重试，暂不能转缺陷'
  if (!hasDefectReport(record))
    return '该台账没有关联缺陷报告，不能转缺陷'
  return '从完整缺陷报告创建真实问题跟踪'
}

// 流转记录的刷新键：同一条台账反复打开、或在详情里标记重复后都要重新拉
const flowRefresh = ref(0)
// 行内「更多 → 流转记录」抽屉
const flowVisible = ref(false)
const flowRecordId = ref('')
const flowRecordNo = ref('')
function openFlow(record: { id: string, pattern_no?: string }) {
  flowRecordId.value = record.id
  flowRecordNo.value = record.pattern_no || ''
  flowRefresh.value += 1
  flowVisible.value = true
}

// 操作列只保留 详情/更多，动作全部收进下拉。
const handleMoreAction = (key: string, record: any) => {
  switch (key) {
    case 'viewIssue':
      if (record.issue_id) gotoIssue(record.issue_id)
      break
    case 'createIssue':
      handleCreateIssue(record)
      break
    case 'linkIssue':
      openLinkIssue(record)
      break
    case 'markCustom':
      void applyCustomMark([record.id], true, '已标记二开', false)
      break
    case 'unmarkCustom':
      void applyCustomMark([record.id], false, '已取消二开标记', false)
      break
    case 'autoCustom':
      void applyCustomMark([record.id], null, '已恢复自动判定', false)
      break
    case 'flow':
      openFlow(record)
      break
    case 'logs':
      void handleLogsDownload(record)
      break
    case 'reportMd':
      void downloadReportMd({ pattern: record.id }, record.pattern_no)
      break
    case 'supplement':
      openSupplement([record.id], `为 ${record.pattern_no || '该台账'} 补报告？`)
      break
    case 'wontFix':
      openTriage(record)
      break
    case 'observing':
      openTriage(record, 'observing')
      break
    case 'restore':
      openTriage(record, 'new')
      break
    default:
      break
  }
}
const pagination = computed(() => ({ current: pageNum.value, pageSize: pageSize.value, total: rawData.value?.total || 0, showTotal: true, showPageSize: true }))

// ── 操作 ──────────────────────────────────────
const handleScopeChange = (scope: {
  product_line: string
  project_group_code?: string
  cloud_number?: string
  business_area?: string
  product_domain?: string
  app_number?: string
  form_id?: string
  control_name?: string
  customer_key?: string
  customer_name?: string
  product_version?: string
}) => {
  // 左侧范围树可切换星瀚/星空；应用下拉必须跟着产品线重取，不能一直显示首次加载的数据。
  if (scope.product_line && appQuery.value.product_line !== scope.product_line) {
    appQuery.value = { product_line: scope.product_line }
    void fetchApps()
  }
  // 只清树拥有的范围字段，保留顶部查询条件（关键词/状态/客户筛选等）；
  // 否则筛选后树回退「全部」会把刚设的查询条件一起清掉。
  clearTreeScopeExcept([])
  Object.assign(searchForm, scope)
  markTreeScope(scope)
  pageNum.value = 1
  fetchData()
}
function syncCustomerVersionToSearchForm() {
  const owned = new Set(treeScopeKeys.value)
  const ownedCustomer = owned.has('customer_key') || owned.has('customer_name')
  if (!ownedCustomer) {
    searchForm.customer_key = ''
    searchForm.customer_name = customer.value.join(',')
  }
  if (!owned.has('product_version'))
    searchForm.product_version = productVersion.value.join(',')
}
const handleSearch = () => {
  syncCustomerVersionToSearchForm()
  pageNum.value = 1
  // 刷新查询条件后，旧勾选可能已不在结果集里，直接清空 ——
  // 否则批量操作会把看不见的旧行也带上（工具栏计数与实际提交集合同源）。
  selectedKeys.value = []
  selectedRowsById.value = new Map()
  applyTreeFilters()
  fetchData()
}
const handleTopScopeFilterChange = (key: 'project_group_code' | 'business_area') => {
  clearTreeScopeExcept([key])
  releaseTreeScope(key)
}
const handleCustomerFilterChange = () => {
  onCustomerFilterChange()
  clearTreeScopeExcept([])
  releaseTreeScope('customer_key', 'customer_name', 'product_version')
}
const handleVersionFilterChange = () => {
  onVersionFilterChange()
  clearTreeScopeExcept(['product_version'])
  releaseTreeScope('product_version')
}
// 顶部产品线切换：右表、应用下拉、左树必须同一条线
const handleProductLineFilterChange = () => {
  const line = searchForm.product_line || '星瀚'
  searchForm.product_line = line
  appQuery.value = { product_line: line }
  void fetchApps()
  resetCustomerVersion()
  reloadCustomerVersionOptions()
  treeScopeKeys.value = []
  // 左树的 initialScope 只在挂载时读取一次，换产品线必须重挂
  routeScope.value = { product_line: line }
  scopeTreeKey.value += 1
  handleSearch()
}
const handleReset = () => {
  Object.assign(searchForm, {
    // status 回到 'new' 而不是空：与初始状态一致，否则"重置"会变成"看全部"
    keyword: '', product_line: '星瀚', dimension_type: '', dimension_value: '', attribution_tag: '', regression_type: '', status: 'new',
    report_status: '',
    project_group_code: '',
    cloud_number: '',
    business_area: '',
    product_domain: '',
    app_number: '',
    form_id: '',
    control_name: '',
    customer_key: '',
    customer_name: '',
    product_version: '',
    version_state: '',
    is_custom: '',
  })
  resetColumnFilters()
  resetCustomerVersion()
  reloadCustomerVersionOptions()
  treeScopeKeys.value = []
  // 重置后左树回到「全部」，不再定位到看板带入的范围
  routeScope.value = null
  scopeTreeKey.value += 1
  handleSearch()
}
const handlePageChange = (page: number) => { pageNum.value = page; fetchData() }
// 改每页条数必须同时回到第 1 页：原本停在第 5 页、条数改大后该页往往已超出总页数，
// 后端返回空列表，看起来像"数据没了"。
const handlePageSizeChange = (size: number) => { pageSize.value = size; pageNum.value = 1; fetchData() }
// ── 缺陷报告 md 原文 ──────────────────────────────────
// 直接渲染 md 而不是把内容拆成十几个框：md 里的耗时分解表格与代码块是报告
// 最有用的部分，拆框会丢掉；而且归因提示词一改章节，拆框逻辑就得跟着改。
const mdContent = ref('')
const mdReason = ref('')
const mdMeta = ref<any>(null)
const mdLoading = ref(false)
const mdPayload = ref<any>({})
const { execute: fetchPatternMd } = useGet<any>(ApiPerfPatternLedger.reportMd, mdPayload, {
  immediate: false,
  onSuccess(data: any) {
    const d = data || {}
    mdContent.value = d.markdown || ''
    mdReason.value = d.found ? '' : (d.reason || '')
    mdMeta.value = d.found ? d : null
  },
})

// 详情抽屉「下载报告 md」：带上已知的报告路径，文件名更准确
function downloadCurrentMd() {
  const record = currentRecord.value
  if (record)
    void downloadReportMd({ pattern: record.id }, record.pattern_no, mdMeta.value?.file)
}

const handleDetail = (record: any) => {
  currentRecord.value = record
  flowRefresh.value += 1
  drawerVisible.value = true
  // 每次打开先清空，避免看到上一条台账的报告
  mdContent.value = ''
  mdReason.value = ''
  mdMeta.value = null
  const key = record?.pattern_no || record?.id
  if (!key) return
  mdPayload.value = { pattern: key }
  mdLoading.value = true
  fetchPatternMd().finally(() => { mdLoading.value = false })
  // 客户×版本事实按台账 id 单独拉；列表只带摘要，详情要看每日证据
  if (record?.id) {
    scopePayload.value = { pattern_id: record.id, days: 90 }
    void scopeRequest.execute()
  }
  // 追加分析由 PatternReanalysis 组件按 pattern-id / active 自己加载，这里不再触发
}

// 追加分析（再次分析）的状态与请求都在 PatternReanalysis 组件里，
// 见 views/perf/composables/usePatternReanalysis.ts —— 问题列表详情共用同一份逻辑。

const gotoIssue = (issueId: string) => {
  // '/perf/issue' 在生产菜单里不存在（问题追踪目录是 /cloud-perf/issue，且它是
  // 目录节点不能直接访问），真正的页面是 issue-list。按路由名跳转，不受菜单层级变动影响。
  router.push({ name: 'issue-list', query: { keyword: issueId } })
}

const createIssuePayload = ref<any>({})
const { data: createIssueResult, execute: doCreateIssue } = usePost<any>(ApiPerfPatternLedger.createIssue, createIssuePayload, { immediate: false })
const savePatternPayload = ref<any>({})
const { data: saveRes, execute: doSavePattern } = usePost<any>(ApiPerfPatternLedger.save, savePatternPayload, { immediate: false })

/** 单次批量上限，与后端 MAX_BATCH 对齐（后端会拒，前端先把话说在前面） */
const CREATE_ISSUE_BATCH_MAX = 50
const converting = ref(false)

/** 报告"待重试"后端必拒 —— 前端也按不可转算，否则确认框里的条数是假的。 */
function isReportPendingRetry(record: any): boolean {
  return getDefectReport(record)?.report_status === 'pending_retry'
}

/** 旧链路（内联 DefectReport）里 evidence_sufficient=false 的报告提单要用户二次确认。 */
function isEvidenceInsufficient(record: any): boolean {
  const report = getDefectReport(record)
  return !!report && report.issue_ready === false
}

/** 把可转缺陷的行按"能转 / 无报告 / 待重试"分开 —— 确认框与提交集合共用这一份。 */
function splitConvertible(rows: any[]) {
  const convertible: any[] = []
  const noReport: any[] = []
  const pendingRetry: any[] = []
  for (const row of rows) {
    if (isReportPendingRetry(row))
      pendingRetry.push(row)
    else if (hasDefectReport(row))
      convertible.push(row)
    else
      noReport.push(row)
  }
  return { convertible, noReport, pendingRetry }
}

/** 批量结果提示：成功的报条数，失败的指名道姓（后端逐行返回，别把它压成一个数字）。 */
function reportCreateIssueResult(data: any) {
  const results: any[] = Array.isArray(data?.results) ? data.results : []
  const failed = results.filter(r => !r.ok)
  const created = Number(data?.created || 0)
  const linked = Number(data?.linked || 0)
  const okParts = [
    created > 0 ? `已转缺陷 ${created} 条` : '',
    linked > 0 ? `${linked} 条已有关联问题` : '',
  ].filter(Boolean)
  const okText = okParts.join('，')
  if (failed.length) {
    const detail = failed.map(r => `${r.pattern_no || r.id}（${r.error || '失败'}）`).join('；')
    Message.warning(`${okText ? `${okText}；` : ''}${failed.length} 条失败：${detail}`)
    return
  }
  Message.success(okText || '转缺陷完成')
}

async function performCreateIssue(ids: string[], confirmEvidenceInsufficient: boolean, choice: CreateIssueChoice) {
  converting.value = true
  try {
    createIssuePayload.value = {
      ids,
      confirm_evidence_insufficient: confirmEvidenceInsufficient,
      plan_date: choice.planDate,
      project_group_code: choice.projectGroupCode || undefined,
      process_owner: choice.processOwner || undefined,
    }
    await doCreateIssue()
    // usePost 不支持 onSuccess，必须在这里判结果
    if (isRequestFailed(createIssueResult.value))
      return false
    reportCreateIssueResult(createIssueResult.value)
    selectedKeys.value = []
    await fetchData()
    return true
  }
  finally {
    converting.value = false
  }
}

// 转缺陷确认框（含必填的计划完成时间，见 CreateIssueModal）
const createIssueDialog = reactive({ visible: false, title: '', lines: [] as string[], okText: '', ids: [] as string[], insufficient: false, defaultGroup: '' })
/** 默认项目组：所选台账都属同一个项目组就带出它，各不相同则留空（各自沿用）。 */
function commonGroup(rows: any[]): string {
  const groups = new Set(rows.map((r: any) => String(r.project_group_code || '')))
  return groups.size === 1 ? [...groups][0] : ''
}
function openCreateIssueDialog(opts: { title: string, lines: string[], okText: string, ids: string[], insufficient: boolean, rows: any[] }) {
  const { rows, ...rest } = opts
  Object.assign(createIssueDialog, rest, { defaultGroup: commonGroup(rows), visible: true })
}
const submitCreateIssue = (choice: CreateIssueChoice) => performCreateIssue(createIssueDialog.ids, createIssueDialog.insufficient, choice)

/** 行内「转缺陷…」：单条，走同一个批量接口（ids 只有一条）。 */
function handleCreateIssue(record: any) {
  if (isReportPendingRetry(record)) {
    Message.warning('该台账的缺陷报告仍待重试，暂不能转缺陷')
    return
  }
  if (!hasDefectReport(record)) {
    Message.warning('该台账没有关联缺陷报告，不能转缺陷')
    return
  }
  const insufficient = isEvidenceInsufficient(record)
  openCreateIssueDialog({
    title: insufficient ? '以待补证问题转缺陷？' : '转缺陷？',
    lines: [insufficient
      ? '当前缺陷报告明确标记为证据不足。继续后将创建真实问题单，并保留缺失证据与待补证说明。'
      : '将从完整缺陷报告创建真实问题跟踪，并回填台账关联（台账状态变为「已提单」）。'],
    okText: insufficient ? '确认待补证转缺陷' : '确认转缺陷',
    ids: [record.id],
    insufficient,
    rows: [record],
  })
}

/** 工具栏「转缺陷」：批量入口。确认框先讲清楚会发生什么，再一次性提交。 */
function handleCreateIssueBatch() {
  const rows = actionableRows('convert')
  if (!rows.length) {
    Message.warning(batchHint('convert'))
    return
  }
  const { convertible, noReport, pendingRetry } = splitConvertible(rows)
  const overflow = Math.max(0, convertible.length - CREATE_ISSUE_BATCH_MAX)
  const targets = convertible.slice(0, CREATE_ISSUE_BATCH_MAX)
  if (!targets.length) {
    Message.warning(`所选台账都不能转缺陷（无缺陷报告 ${noReport.length} 条、报告待重试 ${pendingRetry.length} 条）`)
    return
  }
  const insufficient = targets.filter(isEvidenceInsufficient).length
  const skipped = selectedRows.value.length - rows.length
  const content = [
    `将转缺陷 ${targets.length} 条（创建真实问题单并回填台账关联）`,
    insufficient > 0 ? `其中 ${insufficient} 条缺陷证据不足，将按「待补证」方式提单` : '',
    noReport.length > 0 ? `跳过 ${noReport.length} 条：没有关联缺陷报告` : '',
    pendingRetry.length > 0 ? `跳过 ${pendingRetry.length} 条：缺陷报告仍待重试` : '',
    skipped > 0 ? `跳过 ${skipped} 条：已提单或状态不支持` : '',
    overflow > 0 ? `另有 ${overflow} 条超出单次上限（${CREATE_ISSUE_BATCH_MAX} 条），本次不提交，请分批操作` : '',
  ].filter(Boolean)
  openCreateIssueDialog({
    title: `确认转缺陷 ${targets.length} 条？`,
    lines: content,
    okText: '确认转缺陷',
    ids: targets.map((r: any) => r.id),
    insufficient: insufficient > 0,
    rows: targets,
  })
}

const openLinkIssue = (record: any) => {
  linkPattern.value = record
  linkIssueId.value = ''
  linkIssuePicked.value = null
  linkIssueOptions.value = []
  linkIssueVisible.value = true
  // 先拉一页最新问题：多数情况下要关联的就是刚提的那条，省一次输入
  void loadLinkIssueOptions()
}

const handleLinkIssue = async () => {
  if (!linkIssueId.value.trim()) { Message.warning('请先搜索并选择要关联的问题'); return false }
  savePatternPayload.value = { id: linkPattern.value.id, issue_id: linkIssueId.value.trim(), status: 'issued' }
  await doSavePattern()
  // usePost 不支持 onSuccess，必须在这里判结果 —— 否则选中的问题若已被删除，
  // 后端拒绝而界面照样弹「关联成功」，台账看起来已提单、实际没有
  if (isRequestFailed(saveRes.value))
    return false
  Message.success('关联成功')
  linkIssueVisible.value = false
  await fetchData()
  return true
}
</script>

<style scoped>
/* 业务操作工具行。flex + wrap 是关键：按钮数量还在长（处置动作只会更多），
   放不下时换行而不是横向溢出到画面外。 */
.ledger-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  margin-bottom: 12px;
}

/* tooltip 要挂在按钮外面：Arco 的禁用按钮不派发鼠标事件，
   不包一层的话"按钮为什么不能点"的提示根本弹不出来。 */
.toolbar-btn {
  display: inline-block;
}

/* 统计标签按内容排布、放不下才换行（原来用 a-col 无 span，每个占满一行） */
.stats-line {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-bottom: 12px;
}

/* 归属查不到时的占位。用弱化色而不是留空：留空看不出是「没查到」还是「渲染漏了」。 */
.muted { color: var(--color-text-4); }

.content-block {
  white-space: pre-wrap;
  background: var(--color-fill-1);
  padding: 12px;
  border-radius: 4px;
}
.weekly-bar {
  display: inline-flex;
  align-items: flex-end;
  gap: 2px;
  height: 30px;
}
.bar-item {
  width: 6px;
  background: rgb(var(--arcoblue-5));
  border-radius: 1px;
}
/* height 由模板实测给出；min-height 只作为极小窗口下的兜底 */
.scope-layout { display: flex; gap: 16px; min-height: 420px; }
.scope-panel { width: 280px; flex-shrink: 0; min-height: 0; padding-right: 12px; border-right: 1px solid var(--color-border-2); }
/* overflow-x 显式 hidden：只开 overflow-y 时横向会被计算成 auto，
   而 a-row 的 gutter 用负外边距探出容器，会凭空多一条横向滚动条 */
/*
  右栏做纵向 flex，**自己不滚**。

  之前给它 overflow-y:auto，结果整栏（统计行 + 表格）一起滚 ——
  统计行会跟着滚走，而且表头也一起离开视口。
  正确的分工是：统计行固定、表格吃掉剩余高度、滚动发生在**表格体内部**
  （Arco 的 .arco-table-body 自带 overflow:auto，表头固定不动）。
*/
.scope-content {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  /* min-height:0 是子项能被压缩到内容以下的前提，缺了它表格撑高整栏 */
  min-height: 0;
}

/* 统计行固定不滚 */
.stats-line {
  flex-shrink: 0;
}

/* 表格容器吃掉剩余高度；配合 fillParent 让表格体高度正好等于这块空间 */
.scope-content > div[ref],
.table-fill {
  flex: 1;
  min-height: 0;
}

.backfill-progress {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  color: var(--color-text-3);
  font-size: 12px;
}
</style>
