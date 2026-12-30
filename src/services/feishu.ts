import { sameFeishuDestination } from '~/logic/settings'
import type { FeishuConfigItem, FeishuDestination } from '~/logic/settings'
import type { Bookmark } from '~/newtab/types'

interface FeishuConfig extends FeishuDestination {
  appSecret: string
}

interface BookmarkInput {
  title: string
  url: string
  tags?: string
}

interface FeishuResponse {
  code: number
  msg?: string
}

interface TokenResponse extends FeishuResponse {
  tenant_access_token: string
  expire: number
}

interface FeishuDataResponse<T> extends FeishuResponse {
  data: T
}

interface FeishuRecord {
  record_id: string
  fields: {
    标题?: string | Array<{ text?: string }>
    网址?: string | { link?: string }
    标签?: string | string[]
    简介?: string | Array<{ text?: string }>
    创建时间?: string | number
  }
}

interface RecordSearch {
  items?: FeishuRecord[]
  total?: number
}

interface TagField {
  field_name: string
  property?: { options?: Array<{ name: string }> }
}

interface CachedRequest<T> {
  expiresAt: number
  result: Promise<T>
}

const FEISHU_API = 'https://open.feishu.cn/open-apis'
const tagsTtl = 5 * 60_000
const recommendationsTtl = 60_000

class FeishuHttpError extends Error {
  constructor(public readonly status: number, label: string) {
    super(`${label}：HTTP ${status}`)
  }
}

async function fetchJson<T extends FeishuResponse>(url: string, label: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 12_000)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    if (!response.ok)
      throw new FeishuHttpError(response.status, label)

    const data = await response.json() as T
    if (data.code !== 0)
      throw new Error(data.msg ? `${label}：${data.msg}` : label)
    return data
  }
  catch (error) {
    if (controller.signal.aborted)
      throw new Error(`${label}：飞书请求超时`)
    throw error
  }
  finally {
    clearTimeout(timeout)
  }
}

function fieldText(value: FeishuRecord['fields']['标题'], fallback = ''): string {
  return Array.isArray(value) ? value.map(part => part.text ?? '').join('') : value || fallback
}

function formatBookmark({ record_id, fields }: FeishuRecord): Bookmark {
  const createdTime = fields.创建时间
  return {
    id: record_id,
    title: fieldText(fields.标题, '无标题'),
    url: typeof fields.网址 === 'string' ? fields.网址 : fields.网址?.link ?? '',
    tags: typeof fields.标签 === 'string' ? fields.标签.split(',') : fields.标签 ?? [],
    description: fieldText(fields.简介),
    createdTime: typeof createdTime === 'number' ? new Date(createdTime).toISOString() : createdTime,
  }
}

export class FeishuService {
  private static readonly services = new Map<string, FeishuService>()
  private static readonly tokens = new Map<string, { secret: string, request: CachedRequest<string> }>()

  private tagOptions?: CachedRequest<string[]>
  private recommendations?: CachedRequest<Bookmark[]> & { limit: number }
  private readonly pendingSaves = new Map<string, Promise<void>>()

  constructor(private readonly config: FeishuConfig) {}

  static forConfig(config: FeishuConfigItem): FeishuService {
    const existing = this.services.get(config.id)
    if (existing && sameFeishuDestination(existing.config, config) && existing.config.appSecret === config.appSecret)
      return existing

    const service = new FeishuService(config)
    this.services.set(config.id, service)
    return service
  }

