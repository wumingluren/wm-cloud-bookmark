import fs from 'fs-extra'
import type { Manifest } from 'webextension-polyfill'
import type PkgType from '../package.json'
import { isDev, isFirefox, port, r } from '../scripts/utils'

export async function getManifest({ firefox = isFirefox, development = isDev } = {}) {
  const pkg = (await fs.readJSON(r('package.json'))) as typeof PkgType

  const manifest: Manifest.WebExtensionManifest & {
    side_panel?: { default_path: string }
  } = {
    manifest_version: 3,
    name: development ? `${pkg.displayName || pkg.name}（开发版）` : pkg.displayName || pkg.name,
    version: pkg.version,
    description: pkg.description,
    action: {
      default_icon: './assets/icon-512.png',
      default_popup: './dist/popup/index.html',
    },
    options_ui: {
      page: './dist/options/index.html',
      open_in_tab: true,
    },
    background: firefox
      ? {
          scripts: ['dist/background/index.mjs'],
          type: 'module',
        }
      : {
          service_worker: './dist/background/index.mjs',
        },
    icons: {
      16: './assets/icon-512.png',
      48: './assets/icon-512.png',
      128: './assets/icon-512.png',
    },
    permissions: [
      'tabs',
      'storage',
      'activeTab',
      'contextMenus',
      'scripting',
      'search',
      'bookmarks',
      'history',
    ],
    host_permissions: ['https://open.feishu.cn/*'],
    web_accessible_resources: [
      {
        resources: ['dist/contentScripts/style.css'],
        matches: ['<all_urls>'],
      },
    ],
    content_security_policy: {
      extension_pages: development
        ? `script-src 'self' http://localhost:${port}; object-src 'self'`
        : `script-src 'self'; object-src 'self'`,
    },
    chrome_url_overrides: {
      newtab: './dist/newtab/index.html',
    },
    commands: {
      'toggle-omni': {
        suggested_key: {
          default: 'Alt+K',
        },
        description: '打开无名云书签 Omni 命令面板',
      },
    },
  }

  if (firefox) {
    manifest.browser_specific_settings = {
      gecko: { id: 'wm-cloud-bookmark@wumingluren' },
    }
    manifest.sidebar_action = {
      default_panel: 'dist/sidepanel/index.html',
    }
  }
  else {
    manifest.permissions?.push('favicon', 'sidePanel')
    manifest.side_panel = {
      default_path: 'dist/sidepanel/index.html',
    }
  }

  return manifest
}
