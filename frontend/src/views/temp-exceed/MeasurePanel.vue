<template>
  <section class="panel">
    <div class="panel-head"><h3>手机抄录上报</h3></div>

    <form class="mobile-form" @submit.prevent="submit">
      <label>
        <span>采样号</span>
        <input v-model="form.sampleNo" data-testid="measure-sample-no" placeholder="如 S-A-040" required />
      </label>
      <label>
        <span>探头</span>
        <select v-model="form.probe" data-testid="measure-probe">
          <option>出口甲探头</option>
          <option>出口乙探头</option>
        </select>
      </label>
      <label>
        <span>温度（℃）</span>
        <input v-model.number="form.value" data-testid="measure-value" type="number" step="0.1" required />
      </label>
      <label>
        <span>测量时分秒</span>
        <input v-model="form.measuredAt" data-testid="measure-time" type="datetime-local" step="1" required />
      </label>
      <button class="btn primary" data-testid="measure-submit" type="submit">提交抄录</button>
    </form>

    <h4>处置卡速查（从探头调出，保持当班结论）</h4>
    <div class="card-check">
      <button class="btn" type="button" @click="check('出口甲探头')">出口甲探头处置卡</button>
      <button class="btn" type="button" @click="check('出口乙探头')">出口乙探头处置卡</button>
    </div>
    <p v-if="checkResult" class="hint" :class="checkResult.exceeded ? 'warn' : 'ok'" data-testid="probe-card-result">
      {{ checkResult.shift }}当班卡 {{ checkResult.card?.cardNo ?? '无' }}（阈值{{ checkResult.card?.threshold ?? '—' }}℃）：
      最新测量 {{ checkResult.lastMeasure ? `${checkResult.lastMeasure.value}℃ @ ${checkResult.lastMeasure.measuredAt}` : '无' }}
      → <strong>{{ checkResult.exceeded ? '越限' : '未越限' }}</strong>
    </p>

    <h4>测量流水（原始时分秒）</h4>
    <div class="table-scroll"><table class="data-table compact">
      <thead><tr><th>采样号</th><th>探头</th><th>温度</th><th>测量时分秒</th><th>当班</th><th>入库时间</th><th>来源</th></tr></thead>
      <tbody>
        <tr v-for="m in measures" :key="m.sampleNo" :data-testid="`measure-row-${m.sampleNo}`">
          <td><code>{{ m.sampleNo }}</code></td><td>{{ m.probe }}</td><td>{{ m.value }}℃</td>
          <td>{{ m.measuredAt }}</td><td>{{ m.shift }}</td><td>{{ m.receivedAt }}</td><td>{{ m.source }}</td>
        </tr>
      </tbody>
    </table></div>

    <h4>重复提交留痕（只认首次采样号）</h4>
    <div class="table-scroll"><table class="data-table compact">
      <thead><tr><th>采样号</th><th>探头</th><th>重复值</th><th>原测量时分秒</th><th>重复提交时间</th><th>拦截原因</th></tr></thead>
      <tbody>
        <tr v-for="d in duplicates" :key="d.sampleNo + d.submittedAt" :data-testid="`dup-row-${d.sampleNo}`" class="dup-row">
          <td><code>{{ d.sampleNo }}</code></td><td>{{ d.probe }}</td><td>{{ d.value }}℃</td>
          <td>{{ d.measuredAt }}</td><td>{{ d.submittedAt }}</td><td>{{ d.reason }}</td>
        </tr>
        <tr v-if="!duplicates.length"><td colspan="6" class="empty-state">暂无重复提交</td></tr>
      </tbody>
    </table></div>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'

import { getProbeDisposalCard, submitMeasure } from '@/api/temp-exceed-service'
import { useTempExceed } from './use-temp-exceed'

const { state, refresh, flash } = useTempExceed()

const form = reactive({ sampleNo: '', probe: '出口甲探头', value: 87, measuredAt: '' })
const measures = computed(() =>
  [...state.value.measures].sort((a, b) => (a.measuredAt < b.measuredAt ? 1 : -1)),
)
const duplicates = computed(() => state.value.duplicates)
const checkResult = ref<ReturnType<typeof getProbeDisposalCard> | null>(null)

function submit() {
  const result = submitMeasure({
    sampleNo: form.sampleNo,
    probe: form.probe,
    value: Number(form.value),
    measuredAt: form.measuredAt.replace('T', ' '),
  })
  refresh()
  flash(result.message, result.ok)
  if (result.ok) form.sampleNo = ''
}

function check(probe: string) {
  checkResult.value = getProbeDisposalCard(probe)
}
</script>
