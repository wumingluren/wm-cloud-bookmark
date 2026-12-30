import { beforeEach, describe, expect, it, vi } from 'vitest'
import { sendToContentOverlay } from '../background/services/contentOverlay'

const api = vi.hoisted(() => ({
  tabs: { sendMessage: vi.fn() },
  scripting: { executeScript: vi.fn() },
}))
vi.mock('webextension-polyfill', () => ({ default: api }))

describe('sendToContentOverlay', () => {
  const message = { type: 'toggleOmniPalette' as const }

  beforeEach(() => vi.resetAllMocks())

  it('loads a fresh overlay on demand into the top frame', async () => {
    api.tabs.sendMessage.mockRejectedValueOnce(new Error('No receiver')).mockResolvedValueOnce(true)

    await sendToContentOverlay(3, message)

    expect(api.scripting.executeScript).toHaveBeenCalledOnce()
    expect(api.scripting.executeScript).toHaveBeenCalledWith({
      target: { tabId: 3, frameIds: [0] },
      files: ['dist/contentScripts/index.global.js'],
    })
    expect(api.tabs.sendMessage).toHaveBeenLastCalledWith(3, message, { frameId: 0 })
  })

  it('reuses an existing overlay', async () => {
    api.tabs.sendMessage.mockResolvedValueOnce(true)
    await sendToContentOverlay(3, message)
    expect(api.scripting.executeScript).not.toHaveBeenCalled()
  })
})
