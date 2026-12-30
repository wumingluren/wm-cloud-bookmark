import { afterEach, describe, expect, it, vi } from 'vitest'
import { FeishuService } from '../services/feishu'

vi.mock('webextension-polyfill', () => ({ storage: {} }))

function config(id: string, appId = id) {
  return { id, name: id, appId, appSecret: 'test-secret', baseId: id, tableId: 'table' }
}

function reply(data: object, status = 200) {
  return Promise.resolve(Response.json({ code: 0, ...data }, { status }))
}

describe('feishuService', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shares concurrent token requests and scopes recommendation results by profile', async () => {
    const fetch = vi.fn((url: string) => {
      if (url.includes('/auth/'))
        return reply({ tenant_access_token: 'test-token', expire: 7200 })
      if (url.endsWith('/fields'))
        return reply({ data: { items: [] } })

      const base = url.includes('/apps/work/') ? '工作书签' : '个人书签'
      return reply({ data: { items: [{ record_id: base, fields: { 标题: base } }] } })
    })
    vi.stubGlobal('fetch', fetch)

    const work = FeishuService.forConfig(config('work', 'test-shared-app'))
    const personal = FeishuService.forConfig(config('personal', 'test-shared-app'))
    const [workResults, personalResults, repeat] = await Promise.all([
      work.getRecommendedBookmarks(),
      personal.getRecommendedBookmarks(),
      work.getRecommendedBookmarks(),
    ])

    expect(workResults.map(bookmark => bookmark.title)).toEqual(['工作书签'])
    expect(personalResults.map(bookmark => bookmark.title)).toEqual(['个人书签'])
    expect(repeat).toEqual(workResults)
    expect(fetch.mock.calls.filter(([url]) => url.includes('/auth/'))).toHaveLength(1)
    expect(fetch.mock.calls.filter(([url]) => url.endsWith('/fields'))).toHaveLength(2)
    await work.getRecommendedBookmarks()
    expect(fetch).toHaveBeenCalledTimes(5)
  })

  it('reports token business errors and allows a later retry', async () => {
    const fetch = vi.fn()
      .mockImplementationOnce(() => reply({ code: 100, msg: '凭证错误' }))
      .mockImplementationOnce(() => reply({ tenant_access_token: 'test-token', expire: 7200 }))
      .mockImplementationOnce(() => reply({ data: { total: 0 } }))
    vi.stubGlobal('fetch', fetch)

    const service = new FeishuService(config('test-retry'))
    await expect(service.isUrlExists('https://example.test')).rejects.toThrow('凭证错误')
    expect(fetch).toHaveBeenCalledTimes(1)
    await expect(service.isUrlExists('https://example.test')).resolves.toBe(false)
  })

  it('collapses simultaneous saves and checks the URL before creating the record', async () => {
    const fetch = vi.fn()
      .mockImplementationOnce(() => reply({ tenant_access_token: 'test-token', expire: 7200 }))
      .mockImplementationOnce(() => reply({ data: { total: 0 } }))
      .mockImplementationOnce(() => reply({ data: { record: { record_id: 'record' } } }))
    vi.stubGlobal('fetch', fetch)
    const service = FeishuService.forConfig(config('test-save'))
    const bookmark = { title: '示例', url: 'https://example.test' }

    await Promise.all([service.saveBookmark(bookmark), service.saveBookmark(bookmark)])

    expect(fetch).toHaveBeenCalledTimes(3)
    expect(fetch.mock.calls[1][0]).toContain('/records/search')
    expect(fetch.mock.calls[2][0]).toMatch(/\/records$/)
  })
})
