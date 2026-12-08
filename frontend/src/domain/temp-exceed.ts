import type { SegmentMeasure, TempEvent, TempMeasure, ThresholdCard } from '@/data/types'

/**
 * 温度越限归并引擎（纯函数，不接触持久层，方便单独验证）。
 *
 * 规则要点：
 * - 同一采样号重复提交只认首次；
 * - 判定是否越限必须使用测量时刻「采集当班」生效的测温卡（每只探头各自一张版本）；
 * - 同探头、同班、同卡、时间上连续的超温测量归并为一段，换卡或换班即断段；
 * - 成段后阈值与卡号作为快照冻结，后续换卡不改动旧段。
 */

export const SHIFT_RULES: Record<string, { start: string; end: string; overnight: boolean }> = {
  白班: { start: '08:00', end: '20:00', overnight: false },
  夜班: { start: '20:00', end: '08:00', overnight: true },
}

/** 按测量时分秒解析采集当班。 */
export function resolveShift(measuredAt: string): string {
  const hm = measuredAt.slice(11, 16)
  const minutes = (h: string, m: string) => Number(h) * 60 + Number(m)
  const [h, m] = hm.split(':')
  const cur = minutes(h, m)
  const dayStart = minutes('08', '00')
  const nightStart = minutes('20', '00')
  return cur >= dayStart && cur < nightStart ? '白班' : '夜班'
}

export function parseTime(value: string): number {
  const normalized = value.includes('T') ? value : value.replace(' ', 'T')
  const time = Date.parse(normalized)
  return Number.isNaN(time) ? 0 : time
}

/** 同一采样号只保留首次入库的测量。 */
export function dedupeBySampleNo(measures: TempMeasure[]): TempMeasure[] {
  const first = new Map<string, TempMeasure>()
  for (const measure of measures) {
    const existing = first.get(measure.sampleNo)
    if (!existing || parseTime(measure.receivedAt) < parseTime(existing.receivedAt)) {
      first.set(measure.sampleNo, measure)
    }
  }
  return [...first.values()]
}

function inRange(at: string, card: ThresholdCard): boolean {
  const t = parseTime(at)
  if (parseTime(card.effectiveFrom) > t) return false
  if (card.effectiveTo && parseTime(card.effectiveTo) <= t) return false
  return true
}

/**
 * 取测量时刻对该探头、该当班生效的测温卡。
 * 已停用的卡同样参与匹配——迟到记录成段时要还原当班实际在用的那张卡。
 */
export function cardAt(
  cards: ThresholdCard[],
  probe: string,
  shift: string,
  measuredAt: string,
): ThresholdCard | null {
  const matched = cards
    .filter(c => c.probe === probe && inRange(measuredAt, c) && (c.shift === '全班' || c.shift === shift))
    .sort((a, b) => parseTime(b.effectiveFrom) - parseTime(a.effectiveFrom))
  return matched[0] ?? null
}

/** 引擎归并出的段（尚未落处置状态）。 */
export type BuiltSegment = Pick<
  TempEvent,
  'probe' | 'shift' | 'startAt' | 'endAt' | 'peakValue' | 'threshold' | 'cardNo' | 'measures'
>

/**
 * 把测量流归并为越限段。
 * 连续两次超温（中间没有未越限测量打断、没有换班/换卡）归并为同一段。
 */
export function buildSegments(measures: TempMeasure[], cards: ThresholdCard[]): BuiltSegment[] {
  const unique = dedupeBySampleNo(measures).sort(
    (a, b) => parseTime(a.measuredAt) - parseTime(b.measuredAt) || parseTime(a.receivedAt) - parseTime(b.receivedAt),
  )

  const segments: BuiltSegment[] = []
  let current: BuiltSegment | null = null

  const close = () => {
    if (current) segments.push(current)
    current = null
  }

  for (const measure of unique) {
    const card = cardAt(cards, measure.probe, measure.shift, measure.measuredAt)
    const exceeded = card !== null && measure.value > card.threshold

    if (!exceeded) {
      close()
      continue
    }

    const snapshot: SegmentMeasure = {
      sampleNo: measure.sampleNo,
      measuredAt: measure.measuredAt,
      value: measure.value,
      threshold: card.threshold,
      cardNo: card.cardNo,
      shift: measure.shift,
    }

    if (
      current &&
      current.probe === measure.probe &&
      current.shift === measure.shift &&
      current.cardNo === card.cardNo
    ) {
      current.measures.push(snapshot)
      current.endAt = measure.measuredAt
      current.peakValue = Math.max(current.peakValue, measure.value)
    } else {
      close()
      current = {
        probe: measure.probe,
        shift: measure.shift,
        startAt: measure.measuredAt,
        endAt: measure.measuredAt,
        peakValue: measure.value,
        threshold: card.threshold,
        cardNo: card.cardNo,
        measures: [snapshot],
      }
    }
  }
  close()
  return segments
}

/** 段号稳定生成：同探头同起始测量的段在重建前后保持同号。 */
export function segmentNoFor(seq: number, probe: string, startSampleNo: string): string {
  const key = `${probe}|${startSampleNo}`
  let hash = 0
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0
  }
  return `SEG-${String(seq).padStart(4, '0')}-${hash.toString(36).toUpperCase().padStart(4, '0')}`
}

/** 探头当前生效中的最新测温卡；没有生效卡时退回历史最新版本（补核用新标准重判历史读数）。 */
export function latestCardFor(cards: ThresholdCard[], probe: string, shift: string): ThresholdCard | null {
  const scoped = cards.filter(c => c.probe === probe && (c.shift === '全班' || c.shift === shift))
  const active = scoped
    .filter(c => c.status === '生效中')
    .sort((a, b) => parseTime(a.effectiveFrom) - parseTime(b.effectiveFrom) || a.cardNo.localeCompare(b.cardNo))
  if (active.length) return active[active.length - 1]
  const all = [...scoped].sort(
    (a, b) => parseTime(a.effectiveFrom) - parseTime(b.effectiveFrom) || a.cardNo.localeCompare(b.cardNo),
  )
  return all[all.length - 1] ?? null
}

/**
 * 阈值更正后按探头当前最新卡重判已核销段：
 * 把段内原始测量放到新标准下，只要有一次不再越限，就需要领班补核。
 */
export function evaluateRecheck(event: TempEvent, cards: ThresholdCard[]): boolean {
  const newest = latestCardFor(cards, event.probe, event.shift)
  if (!newest) return true
  return !event.measures.every(m => m.value > newest.threshold)
}

/** 补核签发时按新标准给出新判结论：仍有任一测量越限则维持，否则改判不越限。 */
export function recheckVerdict(event: TempEvent, cards: ThresholdCard[]): '维持越限' | '改判不越限' {
  const newest = latestCardFor(cards, event.probe, event.shift)
  if (!newest) return '改判不越限'
  const stillExceeded = event.measures.some(m => m.value > newest.threshold)
  return stillExceeded ? '维持越限' : '改判不越限'
}

/** 当前对该探头当班生效的处置卡（手机调出时判断未越限/越限用）。 */
export function currentCard(cards: ThresholdCard[], probe: string, shift: string, at: string): ThresholdCard | null {
  return cardAt(cards, probe, shift, at)
}
