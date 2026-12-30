import { describe, expect, it } from 'vitest'
import { getManifest } from '../manifest'

describe('extension manifest', () => {
  it('injects the overlay on demand with a scoped Feishu host permission', async () => {
    const manifest = await getManifest()

    expect(manifest.content_scripts).toBeUndefined()
    expect(manifest.host_permissions).toEqual(['https://open.feishu.cn/*'])
    expect(manifest.permissions).toEqual(expect.arrayContaining(['activeTab', 'scripting']))
  })

  it('keeps the content script stylesheet web accessible for Shadow DOM mounting', async () => {
    const manifest = await getManifest()

    expect(manifest.web_accessible_resources).toContainEqual(
      expect.objectContaining({
        resources: expect.arrayContaining(['dist/contentScripts/style.css']),
      }),
    )
  })

  it('uses separate manifest fields for Chromium and Firefox', async () => {
    const [chromium, firefox] = await Promise.all([
      getManifest({ firefox: false, development: false }),
      getManifest({ firefox: true, development: false }),
    ])

    expect(chromium.background).toEqual({ service_worker: './dist/background/index.mjs' })
    expect(chromium.side_panel?.default_path).toBe('dist/sidepanel/index.html')
    expect(firefox.background).toEqual({ scripts: ['dist/background/index.mjs'], type: 'module' })
    expect(firefox.sidebar_action?.default_panel).toBe('dist/sidepanel/index.html')
    expect(firefox.browser_specific_settings?.gecko?.id).toBeTruthy()
    expect(firefox.side_panel).toBeUndefined()
    expect(firefox.permissions).not.toContain('favicon')
    expect(firefox.permissions).not.toContain('sidePanel')
    expect(chromium.commands?.['toggle-omni']?.suggested_key).toEqual({ default: 'Alt+K' })
    expect(firefox.commands?.['toggle-omni']?.suggested_key).toEqual({ default: 'Alt+K' })
  })
})
