import type { EntryRow } from '@/data/types'

export const MODULE = 'tempevent'
export const ENTITY = '越限事件'
export const NAME = '越限事件'
export const OPERATION_TERM = '核销段'
export const FIELDS = ['段号', '探头名称', '采集当班', '越限起', '越限止', '峰值温度', '引用卡号', '冻结阈值', '采样号串', '处置状态', '待补核']
export const REQUIRED_FIELDS = ['段号', '探头名称']
export const STATUS_ORDER = ['待处置', '处置中', '已核销']
export const ACTION_RULES: Record<string, string> = { 开始处置: '处置中', 核销段: '已核销' }

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter(field => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}台账`,
    count: rows.length,
    abnormal: rows.filter(row => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map(status => [status, rows.filter(row => row.status === status).length]),
    ),
  }
}
