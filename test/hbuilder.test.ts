import type { MockInstance } from 'vitest'
import { Buffer } from 'node:buffer'
import { EventEmitter } from 'node:events'
import os from 'node:os'
import { stripVTControlCharacters } from 'node:util'
import path from 'pathe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  composeHBuilderArgs,
  ensureHBuilderHeadless,
  getHBuilderFailureMessage,
  resolveHBuilderCliPath,
  resolveHBuilderPlatform,
  resolveUniAppXSDK,
  runHBuilderBuild,
  runHBuilderDev,
} from '../src/logics/hbuilder'
import { watchBuildOutput } from '../src/logics/hbuilder/artifact'

const state = vi.hoisted(() => ({
  platform: 'mac' as 'mac' | 'windows' | 'linux',
  existsSync: vi.fn(),
  statSync: vi.fn(),
  readFileSync: vi.fn(),
  writeFileSync: vi.fn(),
  unlinkSync: vi.fn(),
  logInfo: vi.fn(),
  findSoftware: vi.fn(),
  spawn: vi.fn(),
}))

vi.mock('std-env', () => ({
  get isMacOS() {
    return state.platform === 'mac'
  },
  get isWindows() {
    return state.platform === 'windows'
  },
  get isLinux() {
    return state.platform === 'linux'
  },
}))

vi.mock('node:fs', () => ({
  default: {
    existsSync: state.existsSync,
    statSync: state.statSync,
    readFileSync: state.readFileSync,
    writeFileSync: state.writeFileSync,
    unlinkSync: state.unlinkSync,
  },
  existsSync: state.existsSync,
}))

vi.mock('../src/utils/log', () => ({
  logger: { info: state.logInfo },
}))

vi.mock('../src/utils/findSoftware', () => ({
  findSoftwareInstallLocation: state.findSoftware,
}))

vi.mock('cross-spawn', () => ({
  spawn: state.spawn,
}))

const originalHome = process.env.HBUILDERV_HOME
const originalHxHome = process.env.HX_HOME

describe('resolveUniAppXSDK', () => {
  it('未配置 sdk 时默认 HBuilder V', () => {
    expect(resolveUniAppXSDK(undefined)).toBe('hbuilder-v')
    expect(resolveUniAppXSDK(false)).toBe('hbuilder-v')
    expect(resolveUniAppXSDK(true)).toBe('hbuilder-v')
    expect(resolveUniAppXSDK({})).toBe('hbuilder-v')
  })

  it('支持 hbuilder-v 与 hbuilder-x', () => {
    expect(resolveUniAppXSDK({ sdk: 'hbuilder-v' })).toBe('hbuilder-v')
    expect(resolveUniAppXSDK({ sdk: 'hbuilder-x' })).toBe('hbuilder-x')
  })

  it('不支持的 sdk 报错并列出可选值', () => {
    expect(() => resolveUniAppXSDK({ sdk: 'other' as any }))
      .toThrow(/uniappx\.sdk 不支持 "other".*hbuilder-v.*hbuilder-x/)
  })
})

