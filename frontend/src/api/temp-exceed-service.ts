import {
  loadTempExceedState,
  resetTempExceedState,
  saveTempExceedState,
} from '@/data/temp-exceed-store'
import { allRowsSync, saveRowsSync } from '@/data/local-store'
import type {
  ActionResult,
  EntryRow,
  EventConfirmation,
  EventRecheck,
  TempEvent,
  TempExceedState,
  TempMeasure,
  ThresholdCard,
} from '@/data/types'
import {
  buildSegments,
  cardAt,
  currentCard,
  evaluateRecheck,
  latestCardFor,
  recheckVerdict,
  resolveShift,
  segmentNoFor,
} from '@/domain/temp-exceed'

/**
 * 越限事件服务：手机抄录 → 当班测温卡判定 → 连续超温归并成段
 * → 段告警待办随确认结果更新 → 阈值更正补核。
 * 专用 state 是事实源，通用模块表（tempevent/eventalert/tempcard/recheck）为镜像。
 */

function now(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19)
}

function stateOr(partial?: TempExceedState): TempExceedState {
  return partial ?? loadTempExceedState()
}

function commit(state: TempExceedState): void {
  saveTempExceedState(state)
  mirrorToWorkbench(state)
}

// ── 通用模块表镜像 ──

function alertLevel(peak: number, threshold: number): string {
  if (peak > threshold * 1.5) return '严重'
  return '重要'
}

function mirrorToWorkbench(state: TempExceedState): void {
  const all = allRowsSync()

  // 测温卡
  const cardRows: EntryRow[] = state.cards.map((card, index) => ({
    id: index + 1,
    status: card.status === '生效中' ? '生效中' : '已停用',
    pending: card.status === '生效中',
    abnormal: false,
    测温卡号: card.cardNo,
    探头名称: card.probe,
    报警阈值: String(card.threshold),
    适用班次: card.shift,
    生效起: card.effectiveFrom,
    生效止: card.effectiveTo ?? '长期有效',
    卡片状态: card.status,
    备注: card.remark,
  }))

  // 越限事件（段）
  const eventRows: EntryRow[] = state.segments.map((seg, index) => ({
    id: index + 1,
    status: seg.status,
    pending: seg.status !== '已核销',
    abnormal: seg.status !== '已核销' || seg.needsRecheck,
    段号: seg.segmentNo,
    探头名称: seg.probe,
    采集当班: seg.shift,
    越限起: seg.startAt,
    越限止: seg.endAt,
    峰值温度: String(seg.peakValue),
    引用卡号: seg.cardNo,
    冻结阈值: String(seg.threshold),
    采样号串: seg.measures.map(m => m.sampleNo).join(','),
    处置状态: seg.status,
    待补核: seg.needsRecheck ? '是' : '否',
  }))

  // 段告警待办：每段一条，状态随段的确认结果更新
  const activeAlertRows: EntryRow[] = []
  state.segments.forEach((seg, index) => {
    const status =
      seg.status === '已核销' ? '已确认' : seg.status === '处置中' ? '处置中' : '待确认'
    activeAlertRows.push({
      id: index + 1,
      status,
      pending: seg.status !== '已核销',
      abnormal: seg.status !== '已核销',
      段号: seg.segmentNo,
      告警级别: alertLevel(seg.peakValue, seg.threshold),
      告警内容: `${seg.probe}${seg.shift}连续超温成段（${seg.measures.length}次抄录），峰值${seg.peakValue}℃，当班卡${seg.cardNo}阈值${seg.threshold}℃`,
      涉及设备: seg.probe,
      处置状态: status,
      推送人员: '系统归并',
      确认人: seg.confirmation?.confirmer ?? '',
      采样号串: seg.measures.map(m => m.sampleNo).join(','),
    })
  })
  // 重建时被合并/撤销的段，其待办留痕为已撤回
  state.withdrawnAlerts.forEach((item, index) => {
    activeAlertRows.push({
      id: state.segments.length + index + 1,
      status: '已撤回',
      pending: false,
      abnormal: true,
      段号: item.segmentNo,
      告警级别: '重要',
      告警内容: `${item.content}（段已被迟到记录重新归并，待办撤销）`,
      涉及设备: item.probe,
      处置状态: '已撤回',
      推送人员: '系统归并',
      确认人: '',
      采样号串: '',
    })
  })

  // 阈值补核
  const recheckRows: EntryRow[] = state.segments
    .filter(seg => seg.needsRecheck || seg.recheck)
    .map((seg, index) => ({
      id: index + 1,
      status: seg.recheck ? '已补核' : '待补核',
      pending: !seg.recheck,
      abnormal: !seg.recheck,
      段号: seg.segmentNo,
      探头名称: seg.probe,
      旧卡号: seg.confirmation?.seenCardNo ?? seg.cardNo,
      旧阈值: String(seg.confirmation?.seenThreshold ?? seg.threshold),
      补核原因: seg.recheck?.reason ?? '阈值更正后新卡重判与旧签结果不一致',
      补核状态: seg.recheck ? '已补核' : '待补核',
      补核结论: seg.recheck?.result ?? '',
      补核人: seg.recheck?.rechecker ?? '',
    }))

  saveRowsSync('tempcard', cardRows)
  saveRowsSync('tempevent', eventRows)
  saveRowsSync('eventalert', activeAlertRows)
  saveRowsSync('recheck', recheckRows)
}

