import { beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEYS, exportSettings, getActiveFeishuConfig, importSettings } from '../logic/settings'

const localStorage = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }))
vi.mock('webextension-polyfill', () => ({ storage: { local: localStorage } }))

const work = {
  id: '123',
  name: '工作',
  appId: 'work-app',
  appSecret: 'test-work-secret',
  baseId: 'work-base',
  tableId: 'work-table',
}

const personal = {
  id: 'personal',
  name: '个人',
  appId: 'personal-app',
  baseId: 'personal-base',
  tableId: 'personal-table',
}

describe('settings backups', () => {
  let settings: Record<string, unknown>

  beforeEach(() => {
    vi.clearAllMocks()
    settings = {
      [STORAGE_KEYS.FEISHU_CONFIGS]: JSON.stringify([work]),
      [STORAGE_KEYS.ACTIVE_CONFIG_ID]: work.id,
    }
    localStorage.get.mockImplementation(async () => ({ ...settings }))
    localStorage.set.mockImplementation(async (updates: Record<string, unknown>) => {
      Object.assign(settings, updates)
    })
  })

  it('rejects the entire backup before changing storage', async () => {
    const backup = await exportSettings()

    await expect(importSettings({ ...backup, feishuConfigs: [personal], omniTheme: 'unknown' }))
      .rejects.toThrow('Omni 主题无效')
    expect(localStorage.set).not.toHaveBeenCalled()
    await expect(getActiveFeishuConfig()).resolves.toEqual(work)
  })

  it('omits credentials by default and restores only a matching local credential', async () => {
    const backup = await exportSettings()
    expect(backup.version).toBe(2)
    expect(backup.feishuConfigs[0]).not.toHaveProperty('appSecret')
    expect((await exportSettings(true)).feishuConfigs[0].appSecret).toBe(work.appSecret)

    await expect(importSettings({
      ...backup,
      feishuConfigs: [...backup.feishuConfigs, personal],
      activeConfigId: personal.id,
    })).resolves.toEqual({ missingSecrets: true })

    expect(localStorage.set).toHaveBeenCalledTimes(1)
    await expect(getActiveFeishuConfig()).resolves.toEqual({ ...personal, appSecret: '' })
    expect((await exportSettings(true)).feishuConfigs[0].appSecret).toBe(work.appSecret)
  })

  it('migrates old backups and clears the legacy fallback on an empty import', async () => {
    await importSettings({ feishuConfigs: [work], activeConfigId: work.id })
    await expect(getActiveFeishuConfig()).resolves.toEqual(work)

    await importSettings({ feishuConfigs: [], activeConfigId: '' })
    await expect(getActiveFeishuConfig()).resolves.toBeNull()
    expect(settings[STORAGE_KEYS.LEGACY_FEISHU_CONFIG]).toBe('null')
  })
})
