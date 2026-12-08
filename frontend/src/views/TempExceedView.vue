<template>
  <section class="page temp-exceed-page">
    <header class="page-head">
      <div>
        <h2>温度越限事件中心</h2>
        <p class="page-desc">
          手机按探头保存测温卡与生效范围；连续超温按采集当班规则归并成段，段告警待办随每段确认结果更新，
          迟到记录与阈值更正均保留可追溯快照。
        </p>
      </div>
      <div class="page-actions">
        <button class="btn ghost" type="button" @click="resetAll">重置示例场景</button>
      </div>
    </header>

    <div class="stat-row">
      <article class="stat-card"><span class="stat-label">生效测温卡</span><strong class="stat-value">{{ cardCount }}</strong></article>
      <article class="stat-card"><span class="stat-label">越限段总数</span><strong class="stat-value">{{ state.segments.length }}</strong></article>
      <article class="stat-card"><span class="stat-label">待办段</span><strong class="stat-value">{{ pendingCount }}</strong></article>
      <article class="stat-card"><span class="stat-label">待补核段</span><strong class="stat-value">{{ recheckCount }}</strong></article>
      <article class="stat-card"><span class="stat-label">重复提交拦截</span><strong class="stat-value">{{ state.duplicates.length }}</strong></article>
    </div>

    <nav class="tab-bar" role="tablist">
      <button v-for="tab in tabs" :key="tab.key" class="tab" :class="{ active: activeTab === tab.key }" type="button"
        :data-testid="`tab-${tab.key}`" @click="activeTab = tab.key">
        {{ tab.label }}
      </button>
    </nav>

    <p v-if="message" class="hint ok" data-testid="flash-message">{{ message }}</p>
    <p v-if="errorMessage" class="hint warn" data-testid="flash-error">{{ errorMessage }}</p>

    <TodoPanel v-if="activeTab === 'todo'" @start="startDisposal" @confirm="openConfirm" @detail="openDetail" />
    <SegmentPanel v-else-if="activeTab === 'segment'" @detail="openDetail" @recheck="openRecheck" @rebuild="rebuild" />
    <MeasurePanel v-else-if="activeTab === 'measure'" />
    <CardPanel v-else-if="activeTab === 'card'" />
    <RecheckPanel v-else @recheck="openRecheck" @detail="openDetail" />

    <DetailModal :seg="detailSeg" @close="detailNo = null" />
    <ConfirmModal :segment-no="confirmNo" @close="confirmNo = null" @done="onConfirmed" />
    <RecheckModal :segment-no="recheckNo" @close="recheckNo = null" />
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import {
  rebuildSegments,
  resetAll as resetService,
  startDisposal as startService,
} from '@/api/temp-exceed-service'
import { useTempExceed } from './temp-exceed/use-temp-exceed'
import TodoPanel from './temp-exceed/TodoPanel.vue'
import SegmentPanel from './temp-exceed/SegmentPanel.vue'
import MeasurePanel from './temp-exceed/MeasurePanel.vue'
import CardPanel from './temp-exceed/CardPanel.vue'
import RecheckPanel from './temp-exceed/RecheckPanel.vue'
import DetailModal from './temp-exceed/DetailModal.vue'
import ConfirmModal from './temp-exceed/ConfirmModal.vue'
import RecheckModal from './temp-exceed/RecheckModal.vue'

const { state, message, errorMessage, refresh, flash, pendingCount, recheckCount, cardCount } = useTempExceed()

const tabs = [
  { key: 'todo', label: '告警待办' },
  { key: 'segment', label: '越限事件' },
  { key: 'measure', label: '手机抄录' },
  { key: 'card', label: '测温卡' },
  { key: 'recheck', label: '阈值补核' },
] as const
const activeTab = ref<(typeof tabs)[number]['key']>('todo')

const detailNo = ref<string | null>(null)
const confirmNo = ref<string | null>(null)
const recheckNo = ref<string | null>(null)