// ── 查询 ──

export function getState(): TempExceedState {
  return loadTempExceedState()
}

export function listMeasures(): TempMeasure[] {
  return getState().measures
}

export function listDuplicates() {
  return getState().duplicates
}

export function listCards(): ThresholdCard[] {
  return getState().cards
}

export function listSegments(): TempEvent[] {
  return getState().segments
}

export function listPendingTodos(): TempEvent[] {
  // 值班员的告警待办：待处置 + 处置中（含夜班交接后凭段号取回）
  return getState().segments.filter(s => s.status !== '已核销')
}

export function getSegmentByNo(segmentNo: string): TempEvent | undefined {
  return getState().segments.find(s => s.segmentNo === segmentNo)
}

/** 手机从探头调出处置卡：同时给出当前卡与该探头最新测量的越限结论。 */
export function getProbeDisposalCard(
  probe: string,
  at: string = now(),
): { card: ThresholdCard | null; shift: string; lastMeasure: TempMeasure | null; exceeded: boolean } {
  const state = getState()
  const shift = resolveShift(at)
  const card = currentCard(state.cards, probe, shift, at)
  const probeMeasures = state.measures
    .filter(m => m.probe === probe)
    .sort((a, b) => (b.measuredAt < a.measuredAt ? -1 : 1))
  const lastMeasure = probeMeasures[0] ?? null
  const exceeded = card !== null && lastMeasure !== null && lastMeasure.value > card.threshold
  return { card, shift, lastMeasure, exceeded }
}

/** 已确认的告警找回当时引用的原始测量和阈值（签字快照）。 */
export function getConfirmationSnapshot(segmentNo: string): EventConfirmation | null {
  return getSegmentByNo(segmentNo)?.confirmation ?? null
}

// ── 手机抄录：重复提交只认首次采样号，原始时分秒带进越限段 ──

export function submitMeasure(input: {
  sampleNo: string
  probe: string
  value: number
  measuredAt: string
  source?: TempMeasure['source']
}): ActionResult & { duplicate?: boolean } {
  const state = getState()
  const sampleNo = input.sampleNo.trim()
  if (!sampleNo || !input.probe.trim()) return { ok: false, message: '采样号和探头名称必填' }
  if (!input.measuredAt) return { ok: false, message: '测量时间（时分秒）必填' }
  if (Number.isNaN(input.value)) return { ok: false, message: '温度数值无效' }

  const submittedAt = now()
  const existing = state.measures.find(m => m.sampleNo === sampleNo)
  if (existing) {
    state.duplicates.push({
      sampleNo,
      probe: existing.probe,
      value: existing.value,
      measuredAt: existing.measuredAt,
      submittedAt,
      reason: `采样号${sampleNo}已存在（首次测量${existing.measuredAt}/${existing.value}℃），重复提交只认首次采样`,
    })
    commit(state)
    return { ok: false, duplicate: true, message: `重复提交被拦截：采样号${sampleNo}只认首次采样` }
  }

  const measure: TempMeasure = {
    sampleNo,
    probe: input.probe.trim(),
    value: input.value,
    measuredAt: input.measuredAt,
    shift: resolveShift(input.measuredAt),
    receivedAt: submittedAt,
    source: input.source ?? 'mobile',
  }
  state.measures.push(measure)
  const result = reconcileSegments(state)
  commit(state)
  const card = cardAt(state.cards, measure.probe, measure.shift, measure.measuredAt)
  if (!card) return { ok: true, message: `采样${sampleNo}已登记，该探头当班暂无生效测温卡，未成段` }
  if (measure.value <= card.threshold) {
    return { ok: true, message: `采样${sampleNo}：${measure.value}℃未超过卡${card.cardNo}阈值${card.threshold}℃，未成段` }
  }
  const seg = result.updated.find(s => s.measures.some(m => m.sampleNo === sampleNo))
  return {
    ok: true,
    message: seg
      ? `采样${sampleNo}已归入越限段${seg.segmentNo}，测量时分秒${measure.measuredAt}已带入段内`
      : `采样${sampleNo}已登记`,
  }
}

// ── 测温卡：每只探头分别保存阈值和生效范围 ──

