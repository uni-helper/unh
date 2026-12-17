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
    mocks.loadConfig.mockResolvedValue({
      'cwd': cwd,
      'version': '1.0.0',
      'mp-weixin': {
        appid: 'wx0000000000000000',
        devToolsInstallPath: '/custom/devtools',
        projectPath: 'dist/build/mp-weixin',
      },
    })
    mocks.open.mockResolvedValue([{ success: true }])
  })

  afterEach(() => vi.restoreAllMocks())

  it('关闭、非小程序平台都不调用 SDK', async () => {
    await openMPDevtools('mp-weixin', 'dist/dev/mp-weixin', undefined)
    await openMPDevtools('mp-weixin', 'dist/dev/mp-weixin', { open: false })
    await openMPDevtools('h5', 'dist/dev/h5', { open: true })
    expect(mocks.loadConfig).not.toHaveBeenCalled()
    expect(mocks.open).not.toHaveBeenCalled()
    expect(mocks.logger.warn).not.toHaveBeenCalled()
  })

  it.each([
    ['mp-qq', 'QQ'],
    ['mp-jd', '京东'],
  ] as const)('%s 不支持自动打开时只提示可用平台', async (platform, name) => {
    await openMPDevtools(platform, `dist/dev/${platform}`, { open: true })
    expect(mocks.logger.warn).toHaveBeenCalledWith(expect.stringContaining(`${name}开发者工具`))
    expect(mocks.logger.info).toHaveBeenCalledWith(expect.stringContaining('mp-weixin'))
    expect(mocks.logger.info).not.toHaveBeenCalledWith(expect.stringContaining('mp-jd'))
    expect(mocks.loadConfig).not.toHaveBeenCalled()
    expect(mocks.open).not.toHaveBeenCalled()
  })

  it('用本次输出目录覆盖平台级 projectPath 并保留部署配置', async () => {
    await openMPDevtools('mp-weixin', 'dist/dev/mp-weixin', { open: true })
    expect(mocks.loadConfig).toHaveBeenCalledWith({}, cwd)
    expect(mocks.open).toHaveBeenCalledWith({
      platform: 'mp-weixin',
      cwd,
      configFile: false,
      config: expect.objectContaining({
        'mp-weixin': {
          appid: 'wx0000000000000000',
          devToolsInstallPath: '/custom/devtools',
          projectPath: 'dist/dev/mp-weixin',
        },
      }),
    })
  })

  it('未配置平台时不伪造平台配置，交由 SDK 提示', async () => {
    mocks.loadConfig.mockResolvedValue({ cwd })
    await openMPDevtools('mp-weixin', 'dist/dev/mp-weixin', { open: true })
    expect(mocks.open).toHaveBeenCalledWith({
      platform: 'mp-weixin',
      cwd,
      configFile: false,
      config: { cwd },
    })
  })

  it('部署 SDK 抛出异常时记录错误而不向上抛出', async () => {
    mocks.open.mockRejectedValue(new Error('配置读取失败'))
    await expect(openMPDevtools('mp-weixin', 'dist/dev/mp-weixin', { open: true })).resolves.toBeUndefined()
    expect(mocks.logger.error).toHaveBeenCalledWith(expect.stringContaining('配置读取失败'))
  })
})
