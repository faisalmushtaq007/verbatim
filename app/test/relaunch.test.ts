import { expect, it } from 'vitest'
import { relaunchOptions, stripAppImageEnv } from '../src/main/relaunch'

it('reopens the exact installed Mac bundle through Launch Services without inherited Electron arguments', () => {
  expect(relaunchOptions('darwin', true, '/Users/sam/My Apps/Verbatim.app/Contents/MacOS/Verbatim')).toEqual({ execPath: '/usr/bin/open', args: ['-n', '-a', '/Users/sam/My Apps/Verbatim.app'] })
})
it('leaves development and non-Mac relaunches to Electron', () => {
  expect(relaunchOptions('darwin', false, '/dev/Electron.app/Contents/MacOS/Electron')).toBeUndefined()
  expect(relaunchOptions('win32', true, 'C:\\Verbatim.exe')).toBeUndefined()
})

it('Linux starts the AppImage itself again: its mount goes away when Verbatim quits', () => {
  expect(relaunchOptions('linux', true, '/tmp/.mount_abc/verbatim', '/home/sam/Verbatim.AppImage')).toEqual({ execPath: '/home/sam/Verbatim.AppImage' })
  expect(relaunchOptions('linux', true, '/usr/bin/verbatim')).toBeUndefined()
})

it('a relaunch forgets the library path that points into the AppImage mount it takes with it', () => {
  const env = { APPDIR: '/tmp/.mount_abc', LD_LIBRARY_PATH: '/tmp/.mount_abc/usr/lib:/opt/lib' }
  stripAppImageEnv(env)
  expect(env.LD_LIBRARY_PATH).toBe('/opt/lib')
  const onlyMount = { APPDIR: '/tmp/.mount_abc', LD_LIBRARY_PATH: '/tmp/.mount_abc/usr/lib' }
  stripAppImageEnv(onlyMount)
  expect(onlyMount.LD_LIBRARY_PATH).toBeUndefined()
})

it('a .deb or a dev run keeps the library path it was started with', () => {
  const env = { LD_LIBRARY_PATH: '/opt/lib' }
  stripAppImageEnv(env)
  expect(env.LD_LIBRARY_PATH).toBe('/opt/lib')
})
