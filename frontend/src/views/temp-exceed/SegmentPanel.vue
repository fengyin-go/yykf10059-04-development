<template>
  <section class="panel">
    <div class="panel-head">
      <h3>越限事件（连续超温归并段）</h3>
      <button class="btn ghost" type="button" @click="emit('rebuild')">按当班规则重新归并</button>
    </div>

    <div class="seg-grid">
      <article v-for="seg in segments" :key="seg.segmentNo" class="seg-card" :data-testid="`seg-card-${seg.segmentNo}`">
        <div class="seg-card-head">
          <strong>{{ seg.segmentNo }}</strong>
          <span class="badge" :class="statusClass(seg.status)">{{ seg.status }}</span>
          <span v-if="seg.needsRecheck" class="badge badge-danger" data-testid="needs-recheck-badge">待补核</span>
        </div>
        <dl class="seg-meta">
          <div><dt>探头</dt><dd>{{ seg.probe }}（{{ seg.shift }}）</dd></div>
          <div><dt>越限持续区间</dt><dd>{{ seg.startAt }} ～ {{ seg.endAt }}</dd></div>
          <div><dt>峰值 / 冻结阈值</dt><dd>{{ seg.peakValue }}℃ / {{ seg.threshold }}℃</dd></div>
          <div><dt>处置时测温卡</dt><dd>{{ seg.cardNo }}</dd></div>
        </dl>
        <ul class="measure-list">
          <li v-for="m in seg.measures" :key="m.sampleNo">
            <code>{{ m.sampleNo }}</code>
            <span>{{ m.measuredAt }}</span>
            <strong>{{ m.value }}℃</strong>
            <small>（卡{{ m.cardNo }} / {{ m.threshold }}℃）</small>
          </li>
        </ul>
        <div class="seg-actions">
          <button class="link" type="button" @click="emit('detail', seg.segmentNo)">原始测量与签字</button>
          <button v-if="seg.needsRecheck" class="link danger" type="button" @click="emit('recheck', seg.segmentNo)">去补核</button>
        </div>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import { useTempExceed } from './use-temp-exceed'

const emit = defineEmits<{
  (e: 'detail', segmentNo: string): void
  (e: 'recheck', segmentNo: string): void
  (e: 'rebuild'): void
}>()

const { state } = useTempExceed()
const segments = computed(() => [...state.value.segments].sort((a, b) => (a.startAt < b.startAt ? 1 : -1)))

function statusClass(status: string): string {
  if (status === '已核销') return 'badge-ok'
  if (status === '处置中') return 'badge-warning'
  return 'badge-info'
}
</script>
