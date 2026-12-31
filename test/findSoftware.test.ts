import { Buffer } from 'node:buffer'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { findSoftwareInstallLocation } from '../src/utils/findSoftware'

const mocks = vi.hoisted(() => ({ spawnSync: vi.fn() }))
vi.mock('cross-spawn', () => mocks)

describe('在 Windows 上探测安装路径', () => {
  beforeEach(() => vi.resetAllMocks())

  it('优先查卸载注册表，覆盖 HKCU/HKLM 并支持 UTF-8 与 GBK 解码', () => {
    const utf8Stdout = Buffer.from('INSTALL_LOCATION|C:\\Program Files\\中文', 'utf8')
    mocks.spawnSync.mockReturnValueOnce({ status: 0, stdout: utf8Stdout })
    expect(findSoftwareInstallLocation('HBuilder V')).toBe('C:\\Program Files\\中文')
    expect(mocks.spawnSync).toHaveBeenCalledOnce()
    const [command, args, options] = mocks.spawnSync.mock.calls[0]
    expect(command).toBe('powershell')
    expect(args.at(-2)).toBe('-EncodedCommand')
    const decodedScript = Buffer.from(args.at(-1), 'base64').toString('utf16le')
    expect(decodedScript).toContain('HKCU:')
    expect(decodedScript).toContain('WOW6432Node')
    expect(decodedScript).toContain('Encoding]::UTF8')
    expect(options).toMatchObject({ timeout: 5000, windowsHide: true })

    const gbkStdout = Buffer.concat([Buffer.from('INSTALL_LOCATION|C:\\Program Files\\'), Buffer.from('d6d0cec4', 'hex')])
    mocks.spawnSync.mockReturnValueOnce({ status: 0, stdout: gbkStdout })
    expect(findSoftwareInstallLocation('HBuilder V')).toBe('C:\\Program Files\\中文')
  })

  it('从图标路径中去掉引号和索引', () => {
    mocks.spawnSync.mockReturnValue({ status: 0, stdout: Buffer.from('DISPLAY_ICON|"C:\\Program Files\\App\\App.exe",0\r\n') })
    expect(findSoftwareInstallLocation('App')).toBe('C:/Program Files/App')
  })

  it('卸载信息无效时查询兼容性助手，大小写不敏感且只接受文件名完全匹配的记录', () => {
    mocks.spawnSync.mockReturnValueOnce({ status: 1 })
      .mockReturnValueOnce({ status: 0, stdout: Buffer.from('  D:\\OtherApp.exe    REG_BINARY  00\r\n  \\??\\D:\\My App\\APP.exe    REG_BINARY  00\r\n') })
    expect(findSoftwareInstallLocation('App')).toBe('D:/My App')
    expect(mocks.spawnSync).toHaveBeenLastCalledWith('reg', ['query', expect.stringContaining('Compatibility Assistant'), '/f', 'App.exe'], expect.anything())
  })

  it('查询超时或失败时返回未找到', () => {
    mocks.spawnSync.mockReturnValue({ status: null, error: new Error('超时') })
    expect(findSoftwareInstallLocation('App')).toBeNull()
  })
})
