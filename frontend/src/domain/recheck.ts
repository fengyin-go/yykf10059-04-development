import type { EntryRow } from '@/data/types'

export const MODULE = 'recheck'
export const ENTITY = '阈值补核'
export const NAME = '阈值补核'
export const OPERATION_TERM = '签发补核'
export const FIELDS = ['段号', '探头名称', '旧卡号', '旧阈值', '补核原因', '补核状态', '补核结论', '补核人']
export const REQUIRED_FIELDS = ['段号', '旧卡号']
export const STATUS_ORDER = ['待补核', '已补核']
export const ACTION_RULES: Record<string, string> = { 签发补核: '已补核' }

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
