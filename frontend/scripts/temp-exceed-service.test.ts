import assert from 'node:assert/strict'

// 固定为东八区，与种子数据的本地时刻保持一致
process.env.TZ = 'Asia/Shanghai'

// 浏览器垫片
const mem = new Map<string, string>()
const storage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
}
;(globalThis as Record<string, unknown>).window = { localStorage: storage, indexedDB: undefined }
;(globalThis as Record<string, unknown>).localStorage = storage

const svc = await import('../src/api/temp-exceed-service')

let passed = 0
function check(name: string, fn: () => void) {
  fn()
  passed += 1
  console.log(`✓ ${name}`)
}

// ── 种子场景 ──
const initial = svc.getState()
check('种子：甲探头昨日87/88迟到记录归并到同一待处置段，冻结旧卡85℃', () => {
  const seg = initial.segments.find(s => s.probe === '出口甲探头' && s.startAt.startsWith('2026-12-07'))
  assert.ok(seg, '应存在12-07的段')
  assert.deepEqual(seg.measures.map(m => m.sampleNo), ['S-A-001', 'S-A-002', 'S-A-003'])
  assert.equal(seg.cardNo, 'CARD-A-0001')
  assert.equal(seg.threshold, 85)
  assert.equal(seg.status, '待处置')
  assert.equal(seg.measures[1].measuredAt, '2026-12-07 10:20:00')
})

check('种子：今天新阈值80℃的段处于处置中（值班员正在核销）', () => {
  const seg = initial.segments.find(s => s.startAt.startsWith('2026-12-08 09:10'))
  assert.ok(seg)
  assert.equal(seg.status, '处置中')
  assert.equal(seg.threshold, 80)
  assert.equal(seg.cardNo, 'CARD-A-0002')
  assert.deepEqual(seg.measures.map(m => m.sampleNo), ['S-A-020', 'S-A-021'])
})

check('种子：地下手机87℃重复提交被留痕，段内只有首次采样S-A-030', () => {
  assert.equal(initial.duplicates.length, 1)
  assert.equal(initial.duplicates[0].sampleNo, 'S-A-030')
  const seg = initial.segments.find(s => s.measures.some(m => m.sampleNo === 'S-A-030'))
  assert.ok(seg)
  assert.equal(seg.measures.filter(m => m.sampleNo === 'S-A-030').length, 1)
  assert.equal(seg.measures[0].measuredAt, '2026-12-08 09:40:00')
})

check('种子：乙探头78℃在新卡90℃下没有任何越限段（处置卡保持未越限）', () => {
  const result = svc.getProbeDisposalCard('出口乙探头', '2026-12-08 09:35:00')
  assert.equal(result.exceeded, false)
  assert.equal(result.card?.cardNo, 'CARD-B-0002')
  assert.equal(result.card.threshold, 90)
  assert.equal(result.lastMeasure?.value, 78)
})

check('种子：乙探头旧段已核销但被标记待补核；甲探头旧段无需补核', () => {
  const b = initial.segments.find(s => s.probe === '出口乙探头' && s.startAt.startsWith('2026-12-06'))
  assert.equal(b.status, '已核销')
  assert.equal(b.needsRecheck, true)
  assert.equal(b.confirmation?.seenThreshold, 75)
  const a = initial.segments.find(s => s.probe === '出口甲探头' && s.startAt.startsWith('2026-12-05'))
  assert.equal(a.needsRecheck, false)
  assert.equal(a.confirmation?.seenMeasures[0].measuredAt, '2026-12-05 14:00:00')
})

// ── 段号取回（夜班交接被打断） ──
check('凭段号可取回待补签处置', () => {
  const todo = svc.listPendingTodos()[0]
  const fetched = svc.getSegmentByNo(todo.segmentNo)
  assert.equal(fetched.segmentNo, todo.segmentNo)
  assert.notEqual(fetched.status, '已核销')
})

