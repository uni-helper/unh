import type { DeployResult } from '@uni-helper/deploy'
import type { CliContext } from '../src/cli/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleDeployCommand } from '../src/cli/commands/deploy'

const { deployMock, loadDeployConfig, inspectProject } = vi.hoisted(() => ({
  loadDeployConfig: vi.fn(),
  inspectProject: vi.fn(),
  deployMock: vi.fn(async (_options?: Record<string, any>): Promise<DeployResult[]> => []),
}))

vi.mock('@uni-helper/deploy', () => ({
  deploy: deployMock,
  loadConfig: loadDeployConfig,
}))

vi.mock('../src/logics/project', () => ({ inspectProject }))

const context: CliContext = {
  config: {
    platform: {
      default: 'mp-weixin',
      alias: { 'mp-weixin': ['wx'], 'mp-alipay': ['ali'] },
    },
  },
  project: { type: 'uni-app', vaporPlatforms: [] },
}

vi.mock('../src/utils/log', () => ({
  logger: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    log: vi.fn(),
  },
}))

/** 取出 mock 收到的 SDK 调用参数 */
function lastCall() {
  return deployMock.mock.calls.at(-1)?.[0] as Record<string, any>
}

describe('handleDeployCommand', () => {
  beforeEach(() => {
    context.project = { type: 'uni-app', vaporPlatforms: [] }
    inspectProject.mockReset().mockReturnValue(context.project)
    loadDeployConfig.mockReset()
    deployMock.mockClear()
    deployMock.mockResolvedValue([])
    process.exitCode = undefined
  })

  afterEach(() => {
    vi.restoreAllMocks()
    process.exitCode = undefined
  })

  async function run(targets: string[] | undefined, options: Record<string, any> = {}) {
    await handleDeployCommand(targets, options, context)
  }

  it('默认动作为 upload，且平台交由 SDK 推断', async () => {
    await run(undefined)

    const options = lastCall()
    expect(options.action).toBe('upload')
    expect(options.platform).toBeUndefined()
    expect(inspectProject).not.toHaveBeenCalled()
  })

  it('位置参数中的动作与平台应被正确拆分', async () => {
    await run(['preview', 'wx'])

    const options = lastCall()
    expect(options.action).toBe('preview')
    expect(options.platform).toEqual(['mp-weixin'])
  })

  it('位置参数只有平台时应视为平台', async () => {
    await run(['wx', 'ali'])

    expect(lastCall().platform).toEqual(['mp-weixin', 'mp-alipay'])
  })

  it('--action 应优先于位置参数中的动作', async () => {
    await run(['preview', 'wx'], { action: 'open' })

    expect(lastCall().action).toBe('open')
  })

  it('--platform 与位置参数中的平台应取并集', async () => {
    await run(['wx'], { platform: 'ali' })

    expect(lastCall().platform).toEqual(['mp-weixin', 'mp-alipay'])
  })

  it('--platform 支持逗号分隔与数组', async () => {
    await run(undefined, { platform: 'wx,mp-jd' })
    expect(lastCall().platform).toEqual(['mp-weixin', 'mp-jd'])

    await run(undefined, { platform: ['ali', 'mp-baidu'] })
    expect(lastCall().platform).toEqual(['mp-alipay', 'mp-baidu'])
  })

  it('应将 cwd 传递给 SDK', async () => {
    await run(['wx'], { cwd: '/tmp/some-project' })

    expect(lastCall().cwd).toBe('/tmp/some-project')
  })

  it('未传入覆盖项时不应污染内联配置', async () => {
    await run(['wx'])

    // 传 undefined 会盖掉配置里的同名项，因此必须是空对象
    expect(lastCall().config).toEqual({})
  })

  it('应将版本号、描述与产物目录作为内联配置传递', async () => {
    await run(['wx'], { appVersion: '1.2.3', desc: 'hello', projectPath: 'dist/build/mp-weixin' })

    expect(lastCall().config).toEqual({
      version: '1.2.3',
      desc: 'hello',
      projectPath: 'dist/build/mp-weixin',
    })
  })

  it('应将 --config 归一化后传递给 SDK', async () => {
    await run(['wx'])
    expect(lastCall().configFile).toBeUndefined()

    await run(['wx'], { config: 'false' })
    expect(lastCall().configFile).toBe(false)

    await run(['wx'], { config: './custom.ts' })
    expect(lastCall().configFile).toBe('./custom.ts')
  })

  it('uni-app x 从指定工作目录加载部署配置，只为已配置的微信平台补上发行目录', async () => {
    inspectProject.mockReturnValue({ type: 'vapor', vaporPlatforms: ['mp-weixin'] })
    loadDeployConfig.mockResolvedValue({
      'mp-weixin': { appid: 'wx', privateKeyPath: 'ci.key' },
      'mp-alipay': { appid: 'ali' },
    })
    await run([], { cwd: '/example', config: 'other.ts' })

    expect(inspectProject).toHaveBeenCalledWith('/example')
    expect(loadDeployConfig).toHaveBeenCalledWith({}, '/example', { configFile: 'other.ts' })
    expect(lastCall().configFile).toBe(false)
    expect(lastCall().config).toEqual({
      'mp-weixin': { appid: 'wx', privateKeyPath: 'ci.key', projectPath: 'unpackage/dist/build/mp-weixin' },
      'mp-alipay': { appid: 'ali' },
    })
    expect(lastCall().platform).toBeUndefined()
  })

  it.each([
    ['cli', 'wx', 'global', 'cli'],
    [undefined, 'wx', 'global', 'wx'],
    [undefined, undefined, 'global', 'global'],
  ])('uni-app x 产物路径优先级为命令行、平台、全局 (%s, %s, %s)', async (cli, wx, global, expected) => {
    context.project = { type: 'vapor', vaporPlatforms: ['mp-weixin'] }
    loadDeployConfig.mockResolvedValue({ 'projectPath': global, 'mp-weixin': { appid: 'wx', projectPath: wx } })
    await run(['wx'], { projectPath: cli, config: 'false' })
    expect(lastCall().config['mp-weixin'].projectPath).toBe(expected)
    expect(loadDeployConfig).toHaveBeenCalledWith(expect.anything(), process.cwd(), { configFile: false })
  })

  it('平台非法时不应调用 SDK，且应置非零退出码', async () => {
    await run(['h5'])

    expect(deployMock).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
  })

  it('动作非法时不应调用 SDK，且应置非零退出码', async () => {
    await run(['wx'], { action: 'publish' })

    expect(deployMock).not.toHaveBeenCalled()
    expect(process.exitCode).toBe(1)
  })

  it('存在失败结果时应置非零退出码', async () => {
    deployMock.mockResolvedValue([{
      platform: 'mp-weixin',
      action: 'upload',
      success: false,
      version: '1.0.0',
      desc: '',
      projectPath: '',
      qrCodeContent: '',
      qrCodeLocalPath: '',
      error: new Error('boom'),
    }])

    await run(['wx'])
    expect(process.exitCode).toBe(1)
  })

  it('全部成功时不应置非零退出码', async () => {
    deployMock.mockResolvedValue([{
      platform: 'mp-weixin',
      action: 'upload',
      success: true,
      version: '1.0.0',
      desc: '',
      projectPath: 'dist/build/mp-weixin',
      qrCodeContent: '',
      qrCodeLocalPath: '',
    }])

    await run(['wx'])
    expect(process.exitCode).toBeUndefined()
  })

  it('sDK 抛出参数错误时应置非零退出码而不是崩溃', async () => {
    deployMock.mockRejectedValue(new Error('没有可用的平台'))

    await run(['wx'])
    expect(process.exitCode).toBe(1)
  })
})
