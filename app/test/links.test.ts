import { describe, expect, it } from 'vitest'
import { createOpenLink } from '../src/main/links'

const setup = (clinical: boolean) => {
  const opened: string[] = []
  const logs: string[] = []
  return { opened, logs, open: createOpenLink({ clinical, open: (u) => { opened.push(u) }, log: (l) => logs.push(l) }) }
}

describe('openLink (FR-009)', () => {
  it('upstream opens https links in the browser', () => {
    const s = setup(false)
    expect(s.open('https://verbatim.so/help')).toEqual({ opened: true })
    expect(s.opened).toEqual(['https://verbatim.so/help'])
  })

  it('clinical never opens a web page and logs the host only', () => {
    const s = setup(true)
    expect(s.open('https://calendar.google.com/calendar/u/0/r?patient=x')).toEqual({ opened: false })
    expect(s.open('https://verbatim.so')).toEqual({ opened: false })
    expect(s.opened).toEqual([])
    expect(s.logs).toEqual(['link suppressed host=calendar.google.com', 'link suppressed host=verbatim.so'])
  })

  it('the system settings pages still open in clinical: they are local', () => {
    const s = setup(true)
    expect(s.open('x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone')).toEqual({ opened: true })
    expect(s.open('ms-settings:privacy-microphone')).toEqual({ opened: true })
    expect(s.opened).toHaveLength(2)
  })

  it('other schemes never open in either edition', () => {
    for (const clinical of [false, true]) {
      const s = setup(clinical)
      for (const u of ['http://example.com', 'file:///etc/passwd', 'javascript:alert(1)', 'mailto:a@b.c']) expect(s.open(u)).toEqual({ opened: false })
      expect(s.opened).toEqual([])
    }
  })
})