// ── 核销一段，待办与镜像同步 ──
const target = svc.listPendingTodos().find(s => s.status === '处置中')!
check('核销段：确认结果回写，段告警镜像同步为已确认，签字快照可找回', () => {
  const result = svc.confirmDisposal({
    segmentNo: target.segmentNo,
    confirmer: '赵值班',
    result: '确认越限',
    note: '降温后恢复',
  })
  assert.equal(result.ok, true)
  const after = svc.getSegmentByNo(target.segmentNo)
  assert.equal(after.status, '已核销')
  assert.equal(after.confirmation?.confirmer, '赵值班')
  assert.equal(after.confirmation?.seenCardNo, 'CARD-A-0002')
  assert.equal(after.confirmation?.seenThreshold, 80)
  const snap = svc.getConfirmationSnapshot(target.segmentNo)
  assert.equal(snap?.seenMeasures.length, 2)

  const all = JSON.parse(storage.getItem('patrol-notes:entries')!)
  const alertRow = all.eventalert.find((r: { 段号: string }) => r.段号 === target.segmentNo)
  assert.equal(alertRow.status, '已确认')
  assert.equal(alertRow.pending, false)
  assert.equal(alertRow.确认人, '赵值班')
  const eventRow = all.tempevent.find((r: { 段号: string }) => r.段号 === target.segmentNo)
  assert.equal(eventRow.处置状态, '已核销')
})

// ── 重复提交只认首次 ──
check('再次上报相同采样号被拦截并留痕，测量流水不增加', () => {
  const before = svc.getState().measures.length
  const result = svc.submitMeasure({
    sampleNo: 'S-A-030', probe: '出口甲探头', value: 87,
    measuredAt: '2026-12-08 09:40:00',
  })
  assert.equal(result.ok, false)
  assert.equal(result.duplicate, true)
  assert.equal(svc.getState().measures.length, before)
  assert.ok(svc.getState().duplicates.length >= 2)
})

// ── 新抄录成段，时分秒带入 ──
check('新超温抄录按当班新卡成段，原始时分秒带进段内', () => {
  const result = svc.submitMeasure({
    sampleNo: 'S-A-090', probe: '出口甲探头', value: 91,
    measuredAt: '2026-12-08 10:15:30',
  })
  assert.equal(result.ok, true)
  const seg = svc.getState().segments.find(s => s.measures.some(m => m.sampleNo === 'S-A-090'))
  assert.ok(seg)
  assert.equal(seg.measures.find(m => m.sampleNo === 'S-A-090')?.measuredAt, '2026-12-08 10:15:30')
  assert.equal(seg.threshold, 80)
  assert.equal(seg.cardNo, 'CARD-A-0002')
})

check('未越限抄录不成段', () => {
  const result = svc.submitMeasure({
    sampleNo: 'S-B-090', probe: '出口乙探头', value: 80,
    measuredAt: '2026-12-08 10:20:00',
  })
  assert.equal(result.ok, true)
  assert.equal(svc.getState().segments.filter(s => s.probe === '出口乙探头' && s.status !== '已核销').length, 0)
  assert.ok(!svc.getState().segments.some(s => s.measures.some(m => m.sampleNo === 'S-B-090')))
})

// ── 迟到记录并入未核销段，段号不变 ──
check('迟到的连续超温并入既有未核销段，段号保持不变', () => {
  const segBefore = svc.getState().segments.find(s => s.startAt.startsWith('2026-12-07 10:05'))!
  const noBefore = segBefore.segmentNo
  const result = svc.submitMeasure({
    sampleNo: 'S-A-005', probe: '出口甲探头', value: 89,
    measuredAt: '2026-12-07 10:22:00',
  })
  assert.equal(result.ok, true)
  const segAfter = svc.getSegmentByNo(noBefore)
  assert.ok(segAfter)
  assert.ok(segAfter.measures.some(m => m.sampleNo === 'S-A-005'))
})