describe('resolveHBuilderCliPath', () => {
  beforeEach(() => {
    state.platform = 'mac'
    state.existsSync.mockReset().mockReturnValue(false)
    state.findSoftware.mockReset().mockReturnValue(null)
    state.spawn.mockReset()
    delete process.env.HBUILDERV_HOME
    delete process.env.HX_HOME
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    if (originalHome === undefined) {
      delete process.env.HBUILDERV_HOME
    }
    else {
      process.env.HBUILDERV_HOME = originalHome
    }
    if (originalHxHome === undefined) {
      delete process.env.HX_HOME
    }
    else {
      process.env.HX_HOME = originalHxHome
    }
  })

  it('非 macOS / Windows 直接报错', () => {
    state.platform = 'linux'

    expect(() => resolveHBuilderCliPath()).toThrow('HBuilder V 仅支持 macOS 和 Windows')
    expect(state.existsSync).not.toHaveBeenCalled()
  })

  it('应优先使用配置的字符串路径，且不触发任何子进程', () => {
    state.existsSync.mockImplementation(p => p === '/custom/cli')

    expect(resolveHBuilderCliPath({ cliPath: '/custom/cli' })).toBe('/custom/cli')
    expect(state.findSoftware).not.toHaveBeenCalled()
    expect(state.spawn).not.toHaveBeenCalled()
  })

  it('配置对象应按当前系统取值', () => {
    const cliPath = { mac: '/mac/cli', windows: 'C:\\HBuilderV\\bin\\cli.cmd' }
    state.existsSync.mockImplementation(p => p === '/mac/cli')
    expect(resolveHBuilderCliPath({ cliPath })).toBe('/mac/cli')

    state.platform = 'windows'
    state.existsSync.mockReset().mockImplementation(p => p === cliPath.windows)
    expect(resolveHBuilderCliPath({ cliPath })).toBe(cliPath.windows)
  })

  it('配置优先于 HBUILDERV_HOME 与自动探测', () => {
    process.env.HBUILDERV_HOME = '/env/bin'
    state.existsSync.mockReturnValue(true)

    expect(resolveHBuilderCliPath({ cliPath: '/custom/cli' })).toBe('/custom/cli')
    expect(state.findSoftware).not.toHaveBeenCalled()
  })

  it('显式配置的路径不存在时直接报错，不回退', () => {
    process.env.HBUILDERV_HOME = '/env/bin'
    state.existsSync.mockReturnValue(false)

    expect(() => resolveHBuilderCliPath({ cliPath: '/missing/cli' }))
      .toThrow('来自配置 uniappx.hbuilderV.cliPath')
    expect(state.findSoftware).not.toHaveBeenCalled()
  })

  it('环境变量 HBUILDERV_HOME 在 macOS 上拼接 cli', () => {
    process.env.HBUILDERV_HOME = '/opt/hbuilder/bin'
    state.existsSync.mockImplementation(p => p === '/opt/hbuilder/bin/cli')

    expect(resolveHBuilderCliPath()).toBe('/opt/hbuilder/bin/cli')
    expect(state.findSoftware).not.toHaveBeenCalled()
  })

  it('环境变量 HBUILDERV_HOME 指定的路径不存在时报错', () => {
    process.env.HBUILDERV_HOME = '/opt/hbuilder/bin'

    expect(() => resolveHBuilderCliPath()).toThrow('HBUILDERV_HOME=/opt/hbuilder/bin')
  })

  it('环境变量 HBUILDERV_HOME 在 Windows 上拼接 cli.cmd', () => {
    state.platform = 'windows'
    process.env.HBUILDERV_HOME = 'C:\\HBuilderV\\bin'
    state.existsSync.mockImplementation(p => p === 'C:/HBuilderV/bin/cli.cmd')

    expect(resolveHBuilderCliPath()).toBe('C:/HBuilderV/bin/cli.cmd')
  })

  it('macOS 自动探测正式版安装位置', () => {
    const expected = '/Applications/HBuilderV.app/Contents/Resources/app/bin/cli'
    state.existsSync.mockImplementation(p => p === expected)

    expect(resolveHBuilderCliPath()).toBe(expected)
  })

  it('macOS 没有正式版时探测 Alpha 版', () => {
    const expected = '/Applications/HBuilderV-Alpha.app/Contents/Resources/app/bin/cli'
    state.existsSync.mockImplementation(p => p === expected)

    expect(resolveHBuilderCliPath()).toBe(expected)
  })

  it('macOS 自动探测用户 Applications 目录', () => {
    const expected = path.join(os.homedir(), 'Applications/HBuilderV.app/Contents/Resources/app/bin/cli')
    state.existsSync.mockImplementation(p => p === expected)

    expect(resolveHBuilderCliPath()).toBe(expected)
  })

  it('在 Windows 上通过注册表查找结果拼接 bin/cli.cmd', () => {
    state.platform = 'windows'
    const expected = 'C:/Program Files/HBuilder V/bin/cli.cmd'
    state.findSoftware.mockImplementation((name: string) =>
      name === 'HBuilder V' ? 'C:\\Program Files\\HBuilder V' : null,
    )
    state.existsSync.mockImplementation(p => p === expected)

    expect(resolveHBuilderCliPath()).toBe(expected)
    expect(state.findSoftware).toHaveBeenCalled()
  })

  it('windows 跳过同名脚本和相对路径，只选带有 HBuilder V 主程序的 bin 目录', () => {
    state.platform = 'windows'
    vi.stubEnv('PATH', '.\\bin;C:\\other\\bin;"D:\\HBuilder V\\bin"')
    state.existsSync.mockImplementation((p: string) => p.endsWith('cli.cmd') || p === 'D:/HBuilder V/HBuilderV.exe')
    expect(resolveHBuilderCliPath()).toBe('D:/HBuilder V/bin/cli.cmd')
    expect(state.findSoftware).not.toHaveBeenCalled()
    expect(state.spawn).not.toHaveBeenCalled()
  })

  it('macOS 所有候选都不存在时报错并列出尝试位置与配置方式', () => {
    expect(() => resolveHBuilderCliPath()).toThrow(/已尝试以下位置/)
    expect(() => resolveHBuilderCliPath()).toThrow(/Applications\/HBuilderV\.app/)
    expect(() => resolveHBuilderCliPath()).toThrow('uniappx.hbuilderV.cliPath')
    expect(() => resolveHBuilderCliPath()).toThrow('HBUILDERV_HOME')
  })

  it('hbuilder-x 支持配置字符串并优先于 HX_HOME 与自动探测', () => {
    process.env.HX_HOME = '/opt/hbuilderx'
    state.existsSync.mockImplementation(p => p === '/custom/hbuilderx-cli' || p === '/opt/hbuilderx/cli')

    expect(resolveHBuilderCliPath({ cliPath: '/custom/hbuilderx-cli' }, 'hbuilder-x')).toBe('/custom/hbuilderx-cli')
    expect(state.findSoftware).not.toHaveBeenCalled()
  })

  it('hbuilder-x 配置对象按当前系统取值，路径不存在时提示对应配置项', () => {
    const cliPath = { mac: '/Applications/HBuilderX.app/Contents/MacOS/cli', windows: 'C:\\HBuilderX\\cli.exe' }
    state.existsSync.mockImplementation(p => p === cliPath.mac)
    expect(resolveHBuilderCliPath({ cliPath }, 'hbuilder-x')).toBe(cliPath.mac)

    state.platform = 'windows'
    state.existsSync.mockReset().mockImplementation(p => p === cliPath.windows)
    expect(resolveHBuilderCliPath({ cliPath }, 'hbuilder-x')).toBe(cliPath.windows)

    state.existsSync.mockReturnValue(false)
    expect(() => resolveHBuilderCliPath({ cliPath }, 'hbuilder-x'))
      .toThrow('来自配置 uniappx.hbuilderX.cliPath')
  })

  it('hbuilder-x 环境变量 HX_HOME 在 macOS 和 Windows 上拼接对应可执行文件', () => {
    process.env.HX_HOME = '/opt/hbuilderx'
    state.existsSync.mockImplementation(p => p === '/opt/hbuilderx/cli')
    expect(resolveHBuilderCliPath(undefined, 'hbuilder-x')).toBe('/opt/hbuilderx/cli')

    state.platform = 'windows'
    process.env.HX_HOME = 'C:\\HBuilderX'
    state.existsSync.mockReset().mockImplementation(p => p === 'C:/HBuilderX/cli.exe')
    expect(resolveHBuilderCliPath(undefined, 'hbuilder-x')).toBe('C:/HBuilderX/cli.exe')

    state.existsSync.mockReturnValue(false)
    expect(() => resolveHBuilderCliPath(undefined, 'hbuilder-x')).toThrow('HX_HOME=C:\\HBuilderX')
  })

  it('hbuilder-x 在 macOS 自动探测正式版、Alpha 版和用户 Applications 目录', () => {
    const formal = '/Applications/HBuilderX.app/Contents/MacOS/cli'
    state.existsSync.mockImplementation(p => p === formal)
    expect(resolveHBuilderCliPath(undefined, 'hbuilder-x')).toBe(formal)

    const alpha = '/Applications/HBuilderX-Alpha.app/Contents/MacOS/cli'
    state.existsSync.mockReset().mockImplementation(p => p === alpha)
    expect(resolveHBuilderCliPath(undefined, 'hbuilder-x')).toBe(alpha)

    const user = path.join(os.homedir(), 'Applications/HBuilderX.app/Contents/MacOS/cli')
    state.existsSync.mockReset().mockImplementation(p => p === user)
    expect(resolveHBuilderCliPath(undefined, 'hbuilder-x')).toBe(user)
  })

  it('hbuilder-x 在 Windows 通过注册表查找安装目录并拼接 cli.exe', () => {
    state.platform = 'windows'
    state.findSoftware.mockImplementation((name: string) =>
      name === 'HBuilderX' ? 'C:\\Program Files\\HBuilderX' : null,
    )
    state.existsSync.mockImplementation(p => p === 'C:/Program Files/HBuilderX/cli.exe')

    expect(resolveHBuilderCliPath(undefined, 'hbuilder-x')).toBe('C:/Program Files/HBuilderX/cli.exe')
  })

  it('hbuilder-x 在 Windows PATH 中只接受带有 HBuilderX 主程序的 cli.exe', () => {
    state.platform = 'windows'
    vi.stubEnv('PATH', '.\\HBuilderX;C:\\other;"D:\\HBuilder X"')
    state.existsSync.mockImplementation((p: string) =>
      p === 'C:/other/cli.exe' || p === 'D:/HBuilder X/cli.exe' || p === 'D:/HBuilder X/HBuilderX.exe',
    )
    expect(resolveHBuilderCliPath(undefined, 'hbuilder-x')).toBe('D:/HBuilder X/cli.exe')
    expect(state.findSoftware).not.toHaveBeenCalled()
  })

  it('hbuilder-x 在 Linux 上允许字符串 cliPath 与 HX_HOME，缺失时给出配置提示', () => {
    state.platform = 'linux'
    state.existsSync.mockImplementation(p => p === '/opt/hbuilderx/cli')
    expect(resolveHBuilderCliPath({ cliPath: '/opt/hbuilderx/cli' }, 'hbuilder-x')).toBe('/opt/hbuilderx/cli')

    process.env.HX_HOME = '/opt/hbuilderx'
    expect(resolveHBuilderCliPath(undefined, 'hbuilder-x')).toBe('/opt/hbuilderx/cli')

    delete process.env.HX_HOME
    state.existsSync.mockReturnValue(false)
    expect(() => resolveHBuilderCliPath(undefined, 'hbuilder-x')).toThrow(/未找到 HBuilder X CLI/)
    expect(() => resolveHBuilderCliPath(undefined, 'hbuilder-x')).toThrow('uniappx.hbuilderX.cliPath')
    expect(() => resolveHBuilderCliPath(undefined, 'hbuilder-x')).toThrow('HX_HOME')
    expect(() => resolveHBuilderCliPath({ cliPath: { mac: '/mac', windows: 'C:\\cli.exe' } }, 'hbuilder-x'))
      .toThrow(/Linux.*字符串/)
  })
})

