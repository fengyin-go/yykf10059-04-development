<template>
  <div v-if="segmentNo" class="modal-backdrop" data-testid="confirm-modal" @click.self="emit('close')">
    <form class="modal" @submit.prevent="submit">
      <h3>核销越限段 {{ segmentNo }}</h3>
      <p class="hint">确认后段告警待办同步置为已确认，签字冻结当时的原始测量与阈值。</p>
      <label class="create-field">
        <span>值班员</span>
        <input v-model="form.confirmer" data-testid="confirm-confirmer" required />
      </label>
      <label class="create-field">
        <span>确认结果</span>
        <select v-model="form.result" data-testid="confirm-result">
          <option>确认越限</option><option>误报核销</option><option>观察放行</option>
        </select>
      </label>
      <label class="create-field">
        <span>处置说明</span>
        <input v-model="form.note" data-testid="confirm-note" placeholder="现场处置过程" />
      </label>
      <div class="page-actions">
        <button class="btn" type="button" @click="emit('close')">取消</button>
        <button class="btn primary" data-testid="confirm-submit" type="submit">确认核销</button>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import { reactive, watch } from 'vue'

import { confirmDisposal } from '@/api/temp-exceed-service'
import { useTempExceed } from './use-temp-exceed'

const props = defineProps<{ segmentNo: string | null }>()
const emit = defineEmits<{ (e: 'close'): void; (e: 'done', message: string): void }>()
const { refresh, flash } = useTempExceed()

const form = reactive({ confirmer: '', result: '确认越限' as '确认越限' | '误报核销' | '观察放行', note: '' })
watch(() => props.segmentNo, () => {
  form.confirmer = ''
  form.result = '确认越限'
  form.note = ''
})

function submit() {
  if (!props.segmentNo) return
  const result = confirmDisposal({ segmentNo: props.segmentNo, ...form })
  if (!result.ok) {
    flash(result.message, false)
    return
  }
  refresh()
  flash(result.message)
  emit('done', result.message)
  emit('close')
}
</script>
