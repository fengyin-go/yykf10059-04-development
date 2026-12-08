import type { EntryRow } from '@/data/types'

export const MODULE = 'tempcard'
export const ENTITY = '测温卡'
export const NAME = '测温卡'
export const OPERATION_TERM = '停用卡片'
export const FIELDS = ['测温卡号', '探头名称', '报警阈值', '适用班次', '生效起', '生效止', '卡片状态', '备注']
export const REQUIRED_FIELDS = ['测温卡号', '探头名称', '报警阈值']
export const STATUS_ORDER = ['生效中', '已停用']
export const ACTION_RULES: Record<string, string> = { 停用卡片: '已停用' }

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