describe('ensureHBuilderHeadless', () => {
  const cliPath = '/Applications/HBuilderX.app/Contents/MacOS/cli'
  const iniPath = '/Applications/HBuilderX.app/Contents/MacOS/startup.ini'

  beforeEach(() => {
    state.platform = 'mac'
    state.existsSync.mockReset().mockReturnValue(false)
    state.readFileSync.mockReset()
    state.writeFileSync.mockReset()
    state.unlinkSync.mockReset()
    state.logInfo.mockReset()
  })

  it('未配置 headless 时不读写 startup.ini', () => {
    expect(ensureHBuilderHeadless(cliPath)).toBe(false)
    expect(ensureHBuilderHeadless(cliPath, {})).toBe(false)
    expect(state.existsSync).not.toHaveBeenCalled()
    expect(state.writeFileSync).not.toHaveBeenCalled()
    expect(state.unlinkSync).not.toHaveBeenCalled()
    expect(state.logInfo).not.toHaveBeenCalled()
  })

  it('开启后在 CLI 同目录创建 startup.ini 并提示重启', () => {
    expect(ensureHBuilderHeadless(cliPath, { headless: true })).toBe(true)
    expect(state.writeFileSync).toHaveBeenCalledExactlyOnceWith(iniPath, '[General]\nHBUILDERX_CLI_HEADLESS=true\n', 'utf8')
    expect(state.logInfo).toHaveBeenCalledWith(expect.stringContaining(iniPath))
  })

  it('在 Windows 下写入 cli.exe 同目录并保留已有内容与换行', () => {
    state.platform = 'windows'
    state.existsSync.mockReturnValue(true)
    state.readFileSync.mockReturnValue('[General]\r\nOTHER=1\r\nHBUILDERX_CLI_HEADLESS=false\r\n')
    expect(ensureHBuilderHeadless('C:/HBuilderX/cli.exe', { headless: true })).toBe(true)
    expect(state.writeFileSync).toHaveBeenCalledExactlyOnceWith(
      'C:/HBuilderX/startup.ini',
      '[General]\r\nOTHER=1\r\nHBUILDERX_CLI_HEADLESS=true\r\n',
      'utf8',
    )
  })

  it('没有 General 段时追加，General 段缺少该项时插入到段首', () => {
    state.existsSync.mockReturnValue(true)
    state.readFileSync.mockReturnValue('[Other]\nA=1\n')
    ensureHBuilderHeadless('/opt/cli', { headless: true })
    expect(state.writeFileSync).toHaveBeenLastCalledWith('/opt/startup.ini', '[Other]\nA=1\n\n[General]\nHBUILDERX_CLI_HEADLESS=true\n', 'utf8')

    state.readFileSync.mockReturnValue('[General]\n# keep\n[Other]\nX=1\n')
    ensureHBuilderHeadless('/opt/cli', { headless: true })
    expect(state.writeFileSync).toHaveBeenLastCalledWith('/opt/startup.ini', '[General]\nHBUILDERX_CLI_HEADLESS=true\n# keep\n[Other]\nX=1\n', 'utf8')
  })

  it('已为 true 时不重复写入', () => {
    state.existsSync.mockReturnValue(true)
    state.readFileSync.mockReturnValue('[General]\nHBUILDERX_CLI_HEADLESS=true\n')
    expect(ensureHBuilderHeadless('/opt/cli', { headless: true })).toBe(false)
    expect(state.writeFileSync).not.toHaveBeenCalled()
    expect(state.logInfo).not.toHaveBeenCalled()
  })

  it('在 Linux 上不写入配置，CLI 本身即无头运行', () => {
    state.platform = 'linux'
    expect(ensureHBuilderHeadless('/opt/hbuilderx/cli', { headless: true })).toBe(false)
    expect(ensureHBuilderHeadless('/opt/hbuilderx/cli', { headless: false })).toBe(false)
    expect(state.existsSync).not.toHaveBeenCalled()
  })

  it('关闭时从 startup.ini 移除该项并保留其他内容', () => {
    state.existsSync.mockReturnValue(true)
    state.readFileSync.mockReturnValue('[General]\r\nOTHER=1\r\nHBUILDERX_CLI_HEADLESS=true\r\n')
    expect(ensureHBuilderHeadless(cliPath, { headless: false })).toBe(true)
    expect(state.writeFileSync).toHaveBeenCalledExactlyOnceWith(iniPath, '[General]\r\nOTHER=1\r\n', 'utf8')
    expect(state.unlinkSync).not.toHaveBeenCalled()
    expect(state.logInfo).toHaveBeenCalledWith(expect.stringContaining('已移除'))
  })

  it('关闭时移除空 General 段并保留其他段，文件没有其他内容时直接删除', () => {
    state.existsSync.mockReturnValue(true)
    state.readFileSync.mockReturnValue('[Other]\nA=1\n\n[General]\nHBUILDERX_CLI_HEADLESS=true\n')
    expect(ensureHBuilderHeadless('/opt/cli', { headless: false })).toBe(true)
    expect(state.writeFileSync).toHaveBeenLastCalledWith('/opt/startup.ini', '[Other]\nA=1\n', 'utf8')

    state.writeFileSync.mockReset()
    state.readFileSync.mockReturnValue('[General]\nHBUILDERX_CLI_HEADLESS=true\n')
    expect(ensureHBuilderHeadless('/opt/cli', { headless: false })).toBe(true)
    expect(state.unlinkSync).toHaveBeenCalledExactlyOnceWith('/opt/startup.ini')
    expect(state.writeFileSync).not.toHaveBeenCalled()
  })

  it('关闭时文件不存在或没有该项都不改动', () => {
    expect(ensureHBuilderHeadless(cliPath, { headless: false })).toBe(false)
    expect(state.writeFileSync).not.toHaveBeenCalled()
    expect(state.unlinkSync).not.toHaveBeenCalled()

    state.existsSync.mockReturnValue(true)
    state.readFileSync.mockReturnValue('[General]\nOTHER=1\n')
    expect(ensureHBuilderHeadless(cliPath, { headless: false })).toBe(false)
    expect(state.writeFileSync).not.toHaveBeenCalled()
    expect(state.unlinkSync).not.toHaveBeenCalled()
    expect(state.logInfo).not.toHaveBeenCalled()
  })

  it('读写失败时抛出带路径的错误', () => {
    state.writeFileSync.mockImplementation(() => {
      throw new Error('EACCES')
    })
    expect(() => ensureHBuilderHeadless(cliPath, { headless: true }))
      .toThrow(`写入 HBuilder X 无头模式配置失败：${iniPath}`)

    state.existsSync.mockReturnValue(true)
    state.readFileSync.mockImplementation(() => {
      throw new Error('EISDIR')
    })
    expect(() => ensureHBuilderHeadless(cliPath, { headless: true }))
      .toThrow(`读取 HBuilder X 无头模式配置失败：${iniPath}`)

    state.readFileSync.mockReset().mockReturnValue('[General]\nHBUILDERX_CLI_HEADLESS=true\n')
    state.unlinkSync.mockImplementation(() => {
      throw new Error('EPERM')
    })
    expect(() => ensureHBuilderHeadless(cliPath, { headless: false }))
      .toThrow(`删除 HBuilder X 无头模式配置失败：${iniPath}`)
  })
})

