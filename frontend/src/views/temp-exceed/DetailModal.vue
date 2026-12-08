<template>
  <div v-if="seg" class="modal-backdrop" data-testid="detail-modal" @click.self="emit('close')">
    <div class="modal wide">
      <h3>越限段详情 {{ seg.segmentNo }}</h3>

      <dl class="detail-grid">
        <div><dt>探头 / 当班</dt><dd>{{ seg.probe }} / {{ seg.shift }}</dd></div>
        <div><dt>越限持续区间</dt><dd>{{ seg.startAt }} ～ {{ seg.endAt }}</dd></div>
        <div><dt>峰值 / 冻结阈值</dt><dd>{{ seg.peakValue }}℃ / {{ seg.threshold }}℃</dd></div>
        <div><dt>处置时测温卡</dt><dd><code>{{ seg.cardNo }}</code></dd></div>
        <div><dt>处置状态</dt><dd>{{ seg.status }}<span v-if="seg.needsRecheck" class="badge badge-danger">待补核</span></dd></div>
      </dl>

      <h4>段内原始测量（时分秒原样保留）</h4>
      <div class="table-scroll"><table class="data-table compact">
        <thead><tr><th>采样号</th><th>测量时分秒</th><th>温度</th><th>当班卡</th><th>阈值</th></tr></thead>
        <tbody>
          <tr v-for="m in seg.measures" :key="m.sampleNo" :data-testid="`detail-measure-${m.sampleNo}`">
            <td><code>{{ m.sampleNo }}</code></td><td>{{ m.measuredAt }}</td><td>{{ m.value }}℃</td>
            <td>{{ m.cardNo }}</td><td>{{ m.threshold }}℃</td>
          </tr>
        </tbody>
      </table></div>

      <template v-if="seg.confirmation">
        <h4>已确认签字快照（找回当时引用的原始测量和阈值）</h4>
        <dl class="detail-grid">
          <div><dt>签字号</dt><dd>{{ seg.confirmation.signRef }}</dd></div>
          <div><dt>值班员</dt><dd>{{ seg.confirmation.confirmer }}</dd></div>
          <div><dt>确认时间</dt><dd>{{ seg.confirmation.confirmedAt }}</dd></div>
          <div><dt>处置结果</dt><dd>{{ seg.confirmation.result }}</dd></div>
          <div><dt>当时看到的卡/阈值</dt><dd>{{ seg.confirmation.seenCardNo }} / {{ seg.confirmation.seenThreshold }}℃</dd></div>
          <div><dt>处置说明</dt><dd>{{ seg.confirmation.note || '—' }}</dd></div>
        </dl>
        <ul class="measure-list">
          <li v-for="m in seg.confirmation.seenMeasures" :key="m.sampleNo">
            <code>{{ m.sampleNo }}</code><span>{{ m.measuredAt }}</span><strong>{{ m.value }}℃</strong>
          </li>
        </ul>
      </template>

      <template v-if="seg.recheck">
        <h4>补核签发（对照新判原因）</h4>
        <dl class="detail-grid">
          <div><dt>补核签字</dt><dd>{{ seg.recheck.signRef }} / {{ seg.recheck.rechecker }}</dd></div>
          <div><dt>补核时间</dt><dd>{{ seg.recheck.recheckedAt }}</dd></div>
          <div><dt>旧卡阈值</dt><dd>{{ seg.recheck.oldCardNo }} / {{ seg.recheck.oldThreshold }}℃</dd></div>
          <div><dt>新卡阈值</dt><dd>{{ seg.recheck.newCardNo }} / {{ seg.recheck.newThreshold }}℃</dd></div>
          <div><dt>新判结论</dt><dd><strong :class="seg.recheck.result === '改判不越限' ? 'warn' : 'ok'">{{ seg.recheck.result }}</strong></dd></div>
          <div><dt>补核原因</dt><dd>{{ seg.recheck.reason }}</dd></div>
        </dl>
      </template>

      <div class="page-actions"><button class="btn primary" type="button" @click="emit('close')">关闭</button></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { TempEvent } from '@/data/types'

defineProps<{ seg: TempEvent | null }>()
const emit = defineEmits<{ (e: 'close'): void }>()
</script>
