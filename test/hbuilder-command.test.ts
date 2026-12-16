import type { MockInstance } from 'vitest'
import nodePath from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleBuildCommand } from '../src/cli/commands/build'
import { handleDevCommand } from '../src/cli/commands/dev'

const mocks = vi.hoisted(() => ({
  getProjectType: vi.fn(),
  resolveHBuilderPlatform: vi.fn(),
  resolveHBuilderCliPath: vi.fn(),
  composeHBuilderArgs: vi.fn(),
  formatHBuilderCommand: vi.fn(),
  getHBuilderFailureMessage: vi.fn(),
  runHBuilderDev: vi.fn(),
  runHBuilderBuild: vi.fn(),
  loadEnv: vi.fn(),
  preGenerateConfigFiles: vi.fn(),
  resolveTargetPlatform: vi.fn(),
  executeBeforeHooks: vi.fn(),
  executeAfterHooks: vi.fn(),
  executeUniCommandOnDev: vi.fn(),
  executeUniCommandOnBuild: vi.fn(),
  getCliConfig: vi.fn(),
  setGlobalConfig: vi.fn(),
  loggerError: vi.fn(),
}))

vi.mock('../src/logics/project', () => ({
  getProjectType: mocks.getProjectType,
  VDOM_HINT: 'HBuilder V 仅支持 uni-app x 蒸汽模式',
}))

vi.mock('../src/logics/hbuilder', () => ({
  resolveHBuilderPlatform: mocks.resolveHBuilderPlatform,
  resolveHBuilderCliPath: mocks.resolveHBuilderCliPath,
  composeHBuilderArgs: mocks.composeHBuilderArgs,
  formatHBuilderCommand: mocks.formatHBuilderCommand,
  getHBuilderFailureMessage: mocks.getHBuilderFailureMessage,
  runHBuilderDev: mocks.runHBuilderDev,
  runHBuilderBuild: mocks.runHBuilderBuild,
}))

vi.mock('../src/logics/cli', () => ({
  resolveTargetPlatform: mocks.resolveTargetPlatform,
  executeBeforeHooks: mocks.executeBeforeHooks,
  executeAfterHooks: mocks.executeAfterHooks,
  executeUniCommandOnDev: mocks.executeUniCommandOnDev,
  executeUniCommandOnBuild: mocks.executeUniCommandOnBuild,
}))

vi.mock('../src/logics/env', () => ({
  loadEnv: mocks.loadEnv,
}))

vi.mock('../src/logics/pregen', () => ({
  preGenerateConfigFiles: mocks.preGenerateConfigFiles,
}))

vi.mock('../src/cli/config', () => ({
  getCliConfig: mocks.getCliConfig,
  setGlobalConfig: mocks.setGlobalConfig,
}))

vi.mock('../src/utils/log', () => ({
  logger: { error: mocks.loggerError },
}))

const config = {
  platform: { default: 'h5', alias: {} },
  env: true,
}

const envData = { VITE_FOO: 'bar' }

