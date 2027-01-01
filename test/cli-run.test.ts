import type { UniHelperConfig } from '../src/config'
import { Buffer } from 'node:buffer'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import process from 'node:process'
import path from 'pathe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runCli } from '../src/cli/run'

const mocks = vi.hoisted(() => ({
  spawn: vi.fn(),
  sync: vi.fn(() => ({ status: 0 })),
  loadConfig: vi.fn(),
  openMPDevtools: vi.fn(),
  loggerError: vi.fn(),
  loggerInfo: vi.fn(),
  log: vi.fn(),
  assertEsmProject: vi.fn(),
}))

vi.mock('cross-spawn', () => ({ spawn: mocks.spawn, spawnSync: mocks.sync }))
vi.mock('../src/logics/devtools', () => ({ openMPDevtools: mocks.openMPDevtools }))
vi.mock('local-pkg', () => ({
  getPackageInfoSync: () => undefined,
  isPackageExists: (name: string) => name === '@uni-helper/vite-plugin-uni-pages',
}))
vi.mock('std-env', () => ({ isWindows: false, isMacOS: true, isLinux: false }))
vi.mock('unconfig', () => ({ loadConfig: mocks.loadConfig }))
vi.mock('../src/logics/esm', () => ({ assertEsmProject: mocks.assertEsmProject }))
vi.mock('../src/utils/log', () => ({ logger: { error: mocks.loggerError, info: mocks.loggerInfo, warn: vi.fn() } }))

