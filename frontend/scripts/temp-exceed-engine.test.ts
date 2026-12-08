import assert from 'node:assert/strict'
import {
  buildSegments,
  cardAt,
  dedupeBySampleNo,
  evaluateRecheck,
  recheckVerdict,
  resolveShift,
} from '../src/domain/temp-exceed'
import type { TempMeasure, ThresholdCard } from '../src/data/types'

let passed = 0
function check(name: string, fn: () => void) {
  fn()
  passed += 1
  console.log(`✓ ${name}`)
}

const cards: ThresholdCard[] = [
  { cardNo: 'CARD-A-OLD', probe: '甲', threshold: 85, shift: '全班', effectiveFrom: '2026-11-01 00:00:00', effectiveTo: '2026-12-08 08:00:00', status: '已停用', remark: '', createdAt: '' },
  { cardNo: 'CARD-A-NEW', probe: '甲', threshold: 80, shift: '全班', effectiveFrom: '2026-12-08 08:00:00', effectiveTo: null, status: '生效中', remark: '', createdAt: '' },
  { cardNo: 'CARD-B-OLD', probe: '乙', threshold: 75, shift: '全班', effectiveFrom: '2026-11-01 00:00:00', effectiveTo: '2026-12-08 08:00:00', status: '已停用', remark: '', createdAt: '' },
  { cardNo: 'CARD-B-NEW', probe: '乙', threshold: 90, shift: '全班', effectiveFrom: '2026-12-08 08:00:00', effectiveTo: null, status: '生效中', remark: '', createdAt: '' },
]

function m(sampleNo: string, probe: string, value: number, measuredAt: string, receivedAt = measuredAt): TempMeasure {
  return { sampleNo, probe, value, measuredAt, shift: resolveShift(measuredAt), receivedAt, source: 'mobile' }
}

check('白班/夜班按时间边界解析', () => {
  assert.equal(resolveShift('2026-12-07 07:59:59'), '夜班')
  assert.equal(resolveShift('2026-12-07 08:00:00'), '白班')
  assert.equal(resolveShift('2026-12-07 19:59:59'), '白班')
  assert.equal(resolveShift('2026-12-07 20:00:00'), '夜班')
})

check('同一采样号重复提交只认首次', () => {
  const unique = dedupeBySampleNo([
    m('S1', '甲', 87, '2026-12-08 09:40:00', '2026-12-08 09:41:00'),
    m('S1', '甲', 87, '2026-12-08 09:40:00', '2026-12-08 09:43:00'),
  ])
  assert.equal(unique.length, 1)
  assert.equal(unique[0].receivedAt, '2026-12-08 09:41:00')
})

check('甲探头87、88连续两次抄录归并为同一段，且原始时分秒带入', () => {
  const segs = buildSegments([
    m('S1', '甲', 87, '2026-12-07 10:20:00', '2026-12-08 07:40:00'),
    m('S2', '甲', 88, '2026-12-07 10:35:00', '2026-12-08 07:40:00'),
  ], cards)
  assert.equal(segs.length, 1)
  assert.deepEqual(segs[0].measures.map(x => x.sampleNo), ['S1', 'S2'])
  assert.equal(segs[0].cardNo, 'CARD-A-OLD')
  assert.equal(segs[0].threshold, 85)
  assert.equal(segs[0].startAt, '2026-12-07 10:20:00')
  assert.equal(segs[0].endAt, '2026-12-07 10:35:00')
  assert.equal(segs[0].measures[1].measuredAt, '2026-12-07 10:35:00')
  assert.equal(segs[0].peakValue, 88)
})

check('中间出现未越限抄录即断段', () => {
  const segs = buildSegments([
    m('S1', '甲', 86, '2026-12-07 10:05:00'),
    m('S2', '甲', 84, '2026-12-07 10:50:00'),
    m('S3', '甲', 87, '2026-12-07 11:05:00'),
  ], cards)
  assert.equal(segs.length, 2)
})

check('乙探头78℃在新卡90℃下不成段（保持未越限）', () => {
  const segs = buildSegments([m('B1', '乙', 78, '2026-12-08 09:30:00')], cards)
  assert.equal(segs.length, 0)
  const card = cardAt(cards, '乙', '白班', '2026-12-08 09:30:00')
  assert.equal(card?.cardNo, 'CARD-B-NEW')
})

check('乙探头78℃在旧卡75℃下成段（迟到/历史判定还原当班卡）', () => {
  const segs = buildSegments([m('B0', '乙', 78, '2026-12-06 15:00:00')], cards)
  assert.equal(segs.length, 1)
  assert.equal(segs[0].cardNo, 'CARD-B-OLD')
  assert.equal(segs[0].threshold, 75)
})

check('跨班换标准：换卡时点两侧各成一段并冻结各自卡号', () => {
  const segs = buildSegments([
    m('A1', '甲', 86, '2026-12-07 19:50:00'),
    m('A2', '甲', 82, '2026-12-08 09:10:00'),
  ], cards)
  assert.equal(segs.length, 2)
  assert.equal(segs[0].cardNo, 'CARD-A-OLD')
  assert.equal(segs[1].cardNo, 'CARD-A-NEW')
  assert.equal(segs[1].threshold, 80)
})

check('迟到记录进入后，同段吸收新采样而段号身份（起始采样号）不变', () => {
  const before = buildSegments([m('A1', '甲', 86, '2026-12-07 10:05:00')], cards)
  const after = buildSegments([
    m('A1', '甲', 86, '2026-12-07 10:05:00'),
    m('A2', '甲', 87, '2026-12-07 10:20:00', '2026-12-08 07:40:00'),
  ], cards)
  assert.equal(before.length, 1)
  assert.equal(after.length, 1)
  assert.equal(after[0].measures[0].sampleNo, before[0].measures[0].sampleNo)
  assert.equal(after[0].measures.length, 2)
})

check('阈值更正后已核销段可被标记补核，并给出改判结论', () => {
  const oldSeg = buildSegments([
    m('B0', '乙', 77, '2026-12-06 15:00:00'),
    m('B1', '乙', 78, '2026-12-06 15:15:00'),
  ], cards)[0]
  const frozen = {
    ...oldSeg,
    segmentNo: 'SEG-X', status: '已核销', alertIds: [], confirmation: null,
    recheck: null, needsRecheck: false, createdAt: '', updatedAt: '',
  }
  assert.equal(evaluateRecheck(frozen, cards), true)
  assert.equal(recheckVerdict(frozen, cards), '改判不越限')

  const frozenA = {
    ...buildSegments([m('A0', '甲', 86, '2026-12-05 14:00:00')], cards)[0],
    segmentNo: 'SEG-Y', status: '已核销', alertIds: [], confirmation: null,
    recheck: null, needsRecheck: false, createdAt: '', updatedAt: '',
  }
  assert.equal(evaluateRecheck(frozenA, cards), false)
  assert.equal(recheckVerdict(frozenA, cards), '维持越限')
})

check('夜班跨零点当班解析与成段', () => {
  const segs = buildSegments([
    m('N1', '甲', 86, '2026-12-08 23:50:00'),
    m('N2', '甲', 87, '2026-12-09 00:30:00'),
  ], cards)
  assert.equal(segs.length, 1)
  assert.equal(segs[0].shift, '夜班')
  assert.deepEqual(segs[0].measures.map(x => x.sampleNo), ['N1', 'N2'])
})

console.log(`\n全部 ${passed} 项引擎断言通过`)
