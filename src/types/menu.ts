import type { FeishuTarget } from '~/logic/settings'

export interface BookmarkEditorData {
  title: string
  url: string
  target: FeishuTarget | null
}

export type ContentOverlayMessage =
  | { type: 'openBookmarkEditor', data: BookmarkEditorData }
  | { type: 'toggleOmniPalette', query?: string }
