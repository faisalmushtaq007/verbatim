import { RendererGuard, RendererFailureTest } from './components/RendererGuard'
import { installNoteLifecycle } from './noteLifecycle'
import { installRendererErrors } from './rendererErrors'
import { installFocusNavigation } from './focusNavigation'
import { installScrollActivity } from './scrollActivity'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import './workspace.css'
import './setup.css'
// Verbatim's theme: only under :root.clinical, set below in the clinical edition
import './clinical.css'
import { App } from './App'
import { Prompt } from './windows/Prompt'
import { Widget } from './windows/Widget'
import { applyLanguage, useLanguage } from './i18n'
import { IS_CLINICAL, IS_PILOT, PILOT_LABEL } from '../../shared/edition'
import { BRAND } from '../../shared/brand'

// The small prompt card and the recording widget are the same page with #prompt and #widget
const Which = location.hash === '#prompt' ? Prompt : location.hash === '#widget' ? Widget : App
document.documentElement.classList.toggle('main-window', Which === App)
// the clinical edition is Verbatim: its own colours (styles.css :root.clinical), name and icons
if (IS_CLINICAL) {
  document.documentElement.classList.add('clinical')
  // a pilot says so in the window title too (specs/006 research §2)
  document.title = IS_PILOT ? `${BRAND} — ${PILOT_LABEL}` : BRAND
  for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel=icon]')) link.href = link.href.replace(/\/(favicon[^/]*\.png)$/, '/clinical/$1')
}
// Windows and Linux: the system's window buttons over the top right, no traffic lights (workspace.css)
if (window.verbatim.platform !== 'darwin') document.documentElement.dataset.chrome = 'overlay'
installRendererErrors()
if (Which === App) { installFocusNavigation(document); installScrollActivity(document); installNoteLifecycle() }
// everything re-renders in a newly picked language, in every window at once
function Page() { useLanguage(); return <Which /> }
const render = () => createRoot(document.getElementById('root')!).render(<StrictMode><RendererGuard><RendererFailureTest><Page /></RendererFailureTest></RendererGuard></StrictMode>)
window.verbatim.settings.onLanguage(applyLanguage)
// the interface language first, so no window flashes English (or the wrong direction)
window.verbatim.settings.get().then((s) => applyLanguage(s.locale), () => {}).finally(render)
