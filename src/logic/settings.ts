import { storage } from 'webextension-polyfill'
import { DEFAULT_NEW_TAB_THEME_ID, getNewTabThemeById } from '~/newtab/themes'
import { DEFAULT_OMNI_SETTINGS } from '~/omni/constants'
import type { OmniSettings, OmniTheme } from '~/omni/types'

export interface FeishuDestination {
  appId: string
  baseId: string
  tableId: string
}

export interface FeishuConfigItem extends FeishuDestination {
  id: string
  name: string
  appSecret: string
}

export type FeishuTarget = Omit<FeishuConfigItem, 'appSecret'>

export const STORAGE_KEYS = {
  FEISHU_CONFIGS: 'feishu-configs',
  ACTIVE_CONFIG_ID: 'active-config-id',
  LEGACY_FEISHU_CONFIG: 'feishu-config',
  OTHER_SETTINGS: 'other-settings',
  OMNI_SETTINGS: 'omni-settings',
  OMNI_THEME: 'omni-theme',
  NEW_TAB_THEME: 'newtab-theme',
} as const

export const DEFAULT_OTHER_SETTINGS = { recommendCount: 12 }
const BACKUP_VERSION = 2
export const FEISHU_SETTINGS_KEYS = [
  STORAGE_KEYS.FEISHU_CONFIGS,
  STORAGE_KEYS.ACTIVE_CONFIG_ID,
  STORAGE_KEYS.LEGACY_FEISHU_CONFIG,
]
type LegacyConfig = Omit<FeishuConfigItem, 'id' | 'name'>
type BackupConfig = FeishuTarget & { appSecret?: string }

export function readStoredSetting<T>(settings: Record<string, unknown>, key: string, fallback: T): T {
  const value = settings[key]
  if (typeof fallback === 'string')
    return (typeof value === 'string' ? value : fallback) as T
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T
    }
    catch {
      return value as T
    }
  }
  return (value ?? fallback) as T
}

export async function getSettingsFromStorage<T>(key: string, fallback: T): Promise<T> {
  return readStoredSetting(await storage.local.get(key), key, fallback)
}

export function sameFeishuDestination(left: FeishuDestination, right: FeishuDestination): boolean {
  return left.appId === right.appId && left.baseId === right.baseId && left.tableId === right.tableId
}

export function toFeishuTarget({ id, name, appId, baseId, tableId }: FeishuConfigItem): FeishuTarget {
  return { id, name, appId, baseId, tableId }
}

export function hasFeishuCredentials(config: FeishuConfigItem | null): config is FeishuConfigItem {
  return Boolean(config?.appId && config.appSecret && config.baseId && config.tableId)
}

export function resolveFeishuSettings(
  configs: FeishuConfigItem[],
  activeId: string,
  legacy: LegacyConfig | null,
) {
  if (configs.length === 0 && legacy?.appId && legacy.appSecret && legacy.baseId && legacy.tableId) {
    const migrated = { ...legacy, id: 'legacy-feishu-config', name: '当前飞书配置' }
    return { configs: [migrated], active: migrated }
  }
  return { configs, active: configs.find(config => config.id === activeId) ?? null }
}

function readFeishuSettings(settings: Record<string, unknown>) {
  return resolveFeishuSettings(
    readStoredSetting<FeishuConfigItem[]>(settings, STORAGE_KEYS.FEISHU_CONFIGS, []),
    readStoredSetting(settings, STORAGE_KEYS.ACTIVE_CONFIG_ID, ''),
    readStoredSetting<LegacyConfig | null>(settings, STORAGE_KEYS.LEGACY_FEISHU_CONFIG, null),
  )
}

export async function getActiveFeishuConfig(): Promise<FeishuConfigItem | null> {
  return readFeishuSettings(await storage.local.get(FEISHU_SETTINGS_KEYS)).active
}

function feishuSettingsEntries(configs: FeishuConfigItem[], activeId: string) {
  const active = configs.find(config => config.id === activeId)
  const legacy = active && {
    appId: active.appId,
    appSecret: active.appSecret,
    baseId: active.baseId,
    tableId: active.tableId,
  }
  return {
    [STORAGE_KEYS.FEISHU_CONFIGS]: JSON.stringify(configs),
    [STORAGE_KEYS.ACTIVE_CONFIG_ID]: activeId,
    [STORAGE_KEYS.LEGACY_FEISHU_CONFIG]: JSON.stringify(legacy ?? null),
  }
}

export async function saveFeishuSettings(configs: FeishuConfigItem[], activeId: string) {
  await storage.local.set(feishuSettingsEntries(configs, activeId))
}

