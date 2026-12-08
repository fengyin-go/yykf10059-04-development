import type {
  TempEvent,
  TempExceedState,
  TempMeasure,
  TempMeasureDuplicate,
  ThresholdCard,
} from './types'
import { buildSegments, segmentNoFor } from '@/domain/temp-exceed'

/**
 * 越限事件独立持久化：与通用台账分开存放，
 * 手机抄录、测温卡、越限段、签字/补核全部留在本 state，
 * 再由 service 镜像到通用模块表。
 */
const STORAGE_KEY = 'patrol-notes:temp-exceed'

function now(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19)
}

function measure(
  sampleNo: string,
  probe: string,
  value: number,
  measuredAt: string,
  receivedAt: string,
  source: TempMeasure['source'] = 'seed',
): TempMeasure {
  return { sampleNo, probe, value, measuredAt, shift: measuredAt.slice(11, 16) >= '08:00' && measuredAt.slice(11, 16) < '20:00' ? '白班' : '夜班', receivedAt, source }
}

function buildSeedState(): TempExceedState {
  const cards: ThresholdCard[] = [
    {
      cardNo: 'CARD-A-0001',
      probe: '出口甲探头',
      threshold: 85,
      shift: '全班',
      effectiveFrom: '2026-11-01 00:00:00',
      effectiveTo: '2026-12-08 08:00:00',
      status: '已停用',
      remark: '旧测温卡：阈值85℃，昨日甲探头当班判定依据',
      createdAt: '2026-11-01 00:00:00',
    },
    {
      cardNo: 'CARD-A-0002',
      probe: '出口甲探头',
      threshold: 80,
      shift: '全班',
      effectiveFrom: '2026-12-08 08:00:00',
      effectiveTo: null,
      status: '生效中',
      remark: '阈值更正卡：新阈值80℃，今天起按新卡开报警',
      createdAt: '2026-12-08 07:50:00',
    },
    {
      cardNo: 'CARD-B-0001',
      probe: '出口乙探头',
      threshold: 75,
      shift: '全班',
      effectiveFrom: '2026-11-01 00:00:00',
      effectiveTo: '2026-12-08 08:00:00',
      status: '已停用',
      remark: '旧测温卡：阈值75℃（已更正）',
      createdAt: '2026-11-01 00:00:00',
    },
    {
      cardNo: 'CARD-B-0002',
      probe: '出口乙探头',
      threshold: 90,
      shift: '全班',
      effectiveFrom: '2026-12-08 08:00:00',
      effectiveTo: null,
      status: '生效中',
      remark: '阈值更正卡：新阈值90℃，78℃保持未越限',
      createdAt: '2026-12-08 07:50:00',
    },
  ]

  const measures: TempMeasure[] = [
    // 出口甲探头：昨天（12-07）越过85℃的连续抄录，其中87/88为今天才到的迟到记录
    measure('S-A-001', '出口甲探头', 86, '2026-12-07 10:05:00', '2026-12-07 10:06:00'),
    measure('S-A-002', '出口甲探头', 87, '2026-12-07 10:20:00', '2026-12-08 07:40:00'),
    measure('S-A-003', '出口甲探头', 88, '2026-12-07 10:35:00', '2026-12-08 07:40:00'),
    measure('S-A-004', '出口甲探头', 84, '2026-12-07 10:50:00', '2026-12-07 10:51:00'),
    // 出口甲探头：12-05 已核销的历史段（签字可还原当时85℃阈值）
    measure('S-A-010', '出口甲探头', 86, '2026-12-05 14:00:00', '2026-12-05 14:01:00'),
    measure('S-A-011', '出口甲探头', 87, '2026-12-05 14:15:00', '2026-12-05 14:16:00'),
    // 出口甲探头：今天按新阈值80℃报警，值班员正在核销其中一段
    measure('S-A-020', '出口甲探头', 82, '2026-12-08 09:10:00', '2026-12-08 09:11:00', 'mobile'),
    measure('S-A-021', '出口甲探头', 83, '2026-12-08 09:25:00', '2026-12-08 09:26:00', 'mobile'),
    measure('S-A-022', '出口甲探头', 79, '2026-12-08 09:32:00', '2026-12-08 09:33:00', 'mobile'),
    // 地下手机87℃发了两遍：S-A-030 首次采样号入段，第二次进重复留痕
    measure('S-A-030', '出口甲探头', 87, '2026-12-08 09:40:00', '2026-12-08 09:41:00', 'mobile'),
    // 出口乙探头：78℃在新卡90℃下保持未越限
    measure('S-B-001', '出口乙探头', 78, '2026-12-08 09:30:00', '2026-12-08 09:31:00', 'mobile'),
    // 出口乙探头：12-06 按旧卡75℃核销的段，换90℃卡后需要领班补核
    measure('S-B-010', '出口乙探头', 77, '2026-12-06 15:00:00', '2026-12-06 15:01:00'),
    measure('S-B-011', '出口乙探头', 78, '2026-12-06 15:15:00', '2026-12-06 15:16:00'),
  ]

  const duplicates: TempMeasureDuplicate[] = [
    {
      sampleNo: 'S-A-030',
      probe: '出口甲探头',
      value: 87,
      measuredAt: '2026-12-08 09:40:00',
      submittedAt: '2026-12-08 09:43:00',
      reason: '地下手机重复提交，采样号S-A-030已存在，只认首次采样',
    },
  ]

  const built = buildSegments(measures, cards)
  let seqSegment = 0
  const segments: TempEvent[] = built.map(seg => {
    seqSegment += 1
    const base: TempEvent = {
      segmentNo: segmentNoFor(seqSegment, seg.probe, seg.measures[0].sampleNo),
      probe: seg.probe,
      shift: seg.shift,
      startAt: seg.startAt,
      endAt: seg.endAt,
      peakValue: seg.peakValue,
      threshold: seg.threshold,
      cardNo: seg.cardNo,
      measures: seg.measures.map(m => ({ ...m })),
      status: '待处置',
      alertIds: [],
      confirmation: null,
      recheck: null,
      needsRecheck: false,
      createdAt: now(),
      updatedAt: now(),
    }
    return base
  })

  const findSegment = (probe: string, firstSample: string) =>
    segments.find(s => s.probe === probe && s.measures[0]?.sampleNo === firstSample)

  // 12-05 甲探头历史段：已核销，签字快照冻结当时的温度与85℃阈值
  const confirmedA = findSegment('出口甲探头', 'S-A-010')
  if (confirmedA) {
    confirmedA.status = '已核销'
    confirmedA.confirmation = {
      signRef: 'SIGN-0001',
      confirmer: '王值班',
      confirmedAt: '2026-12-05 15:30:00',
      result: '确认越限',
      note: '现场降温处理后复核正常，按85℃旧卡核销',
      seenCardNo: 'CARD-A-0001',
      seenThreshold: 85,
      seenMeasures: confirmedA.measures.map(m => ({ sampleNo: m.sampleNo, measuredAt: m.measuredAt, value: m.value })),
    }
  }

  // 今天新卡80℃报警的第一段：值班员正在核销（处置中）
  const disposing = findSegment('出口甲探头', 'S-A-020')
  if (disposing) disposing.status = '处置中'

  // 12-06 乙探头历史段：旧卡75℃核销，换90℃卡后78℃不再越限，等待领班补核
  const confirmedB = findSegment('出口乙探头', 'S-B-010')
  if (confirmedB) {
    confirmedB.status = '已核销'
    confirmedB.needsRecheck = true
    confirmedB.confirmation = {
      signRef: 'SIGN-0002',
      confirmer: '李值班',
      confirmedAt: '2026-12-06 15:40:00',
      result: '确认越限',
      note: '按当时75℃测温卡判定越限并处置',
      seenCardNo: 'CARD-B-0001',
      seenThreshold: 75,
      seenMeasures: confirmedB.measures.map(m => ({ sampleNo: m.sampleNo, measuredAt: m.measuredAt, value: m.value })),
    }
  }

  return {
    measures,
    duplicates,
    cards,
    segments,
    withdrawnAlerts: [],
    seq: { card: 4, segment: seqSegment, alert: 0, sign: 2 },
  }
}

export function loadTempExceedState(): TempExceedState {
  if (typeof window === 'undefined' || !window.localStorage) return buildSeedState()
  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    const seed = buildSeedState()
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed))
    return seed
  }
  try {
    return JSON.parse(raw) as TempExceedState
  } catch {
    const seed = buildSeedState()
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed))
    return seed
  }
}

export function saveTempExceedState(state: TempExceedState): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

export function resetTempExceedState(): TempExceedState {
  const seed = buildSeedState()
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed))
  }
  return seed
}

export function tempExceedStorageKey(): string {
  return STORAGE_KEY
}
