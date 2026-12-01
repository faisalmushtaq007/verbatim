import { IS_CLINICAL } from './edition'

// the clinical edition links nowhere (specs/001-offline-lockdown FR-009): no website, repository or credit link in it
export const projectWebsite = IS_CLINICAL ? 'about:blank' : 'https://yogurt.so'
export const projectRepository = IS_CLINICAL ? 'about:blank' : 'https://github.com/FrigadeHQ/yogurt'
