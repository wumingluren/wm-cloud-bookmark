import path from 'node:path'
import fs from 'fs-extra'
import { type BrowserContext, type Worker, test as base, chromium } from '@playwright/test'

export const extensionPath = path.join(__dirname, '../extension')

export const test = base.extend<{
  context: BrowserContext
  background: Worker
  extensionId: string
}>({
  context: async ({ headless }, use) => {
    const manifestPath = path.join(extensionPath, 'manifest.json')
    if (!fs.pathExistsSync(manifestPath) || !fs.pathExistsSync(path.join(extensionPath, 'dist/background/index.mjs')))
      throw new Error('请先准备经授权构建的 Chromium 扩展产物')
    const manifest = await fs.readJson(manifestPath)
    if (!manifest.background?.service_worker || manifest.content_security_policy?.extension_pages?.includes('localhost'))
      throw new Error('浏览器端到端测试需要 Chromium 生产产物')

    const context = await chromium.launchPersistentContext('', {
      headless,
      channel: 'chromium',
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
      ],
    })
    try {
      await use(context)
    }
    finally {
      await context.close()
    }
  },
  background: async ({ context }, use) => {
    const [background] = context.serviceWorkers()
    await use(background ?? await context.waitForEvent('serviceworker'))
  },
  extensionId: async ({ background }, use) => {
    const extensionId = background.url().split('/')[2]
    await use(extensionId)
  },
})

export const expect = test.expect