export async function exportSettings(includeSecrets = false) {
  const settings = await storage.local.get(Object.values(STORAGE_KEYS))
  const { configs, active } = readFeishuSettings(settings)
  return {
    version: BACKUP_VERSION,
    feishuConfigs: configs.map((config): BackupConfig => includeSecrets
      ? {
          ...toFeishuTarget(config),
          appSecret: config.appSecret,
        }
      : toFeishuTarget(config)),
    activeConfigId: active?.id ?? '',
    otherSettings: readStoredSetting(settings, STORAGE_KEYS.OTHER_SETTINGS, DEFAULT_OTHER_SETTINGS),
    omniSettings: readStoredSetting(settings, STORAGE_KEYS.OMNI_SETTINGS, DEFAULT_OMNI_SETTINGS),
    omniTheme: readStoredSetting<OmniTheme>(settings, STORAGE_KEYS.OMNI_THEME, 'light'),
    newTabTheme: readStoredSetting(settings, STORAGE_KEYS.NEW_TAB_THEME, DEFAULT_NEW_TAB_THEME_ID),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function requiredText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function parseConfig(value: unknown): BackupConfig {
  if (!isRecord(value)
    || !requiredText(value.id) || !requiredText(value.name) || !requiredText(value.appId)
    || !requiredText(value.baseId) || !requiredText(value.tableId)
    || (value.appSecret !== undefined && typeof value.appSecret !== 'string')) {
    throw new TypeError('飞书配置缺少必要字段或字段格式错误')
  }
  return {
    id: value.id.trim(),
    name: value.name.trim(),
    appId: value.appId.trim(),
    baseId: value.baseId.trim(),
    tableId: value.tableId.trim(),
    appSecret: value.appSecret,
  }
}

function parseOmniSettings(value: unknown, legacy: boolean): OmniSettings {
  if (legacy && value === undefined)
    return { ...DEFAULT_OMNI_SETTINGS }
  if (!isRecord(value))
    throw new TypeError('Omni 面板配置格式错误')

  const entries = Object.entries(DEFAULT_OMNI_SETTINGS).map(([key, fallback]) => {
    const setting = legacy && value[key] === undefined ? fallback : value[key]
    if (typeof fallback === 'boolean' ? typeof setting !== 'boolean' : !Number.isFinite(setting))
      throw new TypeError('Omni 面板配置不完整或格式错误')
    return [key, setting]
  })
  return Object.fromEntries(entries) as unknown as OmniSettings
}

function parseBackup(value: unknown) {
  if (!isRecord(value) || !Array.isArray(value.feishuConfigs))
    throw new TypeError('缺少飞书配置列表')
  if (value.version !== undefined && value.version !== 1 && value.version !== BACKUP_VERSION)
    throw new TypeError('不支持此配置备份版本')

  const legacy = value.version !== BACKUP_VERSION
  const configs = value.feishuConfigs.map(parseConfig)
  if (new Set(configs.map(config => config.id)).size !== configs.length)
    throw new TypeError('飞书配置 ID 重复')
  if (value.activeConfigId !== undefined && typeof value.activeConfigId !== 'string')
    throw new TypeError('当前飞书配置 ID 格式错误')

  const otherSettings = legacy && value.otherSettings === undefined ? DEFAULT_OTHER_SETTINGS : value.otherSettings
  if (!isRecord(otherSettings) || typeof otherSettings.recommendCount !== 'number'
    || !Number.isInteger(otherSettings.recommendCount) || otherSettings.recommendCount < 1) {
    throw new TypeError('推荐书签数量必须为正整数')
  }
  const omniSettings = parseOmniSettings(value.omniSettings, legacy)
  const omniTheme = legacy && value.omniTheme === undefined ? 'light' : value.omniTheme
  if (omniTheme !== 'light' && omniTheme !== 'dark')
    throw new TypeError('Omni 主题无效')
  const newTabTheme = legacy && value.newTabTheme === undefined ? DEFAULT_NEW_TAB_THEME_ID : value.newTabTheme
  if (typeof newTabTheme !== 'string' || getNewTabThemeById(newTabTheme).id !== newTabTheme)
    throw new TypeError('新标签页主题无效')

  return {
    configs,
    activeId: configs.find(config => config.id === value.activeConfigId)?.id ?? configs[0]?.id ?? '',
    otherSettings: { recommendCount: otherSettings.recommendCount },
    omniSettings,
    omniTheme,
    newTabTheme,
  }
}

export async function importSettings(value: unknown) {
  const backup = parseBackup(value)
  const existing = readFeishuSettings(await storage.local.get(FEISHU_SETTINGS_KEYS))
  const configs = backup.configs.map((config): FeishuConfigItem => ({
    ...config,
    appSecret: config.appSecret ?? existing.configs.find(candidate =>
      candidate.appSecret && sameFeishuDestination(candidate, config),
    )?.appSecret ?? '',
  }))

  await storage.local.set({
    ...feishuSettingsEntries(configs, backup.activeId),
    [STORAGE_KEYS.OTHER_SETTINGS]: JSON.stringify(backup.otherSettings),
    [STORAGE_KEYS.OMNI_SETTINGS]: JSON.stringify(backup.omniSettings),
    [STORAGE_KEYS.OMNI_THEME]: backup.omniTheme,
    [STORAGE_KEYS.NEW_TAB_THEME]: backup.newTabTheme,
  })
  return { missingSecrets: configs.some(config => !config.appSecret) }
}
