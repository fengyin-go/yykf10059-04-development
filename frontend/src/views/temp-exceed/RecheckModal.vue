<template>
  <div v-if="segmentNo" class="modal-backdrop" data-testid="recheck-modal" @click.self="emit('close')">
    <form class="modal" @submit.prevent="submit">
      <h3>阈值补核签发 {{ segmentNo }}</h3>
      <p class="hint">旧签字的温度与阈值保留在段详情中，补核后可对照新卡重判原因。</p>
      <label class="create-field">
        <span>补核领班</span>
        <input v-model="form.rechecker" data-testid="recheck-checker" required />
      </label>
      <label class="create-field">
        <span>补核原因</span>
        <input v-model="form.reason" data-testid="recheck-reason" required placeholder="如：阈值更正卡将75℃调整为90℃" />
      </label>
      <div class="page-actions">
        <button class="btn" type="button" @click="emit('close')">取消</button>
        <button class="btn primary" data-testid="recheck-submit" type="submit">签发补核</button>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import { reactive, watch } from 'vue'

import { issueRecheck } from '@/api/temp-exceed-service'
import { useTempExceed } from './use-temp-exceed'

const props = defineProps<{ segmentNo: string | null }>()
const emit = defineEmits<{ (e: 'close'): void }>()
const { refresh, flash } = useTempExceed()

const form = reactive({ rechecker: '', reason: '' })
watch(() => props.segmentNo, () => {
  form.rechecker = ''
  form.reason = ''
})

function submit() {
  if (!props.segmentNo) return
  const result = issueRecheck({ segmentNo: props.segmentNo, ...form })
  if (!result.ok) {
    flash(result.message, false)
    return
  }
  refresh()
  flash(result.message)
  emit('close')
}
</script>
