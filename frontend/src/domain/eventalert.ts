import type { EntryRow } from '@/data/types'

export const MODULE = 'eventalert'
export const ENTITY = '段告警'
export const NAME = '段告警待办'
export const OPERATION_TERM = '确认告警'
export const FIELDS = ['段号', '告警级别', '告警内容', '涉及设备', '处置状态', '推送人员', '确认人', '采样号串']
export const REQUIRED_FIELDS = ['段号', '告警级别', '告警内容']
export const STATUS_ORDER = ['待确认', '处置中', '已确认', '已撤回']
export const ACTION_RULES: Record<string, string> = { 确认告警: '已确认', 撤回记录: '已撤回' }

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
