const { readdirSync, renameSync, rmSync } = require('node:fs')
const { join } = require('node:path')

/**
 * The clinical edition (Verbatim) never ships the AI apps relay. electron-builder's `extends` adds the clinical
 * extraResources to the base ones instead of replacing them, so the base `resources/bin` copy (unfiltered) brings
 * yogurt-mcp* along whenever it was built; it is removed here, before signing.
 */
function dropClinicalOnly(binDir) {
  let names = []
  try { names = readdirSync(binDir) } catch { return [] }
  const gone = names.filter((n) => /^yogurt-mcp/.test(n))
  for (const n of gone) rmSync(join(binDir, n), { recursive: true, force: true })
  return gone
}

/**
 * Verbatim's helpers carry its name: yogurt-audio → verbatim-audio, libyogurt-bigalloc.so → libverbatim-bigalloc.so
 * (src/shared/edition.ts shippedName finds them under these names). Done before signing, so the signature covers them.
 */
function renameClinicalHelpers(binDir) {
  let names = []
  try { names = readdirSync(binDir) } catch { return [] }
  const renamed = names.filter((n) => /^(lib)?yogurt-/.test(n))
  for (const n of renamed) renameSync(join(binDir, n), join(binDir, n.replace(/^(lib)?yogurt-/, '$1verbatim-')))
  return renamed
}

function clinicalBin(binDir) {
  dropClinicalOnly(binDir)
  renameClinicalHelpers(binDir)
}

module.exports = async context => {
  const clinical = context.packager?.appInfo?.id === 'au.verbatim.app'
  if (context.electronPlatformName === 'darwin') {
    const app = join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)
    if (clinical) clinicalBin(join(app, 'Contents', 'Resources', 'bin'))
    require('./mac-uuid.cjs').rewriteApp(app)
  } else {
    if (clinical) clinicalBin(join(context.appOutDir, 'resources', 'bin'))
    await require('./linux-launcher.cjs')(context)
  }
}
module.exports.dropClinicalOnly = dropClinicalOnly
module.exports.renameClinicalHelpers = renameClinicalHelpers
