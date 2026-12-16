import type { UniHelperConfig } from '../src/config'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadCliConfig } from '../src/cli/config'

const loadConfig = vi.hoisted(() => vi.fn())
vi.mock('unconfig', () => ({ loadConfig }))

describe('loadCliConfig', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('配置了 autoGenerate 时应输出废弃警告', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const config = { autoGenerate: { pages: true } }
    loadConfig.mockResolvedValueOnce({ config })
    expect(await loadCliConfig()).toBe(config)
    expect(warn).toHaveBeenCalledOnce()
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/已废弃.*autoGenerate\.pages.*可以从 unh\.config\.ts 中删除/))
  })

  it('未配置 autoGenerate 时不应输出警告', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    loadConfig.mockResolvedValueOnce({ config: {} })
    await loadCliConfig()
    expect(warn).not.toHaveBeenCalled()
  })

  it('mpDevTools.cliPath 应允许只配置部分平台', () => {
    const config: UniHelperConfig = {
      mpDevTools: {
        cliPath: { 'mp-weixin': '/path/to/cli' },
      },
    }
    expect(config.mpDevTools?.cliPath?.['mp-weixin']).toBe('/path/to/cli')
  })
})
