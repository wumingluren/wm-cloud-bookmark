import { useWebExtensionStorage } from './useWebExtensionStorage'
import { STORAGE_KEYS } from '~/logic/settings'
import { DEFAULT_OMNI_SETTINGS } from '~/omni/constants'
import type { OmniSettings, OmniTheme } from '~/omni/types'

export const omniSettings = useWebExtensionStorage<OmniSettings>(
  STORAGE_KEYS.OMNI_SETTINGS,
  DEFAULT_OMNI_SETTINGS,
  { writeDefaults: false },
)
export const omniTheme = useWebExtensionStorage<OmniTheme>(
  STORAGE_KEYS.OMNI_THEME,
  'light',
  { writeDefaults: false },
)
