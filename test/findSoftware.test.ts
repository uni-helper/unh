import { Buffer } from 'node:buffer'
import os from 'node:os'
import { join } from 'pathe'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { findSoftwareInstallLocation } from '../src/utils/findSoftware'

const mocks = vi.hoisted(() => ({
  sync: vi.fn(),
  existsSync: vi.fn(),
  platform: { isMacOS: false, isWindows: true },
}))

vi.mock('cross-spawn', () => ({ sync: mocks.sync }))
vi.mock('node:fs', () => ({ existsSync: mocks.existsSync }))
vi.mock('std-env', () => mocks.platform)

describe('安装路径探测', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.platform.isMacOS = false
    mocks.platform.isWindows = true
  })

  it('优先查卸载注册表，保留带空格的安装路径并按 GBK 解码', () => {
    const stdout = Buffer.concat([Buffer.from('INSTALL_LOCATION|C:\\Program Files\\'), Buffer.from('d6d0cec4', 'hex')])
    mocks.sync.mockReturnValue({ status: 0, stdout })
    expect(findSoftwareInstallLocation('HBuilder V')).toBe('C:\\Program Files\\中文')
    expect(mocks.sync).toHaveBeenCalledOnce()
    const [command, args, options] = mocks.sync.mock.calls[0]
    expect(command).toBe('powershell')
    expect(args.at(-2)).toBe('-EncodedCommand')
    expect(Buffer.from(args.at(-1), 'base64').toString('utf16le')).toContain('WOW6432Node')
    expect(options).toMatchObject({ timeout: 5000, windowsHide: true })
  })

  it('从图标路径中去掉引号和索引', () => {
    mocks.sync.mockReturnValue({ status: 0, stdout: Buffer.from('DISPLAY_ICON|"C:\\Program Files\\App\\App.exe",0\r\n') })
    expect(findSoftwareInstallLocation('App')).toBe('C:/Program Files/App')
  })

  it('卸载信息无效时查询兼容性助手，只接受文件名完全匹配的记录', () => {
    mocks.sync.mockReturnValueOnce({ status: 1 })
      .mockReturnValueOnce({ status: 0, stdout: Buffer.from('  D:\\OtherApp.exe    REG_BINARY  00\r\n  \\??\\D:\\My App\\APP.exe    REG_BINARY  00\r\n') })
    expect(findSoftwareInstallLocation('App')).toBe('D:/My App')
    expect(mocks.sync).toHaveBeenLastCalledWith('reg', ['query', expect.stringContaining('Compatibility Assistant'), '/f', 'App.exe', '/c'], expect.anything())
  })

  it('查询超时或失败时返回未找到', () => {
    mocks.sync.mockReturnValue({ status: null, error: new Error('超时') })
    expect(findSoftwareInstallLocation('App')).toBeNull()
  })

  it('在 macOS 上按系统和用户目录的顺序查找', () => {
    mocks.platform.isMacOS = true
    mocks.platform.isWindows = false
    mocks.existsSync.mockReturnValueOnce(false).mockReturnValueOnce(true)
    expect(findSoftwareInstallLocation('Demo')).toBe(join(os.homedir(), 'Applications/Demo.app'))
    expect(mocks.existsSync).toHaveBeenNthCalledWith(1, '/Applications/Demo.app')
    expect(mocks.sync).not.toHaveBeenCalled()
  })
})
