import { describe, expect, it } from 'vitest'
import { composeUniArgs, formatCommand } from '../src/logics/composeCommand'
import { resolvePlatformAlias, resolveUniPlatform } from '../src/logics/platform'

describe('命令参数解析', () => {
  describe('resolvePlatformAlias', () => {
    it('应该保留未定义的平台和别名', () => {
      const aliasConfig = {
        'mp-weixin': ['wechat'],
      }

      expect(resolvePlatformAlias('custom-platform', aliasConfig)).toBe('custom-platform')
      expect(resolvePlatformAlias('unknown', aliasConfig)).toBe('unknown')
      expect(resolvePlatformAlias('random-text', aliasConfig)).toBe('random-text')
    })

    it('应该处理空别名配置', () => {
      const aliasConfig = {}

      expect(resolvePlatformAlias('h5', aliasConfig)).toBe('h5')
      expect(resolvePlatformAlias('custom', aliasConfig)).toBe('custom')
      expect(resolvePlatformAlias('anything', aliasConfig)).toBe('anything')
    })

    it('应该处理多个别名映射到同一平台', () => {
      const aliasConfig = {
        'h5': ['web', 'html', 'website'],
        'mp-weixin': ['wechat', 'weixin', 'wx'],
      }

      expect(resolvePlatformAlias('web', aliasConfig)).toBe('h5')
      expect(resolvePlatformAlias('html', aliasConfig)).toBe('h5')
      expect(resolvePlatformAlias('website', aliasConfig)).toBe('h5')
      expect(resolvePlatformAlias('wechat', aliasConfig)).toBe('mp-weixin')
      expect(resolvePlatformAlias('weixin', aliasConfig)).toBe('mp-weixin')
      expect(resolvePlatformAlias('wx', aliasConfig)).toBe('mp-weixin')
    })

    it('应该处理字符串类型的别名配置', () => {
      const aliasConfig = {
        'h5': 'web',
        'mp-weixin': 'wechat',
        'app': 'mobile',
      }

      expect(resolvePlatformAlias('web', aliasConfig)).toBe('h5')
      expect(resolvePlatformAlias('wechat', aliasConfig)).toBe('mp-weixin')
      expect(resolvePlatformAlias('mobile', aliasConfig)).toBe('app')
      expect(resolvePlatformAlias('unknown', aliasConfig)).toBe('unknown')
    })

    it('应该处理混合类型的别名配置（字符串和数组）', () => {
      const aliasConfig = {
        'h5': ['web', 'html'],
        'mp-weixin': 'wechat',
        'app': ['mobile', 'application'],
      }

      expect(resolvePlatformAlias('web', aliasConfig)).toBe('h5')
      expect(resolvePlatformAlias('html', aliasConfig)).toBe('h5')
      expect(resolvePlatformAlias('wechat', aliasConfig)).toBe('mp-weixin')
      expect(resolvePlatformAlias('mobile', aliasConfig)).toBe('app')
      expect(resolvePlatformAlias('application', aliasConfig)).toBe('app')
    })
  })

  describe('resolveUniPlatform', () => {
    it('h5:ssr 拆成 h5 平台和 --ssr 参数', () => {
      expect(resolveUniPlatform('h5:ssr')).toEqual({ platform: 'h5', args: ['--ssr'] })
    })

    it('其他平台原样返回且不带额外参数', () => {
      expect(resolveUniPlatform('h5')).toEqual({ platform: 'h5', args: [] })
      expect(resolveUniPlatform('mp-weixin')).toEqual({ platform: 'mp-weixin', args: [] })
    })
  })

  describe('composeUniArgs', () => {
    it('h5:ssr 拼成 -p h5 --ssr', () => {
      expect(composeUniArgs('build', 'h5:ssr', [])).toEqual(['build', '-p', 'h5', '--ssr'])
      expect(composeUniArgs('dev', 'h5:ssr', [])).toEqual(['dev', '-p', 'h5', '--ssr'])
    })

    it('其余平台照旧拼接并透传参数', () => {
      expect(composeUniArgs('build', 'mp-weixin', ['--mode', 'uat'])).toEqual(['build', '-p', 'mp-weixin', '--mode', 'uat'])
      expect(composeUniArgs('dev', 'h5', [])).toEqual(['dev', '-p', 'h5'])
    })
  })
})

describe('formatCommand', () => {
  it('只对回显脱敏，不修改执行参数', () => {
    const args = ['--privateKey', 'private value', '--privatekey=/ci/key', '--password=test', '--browser', 'Edge']
    const copy = [...args]
    expect(formatCommand('cli', args)).toBe('cli --privateKey *** --privatekey=*** --password=*** --browser Edge')
    expect(args).toEqual(copy)
  })

  it('支持带前缀的敏感选项，不误脱敏路径选项和后续标志', () => {
    const args = [
      '--accessToken',
      'tok',
      '--clientSecret=sec',
      '--weixinPrivateKey',
      'key',
      '--privateKeyPath',
      '/path/to/key',
      '--token',
      '--mode',
      'uat',
      '--secret',
    ]
    expect(formatCommand('cli', args)).toBe(
      'cli --accessToken *** --clientSecret=*** --weixinPrivateKey *** --privateKeyPath /path/to/key --token --mode uat --secret',
    )
  })

  it('含空格的参数加引号', () => {
    expect(formatCommand('/Applications/HBuilder V/cli', ['launch', 'web', '--project', '/Users/a b/project']))
      .toBe('"/Applications/HBuilder V/cli" launch web --project "/Users/a b/project"')
  })
})
