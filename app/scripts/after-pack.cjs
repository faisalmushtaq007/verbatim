const { readdirSync, rmSync } = require('node:fs')
const { join } = require('node:path')

/**
 * The clinical edition (Verbatim) never ships the AI apps relay. electron-builder's `extends` adds the clinical
 * extraResources to the base ones instead of replacing them, so the base `resources/bin` copy (unfiltered) brings
 * verbatim-mcp* along whenever it was built; it is removed here, before signing.
 */
function dropClinicalOnly(binDir) {
  let names = []
  try { names = readdirSync(binDir) } catch { return [] }
  const gone = names.filter((n) => /^verbatim-mcp/.test(n))
  for (const n of gone) rmSync(join(binDir, n), { recursive: true, force: true })
  return gone
}

function clinicalBin(binDir) {
  dropClinicalOnly(binDir)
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
