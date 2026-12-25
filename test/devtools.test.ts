import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openMPDevtools } from '../src/logics/devtools'

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  loadConfig: vi.fn(),
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))

vi.mock('@uni-helper/deploy', () => {
  const platforms = ['mp-weixin', 'mp-alipay', 'mp-toutiao', 'mp-baidu', 'mp-jd', 'mp-dingtalk']
  return {
    PLATFORMS: platforms,
    normalizePlatform: (platform: string) => platforms.includes(platform) ? platform : undefined,
    loadConfig: mocks.loadConfig,
    open: mocks.open,
  }
})
vi.mock('../src/utils/log', () => ({ logger: mocks.logger }))

describe('自动打开小程序开发者工具', () => {
  const cwd = '/project'
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(process, 'cwd').mockReturnValue(cwd)
    mocks.loadConfig.mockImplementation(async (inline: Record<string, unknown>) => ({
      cwd,
      version: '1.0.0',
      ...inline,
    }))
    mocks.open.mockResolvedValue([{ success: true }])
  })

  afterEach(() => vi.restoreAllMocks())

  it('关闭、非小程序平台都不调用 SDK', async () => {
    await openMPDevtools('mp-weixin', 'dist/dev/mp-weixin', {})
    await openMPDevtools('mp-weixin', 'dist/dev/mp-weixin', { mpDevTools: { open: false } })
    await openMPDevtools('h5', 'dist/dev/h5', { mpDevTools: { open: true } })
    expect(mocks.loadConfig).not.toHaveBeenCalled()
    expect(mocks.open).not.toHaveBeenCalled()
    expect(mocks.logger.warn).not.toHaveBeenCalled()
  })

  it.each([
    ['mp-qq', 'QQ'],
    ['mp-jd', '京东'],
  ] as const)('%s 不支持自动打开时只提示可用平台', async (platform, name) => {
    await openMPDevtools(platform, `dist/dev/${platform}`, { mpDevTools: { open: true } })
    expect(mocks.logger.warn).toHaveBeenCalledWith(expect.stringContaining(`${name}开发者工具`))
    expect(mocks.logger.info).toHaveBeenCalledWith(expect.stringContaining('mp-weixin'))
    expect(mocks.logger.info).not.toHaveBeenCalledWith(expect.stringContaining('mp-jd'))
    expect(mocks.loadConfig).not.toHaveBeenCalled()
    expect(mocks.open).not.toHaveBeenCalled()
  })

  it('用本次输出目录覆盖平台级 projectPath 并保留 deploy 配置', async () => {
    const deploy = {
      'mp-weixin': {
        devToolsInstallPath: '/custom/devtools',
        projectPath: 'dist/build/mp-weixin',
      },
    }
    await openMPDevtools('mp-weixin', 'dist/dev/mp-weixin', { mpDevTools: { open: true }, deploy })
    expect(mocks.loadConfig).toHaveBeenCalledWith(deploy, cwd, { configFile: false })
    expect(mocks.open).toHaveBeenCalledWith({
      platform: 'mp-weixin',
      cwd,
      configFile: false,
      config: expect.objectContaining({
        'mp-weixin': {
          devToolsInstallPath: '/custom/devtools',
          projectPath: 'dist/dev/mp-weixin',
        },
      }),
    })
  })

  it('mpDevTools.devToolsInstallPath 优先于 deploy 中的同名字段', async () => {
    await openMPDevtools('mp-weixin', 'dist/dev/mp-weixin', {
      mpDevTools: { open: true, devToolsInstallPath: '/mpdevtools/devtools.app' },
      deploy: {
        'mp-weixin': { devToolsInstallPath: '/deploy/devtools.app' },
      },
    })
    expect(mocks.open).toHaveBeenCalledWith({
      platform: 'mp-weixin',
      cwd,
      configFile: false,
      config: expect.objectContaining({
        'mp-weixin': {
          devToolsInstallPath: '/mpdevtools/devtools.app',
          projectPath: 'dist/dev/mp-weixin',
        },
      }),
    })
  })

  it('只配置 mpDevTools.devToolsInstallPath（不配 deploy）也能传给 SDK', async () => {
    await openMPDevtools('mp-weixin', 'dist/dev/mp-weixin', {
      mpDevTools: { open: true, devToolsInstallPath: '/mpdevtools/devtools.app' },
    })
    expect(mocks.open).toHaveBeenCalledWith({
      platform: 'mp-weixin',
      cwd,
      configFile: false,
      config: expect.objectContaining({
        'mp-weixin': {
          devToolsInstallPath: '/mpdevtools/devtools.app',
          projectPath: 'dist/dev/mp-weixin',
        },
      }),
    })
  })

  it('未配置 deploy 时补齐平台 projectPath 为本次输出目录并调用 open', async () => {
    await openMPDevtools('mp-weixin', 'dist/dev/mp-weixin', { mpDevTools: { open: true } })
    expect(mocks.loadConfig).toHaveBeenCalledWith({}, cwd, { configFile: false })
    expect(mocks.open).toHaveBeenCalledWith({
      platform: 'mp-weixin',
      cwd,
      configFile: false,
      config: expect.objectContaining({
        'mp-weixin': { projectPath: 'dist/dev/mp-weixin' },
      }),
    })
  })

  it('open 返回 success: false 时不抛出并提示打开失败', async () => {
    mocks.open.mockResolvedValue([{ success: false, error: new Error('缺少凭据') }])
    await expect(
      openMPDevtools('mp-weixin', 'dist/dev/mp-weixin', { mpDevTools: { open: true } }),
    ).resolves.toBeUndefined()
    expect(mocks.logger.warn).toHaveBeenCalledWith(expect.stringContaining('失败'))
    expect(mocks.logger.error).not.toHaveBeenCalled()
  })

  it('部署 SDK 抛出异常时记录错误而不向上抛出', async () => {
    mocks.open.mockRejectedValue(new Error('启动失败'))
    await expect(
      openMPDevtools('mp-weixin', 'dist/dev/mp-weixin', { mpDevTools: { open: true } }),
    ).resolves.toBeUndefined()
    expect(mocks.logger.error).toHaveBeenCalledWith(expect.stringContaining('启动失败'))
  })
})
