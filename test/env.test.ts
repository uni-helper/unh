import fs from 'node:fs'
import os from 'node:os'
import process from 'node:process'
import path from 'pathe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadEnv } from '../src/logics/env'

describe('loadEnv', () => {
  let root: string
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'unh-env-'))
    vi.stubEnv('VITE_UNH_TARGET', undefined)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('按平台和模式覆盖变量，过滤前缀并展开引用，声明文件只包含变量名', () => {
    const dir = path.join(root, 'h5')
    fs.mkdirSync(dir)
    fs.writeFileSync(path.join(root, '.env'), 'UNI_OTHER=ignored')
    fs.writeFileSync(path.join(dir, '.env'), 'VITE_UNH_TARGET=base\nOTHER=secret')
    fs.writeFileSync(path.join(dir, '.env.local'), 'VITE_UNH_TARGET=local')
    fs.writeFileSync(path.join(dir, '.env.uat'), 'VITE_UNH_TARGET=uat\nUNI_URL=$VITE_UNH_TARGET/path')
    fs.writeFileSync(path.join(dir, '.env.uat.local'), 'VITE_UNH_TARGET=final')
    const dts = path.join(root, 'types', 'env.d.ts')
    const data = loadEnv('h5', 'uat', { root, usePlatformDir: true, intoProcess: false, dts })
    expect(data).toEqual({ VITE_UNH_TARGET: 'final', UNI_URL: 'final/path' })
    expect(process.env.VITE_UNH_TARGET).toBeUndefined()
    expect(fs.readFileSync(dts, 'utf8')).toBe(`/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** 环境变量 */
  readonly VITE_UNH_TARGET: string;
  /** 环境变量 */
  readonly UNI_URL: string;
}
`)
  })

  it('默认合并到进程环境，关闭声明文件时不写盘', () => {
    fs.writeFileSync(path.join(root, '.env'), 'VITE_UNH_TARGET=dev')
    loadEnv('h5', 'development', { root, dts: false })
    expect(process.env.VITE_UNH_TARGET).toBe('dev')
    expect(fs.readdirSync(root)).toEqual(['.env'])
  })

  it('拒绝与 .env.local 冲突的模式名', () => {
    expect(() => loadEnv('h5', 'local', true)).toThrow('cannot be used as a mode')
  })

  it('为非法标识符的环境变量名加引号', () => {
    fs.writeFileSync(path.join(root, `.${'env'}`), 'VITE_API-URL=http://example.com\nVITE_FOO.BAR=bar')
    const dts = path.join(root, 'env.d.ts')
    loadEnv('h5', 'development', { root, dts, intoProcess: false })
    expect(fs.readFileSync(dts, 'utf8')).toContain('readonly "VITE_API-URL": string;')
    expect(fs.readFileSync(dts, 'utf8')).toContain('readonly "VITE_FOO.BAR": string;')
  })

  it('空前缀列表跳过加载', () => {
    const dts = path.join(root, 'env.d.ts')
    expect(loadEnv('h5', 'uat', { root, prefixes: [], dts })).toBeUndefined()
    expect(fs.existsSync(dts)).toBe(false)
  })

  it('带前缀变量可引用无前缀变量，且不会把无前缀变量泄漏到结果或 process.env', () => {
    vi.stubEnv('UNH_INTERNAL_HOST', undefined)
    vi.stubEnv('VITE_UNH_ENDPOINT', undefined)
    fs.writeFileSync(path.join(root, '.env'), 'UNH_INTERNAL_HOST=api.example.com\nVITE_UNH_ENDPOINT=https://$UNH_INTERNAL_HOST/v1')
    const data = loadEnv('h5', 'development', { root, dts: false })
    expect(data).toEqual({ VITE_UNH_ENDPOINT: 'https://api.example.com/v1' })
    expect(process.env.VITE_UNH_ENDPOINT).toBe('https://api.example.com/v1')
    expect(process.env.UNH_INTERNAL_HOST).toBeUndefined()
  })
})
