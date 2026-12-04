// a default import, so plain Node (local recording checks) can load this file too
import electron from 'electron'
import { readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { dataFolderName, EDITION } from '../shared/edition'

/**
 * One profile folder however Verbatim is started (dev, packaged): ~/Library/Application Support/Verbatim. VERBATIM_USER_DATA
 * uses a separate one (tests). The clinical edition has its own (Verbatim) and never reads an upstream profile.
 */
export const userDataDir = (): string => process.env.VERBATIM_USER_DATA ?? join(electron.app.getPath('appData'), dataFolderName(EDITION))

/**
 * Where the downloaded models live (5 to 12 GB): VERBATIM_MODELS_DIR, else the folder the Windows installer asked for
 * (build/installer.nsh writes it to models-dir.txt, UTF-16 with a byte-order mark), else <profile>/models.
 * Settings, meetings and logs stay in the profile either way.
 */
export const modelsFolder = (): string => {
  const env = process.env.VERBATIM_MODELS_DIR
  if (env && isAbsolute(env)) return env
  try {
    const raw = readFileSync(join(userDataDir(), 'models-dir.txt'))
    const text = raw[0] === 0xff && raw[1] === 0xfe ? raw.subarray(2).toString('utf16le') : raw.toString('utf8')
    const chosen = text.trim()
    if (chosen && isAbsolute(chosen)) return chosen
  } catch { /* no folder chosen */ }
  return join(userDataDir(), 'models')
}

/** Test mode: stand-ins for everything that needs a model, the microphone or a calendar */
export const isFake = (): boolean => process.env.VERBATIM_FAKE === '1'
