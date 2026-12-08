<template>
  <section class="panel">
    <div class="panel-head"><h3>阈值更正补核</h3></div>
    <p class="hint">领班发布新测温卡后，系统按新卡重判已核销段；新判与旧签字不一致的段在这里补核签发。</p>

    <div class="table-scroll"><table class="data-table">
      <thead>
        <tr><th>段号</th><th>探头</th><th>旧签字依据</th><th>当前卡重判</th><th>状态</th><th>操作</th></tr>
      </thead>
      <tbody>
        <tr v-for="seg in rechecks" :key="seg.segmentNo" :data-testid="`recheck-row-${seg.segmentNo}`">
          <td>{{ seg.segmentNo }}</td>
          <td>{{ seg.probe }}</td>
          <td>
            卡{{ seg.confirmation?.seenCardNo }} / {{ seg.confirmation?.seenThreshold }}℃
            <br /><small>签字{{ seg.confirmation?.signRef }} · {{ seg.confirmation?.confirmer }}</small>
          </td>
          <td>
            <template v-if="seg.recheck">
              卡{{ seg.recheck.newCardNo }} / {{ seg.recheck.newThreshold }}℃
              <br /><strong :class="seg.recheck.result === '改判不越限' ? 'warn' : 'ok'">{{ seg.recheck.result }}</strong>
            </template>
            <template v-else>
              <span class="badge badge-danger">待补核</span>
              <div><small>原因：新卡重判与旧签字不一致</small></div>
            </template>
          </td>
          <td>{{ seg.recheck ? '已补核' : '待补核' }}</td>
          <td>
            <button v-if="!seg.recheck" class="link" type="button" @click="emit('recheck', seg.segmentNo)">签发补核</button>
            <button v-else class="link" type="button" @click="emit('detail', seg.segmentNo)">对照新判原因</button>
          </td>
        </tr>
        <tr v-if="!rechecks.length"><td colspan="6" class="empty-state">暂无补核任务</td></tr>
      </tbody>
    </table></div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'

import { useTempExceed } from './use-temp-exceed'

const emit = defineEmits<{
  (e: 'recheck', segmentNo: string): void
  (e: 'detail', segmentNo: string): void
}>()

const { state } = useTempExceed()
const rechecks = computed(() =>
  state.value.segments
    .filter(s => s.needsRecheck || s.recheck)
    .sort((a, b) => (a.startAt < b.startAt ? -1 : 1)),
)
</script>
