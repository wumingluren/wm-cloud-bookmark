import { onMessage } from 'webext-bridge/background'
import browser from 'webextension-polyfill'
import type { Tabs } from 'webextension-polyfill'
import { canOpenContentOverlay, sendToContentOverlay } from './services/contentOverlay'
import { MenuService } from './services/menuService'
import { OmniService } from './services/omniService'
import {
  DEFAULT_OTHER_SETTINGS,
  STORAGE_KEYS,
  getActiveFeishuConfig,
  getSettingsFromStorage,
  hasFeishuCredentials,
  sameFeishuDestination,
} from '~/logic/settings'
import type { FeishuTarget } from '~/logic/settings'
import type {
  OmniActionDescriptor,
  OmniResult,
  OmniSearchRequest,
  OmniSearchResponse,
} from '~/omni/types'
import { FeishuService } from '~/services/feishu'

const omniService = new OmniService()

async function getValidFeishuService(expectedTarget?: FeishuTarget): Promise<FeishuService> {
  const config = await getActiveFeishuConfig()
  if (!hasFeishuCredentials(config))
    throw new Error('请在设置中完成当前飞书配置')
  if (expectedTarget && (expectedTarget.id !== config.id || !sameFeishuDestination(expectedTarget, config)))
    throw new Error('当前飞书配置已切换，请重新打开收藏窗口')
  return FeishuService.forConfig(config)
}

browser.commands.onCommand.addListener(async (command, tab?: Tabs.Tab) => {
  if (command !== 'toggle-omni') {
    return
  }

  const activeTab = tab ?? (await browser.tabs.query({
    active: true,
    lastFocusedWindow: true,
  }))[0]

  if (activeTab?.id === undefined || !activeTab.url || !canOpenContentOverlay(activeTab.url)) {
    console.warn('当前页面不支持打开 Omni 面板')
    return
  }

  try {
    await sendToContentOverlay(activeTab.id, { type: 'toggleOmniPalette' })
  }
  catch (error) {
    console.error('打开 Omni 面板失败:', error)
  }
})

onMessage(
  'saveBookmark',
  async (message: { data: { title: string, url: string, tags?: string, target: FeishuTarget } }) => {
    try {
      if (!message.data.target)
        throw new Error('请重新打开收藏窗口')
      const feishuService = await getValidFeishuService(message.data.target)
      await feishuService.saveBookmark(message.data)

      return { success: true }
    }
    catch (error) {
      console.error('保存书签失败:', error)
      return { success: false, error: (error as Error).message }
    }
  },
)

onMessage('checkUrl', async (message: { data: { url: string, target: FeishuTarget } }) => {
  try {
    if (!message.data.target)
      throw new Error('请重新打开收藏窗口')
    const feishuService = await getValidFeishuService(message.data.target)
    const exists = await feishuService.isUrlExists(message.data.url)

    return {
      success: true,
      exists,
      error: null,
    }
  }
  catch (error) {
    console.error('检查 URL 失败:', error)
    return {
      success: false,
      exists: false,
      error: (error as Error).message,
    }
  }
})

new MenuService().initialize()

onMessage('getRecommendedBookmarks', async () => {
  try {
    const [feishuService, settings] = await Promise.all([
      getValidFeishuService(),
      getSettingsFromStorage(STORAGE_KEYS.OTHER_SETTINGS, DEFAULT_OTHER_SETTINGS),
    ])
    const limit = Number.isInteger(settings.recommendCount)
      ? Math.max(1, Math.min(settings.recommendCount, 50))
      : DEFAULT_OTHER_SETTINGS.recommendCount
    const recommendedBookmarks = await feishuService.getRecommendedBookmarks(limit)

    return {
      success: true,
      data: recommendedBookmarks,
    }
  }
  catch (error) {
    console.error('获取推荐书签失败:', error)
    return {
      success: false,
      error: (error as Error).message || '获取推荐书签失败',
    }
  }
})

onMessage('searchBookmarks', async (message: { data: { query: string } }) => {
  try {
    const feishuService = await getValidFeishuService()
    const searchResults = await feishuService.searchBookmarks(message.data.query)

    return {
      success: true,
      data: searchResults,
    }
  }
  catch (error) {
    console.error('搜索书签失败:', error)
    return {
      success: false,
      error: (error as Error).message || '搜索书签失败',
    }
  }
})

onMessage('executeSearch', async (message: { data: { query: string } }) => {
  try {
    const response = await omniService.execute({
      command: 'search-web',
      label: '搜索网页',
      payload: { query: message.data.query },
    })

    return response
  }
  catch (error) {
    console.error('执行搜索失败:', error)
    return {
      success: false,
      error: (error as Error).message || '搜索执行失败',
    }
  }
})

onMessage('omni:search', async (message) => {
  const payload = message.data as unknown as OmniSearchRequest

  try {
    const searchPayload = await omniService.search(
      payload.query,
      payload.sources,
    )
    const response: OmniSearchResponse = {
      success: true,
      data: searchPayload,
    }

    return response
  }
  catch (error) {
    return {
      success: false,
      error: (error as Error).message || 'Omni 搜索失败',
    } satisfies OmniSearchResponse
  }
})

onMessage(
  'omni:execute',
  async (message) => {
    const payload = message.data as unknown as {
      action: OmniActionDescriptor
      result?: OmniResult
    }

    return omniService.execute(payload.action, payload.result)
  },
)
