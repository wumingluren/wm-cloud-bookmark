import { expect, test } from './fixtures'

test('popup guides a new user to Feishu configuration', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/dist/popup/index.html`)
  await expect(page.getByText('请先完成飞书配置')).toBeVisible()
  await expect(page.getByRole('button', { name: '前往配置' })).toBeVisible()
})

test('new tab searches cloud bookmarks through the background service', async ({ page, extensionId, background }) => {
  await background.evaluate(async () => {
    const { chrome } = globalThis as typeof globalThis & {
      chrome: { storage: { local: { set: (items: Record<string, string>) => Promise<void> } } }
    }
    await chrome.storage.local.set({
      'feishu-configs': JSON.stringify([{
        id: 'test',
        name: '测试配置',
        appId: 'test-app',
        appSecret: 'test-secret',
        baseId: 'test-base',
        tableId: 'test-table',
      }]),
      'active-config-id': 'test',
    })
    globalThis.fetch = async (input, init) => {
      const url = String(input)
      if (url.includes('/auth/'))
        return Response.json({ code: 0, tenant_access_token: 'test-token', expire: 7200 })
      if (url.endsWith('/fields'))
        return Response.json({ code: 0, data: { items: [] } })

      const items = String(init?.body).includes('云端示例')
        ? [{
            record_id: 'demo',
            fields: { 标题: '云端示例书签', 网址: { link: 'https://example.test/' } },
          }]
        : []
      return Response.json({ code: 0, data: { items } })
    }
  })

  await page.goto(`chrome-extension://${extensionId}/dist/newtab/index.html`)
  await page.getByRole('textbox').fill('云端示例')
  await page.getByRole('button', { name: '搜索收藏' }).click()
  await expect(page.getByRole('link', { name: /云端示例书签/ })).toHaveAttribute('href', 'https://example.test/')
})
