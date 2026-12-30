import browser from 'webextension-polyfill'
import { isForbiddenUrl } from '~/env'
import type { ContentOverlayMessage } from '~/types/menu'

export function canOpenContentOverlay(url: string): boolean {
  return /^(?:https?|file):\/\//i.test(url) && !isForbiddenUrl(url)
}

export async function sendToContentOverlay(tabId: number, message: ContentOverlayMessage): Promise<void> {
  const send = () => browser.tabs.sendMessage(tabId, message, { frameId: 0 })
  try {
    if (await send() === true)
      return
  }
  catch {
    // A page receives the script when the extension first opens an overlay.
  }

  const scripting = (browser as typeof browser & {
    scripting?: {
      executeScript: (options: { target: { tabId: number, frameIds: number[] }, files: string[] }) => Promise<unknown>
    }
  }).scripting
  if (!scripting)
    throw new Error('当前浏览器不支持注入扩展面板')

  await scripting.executeScript({
    target: { tabId, frameIds: [0] },
    files: ['dist/contentScripts/index.global.js'],
  })
  if (await send() !== true)
    throw new Error('扩展面板未就绪')
}
