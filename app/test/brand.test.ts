// the clinical edition is Verbatim: interface text written as "Verbatim" reads "Verbatim" there, upstream unchanged
import { describe, expect, it } from 'vitest'
import { BRAND, branded, rename } from '../src/shared/brand'
import { IS_CLINICAL } from '../src/shared/edition'
import { t } from '../src/shared/i18n'

describe('brand', () => {
  it('renames the product, not other words', () => {
    expect(rename("Verbatim couldn't finish saving", 'Verbatim')).toBe("Verbatim couldn't finish saving")
    expect(rename("Verbatim's notes model", 'Verbatim')).toBe("Verbatim's notes model")
    expect(rename('Visit verbatim.so or set VERBATIM_FAKE; Verbatim.app stays', 'Verbatim')).toBe('Visit verbatim.so or set VERBATIM_FAKE; Verbatim.app stays')
    expect(rename('Turn it on in Verbatim.', 'Verbatim')).toBe('Turn it on in Verbatim.')
    expect(rename('Verbatim', 'Verbatim')).toBe('Verbatim')
  })

  it('this edition: the name, and t() uses it', () => {
    expect(BRAND).toBe(IS_CLINICAL ? 'Verbatim' : 'Verbatim')
    expect(branded('Verbatim runs entirely on your computer')).toBe(`${BRAND} runs entirely on your computer`)
    expect(t("Verbatim couldn't finish saving")).toBe(`${BRAND} couldn't finish saving`)
  })
})
