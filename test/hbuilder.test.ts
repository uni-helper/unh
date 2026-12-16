import type { MockInstance } from 'vitest'
import { Buffer } from 'node:buffer'
import { EventEmitter } from 'node:events'
import os from 'node:os'
import nodePath from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  composeHBuilderArgs,
  formatHBuilderCommand,
  resolveHBuilderCliPath,
  resolveHBuilderPlatform,
  runHBuilderBuild,
  runHBuilderDev,
} from '../src/logics/hbuilder'

const state = vi.hoisted(() => ({
  platform: 'mac' as 'mac' | 'windows' | 'linux',
  existsSync: vi.fn(),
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
}))

vi.mock('node:fs', () => ({
  default: { existsSync: state.existsSync },
  existsSync: state.existsSync,
}))

vi.mock('../src/libs/devtools/utils/findSoftware', () => ({
  findSoftwareInstallLocation: state.findSoftware,
}))

vi.mock('cross-spawn', () => ({
  spawn: state.spawn,
}))

const originalHome = process.env.HBUILDERV_HOME

describe('resolveHBuilderCliPath', () => {
  beforeEach(() => {
    state.platform = 'mac'
    state.existsSync.mockReset().mockReturnValue(false)
    state.findSoftware.mockReset().mockReturnValue(null)
    state.spawn.mockReset()
    delete process.env.HBUILDERV_HOME
  })

  afterEach(() => {
    if (originalHome === undefined) {
      delete process.env.HBUILDERV_HOME
    }
    else {
      process.env.HBUILDERV_HOME = originalHome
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
      .toThrow('来自配置 hbuilder.cliPath')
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
    state.existsSync.mockImplementation(p => p === 'C:\\HBuilderV\\bin\\cli.cmd')

    expect(resolveHBuilderCliPath()).toBe('C:\\HBuilderV\\bin\\cli.cmd')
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
    const expected = nodePath.posix.join(os.homedir(), 'Applications/HBuilderV.app/Contents/Resources/app/bin/cli')
    state.existsSync.mockImplementation(p => p === expected)

    expect(resolveHBuilderCliPath()).toBe(expected)
  })

  it('在 Windows 上通过注册表查找结果拼接 bin\\cli.cmd', () => {
    state.platform = 'windows'
    const expected = 'C:\\Program Files\\HBuilder V\\bin\\cli.cmd'
    state.findSoftware.mockImplementation((name: { windows: string }) =>
      name.windows === 'HBuilder V' ? 'C:\\Program Files\\HBuilder V' : null,
    )
    state.existsSync.mockImplementation(p => p === expected)

    expect(resolveHBuilderCliPath()).toBe(expected)
    expect(state.findSoftware).toHaveBeenCalled()
  })

  it('macOS 所有候选都不存在时报错并列出尝试位置与配置方式', () => {
    expect(() => resolveHBuilderCliPath()).toThrow(/已尝试以下位置/)
    expect(() => resolveHBuilderCliPath()).toThrow(/Applications\/HBuilderV\.app/)
    expect(() => resolveHBuilderCliPath()).toThrow('hbuilder.cliPath')
    expect(() => resolveHBuilderCliPath()).toThrow('HBUILDERV_HOME')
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
    state.existsSync.mockImplementation(p => p === 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe')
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

  it('剔除 -m / --mode 的三种形态，其余参数保持原顺序', () => {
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
})

describe('formatHBuilderCommand', () => {
  it('含空格的参数加引号', () => {
    expect(formatHBuilderCommand('/Applications/HBuilder V/cli', ['launch', 'web', '--project', '/Users/a b/project']))
      .toBe('"/Applications/HBuilder V/cli" launch web --project "/Users/a b/project"')
  })
})

interface FakeChild extends EventEmitter {
  stdout: EventEmitter
  stderr: EventEmitter
}

function createChild(): FakeChild {
  const child = new EventEmitter() as FakeChild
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

    children[1]!.stdout.emit('data', Buffer.from('publish output'))
    children[1]!.stderr.emit('data', Buffer.from('publish warning'))
    expect(written()).toBe('publish output')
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
    children[1]!.stdout.emit('data', Buffer.from('14:23:17.628 正在编译中...\n'))
    children[1]!.emit('close', 0, null)

    await expect(promise).resolves.toMatchObject({ ok: true })
    expect(written()).toBe('14:23:17.628 正在编译中...\n')
  })

  it('project open 失败时不执行主命令', async () => {
    const promise = runHBuilderBuild('/cli', '/project', ['publish', 'h5', '--project', '/project'])
    await tick()
    children[0]!.emit('close', 1, null)

    await expect(promise).resolves.toMatchObject({ ok: false, stage: 'open', code: 1, signal: null })
    expect(state.spawn).toHaveBeenCalledTimes(1)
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
    ['跨数据块', ['rea', 'dy in 100ms']],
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
})
