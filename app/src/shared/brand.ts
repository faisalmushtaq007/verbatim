/**
 * The product's name per edition. The clinical edition is Verbatim (named 2026-12-02; constitution PRODUCT_NAME):
 * every interface text written as "Verbatim" reads "Verbatim" there, so the translation tables stay upstream's.
 */
import { appIdentity, EDITION } from './edition'

export const BRAND: string = appIdentity(EDITION).name
/** text naming upstream, in the given name ("Verbatim's" → "Verbatim's"; web addresses, file names and VERBATIM_ stay) */
export const rename = (text: string, name: string): string => (name === 'Verbatim' ? text : text.replace(/(?<![\w.])Verbatim(?!\w|\.\w)/g, name))
/** text naming upstream, in this edition's name */
export const branded = (text: string): string => rename(text, BRAND)