describe('resolveHBuilderPlatform', () => {
  it('h5 与 web 都归一成 h5', () => {
    expect(resolveHBuilderPlatform('dev', 'h5')).toBe('h5')
    expect(resolveHBuilderPlatform('dev', 'web')).toBe('h5')
    expect(resolveHBuilderPlatform('build', 'web')).toBe('h5')
  })

  it('h5:ssr 仅支持 build', () => {
    expect(resolveHBuilderPlatform('build', 'h5:ssr')).toBe('h5:ssr')
    expect(() => resolveHBuilderPlatform('dev', 'h5:ssr')).toThrow('h5:ssr 仅支持 build')
  })

  it('支持 uni-app x 的平台原样返回', () => {
    for (const platform of ['mp-weixin', 'app-android', 'app-ios', 'app-harmony']) {
      expect(resolveHBuilderPlatform('dev', platform)).toBe(platform)
      expect(resolveHBuilderPlatform('build', platform)).toBe(platform)
    }
  })

  it('uni-app x 不支持的平台报错并提示支持列表', () => {
    expect(() => resolveHBuilderPlatform('dev', 'mp-alipay')).toThrow('uni-app x 不支持平台 mp-alipay')
    expect(() => resolveHBuilderPlatform('build', 'mp-alipay')).toThrow(/build 支持的平台/)
    expect(() => resolveHBuilderPlatform('dev', 'app')).toThrow(/dev 支持的平台/)
  })
})