// ── 领班阈值更正，查清补核段并签发 ──
check('发布更宽新卡：已核销旧段按新标注重补核，待办段重新归并并撤销留痕', () => {
  const openBefore = svc.getState().segments.filter(s => s.status !== '已核销').length
  const withdrawnBefore = svc.getState().withdrawnAlerts.length
  const result = svc.publishCard({
    probe: '出口甲探头', threshold: 90, shift: '全班',
    effectiveFrom: '2026-12-08 00:00:00',
    remark: '工艺调整，甲探头阈值放宽到90℃',
  })
  assert.equal(result.ok, true)
  // 12-05 段峰值87，在90℃下不再越限 → 待补核
  const a = svc.getState().segments.find(s => s.startAt.startsWith('2026-12-05'))
  assert.equal(a.needsRecheck, true)
  // 新卡90℃下，只有91℃的段仍成立；其余今日段（82/83、87）被重算撤销
  const todayOpen = svc.getState().segments.filter(s => s.startAt.startsWith('2026-12-08') && s.status !== '已核销')
  assert.deepEqual(todayOpen.map(s => s.peakValue), [91])
  // 撤销段留痕（昨日88℃段也因新卡不再越限而撤销）
  assert.ok(svc.getState().withdrawnAlerts.length >= withdrawnBefore + openBefore - 1)
})

check('补核签发：旧签字仍可还原，补核记录对照新判原因', () => {
  const a = svc.getState().segments.find(s => s.startAt.startsWith('2026-12-05'))
  const result = svc.issueRecheck({
    segmentNo: a.segmentNo, rechecker: '钱领班',
    reason: '甲探头阈值由85℃放宽至90℃，历史87℃按新标准不越限',
  })
  assert.equal(result.ok, true)
  const after = svc.getSegmentByNo(a.segmentNo)
  assert.equal(after.needsRecheck, false)
  assert.equal(after.recheck?.result, '改判不越限')
  assert.equal(after.recheck.oldThreshold, 85)
  assert.equal(after.recheck.newThreshold, 90)
  // 旧签字快照完好
  assert.equal(after.confirmation?.seenThreshold, 85)
  assert.equal(after.confirmation?.seenMeasures[0].value, 86)

  const all = JSON.parse(storage.getItem('patrol-notes:entries')!)
  const recheckRow = all.recheck.find((r: { 段号: string }) => r.段号 === a.segmentNo)
  assert.equal(recheckRow.补核状态, '已补核')
  assert.equal(recheckRow.补核结论, '改判不越限')
})

check('乙探头待补核段补核结论为改判不越限（78℃ vs 新90℃）', () => {
  const b = svc.getState().segments.find(s => s.probe === '出口乙探头' && s.needsRecheck)
  assert.ok(b)
  const result = svc.issueRecheck({
    segmentNo: b.segmentNo, rechecker: '钱领班',
    reason: '乙探头阈值由75℃更正为90℃',
  })
  assert.equal(result.ok, true)
  assert.equal(svc.getSegmentByNo(b.segmentNo).recheck.result, '改判不越限')
})

check('镜像四模块全部落盘且字段完整', () => {
  const all = JSON.parse(storage.getItem('patrol-notes:entries')!)
  assert.ok(all.tempcard.length >= 4)
  assert.ok(all.tempevent.length === svc.getState().segments.length)
  assert.ok(all.eventalert.length >= svc.getState().segments.length)
  assert.ok(all.recheck.length >= 2)
  for (const row of all.tempcard) assert.ok(row.测温卡号 && row.卡片状态)
  for (const row of all.tempevent) assert.ok(row.段号 && row.引用卡号 && row.冻结阈值)
})

check('重置回到示例场景', () => {
  svc.resetAll()
  const state = svc.getState()
  assert.equal(state.duplicates.length, 1)
  assert.equal(state.withdrawnAlerts.length, 0)
  assert.equal(state.segments.find(s => s.probe === '出口乙探头' && s.startAt.startsWith('2026-12-06')).needsRecheck, true)
})

console.log(`\n全部 ${passed} 项服务端到端断言通过`)
