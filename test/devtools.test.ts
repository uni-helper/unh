import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { join } from 'pathe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openMPDevtools } from '../src/logics/devtools'

const mocks = vi.hoisted(() => ({
  find: vi.fn(),
  spawn: vi.fn(),
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))

vi.mock('std-env', () => ({ isMacOS: true, isWindows: false }))
vi.mock('cross-spawn', () => ({ spawn: mocks.spawn }))
vi.mock('../src/utils/log', () => ({ logger: mocks.logger }))
vi.mock('../src/utils/findSoftware', () => ({
  findSoftwareInstallLocation: mocks.find,
}))

describe('自动打开微信开发者工具', () => {
  let dir: string
  beforeEach(() => {
    vi.clearAllMocks()
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unh devtools '))
    mocks.find.mockReturnValue('/Applications/wechatwebdevtools.app')
    mocks.spawn.mockReturnValue(new EventEmitter())
  })

  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

  it('关闭、非小程序和未支持的平台都不探测工具', () => {
    openMPDevtools('mp-weixin', dir, undefined)
    openMPDevtools('mp-weixin', dir, { open: false })
    openMPDevtools('h5', dir, { open: true })
    openMPDevtools('mp-alipay', dir, { open: true })
    expect(mocks.logger.warn).toHaveBeenCalledOnce()
    expect(mocks.logger.warn).toHaveBeenCalledWith(expect.stringContaining('支付宝开发者工具'))
    expect(mocks.find).not.toHaveBeenCalled()
    expect(mocks.spawn).not.toHaveBeenCalled()
  })

  it('找不到安装目录时保留报错且不写项目文件', () => {
    mocks.find.mockReturnValue(null)
    openMPDevtools('mp-weixin', dir, { open: true })
    expect(mocks.logger.error).toHaveBeenCalledWith(expect.stringContaining('未安装'))
    expect(fs.readdirSync(dir)).toEqual([])
    expect(mocks.spawn).not.toHaveBeenCalled()
  })

  it('进程启动失败后再收到关闭事件时只报告一次错误', () => {
    const child = new EventEmitter()
    mocks.spawn.mockReturnValueOnce(child)
    openMPDevtools('mp-weixin', dir, { open: true })
    child.emit('error', new Error('找不到 CLI'))
    child.emit('close', -1)
    expect(mocks.logger.error).toHaveBeenCalledOnce()
    expect(mocks.logger.error).toHaveBeenCalledWith(expect.stringContaining('找不到 CLI'))
  })

  it('用默认路径打开项目，缺少配置时写入游客配置', () => {
    openMPDevtools('mp-weixin', dir, { open: true })
    expect(mocks.spawn).toHaveBeenCalledOnce()
    expect(mocks.spawn).toHaveBeenCalledWith('/Applications/wechatwebdevtools.app/Contents/MacOS/cli', ['open', '--project', join(dir)], expect.objectContaining({ stdio: 'inherit' }))
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'project.config.json'), 'utf8'))).toEqual({ appid: 'touristappid', projectname: 'empty' })
  })
})