describe('uni-app x 的 dev/build 命令处理', () => {
  let consoleSpy: MockInstance

  beforeEach(() => {
    vi.clearAllMocks()
    process.exitCode = undefined
    consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {})

    mocks.getCliConfig.mockReturnValue(config)
    mocks.getProjectType.mockReturnValue('vapor')
    mocks.resolveTargetPlatform.mockImplementation((argument: string | undefined) => argument || 'h5')
    mocks.resolveHBuilderPlatform.mockImplementation((_command: string, platform: string) => platform === 'web' ? 'h5' : platform)
    mocks.resolveHBuilderCliPath.mockReturnValue('/fake/HBuilderV/cli')
    mocks.composeHBuilderArgs.mockImplementation((command: string, platform: string, _rawArgs: string[], projectPath: string) =>
      command === 'dev'
        ? ['launch', platform === 'h5' ? 'web' : platform, '--project', projectPath]
        : ['publish', platform, '--project', projectPath],
    )
    mocks.formatHBuilderCommand.mockImplementation((cliPath: string, args: string[]) => [cliPath, ...args].join(' '))
    mocks.getHBuilderFailureMessage.mockReturnValue('HBuilder V 执行命令失败，退出码: 1')
    mocks.loadEnv.mockResolvedValue(envData)
    mocks.executeBeforeHooks.mockResolvedValue(undefined)
    mocks.executeAfterHooks.mockResolvedValue(undefined)
    mocks.runHBuilderDev.mockImplementation(async (_cliPath: string, _projectPath: string, _args: string[], onStarted: () => Promise<void>) => {
      await onStarted()
      return { ok: true, stage: 'command', code: 0, signal: null }
    })
    mocks.runHBuilderBuild.mockResolvedValue({ ok: true, stage: 'command', code: 0, signal: null })
  })

  afterEach(() => {
    consoleSpy.mockRestore()
    process.exitCode = undefined
  })

  it('dev：别名解析后归一成 h5，跳过预生成并执行 before → run → after', async () => {
    const options = { mode: 'uat' }
    const rawArgs = ['--browser', 'Chrome']
    const projectPath = nodePath.resolve(process.cwd())

    await handleDevCommand('web', options, rawArgs)

    expect(mocks.resolveTargetPlatform).toHaveBeenCalledWith('web', config)
    expect(mocks.resolveHBuilderPlatform).toHaveBeenCalledWith('dev', 'web')
    expect(mocks.resolveHBuilderCliPath).toHaveBeenCalledWith(undefined)
    expect(mocks.setGlobalConfig).toHaveBeenCalledWith({ type: 'dev', platform: 'h5' })
    expect(mocks.loadEnv).toHaveBeenCalledWith('h5', 'uat', true)
    expect(mocks.composeHBuilderArgs).toHaveBeenCalledWith('dev', 'h5', rawArgs, projectPath)
    expect(mocks.preGenerateConfigFiles).not.toHaveBeenCalled()
    expect(mocks.executeUniCommandOnDev).not.toHaveBeenCalled()
    expect(mocks.executeBeforeHooks).toHaveBeenCalledWith('dev', config, options, 'h5', envData)
    expect(mocks.runHBuilderDev).toHaveBeenCalledWith('/fake/HBuilderV/cli', projectPath, expect.any(Array), expect.any(Function))
    expect(mocks.executeAfterHooks).toHaveBeenCalledTimes(1)
    expect(mocks.executeAfterHooks).toHaveBeenCalledWith('dev', config, options, 'h5', envData)
    expect(mocks.executeBeforeHooks.mock.invocationCallOrder[0]).toBeLessThan(mocks.runHBuilderDev.mock.invocationCallOrder[0]!)
    expect(mocks.runHBuilderDev.mock.invocationCallOrder[0]).toBeLessThan(mocks.executeAfterHooks.mock.invocationCallOrder[0]!)
    expect(process.exitCode).toBeUndefined()
  })

  it('build：h5:ssr 允许并执行 before → run → after', async () => {
    const options = {}
    const rawArgs = ['--sourceMap']
    const projectPath = nodePath.resolve(process.cwd())

    await handleBuildCommand('h5:ssr', options, rawArgs)

    expect(mocks.resolveHBuilderPlatform).toHaveBeenCalledWith('build', 'h5:ssr')
    expect(mocks.setGlobalConfig).toHaveBeenCalledWith({ type: 'build', platform: 'h5:ssr' })
    expect(mocks.loadEnv).toHaveBeenCalledWith('h5:ssr', 'production', true)
    expect(mocks.composeHBuilderArgs).toHaveBeenCalledWith('build', 'h5:ssr', rawArgs, projectPath)
    expect(mocks.preGenerateConfigFiles).not.toHaveBeenCalled()
    expect(mocks.executeUniCommandOnBuild).not.toHaveBeenCalled()
    expect(mocks.executeBeforeHooks).toHaveBeenCalledWith('build', config, options, 'h5:ssr', envData)
    expect(mocks.runHBuilderBuild).toHaveBeenCalledWith('/fake/HBuilderV/cli', projectPath, expect.any(Array))
    expect(mocks.executeAfterHooks).toHaveBeenCalledWith('build', config, options, 'h5:ssr', envData)
    expect(process.exitCode).toBeUndefined()
  })

  it('build 失败时不执行 after 钩子并设置退出码', async () => {
    mocks.runHBuilderBuild.mockResolvedValue({ ok: false, stage: 'command', code: 1, signal: null })

    await handleBuildCommand('h5', {}, [])

    expect(mocks.executeBeforeHooks).toHaveBeenCalledTimes(1)
    expect(mocks.executeAfterHooks).not.toHaveBeenCalled()
    expect(mocks.loggerError).toHaveBeenCalledWith('HBuilder V 执行命令失败，退出码: 1')
    expect(process.exitCode).toBe(1)
  })

  it('dev 失败时设置退出码', async () => {
    mocks.runHBuilderDev.mockResolvedValue({ ok: false, stage: 'open', code: 1, signal: null })

    await handleDevCommand('h5', {}, [])

    expect(mocks.executeAfterHooks).not.toHaveBeenCalled()
    expect(mocks.loggerError).toHaveBeenCalledWith('HBuilder V 执行命令失败，退出码: 1')
    expect(process.exitCode).toBe(1)
  })

  it('找不到 CLI 时在钩子前中止', async () => {
    mocks.resolveHBuilderCliPath.mockImplementation(() => {
      throw new Error('未找到 HBuilder V CLI')
    })

    await handleDevCommand('h5', {}, [])

    expect(mocks.loggerError).toHaveBeenCalledWith('未找到 HBuilder V CLI')
    expect(mocks.setGlobalConfig).not.toHaveBeenCalled()
    expect(mocks.loadEnv).not.toHaveBeenCalled()
    expect(mocks.executeBeforeHooks).not.toHaveBeenCalled()
    expect(mocks.runHBuilderDev).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
  })

  it('不支持的平台在钩子前中止', async () => {
    mocks.resolveHBuilderPlatform.mockImplementation(() => {
      throw new Error('uni-app x 不支持平台 mp-alipay')
    })

    await handleBuildCommand('mp-alipay', {}, [])

    expect(mocks.loggerError).toHaveBeenCalledWith('uni-app x 不支持平台 mp-alipay')
    expect(mocks.executeBeforeHooks).not.toHaveBeenCalled()
    expect(mocks.runHBuilderBuild).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
  })

  it('非 uni-app x 项目仍走原有 uni 流程', async () => {
    mocks.getProjectType.mockReturnValue('uni-app')

    await handleDevCommand('h5', {}, [])

    expect(mocks.preGenerateConfigFiles).toHaveBeenCalledWith('h5')
    expect(mocks.executeUniCommandOnDev).toHaveBeenCalledTimes(1)
    expect(mocks.executeAfterHooks).toHaveBeenCalledTimes(1)
    expect(mocks.resolveHBuilderPlatform).not.toHaveBeenCalled()
    expect(mocks.runHBuilderDev).not.toHaveBeenCalled()
  })
})