export function publishCard(input: {
  probe: string
  threshold: number
  shift?: string
  effectiveFrom?: string
  remark?: string
}): ActionResult {
  const state = getState()
  if (!input.probe.trim()) return { ok: false, message: '探头名称必填' }
  if (Number.isNaN(input.threshold)) return { ok: false, message: '报警阈值无效' }

  const effectiveFrom = input.effectiveFrom ?? now()
  const shift = input.shift ?? '全班'
  state.cards
    .filter(c => c.probe === input.probe && c.shift === shift && c.status === '生效中')
    .forEach(c => {
      c.status = '已停用'
      c.effectiveTo = effectiveFrom
    })

  state.seq.card += 1
  const cardNo = `CARD-${input.probe.includes('甲') ? 'A' : input.probe.includes('乙') ? 'B' : 'X'}-${String(state.seq.card).padStart(4, '0')}`
  const card: ThresholdCard = {
    cardNo,
    probe: input.probe.trim(),
    threshold: input.threshold,
    shift,
    effectiveFrom,
    effectiveTo: null,
    status: '生效中',
    remark: input.remark ?? `阈值更正为${input.threshold}℃`,
    createdAt: now(),
  }
  state.cards.push(card)

  // 领班收到阈值更正：查清哪些已核销段按新卡需要补核
  const flagged: string[] = []
  state.segments
    .filter(s => s.probe === card.probe && s.status === '已核销' && !s.recheck)
    .forEach(seg => {
      if (evaluateRecheck(seg, state.cards)) {
        seg.needsRecheck = true
        flagged.push(seg.segmentNo)
      }
    })

  // 待处置/处置中段按新的当班规则重新归并（已核销段保持冻结）
  reconcileSegments(state)
  commit(state)
  return {
    ok: true,
    message: flagged.length
      ? `新卡${cardNo}已生效；需补核的段：${flagged.join('、')}`
      : `新卡${cardNo}已生效，暂无需要补核的段`,
  }
}

// ── 处置流转：待办随每段的确认结果更新 ──

export function startDisposal(segmentNo: string): ActionResult {
  const state = getState()
  const seg = state.segments.find(s => s.segmentNo === segmentNo)
  if (!seg) return { ok: false, message: `没有段号为${segmentNo}的越限段` }
  if (seg.status === '已核销') return { ok: false, message: '该段已核销，不能重复处置' }
  seg.status = '处置中'
  seg.updatedAt = now()
  commit(state)
  return { ok: true, message: `段${segmentNo}进入处置中，待办保留给值班员` }
}

export function confirmDisposal(input: {
  segmentNo: string
  confirmer: string
  result: EventConfirmation['result']
  note?: string
}): ActionResult {
  const state = getState()
  const seg = state.segments.find(s => s.segmentNo === input.segmentNo)
  if (!seg) return { ok: false, message: `没有段号为${input.segmentNo}的越限段` }
  if (seg.status === '已核销') return { ok: false, message: '该段已核销' }
  if (!input.confirmer.trim()) return { ok: false, message: '核销值班员必填' }

  state.seq.sign += 1
  const confirmation: EventConfirmation = {
    signRef: `SIGN-${String(state.seq.sign).padStart(4, '0')}`,
    confirmer: input.confirmer.trim(),
    confirmedAt: now(),
    result: input.result,
    note: input.note ?? '',
    seenCardNo: seg.cardNo,
    seenThreshold: seg.threshold,
    seenMeasures: seg.measures.map(m => ({
      sampleNo: m.sampleNo,
      measuredAt: m.measuredAt,
      value: m.value,
    })),
  }
  seg.confirmation = confirmation
  seg.status = '已核销'
  seg.updatedAt = now()
  commit(state)
  return { ok: true, message: `段${input.segmentNo}已核销（${input.result}），签字${confirmation.signRef}冻结当时温度与阈值` }
}

// ── 补核签发：旧签字可还原，补核后可对照新判原因 ──

