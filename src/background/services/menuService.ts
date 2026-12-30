import browser from 'webextension-polyfill'
import type { Menus, Tabs } from 'webextension-polyfill'
import { canOpenContentOverlay, sendToContentOverlay } from './contentOverlay'
import { getActiveFeishuConfig, hasFeishuCredentials, toFeishuTarget } from '~/logic/settings'

export class MenuService {
  private static readonly MENU_ID = 'save-to-feishu'

  public initialize() {
    browser.runtime.onInstalled.addListener(() => this.createMenu().catch(console.error))
    browser.runtime.onStartup.addListener(() => this.createMenu().catch(console.error))
    browser.contextMenus.onClicked.addListener((info, tab) => {
      if (info.menuItemId === MenuService.MENU_ID)
        void this.handleMenuClick(info, tab).catch(error => console.error('打开收藏编辑器失败:', error))
    })
  }

  private async createMenu() {
    await browser.contextMenus.removeAll()
    browser.contextMenus.create({
      id: MenuService.MENU_ID,
      title: `收藏当前网址到飞书多维表格 - 無名云书签${import.meta.env.DEV ? '（开发版）' : ''}`,
      contexts: ['page', 'selection'],
      documentUrlPatterns: ['http://*/*', 'https://*/*', 'file:///*'],
    })
  }

  private async handleMenuClick(info: Menus.OnClickData, tab?: Tabs.Tab) {
    const url = tab?.url || info.pageUrl
    if (tab?.id === undefined || !url || !canOpenContentOverlay(url))
      return

    const config = await getActiveFeishuConfig()
    await sendToContentOverlay(tab.id, {
      type: 'openBookmarkEditor',
      data: {
        title: tab.title ?? '',
        url,
        target: hasFeishuCredentials(config) ? toFeishuTarget(config) : null,
      },
    })
  }
}