  private async getAccessToken(): Promise<string> {
    const { appId, appSecret } = this.config
    const existing = FeishuService.tokens.get(appId)
    if (existing?.secret === appSecret && existing.request.expiresAt > Date.now())
      return existing.request.result

    const request: CachedRequest<string> = {
      expiresAt: Number.POSITIVE_INFINITY,
      result: fetchJson<TokenResponse>(
        `${FEISHU_API}/auth/v3/tenant_access_token/internal`,
        '获取飞书访问令牌失败',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
        },
      ).then((data) => {
        if (!data.tenant_access_token)
          throw new Error('飞书未返回访问令牌')

        const ttl = Number.isFinite(data.expire) ? data.expire * 1000 - 30_000 : 0
        request.expiresAt = Date.now() + Math.max(0, ttl)
        return data.tenant_access_token
      }).catch((error) => {
        if (FeishuService.tokens.get(appId)?.request === request)
          FeishuService.tokens.delete(appId)
        throw error
      }),
    }
    FeishuService.tokens.set(appId, { secret: appSecret, request })
    return request.result
  }

  private async request<T>(path: string, label: string, body?: object): Promise<T> {
    const { appId, baseId, tableId } = this.config
    const url = `${FEISHU_API}/bitable/v1/apps/${encodeURIComponent(baseId)}/tables/${encodeURIComponent(tableId)}${path}`
    const send = async (token: string) => (await fetchJson<FeishuDataResponse<T>>(url, label, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    })).data

    const token = await this.getAccessToken()
    const tokenRequest = FeishuService.tokens.get(appId)
    try {
      return await send(token)
    }
    catch (error) {
      if (!(error instanceof FeishuHttpError) || error.status !== 401)
        throw error

      if (tokenRequest === FeishuService.tokens.get(appId) && tokenRequest?.secret === this.config.appSecret)
        FeishuService.tokens.delete(appId)
      return send(await this.getAccessToken())
    }
  }

  public async testConnection(): Promise<{ success: boolean, message: string }> {
    try {
      await this.request('/records?page_size=1', '访问飞书多维表格失败')
      return { success: true, message: '连接测试成功，多维表格访问正常' }
    }
    catch (error) {
      return { success: false, message: `连接测试失败：${(error as Error).message}` }
    }
  }

  public async isUrlExists(url: string): Promise<boolean> {
    const data = await this.request<RecordSearch>(
      '/records/search?page_size=1',
      '检查网址失败',
      { filter: { conjunction: 'and', conditions: [{ field_name: '网址', operator: 'is', value: [url] }] } },
    )
    return (data.total ?? data.items?.length ?? 0) > 0
  }

  public async saveBookmark(bookmark: BookmarkInput): Promise<void> {
    const title = bookmark?.title?.trim()
    const url = bookmark?.url?.trim()
    if (!title || !url)
      throw new Error('书签标题和网址不能为空')

    const existing = this.pendingSaves.get(url)
    if (existing)
      return existing

    const save = this.createBookmark({ ...bookmark, title, url })
    this.pendingSaves.set(url, save)
    try {
      await save
    }
    finally {
      this.pendingSaves.delete(url)
    }
  }

  private async createBookmark({ title, url, tags }: BookmarkInput): Promise<void> {
    if (await this.isUrlExists(url))
      throw new Error('该网址已经存在')

    const tagList = tags?.split('#').map(tag => tag.trim()).filter(Boolean) ?? []
    await this.request('/records', '保存书签失败', {
      fields: {
        标题: title,
        网址: { link: url },
        ...(tagList.length > 0 && { 标签: tagList }),
      },
    })
    this.recommendations = undefined
    if (tagList.length > 0)
      this.tagOptions = undefined
  }

  public async searchBookmarks(query: string): Promise<Bookmark[]> {
    return this.searchRecords('搜索书签失败', 100, {
      filter: {
        conjunction: 'or',
        conditions: ['标题', '网址', '标签公式'].map(field_name => ({
          field_name,
          operator: 'contains',
          value: [query],
        })),
      },
    })
  }

  private async searchRecords(label: string, limit: number, body: object): Promise<Bookmark[]> {
    const data = await this.request<RecordSearch>(`/records/search?page_size=${limit}`, label, body)
    return (data.items ?? []).map(formatBookmark)
  }

  public async getRecommendedBookmarks(limit = 12): Promise<Bookmark[]> {
    const cached = this.recommendations
    if (cached?.limit === limit && cached.expiresAt > Date.now())
      return cached.result

    const entry = {
      limit,
      expiresAt: Date.now() + recommendationsTtl,
      result: this.loadRecommendations(limit).catch((error) => {
        if (this.recommendations === entry)
          this.recommendations = undefined
        throw error
      }),
    }
    this.recommendations = entry
    return entry.result
  }

  private async getTagOptions(): Promise<string[]> {
    if (this.tagOptions && this.tagOptions.expiresAt > Date.now())
      return this.tagOptions.result

    const entry = {
      expiresAt: Date.now() + tagsTtl,
      result: this.request<{ items?: TagField[] }>('/fields', '获取标签字段失败')
        .then(data => data.items?.find(field => field.field_name === '标签')?.property?.options?.map(option => option.name) ?? [])
        .catch((error) => {
          if (this.tagOptions === entry)
            this.tagOptions = undefined
          console.warn('获取标签选项失败，使用最新书签', (error as Error).message)
          return []
        }),
    }
    this.tagOptions = entry
    return entry.result
  }

  private async loadRecommendations(limit: number): Promise<Bookmark[]> {
    await this.getAccessToken()
    const tags = await this.getTagOptions()
    const selectedTags = [...tags].sort(() => 0.5 - Math.random()).slice(0, 1 + Math.floor(Math.random() * 3))
    const bookmarks = selectedTags.length === 0
      ? []
      : await this.searchRecords('按标签获取书签失败', 100, {
        filter: {
          conjunction: 'or',
          conditions: selectedTags.map(tag => ({ field_name: '标签', operator: 'contains', value: [tag] })),
        },
      })
    if (bookmarks.length > limit)
      return [...bookmarks].sort(() => 0.5 - Math.random()).slice(0, limit)
    if (bookmarks.length === limit)
      return bookmarks

    const latest = await this.searchRecords('获取最新书签失败', limit, {
      sort: [{ field_name: '创建时间', desc: true }],
    })
    const unique = new Map([...bookmarks, ...latest].map(bookmark => [bookmark.id, bookmark]))
    return [...unique.values()].slice(0, limit)
  }
}