export function issueRecheck(input: {
  segmentNo: string
  rechecker: string
  reason: string
}): ActionResult {
  const state = getState()
  const seg = state.segments.find(s => s.segmentNo === input.segmentNo)
  if (!seg) return { ok: false, message: `没有段号为${input.segmentNo}的越限段` }
  if (!seg.confirmation) return { ok: false, message: '该段尚未核销，没有旧签字可对照' }
  if (seg.recheck) return { ok: false, message: '该段已完成补核' }
  if (!input.rechecker.trim() || !input.reason.trim()) {
    return { ok: false, message: '补核人和补核原因必填' }
  }

  const newestCard = latestCardFor(state.cards, seg.probe, seg.shift)
  const verdict = recheckVerdict(seg, state.cards)
  state.seq.sign += 1
  const recheck: EventRecheck = {
    signRef: `SIGN-${String(state.seq.sign).padStart(4, '0')}`,
    rechecker: input.rechecker.trim(),
    recheckedAt: now(),
    reason: input.reason.trim(),
    oldCardNo: seg.confirmation.seenCardNo,
    oldThreshold: seg.confirmation.seenThreshold,
    newCardNo: newestCard?.cardNo ?? seg.cardNo,
    newThreshold: newestCard?.threshold ?? seg.threshold,
    result: verdict,
  }
  seg.recheck = recheck
  seg.needsRecheck = false
  seg.updatedAt = now()
  commit(state)
  return { ok: true, message: `段${input.segmentNo}补核完成：${verdict}（旧${recheck.oldCardNo}/${recheck.oldThreshold}℃ → 新${recheck.newCardNo}/${recheck.newThreshold}℃）` }
}

// ── 归并重建：迟到记录进入后，只重算未核销段，已核销段冻结 ──

function reconcileSegments(state: TempExceedState): { updated: TempEvent[] } {
  const frozen = state.segments.filter(s => s.status === '已核销')
  const rebuilt = buildSegments(state.measures, state.cards)
  const keyOf = (probe: string, firstSample: string) => `${probe}|${firstSample}`
  const rebuiltKeys = new Set(rebuilt.map(b => keyOf(b.probe, b.measures[0].sampleNo)))

  // 已核销段（含待补核/已补核）无条件冻结：重算结果仍在的跳过重建，被新数据拆散的孤儿段也原样保留
  const rebuiltKeySet = new Set(rebuiltKeys)
  const keptFrozen = frozen.filter(s => rebuiltKeySet.has(keyOf(s.probe, s.measures[0].sampleNo)))
  const orphanFrozen = frozen.filter(s => !rebuiltKeySet.has(keyOf(s.probe, s.measures[0].sampleNo)))
  const kept: TempEvent[] = []

  rebuilt.forEach(built => {
    const key = keyOf(built.probe, built.measures[0].sampleNo)
    if (keptFrozen.some(s => keyOf(s.probe, s.measures[0].sampleNo) === key)) return

    const old = state.segments.find(
      s => s.status !== '已核销' && keyOf(s.probe, s.measures[0].sampleNo) === key,
    )
    if (old) {
      // 同一段吸收迟到的新抄录：段号与待办身份不变
      old.measures = built.measures.map(m => ({ ...m }))
      old.startAt = built.startAt
      old.endAt = built.endAt
      old.peakValue = built.peakValue
      old.threshold = built.threshold
      old.cardNo = built.cardNo
      old.shift = built.shift
      old.updatedAt = now()
      kept.push(old)
    } else {
      state.seq.segment += 1
      const segmentNo = segmentNoFor(state.seq.segment, built.probe, built.measures[0].sampleNo)
      kept.push({
        segmentNo,
        probe: built.probe,
        shift: built.shift,
        startAt: built.startAt,
        endAt: built.endAt,
        peakValue: built.peakValue,
        threshold: built.threshold,
        cardNo: built.cardNo,
        measures: built.measures.map(m => ({ ...m })),
        status: '待处置',
        alertIds: [],
        confirmation: null,
        recheck: null,
        needsRecheck: false,
        createdAt: now(),
        updatedAt: now(),
      })
    }
  })

  // 被合并/撤销的未核销旧段：待办撤回留痕（已核销的孤儿段不撤销）
  const keptNos = new Set([...keptFrozen, ...orphanFrozen, ...kept].map(s => s.segmentNo))
  state.segments
    .filter(s => s.status !== '已核销' && !keptNos.has(s.segmentNo))
    .forEach(dropped => {
      state.withdrawnAlerts.push({
        segmentNo: dropped.segmentNo,
        probe: dropped.probe,
        content: `${dropped.probe}段峰值${dropped.peakValue}℃`,
        withdrawnAt: now(),
      })
    })

  state.segments = [...keptFrozen, ...orphanFrozen, ...kept].sort((a, b) => (a.startAt < b.startAt ? -1 : 1))
  return { updated: kept }
}

export function rebuildSegments(): ActionResult {
  const state = getState()
  const result = reconcileSegments(state)
  commit(state)
  return { ok: true, message: `已按当班规则重新归并，当前有效越限段${result.updated.length}段（已核销段保持冻结）` }
}

export function resetAll(): ActionResult {
  resetTempExceedState()
  mirrorToWorkbench(loadTempExceedState())
  return { ok: true, message: '越限事件数据已重置为示例场景' }
}

// 模块加载即把专用 state 幂等镜像到通用模块表，保证工作台直接访问四个镜像模块也有数据
if (typeof window !== 'undefined' && window.localStorage) {
  mirrorToWorkbench(loadTempExceedState())
}
