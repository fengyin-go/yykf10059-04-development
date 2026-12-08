/** 工作台的记录、分页结果与操作回执。 */

export type EntryRow = {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  [field: string]: string | number | boolean
}

export type ModuleMeta = {
  key: string
  name: string
  entity: string
  desc: string
  fields: string[]
  statuses: string[]
  actions: string[]
  actionTargets: Record<string, string>
  hold?: { action: string; source: string; match_field: string; source_status: string; message: string } | null
  metrics: string[]
}

export type PageResult = {
  items: EntryRow[]
  total: number
  page: number
  size: number
}

export type ActionResult = {
  ok: boolean
  message: string
}

export type OverviewResult = {
  cards: { label: string; value: number }[]
  modules: { name: string; created: number; pending: number; abnormal: number }[]
}

/** 离线队列条目 */
export type OfflineQueueItem = {
  id: string
  action: 'create' | 'update' | 'action'
  moduleKey: string
  payload: Record<string, unknown>
  createdAt: number
  retryCount: number
  lastError?: string
}

/** 跨模块关联 */
export type CrossModuleLink = {
  id: string
  sourceModule: string
  sourceId: number
  targetModule: string
  targetId: number
  linkType: string
  createdAt: number
}

/** 巡检进度摘要 */
export type PatrolProgress = {
  routeKey: string
  routeName: string
  totalCheckpoints: number
  completedCheckpoints: number
  totalReadings: number
  abnormalReadings: number
  defectsFound: number
  photosTaken: number
  completionPercent: number
}

/** 网络状态 */
export type NetworkStatus = 'online' | 'offline' | 'reconnecting'

// ── 温度越限事件（连续超温归并） ──

/** 手机/现场上报的单次温度测量 */
export type TempMeasure = {
  /** 采样号：重复提交的去重键，只认首次 */
  sampleNo: string
  /** 探头（测点）名称 */
  probe: string
  /** 温度数值（℃） */
  value: number
  /** 原始测量时分秒 YYYY-MM-DD HH:mm:ss，必须原样带进越限段 */
  measuredAt: string
  /** 采集当班（白班/夜班），成段判定用当班规则 */
  shift: string
  /** 入库时间，迟到记录以此与测量时间区分 */
  receivedAt: string
  /** 来源渠道 */
  source: 'mobile' | 'workbench' | 'seed'
}

/** 被拦截的重复提交留痕 */
export type TempMeasureDuplicate = {
  sampleNo: string
  probe: string
  value: number
  measuredAt: string
  submittedAt: string
  reason: string
}

/** 探头测温卡：每只探头各自保存阈值与生效范围，换卡即换版本 */
export type ThresholdCard = {
  cardNo: string
  probe: string
  threshold: number
  /** 适用班次：全班 / 白班 / 夜班 */
  shift: string
  effectiveFrom: string
  effectiveTo: string | null
  status: '生效中' | '已停用'
  remark: string
  createdAt: string
}

/** 越限段内的测量快照，成段后不可变 */
export type SegmentMeasure = {
  sampleNo: string
  measuredAt: string
  value: number
  threshold: number
  cardNo: string
  shift: string
}

/** 值班员核销签字快照 */
export type EventConfirmation = {
  signRef: string
  confirmer: string
  confirmedAt: string
  result: '确认越限' | '误报核销' | '观察放行'
  note: string
  /** 签字时看到的阈值与测温卡 */
  seenCardNo: string
  seenThreshold: number
  /** 签字时看到的原始测量（采样号+时分秒+温度） */
  seenMeasures: Pick<SegmentMeasure, 'sampleNo' | 'measuredAt' | 'value'>[]
}

/** 阈值更正后的补核签发 */
export type EventRecheck = {
  signRef: string
  rechecker: string
  recheckedAt: string
  reason: string
  oldCardNo: string
  oldThreshold: number
  newCardNo: string
  newThreshold: number
  result: '维持越限' | '改判不越限'
}

/** 越限事件：一段连续超温归并为一条 */
export type TempEvent = {
  /** 段号，交接取回的凭据 */
  segmentNo: string
  probe: string
  shift: string
  startAt: string
  endAt: string
  peakValue: number
  /** 成段时当班测温卡的阈值（快照） */
  threshold: number
  /** 成段时引用的测温卡号（快照，换卡后仍可追溯） */
  cardNo: string
  measures: SegmentMeasure[]
  status: '待处置' | '处置中' | '已核销'
  alertIds: number[]
  confirmation: EventConfirmation | null
  recheck: EventRecheck | null
  /** 阈值更正后领班需要补核的标记 */
  needsRecheck: boolean
  createdAt: string
  updatedAt: string
}

/** 越限事件整体持久化结构 */
export type TempExceedState = {
  measures: TempMeasure[]
  duplicates: TempMeasureDuplicate[]
  cards: ThresholdCard[]
  segments: TempEvent[]
  /** 段被迟到数据重算合并/撤销后，原待办告警留痕 */
  withdrawnAlerts: { segmentNo: string; probe: string; content: string; withdrawnAt: string }[]
  seq: { card: number; segment: number; alert: number; sign: number }
}