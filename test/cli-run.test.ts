import type { UniHelperConfig } from '../src/config'
import { Buffer } from 'node:buffer'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runCli } from '../src/cli/run'

const mocks = vi.hoisted(() => ({
  spawn: vi.fn(),
  getCliConfig: vi.fn(),
  loggerError: vi.fn(),
  log: vi.fn(),
  assertEsmProject: vi.fn(),
}))

vi.mock('cross-spawn', () => ({ spawn: mocks.spawn }))
vi.mock('std-env', () => ({ isWindows: false, isMacOS: true }))
vi.mock('../src/cli/config', () => ({
  getCliConfig: mocks.getCliConfig,
  loadCliConfig: vi.fn(),
  setGlobalConfig: vi.fn(),
}))
vi.mock('../src/logics/esm', () => ({ assertEsmProject: mocks.assertEsmProject }))
vi.mock('../src/utils/log', () => ({ logger: { error: mocks.loggerError, warn: vi.fn() } }))

describe('从 cac 入口到 HBuilder V 子进程', () => {
  let dir: string
  let config: UniHelperConfig
  let output: string
  const run = (...args: string[]) => runCli(['node', 'unh', ...args])

  beforeEach(() => {
    vi.clearAllMocks()
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unh cli '))
    const cliPath = path.join(dir, 'cli')
    fs.writeFileSync(cliPath, '')
    fs.writeFileSync(path.join(dir, 'manifest.json'), '{"uni-app-x":{"vapor":true}}')
    vi.spyOn(process, 'cwd').mockReturnValue(dir)
    vi.spyOn(console, 'log').mockImplementation(mocks.log)
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    config = {
      platform: { default: 'h5', alias: { 'mp-weixin': 'wx' } },
      hbuilder: { cliPath },
      hooks: { onBuildAfter: vi.fn(), onDevAfter: vi.fn() },
    }
    mocks.getCliConfig.mockReturnValue(config)
    output = '项目 demo 编译成功。\n'
    mocks.spawn.mockImplementation((_, args: string[]) => {
      const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() })
      queueMicrotask(() => {
        if (args[0] !== 'project')
          child.stdout.emit('data', Buffer.from(output))
        child.emit('close', 0, null)
      })
      return child
    })
    process.exitCode = undefined
  })

  afterEach(() => {
    vi.restoreAllMocks()
    fs.rmSync(dir, { recursive: true, force: true })
    process.exitCode = undefined
  })

  it.each([['--version', '1.2.3'], ['--version=1.2.3']])('保留微信发行的版本号 %s', async (...version) => {
    await run('build', 'wx', ...version, '--description', '带 空格')
    expect(mocks.spawn.mock.calls[1][1]).toEqual(['publish', 'mp-weixin', '--project', dir, ...version, '--description', '带 空格'])
    expect(config.hooks?.onBuildAfter).toHaveBeenCalledOnce()
    expect(mocks.assertEsmProject).not.toHaveBeenCalled()
  })

  it.each(['--version', '-v'])('根命令 %s 仍显示 unh 版本', async (flag) => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    await run(flag)
    expect(info).toHaveBeenCalledWith(expect.stringMatching(/^unh\/\d+\./))
    expect(mocks.spawn).not.toHaveBeenCalled()
  })

  it('短模式等号写法生效，私钥密码仅在回显中脱敏', async () => {
    output = 'ready in 123ms.\n'
    config.env = { root: dir, dts: false, intoProcess: false }
    fs.writeFileSync(path.join(dir, '.env.uat'), 'VITE_UNH_STAGE=test')
    await run('dev', 'app-ios', '-m=uat', '--privateKey', 'test only')
    expect(mocks.spawn.mock.calls[1][1]).toEqual(['launch', 'app-ios', '--project', dir, '--privateKey', 'test only'])
    expect(config.hooks?.onDevAfter).toHaveBeenCalledWith(expect.objectContaining({ envData: { VITE_UNH_STAGE: 'test' } }))
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining('--privateKey ***'))
    expect(mocks.log).not.toHaveBeenCalledWith(expect.stringContaining('test only'))
  })

  it('退出码为 0 的实际发行错误不会触发后置钩子', async () => {
    output = '15:11:08.530 项目 /invalid 不存在，请先导入\n'
    await run('build', 'mp-weixin')
    expect(config.hooks?.onBuildAfter).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
  })

  it('拦截覆盖项目路径的参数，不执行前置钩子', async () => {
    config.hooks!.build = vi.fn()
    await run('build', 'h5:ssr', '--project=/other')
    expect(mocks.spawn).not.toHaveBeenCalled()
    expect(config.hooks?.build).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
  })

  it('异步 action 的错误能传到入口', async () => {
    config.hooks!.build = vi.fn().mockRejectedValue(new Error('钩子异常'))
    await expect(run('build', 'web')).rejects.toThrow('钩子异常')
    expect(mocks.spawn).not.toHaveBeenCalled()
  })

  it('未开启蒸汽模式的 VDOM 项目不会进入 uni 或 HBuilder V 编译流程', async () => {
    fs.writeFileSync(path.join(dir, 'manifest.json'), '{"uni-app-x":{}}')
    await run('dev')
    expect(mocks.assertEsmProject).not.toHaveBeenCalled()
    expect(mocks.spawn).not.toHaveBeenCalled()
    expect(mocks.loggerError).toHaveBeenCalledWith(expect.stringContaining('VDOM'))
    expect(process.exitCode).toBe(1)
  })

  it('根据项目类型展示平台清单', async () => {
    const table = vi.spyOn(console, 'table').mockImplementation(() => {})
    await run('platform')
    const platforms = table.mock.calls[0][0]
    expect(platforms.map((p: { 平台: string }) => p.平台)).toEqual(['app-android', 'app-ios', 'app-harmony', 'h5', 'mp-weixin', 'h5:ssr'])
    expect(platforms.at(-1).描述).toContain('仅支持 build')
    fs.writeFileSync(path.join(dir, 'manifest.json'), '{}')
    await run('platform')
    expect(mocks.assertEsmProject).toHaveBeenCalledOnce()
    expect(table.mock.calls[1][0]).toContainEqual(expect.objectContaining({ 平台: 'mp-alipay' }))
  })

  it('平台清单和执行命令都遵循 jsonu 的条件编译结果', async () => {
    fs.writeFileSync(path.join(dir, 'manifest.json'), `{
      // #ifdef MP-WEIXIN
      "uni-app-x": { "vapor": true },
      // #endif
      "name": "demo"
    }`)
    const table = vi.spyOn(console, 'table').mockImplementation(() => {})
    await run('platform')
    expect(table.mock.calls[0][0]).toEqual([expect.objectContaining({ 平台: 'mp-weixin' })])
    await run('build', 'web')
    expect(process.exitCode).toBe(1)
    expect(mocks.spawn).not.toHaveBeenCalled()
    expect(mocks.assertEsmProject).not.toHaveBeenCalled()
  })
})
