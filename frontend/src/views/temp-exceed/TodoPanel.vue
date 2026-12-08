<template>
  <section class="panel">
    <div class="panel-head">
      <h3>值班员告警待办</h3>
      <form class="inline-form" @submit.prevent="retrieve">
        <input v-model="segmentNo" placeholder="凭段号取回待补签处置" data-testid="retrieve-segment" />
        <button class="btn" type="submit">段号取回</button>
      </form>
    </div>

    <p v-if="retrieved" class="hint ok" data-testid="retrieve-result">
      已按段号取回：{{ retrieved.segmentNo }}（{{ retrieved.probe }} / {{ retrieved.status }}）
    </p>

    <div class="table-scroll"><table class="data-table">
      <thead>
        <tr>
          <th>段号</th><th>探头</th><th>当班</th><th>越限区间</th><th>峰值/阈值</th>
          <th>引用测温卡</th><th>状态</th><th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="seg in todos" :key="seg.segmentNo" :data-testid="`todo-${seg.segmentNo}`">
          <td>{{ seg.segmentNo }}</td>
          <td>{{ seg.probe }}</td>
          <td>{{ seg.shift }}</td>
          <td>{{ seg.startAt.slice(5) }} ~ {{ seg.endAt.slice(5) }}<br /><small>含{{ seg.measures.length }}次抄录</small></td>
          <td><strong>{{ seg.peakValue }}℃</strong> / {{ seg.threshold }}℃</td>
          <td>{{ seg.cardNo }}</td>
          <td><span class="badge" :class="seg.status === '处置中' ? 'badge-warning' : 'badge-info'">{{ seg.status }}</span></td>
          <td class="row-actions">
            <button v-if="seg.status === '待处置'" class="link" type="button" @click="emit('start', seg.segmentNo)">开始处置</button>
            <button class="link" type="button" @click="emit('confirm', seg.segmentNo)">核销段</button>
            <button class="link" type="button" @click="emit('detail', seg.segmentNo)">查看签字快照</button>
          </td>
        </tr>
        <tr v-if="!todos.length">
          <td colspan="8" class="empty-state">暂无待处置越限段</td>
        </tr>
      </tbody>
    </table></div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'

import type { TempEvent } from '@/data/types'
import { useTempExceed } from './use-temp-exceed'

const emit = defineEmits<{
  (e: 'start', segmentNo: string): void
  (e: 'confirm', segmentNo: string): void
  (e: 'detail', segmentNo: string): void
}>()

const { state, flash } = useTempExceed()
const segmentNo = ref('')
const retrieved = ref<TempEvent | null>(null)

const todos = computed(() =>
  state.value.segments
    .filter(s => s.status !== '已核销')
    .sort((a, b) => (a.startAt < b.startAt ? -1 : 1)),
)

function retrieve() {
  const found = state.value.segments.find(s => s.segmentNo === segmentNo.value.trim())
  if (!found) {
    retrieved.value = null
    flash(`没有找到段号${segmentNo.value}，请核对后重试`, false)
    return
  }
  retrieved.value = found
  flash(`已凭段号取回处置：${found.segmentNo}`)
}
</script>
