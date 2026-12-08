import { computed, ref } from 'vue'

import type { TempExceedState } from '@/data/types'
import { getState } from '@/api/temp-exceed-service'

/** 越限事件中心的共享快照：所有操作后统一 refresh。 */
const state = ref<TempExceedState>(getState())
const message = ref('')
const errorMessage = ref('')

export function useTempExceed() {
  function refresh() {
    state.value = getState()
  }

  function flash(text: string, ok: boolean = true) {
    if (ok) {
      message.value = text
      errorMessage.value = ''
    } else {
      errorMessage.value = text
      message.value = ''
    }
  }

  const pendingCount = computed(() => state.value.segments.filter(s => s.status !== '已核销').length)
  const recheckCount = computed(() => state.value.segments.filter(s => s.needsRecheck).length)
  const cardCount = computed(() => state.value.cards.filter(c => c.status === '生效中').length)

  return { state, message, errorMessage, refresh, flash, pendingCount, recheckCount, cardCount }
}
