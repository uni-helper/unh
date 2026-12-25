import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openMPDevtools } from '../src/logics/devtools'

const mocks = vi.hoisted(() => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))

vi.mock('../src/utils/log', () => ({ logger: mocks.logger }))

const MP_ALIPAY_ENV_KEYS = ['MP_ALIPAY_APPID', 'MP_ALIPAY_PRIVATE_KEY', 'MP_ALIPAY_PRIVATE_KEY_PATH', 'MP_ALIPAY_TOOL_ID'] as const

describe('openMPDevtools 与真实 @uni-helper/deploy 联动（不 mock SDK）', () => {
  let rootDir: string
  let savedEnv: Record<string, string | undefined>

  beforeEach(() => {
    vi.clearAllMocks()
    rootDir = mkdtempSync(join(tmpdir(), 'unh-open-'))
    savedEnv = {}
    for (const key of MP_ALIPAY_ENV_KEYS) {
      savedEnv[key] = process.env[key]
      delete process.env[key]
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
    for (const key of MP_ALIPAY_ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key]
      }
      else {
        process.env[key] = savedEnv[key]
      }
    }
    rmSync(rootDir, { recursive: true, force: true })
  })

  function makeProject(withMinidev = true): string {
    const projectDir = join(rootDir, `project-${Math.random().toString(36).slice(2, 8)}`)
    mkdirSync(join(projectDir, 'dist/dev/mp-alipay'), { recursive: true })
    writeFileSync(join(projectDir, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0', type: 'module' }))

    if (withMinidev) {
      const pkgDir = join(projectDir, 'node_modules/minidev')
      mkdirSync(pkgDir, { recursive: true })
      writeFileSync(join(pkgDir, 'package.json'), JSON.stringify({ name: 'minidev', version: '0.0.0', main: 'index.js' }))
      writeFileSync(join(pkgDir, 'index.js'), [
        'const { appendFileSync } = require(\'node:fs\')',
        'const { join } = require(\'node:path\')',
        'function record(event, payload) {',
        '  appendFileSync(join(__dirname, \'events.jsonl\'), JSON.stringify({ event, payload }) + \'\\n\')',
        '}',
        'module.exports = {',
        '  useDefaults(options) { record(\'useDefaults\', options) },',
        '  minidev: {',
        '    async startIde(options) { record(\'startIde\', options) },',
        '  },',
        '}',
      ].join('\n'))
    }

    return projectDir
  }

  function readEvents(projectDir: string): Array<{ event: string, payload: Record<string, unknown> }> {
    try {
      return readFileSync(join(projectDir, 'node_modules/minidev/events.jsonl'), 'utf-8')
        .trim()
        .split('\n')
        .map(line => JSON.parse(line))
    }
    catch {
      return []
    }
  }

  it('完全不配置 deploy 与凭据时，用 dev 输出目录打开开发者工具且不触发鉴权', async () => {
    const projectDir = makeProject()
    vi.spyOn(process, 'cwd').mockReturnValue(projectDir)

    await openMPDevtools('mp-alipay', 'dist/dev/mp-alipay', { mpDevTools: { open: true } })

    expect(readEvents(projectDir)).toEqual([
      { event: 'startIde', payload: { project: resolve(projectDir, 'dist/dev/mp-alipay') } },
    ])
    expect(mocks.logger.warn).not.toHaveBeenCalled()
    expect(mocks.logger.error).not.toHaveBeenCalled()
  })

  it('mpDevTools.path 优先于 deploy 同名字段且只取当前平台（含旧的 build projectPath），不校验凭据', async () => {
    const projectDir = makeProject()
    vi.spyOn(process, 'cwd').mockReturnValue(projectDir)

    await openMPDevtools('mp-alipay', 'dist/dev/mp-alipay', {
      mpDevTools: {
        open: true,
        path: {
          'mp-alipay': '/custom/mpdevtools-ide',
          'mp-weixin': '/custom/other-wechat-ide',
        },
      },
      deploy: {
        'mp-alipay': {
          devToolsInstallPath: '/custom/deploy-ide',
          projectPath: 'dist/build/mp-alipay',
        },
      },
    })

    expect(readEvents(projectDir)).toEqual([
      {
        event: 'startIde',
        payload: {
          project: resolve(projectDir, 'dist/dev/mp-alipay'),
          appPath: '/custom/mpdevtools-ide',
        },
      },
    ])
    expect(mocks.logger.warn).not.toHaveBeenCalled()
    expect(mocks.logger.error).not.toHaveBeenCalled()
  })

  it('只配 mpDevTools.path 不配 deploy 时也能把当前平台路径透传给 minidev 的 appPath', async () => {
    const projectDir = makeProject()
    vi.spyOn(process, 'cwd').mockReturnValue(projectDir)

    await openMPDevtools('mp-alipay', 'dist/dev/mp-alipay', {
      mpDevTools: {
        open: true,
        path: {
          'mp-alipay': '/custom/only-mpdevtools-ide',
          'mp-weixin': '/custom/other-wechat-ide',
        },
      },
    })

    expect(readEvents(projectDir)).toEqual([
      {
        event: 'startIde',
        payload: {
          project: resolve(projectDir, 'dist/dev/mp-alipay'),
          appPath: '/custom/only-mpdevtools-ide',
        },
      },
    ])
    expect(mocks.logger.warn).not.toHaveBeenCalled()
    expect(mocks.logger.error).not.toHaveBeenCalled()
  })

  it('mpDevTools.path 使用 { mac, windows } 时按当前真实操作系统传给 minidev 的 appPath', async () => {
    const projectDir = makeProject()
    vi.spyOn(process, 'cwd').mockReturnValue(projectDir)
    const expectedAppPath = process.platform === 'darwin'
      ? '/real-mac-alipay-ide'
      : process.platform === 'win32' ? 'C:\\real-win-alipay-ide' : undefined

    await openMPDevtools('mp-alipay', 'dist/dev/mp-alipay', {
      mpDevTools: {
        open: true,
        path: {
          'mp-alipay': {
            mac: '/real-mac-alipay-ide',
            windows: 'C:\\real-win-alipay-ide',
          },
        },
      },
    })

    expect(readEvents(projectDir)).toEqual([
      {
        event: 'startIde',
        payload: {
          project: resolve(projectDir, 'dist/dev/mp-alipay'),
          ...(expectedAppPath ? { appPath: expectedAppPath } : {}),
        },
      },
    ])
    expect(mocks.logger.warn).not.toHaveBeenCalled()
    expect(mocks.logger.error).not.toHaveBeenCalled()
  })

  it('缺少 minidev 时 SDK 返回 success: false，unh 提示失败而不抛出、不记 error', async () => {
    const projectDir = makeProject(false)
    vi.spyOn(process, 'cwd').mockReturnValue(projectDir)

    await expect(
      openMPDevtools('mp-alipay', 'dist/dev/mp-alipay', { mpDevTools: { open: true } }),
    ).resolves.toBeUndefined()

    expect(mocks.logger.warn).toHaveBeenCalledWith(expect.stringContaining('失败'))
    expect(mocks.logger.error).not.toHaveBeenCalled()
  })
})
