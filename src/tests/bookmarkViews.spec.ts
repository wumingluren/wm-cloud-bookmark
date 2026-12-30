import { flushPromises, mount, shallowMount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BookmarkEditor from '../components/BookmarkEditor.vue'
import NewTabPage from '../newtab/NewTabPage.vue'
import SearchBar from '../newtab/components/SearchBar.vue'

const sendMessage = vi.hoisted(() => vi.fn())
vi.mock('webext-bridge/content-script', () => ({ sendMessage }))
vi.mock('webextension-polyfill', () => ({
  storage: {
    local: { get: vi.fn().mockResolvedValue({}), set: vi.fn() },
    onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
  },
}))

describe('bookmark views', () => {
  beforeEach(() => {
    sendMessage.mockReset()
  })

  it('shows a failed duplicate check as an error', async () => {
    sendMessage.mockResolvedValue({ success: false, exists: false, error: '飞书暂不可用' })
    const wrapper = mount(BookmarkEditor, {
      props: {
        title: '示例',
        url: 'https://example.test',
        target: { id: 'work', name: '工作', appId: 'app', baseId: 'base', tableId: 'table' },
      },
    })

    await wrapper.get('button[type="button"]').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('收藏到 工作')
    expect(wrapper.get('[role="alert"]').text()).toBe('飞书暂不可用')
    expect(wrapper.text()).not.toContain('该网址尚未收藏')
    wrapper.unmount()
  })

  it('keeps outdated searches and recommendation errors out of current search results', async () => {
    const pending = new Map<string, (result: unknown) => void>()
    sendMessage.mockImplementation((name, payload) => new Promise((resolve) => {
      pending.set(name === 'searchBookmarks' ? payload.query : 'recommendations', resolve)
    }))
    const wrapper = shallowMount(NewTabPage)
    const search = wrapper.getComponent(SearchBar)

    search.vm.$emit('search', 'older')
    search.vm.$emit('search', 'newer')
    pending.get('newer')?.({ success: true, data: [{ id: 'new', title: '新书签', url: 'https://example.test' }] })
    pending.get('older')?.({ success: true, data: [] })
    pending.get('recommendations')?.({ success: false, error: '推荐请求失败' })
    await flushPromises()

    expect(wrapper.text()).toContain('1 条命中')
    expect(wrapper.text()).not.toContain('推荐请求失败')
    search.vm.$emit('search', '')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBe('推荐请求失败')
    wrapper.unmount()
  })
})