const detailSeg = computed(() => state.value.segments.find(s => s.segmentNo === detailNo.value) ?? null)

function openDetail(segmentNo: string) {
  detailNo.value = segmentNo
}
function openConfirm(segmentNo: string) {
  confirmNo.value = segmentNo
}
function openRecheck(segmentNo: string) {
  recheckNo.value = segmentNo
}
function onConfirmed() {
  refresh()
}
function startDisposal(segmentNo: string) {
  const result = startService(segmentNo)
  refresh()
  flash(result.message, result.ok)
}
function rebuild() {
  const result = rebuildSegments()
  refresh()
  flash(result.message, result.ok)
}
function resetAll() {
  const result = resetService()
  refresh()
  flash(result.message, result.ok)
}
</script>

<style scoped>
.temp-exceed-page { max-width: 1280px; }
.tab-bar { display: flex; gap: 8px; flex-wrap: wrap; margin: 12px 0 16px; }
.tab {
  border: 1px solid var(--border); background: #fff; color: var(--muted);
  border-radius: 999px; padding: 8px 18px; min-height: 40px; cursor: pointer; font: inherit;
}
.tab.active { background: #175849; border-color: #175849; color: #fff; font-weight: 700; }
.panel { background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 16px; margin-bottom: 18px; }
.panel-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 10px; }
.panel h3 { margin: 0; font-size: 17px; }
.panel h4 { margin: 16px 0 8px; font-size: 14px; color: #344e40; }
.inline-form { display: flex; gap: 8px; flex-wrap: wrap; }
.inline-form input { padding: 8px 10px; border: 1px solid #9eafa4; border-radius: 6px; min-width: 220px; }
.hint { font-size: 13px; padding: 8px 12px; border-radius: 8px; }
.hint.ok { background: #ecfdf3; color: #166534; }
.hint.warn, .warn { color: #b42318; }
.ok { color: #166534; }
.badge { padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; }
.badge-info { background: #dbeafe; color: #1e40af; }
.badge-warning { background: #fed7aa; color: #9a3412; }
.badge-danger { background: #fecaca; color: #991b1b; }
.badge-ok { background: #dcfce7; color: #166534; }
.seg-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 14px; }
.seg-card { border: 1px solid var(--border); border-radius: 10px; padding: 14px; background: #fbfdfb; }
.seg-card-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.seg-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 12px; margin: 0 0 10px; font-size: 13px; }
.seg-meta dt { color: var(--muted); font-size: 12px; }
.seg-meta dd { margin: 2px 0 0; }
.measure-list { list-style: none; margin: 0; padding: 8px; background: #f1f5f2; border-radius: 8px; font-size: 12px; }
.measure-list li { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; padding: 3px 0; }
.measure-list code { background: #e2e8e0; padding: 1px 6px; border-radius: 4px; }
.seg-actions { display: flex; gap: 14px; margin-top: 10px; }
.link.danger { color: #b42318; }
.mobile-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; align-items: end; margin-bottom: 12px; }
.mobile-form label span { display: block; font-size: 12px; color: var(--muted); margin-bottom: 4px; }
.mobile-form input, .mobile-form select { width: 100%; padding: 10px; border: 1px solid #9eafa4; border-radius: 8px; font: inherit; min-height: 42px; }
.mobile-form .grow { grid-column: 1 / -1; }
.card-check { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 8px; }
.data-table.compact th, .data-table.compact td { padding: 7px 8px; font-size: 12px; min-width: 0; }
.dup-row { background: #fef2f2; }
.detail-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px 16px; margin: 0 0 12px; }
.detail-grid dt { color: var(--muted); font-size: 12px; }
.detail-grid dd { margin: 2px 0 0; }
.modal.wide { width: min(860px, 100%); }
@media (max-width: 720px) {
  .mobile-form { grid-template-columns: 1fr; }
  .seg-grid { grid-template-columns: 1fr; }
  .tab { flex: 1 1 auto; }
}
</style>