describe('从 cac 入口到子进程', () => {
  const hooks = { prepare: vi.fn(), dev: vi.fn(), build: vi.fn(), onBuildAfter: vi.fn(), onDevAfter: vi.fn() }
  let dir: string
  let config: UniHelperConfig
  let output: string
  const run = (...args: string[]) => runCli(['node', 'unh', ...args])

  beforeEach(() => {
    vi.clearAllMocks()
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unh cli '))
    const cliPath = path.join(dir, 'cli')
    fs.writeFileSync(cliPath, '')
    vi.spyOn(process, 'cwd').mockReturnValue(dir)
    vi.spyOn(console, 'log').mockImplementation(mocks.log)
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    config = {
      platform: { default: 'h5', alias: { 'mp-weixin': 'wx' } },
      uniappx: { hbuilderV: { cliPath } },
      hooks,
    }
    mocks.loadConfig.mockResolvedValue({ config })
    output = '项目 demo 编译成功。\n'
    mocks.spawn.mockImplementation((_, args: string[]) => {
      const child = Object.assign(new EventEmitter(), {
        stdout: new EventEmitter(),
        stderr: new EventEmitter(),
        kill: vi.fn(),
      })
      queueMicrotask(() => {
        if (!['open', 'project'].includes(args[0]))
          child.stdout.emit('data', Buffer.from(output))
        child.emit('close', 0, null)
      })
      return child
    })
    process.exitCode = undefined
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    fs.rmSync(dir, { recursive: true, force: true })
    process.exitCode = undefined
  })

  it('prepare 只等待安装钩子，不传编译参数', async () => {
    hooks.prepare.mockRejectedValueOnce(new Error('安装失败'))
    await expect(run('prepare')).rejects.toThrow('安装失败')
    expect(hooks.prepare).toHaveBeenCalledWith()
    expect(mocks.sync).not.toHaveBeenCalled()
    expect(mocks.spawn).not.toHaveBeenCalled()
  })

  it('info 命令非零退出时把错误传回入口', async () => {
    mocks.sync.mockReturnValueOnce({ status: 1 })
    await expect(run('info')).rejects.toThrow('exit code 1')
  })

  it.each([
    ['pnpm/12.0.0 node/v26', 'pnpm', ['dlx', '@create-uni/info@latest']],
    ['yarn/1.22', 'npx', ['@create-uni/info@latest']],
    ['yarn/4.0', 'yarn', ['dlx', '@create-uni/info@latest']],
    ['bun/1.0', 'bun', ['x', '@create-uni/info@latest']],
    [undefined, 'npx', ['@create-uni/info@latest']],
  ] as const)('info 按包管理器选择执行方式（%s）', async (agent, command, args) => {
    vi.stubEnv('npm_config_user_agent', agent)
    await run('info')
    expect(mocks.sync).toHaveBeenCalledWith(command, args, { stdio: 'inherit' })
  })

  it('无参数时输出帮助信息，未知子命令报错并置非零退出码', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    await run()
    expect(info).toHaveBeenCalledWith(expect.stringContaining('用法:'))
    expect(process.exitCode).toBeUndefined()

    await run('bulid')
    expect(mocks.loggerError).toHaveBeenCalledWith(expect.stringContaining('未知命令: bulid'))
    expect(process.exitCode).toBe(1)
  })

  describe('普通 uni-app', () => {
    beforeEach(() => {
      config.uniappx = undefined
    })

    it.each([undefined, false])('未启用 uniappx 时即使 manifest 含 uni-app-x 也按普通 uni-app 执行（%s）', async (uniappx) => {
      config.uniappx = uniappx
      fs.writeFileSync(path.join(dir, 'manifest.json'), '{"uni-app-x":{"vapor":true}}')
      output = 'ready in 100ms.\n'

      await run('dev')

      expect(mocks.assertEsmProject).toHaveBeenCalledOnce()
      expect(mocks.spawn).toHaveBeenCalledWith('uni', ['dev', '-p', 'h5'], expect.anything())
      expect(hooks.onDevAfter).toHaveBeenCalledOnce()
    })

    it('dev 先预生成，解析别名并原样透传选项，就绪后只触发一次后置钩子', async () => {
      vi.stubEnv('NO_COLOR', '1')
      output = 'ready in 100ms.\n'
      config.env = { root: dir, dts: false, intoProcess: false }
      fs.writeFileSync(path.join(dir, '.env.development'), 'VITE_UNH_STAGE=dev')
      await run('dev', 'wx', '--host', 'localhost')
      expect(mocks.assertEsmProject).toHaveBeenCalledOnce()
      expect(mocks.sync).toHaveBeenCalledWith(process.execPath, expect.any(Array), expect.objectContaining({
        env: expect.objectContaining({
          UNI_PLATFORM: 'mp-weixin',
          UNH_PREGEN_COMMAND: 'serve',
          UNH_PREGEN_MODE: 'development',
        }),
      }))
      expect(mocks.sync).toHaveBeenCalledBefore(hooks.dev)
      expect(hooks.dev).toHaveBeenCalledBefore(mocks.spawn)
      const spawnOptions = mocks.spawn.mock.calls[0][2]
      expect(mocks.spawn).toHaveBeenCalledWith('uni', ['dev', '-p', 'mp-weixin', '--host', 'localhost'], expect.objectContaining({
        cwd: dir,
        stdio: 'pipe',
        env: expect.objectContaining({ FORCE_COLOR: '1', UNI_HBUILDERX_LANGID: 'zh-CN' }),
      }))
      expect(spawnOptions.env.NO_COLOR).toBeUndefined()
      mocks.spawn.mock.results[0].value.stdout.emit('data', Buffer.from(output))
      expect(hooks.onDevAfter).toHaveBeenCalledOnce()
      expect(hooks.onDevAfter).toHaveBeenCalledWith({
        platform: 'mp-weixin',
        options: expect.objectContaining({ host: 'localhost' }),
        envData: { VITE_UNH_STAGE: 'dev' },
      })
    })

    it('onDevAfter 抛错时终止 uni dev 子进程并向入口抛错', async () => {
      const child = Object.assign(new EventEmitter(), {
        stdout: new EventEmitter(),
        stderr: new EventEmitter(),
        kill: vi.fn(),
      })
      mocks.spawn.mockImplementationOnce(() => {
        queueMicrotask(() => child.stdout.emit('data', Buffer.from('ready in 100ms.\n')))
        return child
      })
      hooks.onDevAfter.mockRejectedValueOnce(new Error('后置钩子失败'))
      await expect(run('dev', 'wx')).rejects.toThrow('后置钩子失败')
      expect(child.kill).toHaveBeenCalledOnce()
    })

    it('uni dev 在就绪后异常退出时传播非零退出码', async () => {
      const child = Object.assign(new EventEmitter(), {
        stdout: new EventEmitter(),
        stderr: new EventEmitter(),
        kill: vi.fn(),
      })
      mocks.spawn.mockImplementationOnce(() => {
        queueMicrotask(() => child.stdout.emit('data', Buffer.from('ready in 100ms.\n')))
        return child
      })
      await run('dev', 'wx')
      expect(process.exitCode).toBeUndefined()
      child.emit('close', 1, null)
      expect(process.exitCode).toBe(1)
    })

    it('uni 子进程启动失败时把错误传回入口，不执行就绪钩子', async () => {
      mocks.spawn.mockImplementationOnce(() => {
        const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() })
        queueMicrotask(() => child.emit('error', new Error('找不到 uni')))
        return child
      })
      await expect(run('dev')).rejects.toThrow('找不到 uni')
      expect(hooks.onDevAfter).not.toHaveBeenCalled()
    })

    it('uni dev 子进程在就绪前退出时把错误传回入口', async () => {
      mocks.spawn.mockImplementationOnce(() => {
        const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() })
        queueMicrotask(() => child.emit('close', 1, null))
        return child
      })
      await expect(run('dev')).rejects.toThrow('uni 命令在启动完成前退出（退出码: 1）')
      expect(hooks.onDevAfter).not.toHaveBeenCalled()
    })

    it('uni build 非零退出时把错误传回入口，不执行后置钩子', async () => {
      mocks.sync.mockImplementationOnce(() => ({ status: 0 })).mockImplementationOnce(() => ({ status: 2 }))
      await expect(run('build')).rejects.toThrow('uni 命令执行失败（退出码: 2）')
      expect(hooks.onBuildAfter).not.toHaveBeenCalled()
    })

    it('选项写在平台前时不会重复传递平台参数', async () => {
      await run('build', '--mode', 'uat', 'mp-weixin')
      expect(mocks.sync).toHaveBeenLastCalledWith('uni', ['build', '-p', 'mp-weixin', '--mode', 'uat'], expect.anything())
    })

    it('平台位置参数与选项值相同时只删除位置参数', async () => {
      await run('build', '--mode', 'mp-weixin', 'mp-weixin')
      expect(mocks.sync).toHaveBeenLastCalledWith('uni', ['build', '-p', 'mp-weixin', '--mode', 'mp-weixin'], expect.anything())
    })

    it('布尔选项写在平台前时不会把平台当成选项值保留', async () => {
      await run('build', '--no-minify', 'mp-weixin')
      expect(mocks.sync).toHaveBeenLastCalledWith('uni', ['build', '-p', 'mp-weixin', '--no-minify'], expect.anything())
    })

    it('普通 uni-app 缺少 mode 值时报错，重复传入时取最后一个', async () => {
      await expect(run('build', 'h5', '--mode')).rejects.toThrow('缺少模式名')
      await run('build', 'h5', '--mode', 'dev', '--mode', 'uat')
      expect(mocks.sync).toHaveBeenCalledWith(process.execPath, expect.any(Array), expect.objectContaining({
        env: expect.objectContaining({ UNH_PREGEN_COMMAND: 'build', UNH_PREGEN_MODE: 'uat' }),
      }))
    })

    it('将解析后的平台、去色后的输出目录和配置传给开发者工具', async () => {
      config.mpDevTools = { open: true }
      const outputDir = path.join(dir, 'dist/dev/mp-weixin')
      output = `运行方式：打开 微信开发者工具, 导入 \x1B[32m${outputDir}\x1B[39m 运行。\n  ready in 200ms.\n`
      await run('dev', 'wx')
      expect(mocks.openMPDevtools).toHaveBeenCalledExactlyOnceWith('mp-weixin', outputDir, config)
    })

    it('省略平台时使用 h5，含空格和空字符串的参数保持边界，敏感值仅在回显中隐藏', async () => {
      config.platform = undefined
      const args = ['--outDir', 'dir with spaces', '--token=private', '--base', '']
      await run('build', ...args)
      expect(mocks.sync).toHaveBeenLastCalledWith('uni', ['build', '-p', 'h5', ...args], expect.anything())
      expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining('--outDir "dir with spaces" --token=***'))
      expect(mocks.log).not.toHaveBeenCalledWith(expect.stringContaining('private'))
    })

    it('build 使用默认 SSR 平台，预生成和 uni 使用 h5，钩子保留 h5:ssr', async () => {
      config.platform = { default: 'h5:ssr' }
      const steps: string[] = []
      hooks.build.mockImplementationOnce(() => steps.push('before'))
      mocks.sync.mockImplementationOnce(() => {
        steps.push('pregen')
        return { status: 0 }
      }).mockImplementationOnce(() => {
        steps.push('uni')
        return { status: 0 }
      })
      hooks.onBuildAfter.mockImplementationOnce(() => steps.push('after'))
      await run('build', '--mode', 'uat')
      expect(steps).toEqual(['pregen', 'before', 'uni', 'after'])
      expect(mocks.sync).toHaveBeenCalledTimes(2)
      expect(mocks.sync).toHaveBeenNthCalledWith(1, process.execPath, expect.any(Array), expect.objectContaining({
        env: expect.objectContaining({ UNI_PLATFORM: 'h5' }),
      }))
      expect(mocks.sync).toHaveBeenNthCalledWith(2, 'uni', ['build', '-p', 'h5', '--ssr', '--mode', 'uat'], expect.objectContaining({ stdio: 'inherit' }))
      expect(hooks.build).toHaveBeenCalledWith(expect.objectContaining({ platform: 'h5:ssr' }))
      expect(hooks.onBuildAfter).toHaveBeenCalledWith(expect.objectContaining({ platform: 'h5:ssr' }))
      expect(mocks.spawn).not.toHaveBeenCalled()
    })
  })

  it.each([
    ['dev', 'web', 'h5', 'development', 'onDevAfter'],
    ['build', 'h5:ssr', 'h5:ssr', 'production', 'onBuildAfter'],
  ] as const)('验证 HBuilder V 的 %s 按规范平台加载环境、预生成并依次执行钩子', async (command, input, platform, mode, after) => {
    if (command === 'dev')
      output = 'ready in 123ms.\n'
    config.env = { root: dir, dts: false, intoProcess: false }
    fs.writeFileSync(path.join(dir, `.env.${mode}`), 'VITE_UNH_STAGE=test')
    await run(command, input)
    const expected = expect.objectContaining({ platform, envData: { VITE_UNH_STAGE: 'test' } })
    expect(mocks.assertEsmProject).toHaveBeenCalledOnce()
    expect(hooks[command]).toHaveBeenCalledWith(expected)
    expect(mocks.sync).toHaveBeenCalledOnce()
    expect(mocks.sync).toHaveBeenCalledWith(process.execPath, expect.any(Array), expect.objectContaining({
      env: expect.objectContaining({ UNI_PLATFORM: 'h5' }),
    }))
    expect(mocks.sync).toHaveBeenCalledBefore(hooks[command])
    expect(hooks[command]).toHaveBeenCalledBefore(mocks.spawn)
    expect(mocks.spawn).toHaveBeenCalledBefore(hooks[after])
    expect(hooks[after]).toHaveBeenCalledOnce()
    expect(hooks[after]).toHaveBeenCalledWith(expected)
    expect(process.exitCode).toBeUndefined()
  })

  it.each([
    ['dev', 'h5', '未找到 HBuilder V CLI'],
    ['build', 'mp-alipay', '不支持平台 mp-alipay'],
  ] as const)('验证 HBuilder V 的 %s 校验失败时在加载环境和执行钩子前中止', async (command, platform, message) => {
    config.uniappx = { hbuilderV: { cliPath: path.join(dir, 'missing') } }
    config.env = true
    await run(command, platform, '--mode', 'local')
    expect(mocks.loggerError).toHaveBeenCalledWith(expect.stringContaining(message))
    expect(hooks[command]).not.toHaveBeenCalled()
    expect(mocks.spawn).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
  })

  it('在 HBuilder V 启动失败时不执行后置钩子', async () => {
    output = '启动失败\n'
    await run('dev')
    expect(hooks.onDevAfter).not.toHaveBeenCalled()
    expect(mocks.loggerError).toHaveBeenCalledWith(expect.stringContaining('执行命令失败'))
    expect(process.exitCode).toBe(1)
  })

  it.each([['--version', '1.2.3'], ['--version=1.2.3']])('保留微信发行的版本号 %s', async (...version) => {
    await run('build', 'wx', ...version, '--description', '带 空格')
    expect(mocks.spawn.mock.calls[1][1]).toEqual(['publish', 'mp-weixin', '--project', dir, ...version, '--description', '带 空格'])
    expect(hooks.onBuildAfter).toHaveBeenCalledOnce()
    expect(mocks.assertEsmProject).toHaveBeenCalledOnce()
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
    expect(hooks.onDevAfter).toHaveBeenCalledWith(expect.objectContaining({ envData: { VITE_UNH_STAGE: 'test' } }))
    expect(mocks.log).toHaveBeenCalledWith(expect.stringContaining('--privateKey ***'))
    expect(mocks.log).not.toHaveBeenCalledWith(expect.stringContaining('test only'))
  })

  it('退出码为 0 的实际发行错误不会触发后置钩子', async () => {
    output = '15:11:08.530 项目 /invalid 不存在，请先导入\n'
    await run('build', 'mp-weixin')
    expect(hooks.onBuildAfter).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
  })

  it('拦截覆盖项目路径的参数，不执行前置钩子', async () => {
    await run('build', 'h5:ssr', '--project=/other')
    expect(mocks.spawn).not.toHaveBeenCalled()
    expect(hooks.build).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
  })

  it('异步 action 的错误能传到入口', async () => {
    hooks.build.mockRejectedValueOnce(new Error('钩子异常'))
    await expect(run('build', 'web')).rejects.toThrow('钩子异常')
    expect(mocks.spawn).not.toHaveBeenCalled()
  })

  it('uniappx 设为 true 时按 uni-app x 处理并自动探测 HBuilder V', async () => {
    config.uniappx = true
    vi.stubEnv('HBUILDERV_HOME', dir)
    output = 'ready in 123ms.\n'

    await run('dev', 'app-ios')

    expect(mocks.assertEsmProject).toHaveBeenCalledOnce()
    expect(mocks.spawn).toHaveBeenNthCalledWith(1, path.join(dir, 'cli'), ['project', 'open', '--path', dir], expect.objectContaining({ cwd: dir }))
    expect(mocks.spawn).toHaveBeenNthCalledWith(2, path.join(dir, 'cli'), ['launch', 'app-ios', '--project', dir], expect.objectContaining({ cwd: dir }))
    expect(hooks.onDevAfter).toHaveBeenCalledOnce()
  })

  it('根据 uniappx 配置展示平台清单', async () => {
    const table = vi.spyOn(console, 'table').mockImplementation(() => {})
    await run('platform')
    const platforms = table.mock.calls[0][0]
    expect(platforms.map((p: { 平台: string }) => p.平台)).toEqual(['app-android', 'app-ios', 'app-harmony', 'h5', 'mp-weixin', 'h5:ssr'])
    expect(platforms.at(-1).描述).toContain('仅支持 build')
    expect(mocks.assertEsmProject).not.toHaveBeenCalled()
    config.uniappx = undefined
    await run('platform')
    expect(mocks.assertEsmProject).not.toHaveBeenCalled()
    expect(table.mock.calls[1][0]).toContainEqual(expect.objectContaining({ 平台: 'mp-alipay' }))
  })

  describe('uni-app x 项目目录配置', () => {
    it('relativePath 相对当前工作目录拼接并用于启动', async () => {
      const projectDir = path.join(dir, 'src')
      fs.mkdirSync(projectDir)
      config.uniappx = { hbuilderV: { cliPath: path.join(dir, 'cli') }, relativePath: 'src' }
      output = 'ready in 123ms.\n'

      await run('dev', 'app-ios')

      expect(mocks.assertEsmProject).toHaveBeenCalledOnce()
      expect(mocks.spawn).toHaveBeenNthCalledWith(1, path.join(dir, 'cli'), ['project', 'open', '--path', projectDir], expect.objectContaining({ cwd: projectDir }))
      expect(mocks.spawn).toHaveBeenNthCalledWith(2, path.join(dir, 'cli'), ['launch', 'app-ios', '--project', projectDir], expect.objectContaining({ cwd: projectDir }))
      expect(hooks.onDevAfter).toHaveBeenCalledOnce()
    })

    it('path 直接使用绝对路径', async () => {
      const projectDir = path.join(dir, 'apps/uni-app-x')
      fs.mkdirSync(projectDir, { recursive: true })
      config.uniappx = { hbuilderV: { cliPath: path.join(dir, 'cli') }, path: projectDir }

      await run('build', 'mp-weixin')

      expect(mocks.assertEsmProject).toHaveBeenCalledOnce()
      expect(mocks.spawn.mock.calls[1][1]).toEqual(['publish', 'mp-weixin', '--project', projectDir])
      expect(mocks.spawn.mock.calls[1][2]).toEqual(expect.objectContaining({ cwd: projectDir }))
      expect(hooks.onBuildAfter).toHaveBeenCalledOnce()
    })

    it('同时配置时 path 优先', async () => {
      const projectDir = path.join(dir, 'apps/uni-app-x')
      fs.mkdirSync(projectDir, { recursive: true })
      config.uniappx = { hbuilderV: { cliPath: path.join(dir, 'cli') }, path: projectDir, relativePath: 'src' }

      await run('build', 'mp-weixin')

      expect(mocks.assertEsmProject).toHaveBeenCalledOnce()
      expect(mocks.spawn.mock.calls[0][1]).toEqual(['project', 'open', '--path', projectDir])
      expect(mocks.spawn.mock.calls[1][1]).toEqual(['publish', 'mp-weixin', '--project', projectDir])
      expect(mocks.spawn.mock.calls[1][2]).toEqual(expect.objectContaining({ cwd: projectDir }))
      expect(hooks.onBuildAfter).toHaveBeenCalledOnce()
    })
  })

  describe('uni-app x SDK 选择', () => {
    it('sdk 为 hbuilder-x 时先 open 再导入项目并通过 HBuilder X 配置调用 CLI', async () => {
      const cliPath = path.join(dir, 'cli')
      config.uniappx = { sdk: 'hbuilder-x', hbuilderX: { cliPath } }
      output = 'ready in 123ms.\n'

      await run('dev')

      expect(mocks.assertEsmProject).toHaveBeenCalledOnce()
      expect(mocks.spawn).toHaveBeenCalledTimes(3)
      expect(mocks.spawn).toHaveBeenNthCalledWith(1, cliPath, ['open'], expect.objectContaining({ cwd: dir }))
      expect(mocks.spawn).toHaveBeenNthCalledWith(2, cliPath, ['project', 'open', '--path', dir], expect.objectContaining({ cwd: dir }))
      expect(mocks.spawn).toHaveBeenNthCalledWith(3, cliPath, ['launch', 'web', '--project', dir], expect.objectContaining({ cwd: dir }))
      expect(hooks.dev).toHaveBeenCalledBefore(mocks.spawn)
      expect(hooks.onDevAfter).toHaveBeenCalledOnce()
    })

    it('sdk 为 hbuilder-x 时 Web 发行使用 publish web', async () => {
      const cliPath = path.join(dir, 'cli')
      config.uniappx = { sdk: 'hbuilder-x', hbuilderX: { cliPath } }

      await run('build')

      expect(mocks.spawn).toHaveBeenCalledTimes(3)
      expect(mocks.spawn).toHaveBeenNthCalledWith(3, cliPath, ['publish', 'web', '--project', dir], expect.objectContaining({ cwd: dir }))
      expect(hooks.onBuildAfter).toHaveBeenCalledOnce()
    })

    it('hbuilderX.headless 为 true 时在 CLI 同目录写入 startup.ini', async () => {
      const cliPath = path.join(dir, 'cli')
      config.uniappx = { sdk: 'hbuilder-x', hbuilderX: { cliPath, headless: true } }
      output = 'ready in 123ms.\n'

      await run('dev')

      expect(fs.readFileSync(path.join(dir, 'startup.ini'), 'utf8')).toBe('[General]\nHBUILDERX_CLI_HEADLESS=true\n')
      expect(mocks.loggerInfo).toHaveBeenCalledWith(expect.stringContaining(path.join(dir, 'startup.ini')))
      expect(mocks.spawn).toHaveBeenNthCalledWith(1, cliPath, ['open'], expect.objectContaining({ cwd: dir }))
    })

    it('未配置 headless 时不修改已有的 startup.ini', async () => {
      const cliPath = path.join(dir, 'cli')
      const iniPath = path.join(dir, 'startup.ini')
      fs.writeFileSync(iniPath, '[General]\nHBUILDERX_CLI_HEADLESS=true\n')
      config.uniappx = { sdk: 'hbuilder-x', hbuilderX: { cliPath } }

      await run('build')

      expect(fs.readFileSync(iniPath, 'utf8')).toBe('[General]\nHBUILDERX_CLI_HEADLESS=true\n')
      expect(mocks.loggerInfo).not.toHaveBeenCalled()
    })

    it('hbuilderX.headless 为 false 时移除 startup.ini 中的配置项', async () => {
      const cliPath = path.join(dir, 'cli')
      const iniPath = path.join(dir, 'startup.ini')
      fs.writeFileSync(iniPath, '[General]\nHBUILDERX_CLI_HEADLESS=true\n')
      config.uniappx = { sdk: 'hbuilder-x', hbuilderX: { cliPath, headless: false } }

      await run('build')

      expect(fs.existsSync(iniPath)).toBe(false)
      expect(mocks.loggerInfo).toHaveBeenCalledWith(expect.stringContaining('已移除'))
    })

    it('不支持的 sdk 在加载环境和执行钩子前中止', async () => {
      config.uniappx = { sdk: 'other' as any, hbuilderX: { cliPath: path.join(dir, 'cli') } }
      config.env = true

      await run('build', 'h5', '--mode', 'local')

      expect(mocks.loggerError).toHaveBeenCalledWith(expect.stringContaining('uniappx.sdk 不支持'))
      expect(hooks.build).not.toHaveBeenCalled()
      expect(mocks.spawn).not.toHaveBeenCalled()
      expect(process.exitCode).toBe(1)
    })
  })
})
