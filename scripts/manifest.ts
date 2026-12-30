import fs from 'fs-extra'
import { join } from 'node:path'
import { getManifest } from '../src/manifest'
import { extensionDir, isFirefox, log, r } from './utils'

export async function writeManifest() {
  if (isFirefox)
    await fs.copy(r('extension/assets'), join(extensionDir, 'assets'))
  await fs.outputJSON(join(extensionDir, 'manifest.json'), await getManifest(), { spaces: 2 })
  log('PRE', 'write manifest.json')
}
