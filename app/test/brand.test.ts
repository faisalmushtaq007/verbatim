// the clinical edition is Verbatim: interface text written as "Yogurt" reads "Verbatim" there, upstream unchanged
import { describe, expect, it } from 'vitest'
import { BRAND, branded, rename } from '../src/shared/brand'
import { IS_CLINICAL } from '../src/shared/edition'
import { t } from '../src/shared/i18n'

describe('brand', () => {
  it('renames the product, not other words', () => {
    expect(rename("Yogurt couldn't finish saving", 'Verbatim')).toBe("Verbatim couldn't finish saving")
    expect(rename("Yogurt's notes model", 'Verbatim')).toBe("Verbatim's notes model")
    expect(rename('Visit yogurt.so or set VERBATIM_FAKE; Yogurt.app stays', 'Verbatim')).toBe('Visit yogurt.so or set VERBATIM_FAKE; Yogurt.app stays')
    expect(rename('Turn it on in Yogurt.', 'Verbatim')).toBe('Turn it on in Verbatim.')
    expect(rename('Yogurt', 'Yogurt')).toBe('Yogurt')
  })

  it('this edition: the name, and t() uses it', () => {
    expect(BRAND).toBe(IS_CLINICAL ? 'Verbatim' : 'Yogurt')
    expect(branded('Yogurt runs entirely on your computer')).toBe(`${BRAND} runs entirely on your computer`)
    expect(t("Yogurt couldn't finish saving")).toBe(`${BRAND} couldn't finish saving`)
  })
})
