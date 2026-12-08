<template>
  <section class="panel">
    <div class="panel-head"><h3>探头测温卡（阈值与生效范围按探头分别保存）</h3></div>

    <form class="mobile-form" @submit.prevent="publish">
      <label>
        <span>探头</span>
        <select v-model="form.probe" data-testid="card-probe">
          <option>出口甲探头</option>
          <option>出口乙探头</option>
        </select>
      </label>
      <label>
        <span>新阈值（℃）</span>
        <input v-model.number="form.threshold" data-testid="card-threshold" type="number" step="0.1" required />
      </label>
      <label>
        <span>适用班次</span>
        <select v-model="form.shift" data-testid="card-shift">
          <option>全班</option><option>白班</option><option>夜班</option>
        </select>
      </label>
      <label>
        <span>生效起（留空为立即）</span>
        <input v-model="form.effectiveFrom" data-testid="card-from" type="datetime-local" step="1" />
      </label>
      <label class="grow">
        <span>更正说明</span>
        <input v-model="form.remark" data-testid="card-remark" placeholder="领班收到阈值更正的原因" />
      </label>
      <button class="btn primary" data-testid="card-publish" type="submit">发布新测温卡</button>
    </form>

    <div class="table-scroll"><table class="data-table compact">
      <thead><tr><th>卡号</th><th>探头</th><th>阈值</th><th>班次</th><th>生效范围</th><th>状态</th><th>说明</th></tr></thead>
      <tbody>
        <tr v-for="card in cards" :key="card.cardNo" :data-testid="`card-row-${card.cardNo}`">
          <td><code>{{ card.cardNo }}</code></td><td>{{ card.probe }}</td><td>{{ card.threshold }}℃</td>
          <td>{{ card.shift }}</td>
          <td>{{ card.effectiveFrom }}<br />～{{ card.effectiveTo ?? '长期有效' }}</td>
          <td><span class="badge" :class="card.status === '生效中' ? 'badge-ok' : ''">{{ card.status }}</span></td>
          <td>{{ card.remark }}</td>
        </tr>
      </tbody>
    </table></div>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive } from 'vue'

import { publishCard } from '@/api/temp-exceed-service'
import { useTempExceed } from './use-temp-exceed'

const { state, refresh, flash } = useTempExceed()
const cards = computed(() => [...state.value.cards].sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1)))

const form = reactive({ probe: '出口甲探头', threshold: 80, shift: '全班', effectiveFrom: '', remark: '' })

function publish() {
  const result = publishCard({
    probe: form.probe,
    threshold: Number(form.threshold),
    shift: form.shift,
    effectiveFrom: form.effectiveFrom ? form.effectiveFrom.replace('T', ' ') : undefined,
    remark: form.remark,
  })
  refresh()
  flash(result.message, result.ok)
}
</script>