describe('composeHBuilderArgs', () => {
  const project = '/Users/demo/my project'

  beforeEach(() => {
    state.platform = 'mac'
    state.existsSync.mockReset().mockReturnValue(false)
  })

  it('dev h5 映射为 launch web，路径保持单个参数', () => {
    expect(composeHBuilderArgs('dev', 'h5', ['--browser', 'Chrome'], project))
      .toEqual(['launch', 'web', '--project', project, '--browser', 'Chrome'])
  })

  it('dev h5 未传 --browser 时自动选择本机已安装的浏览器', () => {
    state.existsSync.mockImplementation(p => p === '/Applications/Microsoft Edge.app')
    expect(composeHBuilderArgs('dev', 'h5', [], project))
      .toEqual(['launch', 'web', '--project', project, '--browser', 'Edge'])

    state.existsSync.mockImplementation(p => p === '/Applications/Safari.app')
    expect(composeHBuilderArgs('dev', 'h5', [], project))
      .toEqual(['launch', 'web', '--project', project, '--browser', 'Safari'])

    state.existsSync.mockImplementation(p => p === '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    expect(composeHBuilderArgs('dev', 'h5', [], project))
      .toEqual(['launch', 'web', '--project', project, '--browser', 'Chrome'])
  })

  it('dev h5 手动传了 --browser 时不覆盖', () => {
    state.existsSync.mockReturnValue(true)
    expect(composeHBuilderArgs('dev', 'h5', ['--browser', 'Firefox'], project))
      .toEqual(['launch', 'web', '--project', project, '--browser', 'Firefox'])
    expect(composeHBuilderArgs('dev', 'h5', ['--browser=Firefox'], project))
      .toEqual(['launch', 'web', '--project', project, '--browser=Firefox'])
  })

  it('在 Windows 上按默认安装路径探测浏览器', () => {
    state.platform = 'windows'
    state.existsSync.mockImplementation(p => p === 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe')
    expect(composeHBuilderArgs('dev', 'h5', [], project))
      .toEqual(['launch', 'web', '--project', project, '--browser', 'Edge'])
  })

  it('只有 dev h5 会自动注入 --browser', () => {
    state.existsSync.mockReturnValue(true)
    expect(composeHBuilderArgs('dev', 'mp-weixin', [], project))
      .toEqual(['launch', 'mp-weixin', '--project', project])
  })

  it('dev 其余平台走 launch', () => {
    expect(composeHBuilderArgs('dev', 'mp-weixin', [], project))
      .toEqual(['launch', 'mp-weixin', '--project', project])
    expect(composeHBuilderArgs('dev', 'app-android', [], project))
      .toEqual(['launch', 'app-android', '--project', project])
  })

  it('build h5 映射为 publish h5', () => {
    expect(composeHBuilderArgs('build', 'h5', ['--sourceMap'], project))
      .toEqual(['publish', 'h5', '--project', project, '--sourceMap'])
  })

  it('build h5:ssr 追加 --ssr true', () => {
    expect(composeHBuilderArgs('build', 'h5:ssr', [], project))
      .toEqual(['publish', 'h5', '--project', project, '--ssr', 'true'])
  })

  it('build mp-weixin 映射为 publish mp-weixin', () => {
    expect(composeHBuilderArgs('build', 'mp-weixin', [], project))
      .toEqual(['publish', 'mp-weixin', '--project', project])
  })

  it('build app 平台映射为 publish --type appResource', () => {
    expect(composeHBuilderArgs('build', 'app-android', [], project))
      .toEqual(['publish', 'app-android', '--type', 'appResource', '--project', project])
    expect(composeHBuilderArgs('build', 'app-ios', [], project))
      .toEqual(['publish', 'app-ios', '--type', 'appResource', '--project', project])
    expect(composeHBuilderArgs('build', 'app-harmony', [], project))
      .toEqual(['publish', 'app-harmony', '--type', 'appResource', '--project', project])
  })

  it('剔除 -m / --mode 的四种形态，其余参数保持原顺序', () => {
    const expected = ['launch', 'web', '--project', project, '--browser', 'Chrome', '--pageQuery', 'id=1&type=2']
    expect(composeHBuilderArgs('dev', 'h5', ['--browser', 'Chrome', '--mode', 'uat', '--pageQuery', 'id=1&type=2'], project))
      .toEqual(expected)
    expect(composeHBuilderArgs('dev', 'h5', ['-m', 'uat', '--browser', 'Chrome', '--pageQuery', 'id=1&type=2'], project))
      .toEqual(expected)
    expect(composeHBuilderArgs('dev', 'h5', ['--mode=uat', '--browser', 'Chrome', '--pageQuery', 'id=1&type=2'], project))
      .toEqual(expected)
  })

  it('不误删以 mode 开头的其他参数', () => {
    expect(composeHBuilderArgs('dev', 'h5', ['--model', 'x'], project))
      .toEqual(['launch', 'web', '--project', project, '--model', 'x'])
  })

  it.each(['--project', '--project=/other', '--type', '--type=wgt', '--ssr', '--ssr=false', '--platform=web'])('拒绝覆盖 %s', (flag) => {
    expect(() => composeHBuilderArgs('build', 'h5:ssr', [flag, 'x'], project)).toThrow('由 unh')
  })

  it('拒绝缺少值的模式和 Web 端仅编译模式', () => {
    expect(() => composeHBuilderArgs('dev', 'h5', ['--mode', '--browser', 'Edge'], project)).toThrow('缺少模式名')
    expect(() => composeHBuilderArgs('dev', 'h5', ['--compile=true'], project)).toThrow('不支持')
  })

  it('hbuilder-x 的 dev 保持 launch web，且不自动注入 --browser', () => {
    state.existsSync.mockReturnValue(true)
    expect(composeHBuilderArgs('dev', 'h5', [], project, 'hbuilder-x'))
      .toEqual(['launch', 'web', '--project', project])
    expect(composeHBuilderArgs('dev', 'h5', ['--browser', 'Built'], project, 'hbuilder-x'))
      .toEqual(['launch', 'web', '--project', project, '--browser', 'Built'])
    expect(composeHBuilderArgs('dev', 'mp-weixin', [], project, 'hbuilder-x'))
      .toEqual(['launch', 'mp-weixin', '--project', project])
  })

  it('hbuilder-x 的 Web 发行使用 publish web 并支持 SSR', () => {
    expect(composeHBuilderArgs('build', 'h5', ['--sourceMap'], project, 'hbuilder-x'))
      .toEqual(['publish', 'web', '--project', project, '--sourceMap'])
    expect(composeHBuilderArgs('build', 'h5:ssr', [], project, 'hbuilder-x'))
      .toEqual(['publish', 'web', '--project', project, '--ssr', 'true'])
  })

  it('hbuilder-x 的其他平台参数与 HBuilder V 一致', () => {
    expect(composeHBuilderArgs('build', 'mp-weixin', [], project, 'hbuilder-x'))
      .toEqual(['publish', 'mp-weixin', '--project', project])
    expect(composeHBuilderArgs('build', 'app-android', [], project, 'hbuilder-x'))
      .toEqual(['publish', 'app-android', '--type', 'appResource', '--project', project])
    expect(composeHBuilderArgs('build', 'app-harmony', [], project, 'hbuilder-x'))
      .toEqual(['publish', 'app-harmony', '--type', 'appResource', '--project', project])
  })
})

interface FakeChild extends EventEmitter {
  kill: ReturnType<typeof vi.fn>
  stdout: EventEmitter
  stderr: EventEmitter
}

function createChild(): FakeChild {
  const child = new EventEmitter() as FakeChild
  child.kill = vi.fn(() => child.emit('close', null, 'SIGTERM'))
  child.stdout = new EventEmitter()
  child.stderr = new EventEmitter()
  return child
}

const tick = () => new Promise<void>(resolve => setImmediate(resolve))

describe('runHBuilderDev / runHBuilderBuild', () => {
  let children: FakeChild[]
  let stdoutWrite: MockInstance
  let stderrWrite: MockInstance

  function written(): string {
    return stdoutWrite.mock.calls.map(([chunk]) => chunk).join('')
  }

  beforeEach(() => {
    children = []
    state.statSync.mockReset()
    stdoutWrite = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    stderrWrite = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    state.spawn.mockReset()
    state.spawn.mockImplementation(() => {
      const child = createChild()
      children.push(child)
      return child
    })
  })

  afterEach(() => {
    vi.useRealTimers()
    stdoutWrite.mockRestore()
    stderrWrite.mockRestore()
  })

  it('build 先导入项目再执行 publish，成功返回 ok', async () => {
    const promise = runHBuilderBuild('/cli', '/project', ['publish', 'h5', '--project', '/project'])
    await tick()

    expect(state.spawn).toHaveBeenCalledTimes(1)
    expect(state.spawn).toHaveBeenNthCalledWith(1, '/cli', ['project', 'open', '--path', '/project'], expect.objectContaining({ cwd: '/project', stdio: 'pipe' }))

    children[0]!.emit('close', 0, null)
    await tick()

    expect(state.spawn).toHaveBeenCalledTimes(2)
    expect(state.spawn).toHaveBeenNthCalledWith(2, '/cli', ['publish', 'h5', '--project', '/project'], expect.objectContaining({ cwd: '/project', stdio: 'pipe' }))

    children[1]!.stdout.emit('data', Buffer.from('项目 demo 编译成功。\n'))
    children[1]!.stderr.emit('data', Buffer.from('publish warning'))
    expect(written()).toBe('项目 demo 编译成功。\n')
    expect(stderrWrite).toHaveBeenCalledWith('publish warning')
    children[1]!.emit('close', 0, null)

    await expect(promise).resolves.toMatchObject({ ok: true, stage: 'command', code: 0, signal: null })
  })

  it('project open 成功时不转发输出，失败时转发', async () => {
    const okPromise = runHBuilderBuild('/cli', '/project', ['publish', 'h5', '--project', '/project'])
    await tick()
    children[0]!.stdout.emit('data', Buffer.from('项目导入成功\n'))
    children[0]!.stderr.emit('data', Buffer.from('导入提示\n'))
    children[0]!.emit('close', 0, null)
    await tick()
    expect(written()).toBe('')
    expect(stderrWrite).not.toHaveBeenCalled()
    children[1]!.stdout.emit('data', Buffer.from('发行成功\n'))
    children[1]!.emit('close', 0, null)
    await expect(okPromise).resolves.toMatchObject({ ok: true })

    children = []
    stdoutWrite.mockClear()
    const failPromise = runHBuilderBuild('/cli', '/project', ['publish', 'h5', '--project', '/project'])
    await tick()
    children[0]!.stdout.emit('data', Buffer.from('项目不存在\n'))
    children[0]!.stderr.emit('data', Buffer.from('导入失败\n'))
    expect(written()).toBe('')
    expect(stderrWrite).not.toHaveBeenCalled()
    children[0]!.emit('close', 1, null)
    await expect(failPromise).resolves.toMatchObject({ ok: false, stage: 'open' })
    expect(written()).toBe('项目不存在\n')
    expect(stderrWrite).toHaveBeenCalledExactlyOnceWith('导入失败\n')
  })

  it('build 原样转发 HBuilder V 输出', async () => {
    const promise = runHBuilderBuild('/cli', '/project', ['publish', 'h5', '--project', '/project'])
    await tick()
    children[0]!.emit('close', 0, null)
    await tick()

    stdoutWrite.mockClear()
    children[1]!.stdout.emit('data', Buffer.from('14:23:17.628 正在编译中...\n14:23:18.200 发行成功\n'))
    children[1]!.emit('close', 0, null)

    await expect(promise).resolves.toMatchObject({ ok: true })
    expect(written()).toBe('14:23:17.628 正在编译中...\n14:23:18.200 发行成功\n')
  })

  it('project open 失败时不执行主命令', async () => {
    const promise = runHBuilderBuild('/cli', '/project', ['publish', 'h5', '--project', '/project'])
    await tick()
    children[0]!.emit('close', 1, null)

    await expect(promise).resolves.toMatchObject({ ok: false, stage: 'open', code: 1, signal: null })
    expect(state.spawn).toHaveBeenCalledTimes(1)
  })

  it.each(['stdout', 'stderr'] as const)('导入失败即使退出码为 0 也回显 %s 并中止', async (stream) => {
    const promise = runHBuilderBuild('/cli', '/project', ['publish', 'h5'])
    const message = '15:11:08.149 路径 /project 不存在\n'
    children[0]![stream].emit('data', Buffer.from(message))
    children[0]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: false, stage: 'open', code: 0 })
    expect(state.spawn).toHaveBeenCalledTimes(1)
    expect(stream === 'stdout' ? stdoutWrite : stderrWrite).toHaveBeenCalledWith(message)
  })

  it.each([
    ['15:11:08.149 项目 /project 不存在，请先导入', ''],
    ['项目 demo 编译成功。\n', '请先登录 HBuilder'],
    ['正在编译中...\n', ''],
    ['项目 demo 编译成功。\n', '{"success":false}'],
    ['', ''],
  ])('发行未成功时拒绝零退出码和旧产物 (%s, %s)', async (out, err) => {
    state.statSync.mockReturnValue({ isFile: () => true, size: 1, mtimeMs: 1 })
    const promise = runHBuilderBuild('/cli', '/project', ['publish', 'mp-weixin'])
    children[0]!.emit('close', 0, null)
    await tick()
    children[1]!.stdout.emit('data', Buffer.from(out))
    children[1]!.stderr.emit('data', Buffer.from(err))
    children[1]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: false, code: 0, stage: 'command' })
  })

  it.each(['', '发行失败'])('静默发行可以使用本次产物判断，但明确错误优先 (%s)', async (err) => {
    const promise = runHBuilderBuild('/cli', '/project', ['publish', 'mp-weixin'])
    children[0]!.emit('close', 0, null)
    await tick()
    expect(state.statSync).toHaveBeenCalledWith(path.join('/project', 'unpackage/dist/build/mp-weixin/app.json'), expect.anything())
    state.statSync.mockReturnValue({ isFile: () => true, size: 1, mtimeMs: 2 })
    children[1]!.stderr.emit('data', Buffer.from(err))
    children[1]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: !err })
  })

  it.each(['', '上传失败', '上传成功'])('要求上传时不能只看编译成功 (%s)', async (message) => {
    const promise = runHBuilderBuild('/cli', '/project', ['publish', 'mp-weixin', '--upload', 'true'])
    children[0]!.emit('close', 0, null)
    await tick()
    children[1]!.stdout.emit('data', Buffer.from(`项目 demo 编译成功。\n${message}`))
    children[1]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: message === '上传成功' })
    expect(state.statSync).not.toHaveBeenCalled()
  })

  it('中文输出在 UTF-8 字节中间截断后仍能还原并识别错误', async () => {
    const promise = runHBuilderBuild('/cli', '/project', ['publish', 'h5'])
    children[0]!.emit('close', 0, null)
    await tick()
    for (const stream of ['stdout', 'stderr'] as const) {
      const bytes = Buffer.from(stream === 'stdout' ? '编译成功\n' : '发布失败\n')
      for (const byte of bytes)
        children[1]![stream].emit('data', Buffer.from([byte]))
    }
    children[1]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: false })
    expect(written()).toBe('编译成功\n')
    expect(stderrWrite.mock.calls.flat().join('')).toBe('发布失败\n')
  })

  it('主命令非零退出码视为失败', async () => {
    const promise = runHBuilderBuild('/cli', '/project', ['publish', 'h5', '--project', '/project'])
    await tick()
    children[0]!.emit('close', 0, null)
    await tick()
    children[1]!.emit('close', 2, null)

    await expect(promise).resolves.toMatchObject({ ok: false, stage: 'command', code: 2, signal: null })
  })

  it('spawn 出错时返回失败结果', async () => {
    const promise = runHBuilderBuild('/cli', '/project', ['publish', 'h5', '--project', '/project'])
    await tick()
    const error = new Error('ENOENT')
    children[0]!.emit('error', error)

    await expect(promise).resolves.toMatchObject({ ok: false, stage: 'open', code: null, signal: null, error })
  })

  it('dev 在 stdout 出现 ready in 后触发 onStarted 且只触发一次', async () => {
    const onStarted = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'web', '--project', '/project'], onStarted)
    await tick()
    children[0]!.emit('close', 0, null)
    await tick()

    expect(state.spawn).toHaveBeenNthCalledWith(2, '/cli', ['launch', 'web', '--project', '/project'], expect.objectContaining({ cwd: '/project', stdio: 'pipe' }))

    children[1]!.stdout.emit('data', Buffer.from('项目 demo 编译成功。\n  ready in 1962ms.\n'))
    await tick()
    expect(onStarted).toHaveBeenCalledTimes(1)

    children[1]!.stdout.emit('data', Buffer.from('ready in again'))
    await tick()
    expect(onStarted).toHaveBeenCalledTimes(1)

    children[1]!.emit('close', 0, null)

    await expect(promise).resolves.toMatchObject({ ok: true, stage: 'command', code: 0, signal: null })
    expect(onStarted).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['跨数据块', ['rea', 'dy in 100ms\n']],
    ['大块日志开头', [`ready in 100ms\n${'后续日志\n'.repeat(1024)}`]],
  ])('dev 的 ready in 在%s时也能触发 onStarted', async (_label, chunks) => {
    const onStarted = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'web', '--project', '/project'], onStarted)
    await tick()
    children[0]!.emit('close', 0, null)
    await tick()

    for (const chunk of chunks) {
      children[1]!.stdout.emit('data', Buffer.from(chunk))
    }
    await tick()
    expect(onStarted).toHaveBeenCalledTimes(1)

    children[1]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: true })
  })

  it('dev 退出时等待异步 onStarted 完成，期间不重复触发', async () => {
    let finishHook!: () => void
    const onStarted = vi.fn(() => new Promise<void>((resolve) => {
      finishHook = resolve
    }))
    const settled = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'web'], onStarted).then(settled)
    await tick()
    children[0]!.emit('close', 0, null)
    await tick()

    children[1]!.stdout.emit('data', Buffer.from('ready in 100ms\n'))
    children[1]!.stdout.emit('data', Buffer.from('ready in again\n'))
    children[1]!.emit('close', 0, null)
    await tick()

    expect(onStarted).toHaveBeenCalledTimes(1)
    expect(settled).not.toHaveBeenCalled()
    finishHook()
    await promise
    expect(settled).toHaveBeenCalledWith(expect.objectContaining({ ok: true }))
  })

  it('dev 被信号终止时保留错误输出并刷新残余日志', async () => {
    const onStarted = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'web'], onStarted)
    await tick()
    children[0]!.emit('close', 0, null)
    await tick()

    children[1]!.stdout.emit('data', Buffer.from('14:23:19.104 最后一行'))
    children[1]!.stderr.emit('data', Buffer.from('运行错误\n'))
    children[1]!.emit('close', null, 'SIGTERM')

    await expect(promise).resolves.toMatchObject({ ok: false, stage: 'command', code: null, signal: 'SIGTERM' })
    expect(written()).toBe('最后一行\n')
    expect(stderrWrite).toHaveBeenCalledExactlyOnceWith('运行错误\n')
    expect(onStarted).not.toHaveBeenCalled()
  })

  it('dev 未就绪即退出（退出码 0）视为失败且不触发 onStarted', async () => {
    const onStarted = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'mp-weixin', '--project', '/project'], onStarted)
    await tick()
    children[0]!.emit('close', 0, null)
    await tick()

    children[1]!.stdout.emit('data', Buffer.from('未检测到微信开发者工具'))
    children[1]!.emit('close', 0, null)

    await expect(promise).resolves.toMatchObject({ ok: false, stage: 'command', code: 0, signal: null })
    expect(onStarted).not.toHaveBeenCalled()
  })

  it.each(['Error: device already in use', 'not ready in 1ms', 'ready in 1ms failed', 'ready in again'])('不把普通或错误日志当成就绪行 (%s)', async (message) => {
    const after = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'app-android'], after)
    children[0]!.emit('close', 0, null)
    await tick()
    children[1]!.stdout.emit('data', Buffer.from(`${message}\n`))
    children[1]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: false })
    expect(after).not.toHaveBeenCalled()
  })

  it('异步后置钩子抛错时立即终止子进程并保留错误原因', async () => {
    const after = vi.fn().mockRejectedValue(new Error('测试拒绝'))
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'web'], after)
    children[0]!.emit('close', 0, null)
    await tick()
    children[1]!.stdout.emit('data', Buffer.from('14:23:19.104 \x1B[32m  ready in 1.5 s.\x1B[0m\r\n'))
    await tick()
    expect(children[1]!.kill).toHaveBeenCalledTimes(1)
    await expect(promise).resolves.toMatchObject({ ok: false, error: { message: 'onDevAfter 执行失败：测试拒绝' } })
  })

  it('允许编译失败后修复时，只在首次成功就绪时触发后置钩子', async () => {
    const after = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'web', '--continue-on-error', 'true'], after)
    children[0]!.emit('close', 0, null)
    await tick()
    children[1]!.stdout.emit('data', Buffer.from('编译失败\nready in 100ms\n'))
    await tick()
    expect(after).not.toHaveBeenCalled()
    children[1]!.stdout.emit('data', Buffer.from('项目 demo 编译成功。\nready in 101ms\n'))
    await tick()
    expect(after).toHaveBeenCalledOnce()
    children[1]!.stdout.emit('data', Buffer.from('Error: 运行时应用日志\n'))
    children[1]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: true })
  })

  it.each([0, 1])('仅编译时等待成功退出后才执行钩子，退出码 %i', async (code) => {
    const after = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'mp-weixin', '--compile=true'], after)
    children[0]!.emit('close', 0, null)
    await tick()
    children[1]!.stdout.emit('data', Buffer.from('项目 demo 编译成功。\n'))
    await tick()
    expect(after).not.toHaveBeenCalled()
    children[1]!.emit('close', code, null)
    await expect(promise).resolves.toMatchObject({ ok: !code })
    expect(after).toHaveBeenCalledTimes(code ? 0 : 1)
  })

  it.each([
    ['app-android', '应用启动成功'],
    ['mp-weixin', '微信开发者工具启动成功'],
  ])('接受 %s 的明确启动成功提示', async (platform, message) => {
    const after = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', platform], after)
    children[0]!.emit('close', 0, null)
    await tick()
    children[1]!.stdout.emit('data', Buffer.from(`${message}\n`))
    await tick()
    expect(after).toHaveBeenCalledOnce()
    children[1]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: true })
  })

  it('缺少就绪行时通过时间戳后的状态 JSON 核实项目、平台和设备', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const after = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'app-ios', '--deviceId', 'a'], after)
    children[0]!.emit('close', 0, null)
    await tick()
    children[1]!.stdout.emit('data', Buffer.from('项目 demo 编译成功。\n'))
    for (const [index, deviceId] of ['b', 'a'].entries()) {
      await vi.advanceTimersByTimeAsync(1000)
      expect(after).not.toHaveBeenCalled()
      expect(state.spawn).toHaveBeenLastCalledWith('/cli', ['launch', 'status', '--project', '/project', '--json', 'true'], expect.anything())
      const status = { success: true, path: '/project', running: [{ platform: 'app-ios', deviceId }] }
      children[2 + index]!.stdout.emit('data', Buffer.from(`15:09:47.068 ${JSON.stringify(status)}\n`))
      children[2 + index]!.emit('close', 0, null)
      await tick()
    }
    expect(after).toHaveBeenCalledOnce()
    children[1]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: true })
    expect(vi.getTimerCount()).toBe(0)
  })

  it('dev 就绪前非零退出返回失败', async () => {
    const onStarted = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'web', '--project', '/project'], onStarted)
    await tick()
    children[0]!.emit('close', 0, null)
    await tick()
    children[1]!.emit('close', 1, null)

    await expect(promise).resolves.toMatchObject({ ok: false, stage: 'command', code: 1, signal: null })
    expect(onStarted).not.toHaveBeenCalled()
  })

  it('dev 就绪后异常退出返回失败，onStarted 只触发一次', async () => {
    const onStarted = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'web', '--project', '/project'], onStarted)
    await tick()
    children[0]!.emit('close', 0, null)
    await tick()
    children[1]!.stdout.emit('data', Buffer.from('ready in 100ms'))
    await tick()
    children[1]!.emit('close', 1, null)

    await expect(promise).resolves.toMatchObject({ ok: false, stage: 'command', code: 1, signal: null })
    expect(onStarted).toHaveBeenCalledTimes(1)
  })

  it('dev 输出与 uni-app 版本一致地过滤编译提示并美化', async () => {
    const onStarted = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'web', '--project', '/project'], onStarted)
    await tick()
    children[0]!.emit('close', 0, null)
    await tick()

    stdoutWrite.mockClear()
    children[1]!.stdout.emit('data', Buffer.from([
      '14:23:16.923 HBuilder Version: 5.39',
      '14:23:16.942 项目 uni-app-x 开始编译',
      '14:23:17.628 请注意运行模式下，因日志输出、sourcemap 以及未压缩源码等原因，性能和包体积，均不及发行模式。',
      '14:23:17.628 编译器版本：5.39（uni-app x）VDOM模式',
      '14:23:17.629 正在编译中...',
      '14:23:19.101   vite v5.2.8 dev server running at:',
      '14:23:19.101   - Local:   http://localhost:5173/',
      '14:23:19.103   * Network: http://192.168.1.2:5173/',
      '14:23:19.103 项目 uni-app-x 编译成功。',
      '14:23:19.104   ready in 1939ms.',
      '',
    ].join('\n')))
    await tick()

    expect(onStarted).toHaveBeenCalledTimes(1)
    expect(stripVTControlCharacters(written())).toBe(`
  vite v5.2.8 dev server running at:
  ➜  Local:   http://localhost:5173/
  ➜  Network: http://192.168.1.2:5173/

  ready in 1939ms.

`)
    expect(written()).not.toContain('HBuilder Version')
    expect(written()).not.toContain('编译器版本')

    children[1]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: true })
  })

  it('dev 遇到运行方式提示时渲染 dev output directory 块', async () => {
    const onStarted = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'mp-weixin', '--project', '/project'], onStarted)
    await tick()
    children[0]!.emit('close', 0, null)
    await tick()

    stdoutWrite.mockClear()
    children[1]!.stdout.emit('data', Buffer.from([
      '14:23:16.923 HBuilder Version: 5.39',
      '14:23:19.103 运行方式：打开 微信开发者工具, 导入 /project/unpackage/dist/dev/mp-weixin 运行。',
      '14:23:19.104   ready in 1962ms.',
      '',
    ].join('\n')))
    await tick()

    expect(stripVTControlCharacters(written())).toBe(`
  uni v5.39 dev output directory:

  ➜ 微信开发者工具:  /project/unpackage/dist/dev/mp-weixin

  ready in 1962ms.

`)

    children[1]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: true })
  })

  it('hbuilder-x build 先执行 open 与 project open 再发行，成功返回 ok', async () => {
    const promise = runHBuilderBuild('/cli', '/project', ['publish', 'web', '--project', '/project'], 'hbuilder-x')
    await tick()
    expect(state.spawn).toHaveBeenNthCalledWith(1, '/cli', ['open'], expect.objectContaining({ cwd: '/project', stdio: 'pipe' }))
    children[0]!.emit('close', 0, null)
    await tick()
    expect(state.spawn).toHaveBeenNthCalledWith(2, '/cli', ['project', 'open', '--path', '/project'], expect.objectContaining({ cwd: '/project', stdio: 'pipe' }))
    children[1]!.emit('close', 0, null)
    await tick()
    expect(state.spawn).toHaveBeenNthCalledWith(3, '/cli', ['publish', 'web', '--project', '/project'], expect.objectContaining({ cwd: '/project', stdio: 'pipe' }))

    children[2]!.stdout.emit('data', Buffer.from('项目 demo 编译成功。\n'))
    children[2]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: true, stage: 'command', code: 0, signal: null })
  })

  it('hbuilder-x 的 open 失败不阻止后续导入和命令', async () => {
    const promise = runHBuilderBuild('/cli', '/project', ['publish', 'web'], 'hbuilder-x')
    await tick()
    children[0]!.emit('close', 1, null)
    await tick()
    expect(state.spawn).toHaveBeenNthCalledWith(2, '/cli', ['project', 'open', '--path', '/project'], expect.anything())
    children[1]!.emit('close', 0, null)
    await tick()
    children[2]!.stdout.emit('data', Buffer.from('发行成功\n'))
    children[2]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: true })
  })

  it('hbuilder-x dev 打开项目后触发 onStarted 且只触发一次', async () => {
    const onStarted = vi.fn()
    const promise = runHBuilderDev('/cli', '/project', ['launch', 'web', '--project', '/project'], onStarted, 'hbuilder-x')
    await tick()
    expect(state.spawn).toHaveBeenNthCalledWith(1, '/cli', ['open'], expect.objectContaining({ cwd: '/project', stdio: 'pipe' }))
    children[0]!.emit('close', 0, null)
    await tick()
    expect(state.spawn).toHaveBeenNthCalledWith(2, '/cli', ['project', 'open', '--path', '/project'], expect.objectContaining({ cwd: '/project', stdio: 'pipe' }))
    children[1]!.emit('close', 0, null)
    await tick()
    expect(state.spawn).toHaveBeenNthCalledWith(3, '/cli', ['launch', 'web', '--project', '/project'], expect.objectContaining({ cwd: '/project', stdio: 'pipe' }))

    children[2]!.stdout.emit('data', Buffer.from('ready in 100ms\n'))
    await tick()
    expect(onStarted).toHaveBeenCalledOnce()
    children[2]!.stdout.emit('data', Buffer.from('ready in again\n'))
    await tick()
    expect(onStarted).toHaveBeenCalledOnce()
    children[2]!.emit('close', 0, null)
    await expect(promise).resolves.toMatchObject({ ok: true })
  })

  it('失败信息按 SDK 输出名称', () => {
    const result = { ok: false, stage: 'command' as const, code: 1, signal: null }
    expect(getHBuilderFailureMessage(result)).toBe('HBuilder V 执行命令失败，退出码: 1')
    expect(getHBuilderFailureMessage(result, 'hbuilder-x')).toBe('HBuilder X 执行命令失败，退出码: 1')
  })

  it('web 平台名与 h5 使用同一组产物入口判断更新', () => {
    const file = path.join('/project', 'unpackage/dist/build/web/index.html')
    state.statSync.mockImplementation((p: string) =>
      p === file ? { isFile: () => true, size: 1, mtimeMs: 1 } : undefined,
    )
    const changed = watchBuildOutput('/project', 'web')
    expect(changed()).toBe(false)

    state.statSync.mockImplementation((p: string) =>
      p === file ? { isFile: () => true, size: 1, mtimeMs: 2 } : undefined,
    )
    expect(changed()).toBe(true)
  })
})
