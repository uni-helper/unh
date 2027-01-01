import { stripVTControlCharacters } from 'node:util'
import { cyan, green } from 'kolorist'
import { describe, expect, it, vi } from 'vitest'
import { createHBuilderDevOutputProcessor, createUniDevOutputProcessor } from '../src/logics/terminal'

function run(chunks: string[]) {
  const processor = createHBuilderDevOutputProcessor()
  const output = chunks.map(chunk => processor.process(chunk)).join('') + processor.flush()
  return {
    output,
    plain: stripVTControlCharacters(output),
  }
}

describe('createHBuilderDevOutputProcessor', () => {
  it('过滤编译提示并美化 vite 启动信息与 ready in', () => {
    const { output, plain } = run([[
      '14:23:16.923 HBuilder Version: 5.39',
      '14:23:16.942 项目 uni-app-x 开始编译',
      '14:23:17.628 请注意运行模式下，因日志输出、sourcemap 以及未压缩源码等原因，性能和包体积，均不及发行模式。',
      '14:23:17.628 vite是按需编译，运行时点击某个未编译页面会先编译后加载，导致显示较慢，发行后无此问题。',
      '14:23:17.628 编译器版本：5.39（uni-app x）VDOM模式',
      '14:23:17.628 当前 uvue/vue 文件默认 script lang：ts',
      '14:23:17.628 当前样式隔离策略：2.0。详见：https://doc.dcloud.net.cn/uni-app-x/css/common/style-isolation.html',
      '14:23:17.629 正在编译中...',
      '14:23:18.354 本地运行未开启 manifest.json 的 uniStatistics.debug，uni统计不采集、不上报；发行模式不受影响',
      '14:23:19.101   vite v5.2.8 dev server running at:',
      '14:23:19.101   - Local:   http://localhost:5173/',
      '14:23:19.103   * Network: http://192.168.1.2:5173/',
      '14:23:19.103 项目 uni-app-x 编译成功。',
      '14:23:19.103 Web版常见问题参考: https://doc.dcloud.net.cn/uni-app-x/web',
      '14:23:19.104   ready in 1939ms.',
      '',
    ].join('\n')])

    expect(plain).toBe(`
  vite v5.2.8 dev server running at:
  ➜  Local:   http://localhost:5173/
  ➜  Network: http://192.168.1.2:5173/

  ready in 1939ms.

`)
    expect(output).toContain(cyan('vite v5.2.8'))
    expect(output).toContain(green('dev server running at:'))
    expect(output).toContain(cyan('ready in 1939ms.'))
  })

  it('识别运行方式提示后渲染 dev output directory 块', () => {
    const { plain } = run([
      '14:23:16.923 HBuilder Version: 5.39\n',
      '14:23:19.103 运行方式：打开 微信开发者工具, 导入 /project/unpackage/dist/dev/mp-weixin 运行。\n',
      '14:23:19.104   ready in 1234ms.\n',
    ])

    expect(plain).toBe(`
  uni v5.39 dev output directory:

  ➜ 微信开发者工具:  /project/unpackage/dist/dev/mp-weixin

  ready in 1234ms.

`)
  })

  it('保留警告内容与颜色，仅去掉行首时间前缀', () => {
    const warning = '\x1B[33m未检测到 Chrome 浏览器，请确认已安装，并检查配置项 browsers.config.Chrome.path 是否正确。\x1B[39m'
    const { output, plain } = run([`14:23:19.101 ${warning}\n`])

    expect(plain).toBe('未检测到 Chrome 浏览器，请确认已安装，并检查配置项 browsers.config.Chrome.path 是否正确。\n')
    expect(output).toContain(warning)
  })

  it('把 Watching for changes 改写成 hmr update', () => {
    const { plain } = run(['14:23:20.000 Watching for changes\n'])

    expect(plain).toContain('[vite] hmr update')
    expect(plain).not.toContain('Watching for changes')
  })

  it('跨 chunk 拼接日志行，flush 输出没有换行结尾的残余内容', () => {
    const { plain } = run([
      '14:23:16.923 项目 uni-app-x 编译成功。\n14:23:19.104   rea',
      'dy in 100ms.\n最后一行',
    ])

    expect(plain).toContain('ready in 100ms.')
    expect(plain).toContain('最后一行\n')
    expect(plain).not.toContain('编译成功')
  })
})

describe('createUniDevOutputProcessor', () => {
  it('支持跨 chunk 拆分以及与跳过提示混在同一 chunk 中输出', () => {
    const onOutputDir = vi.fn()
    const onReady = vi.fn()
    const processor = createUniDevOutputProcessor(onOutputDir, onReady)
    const chunks = [
      '正在编译中...\n运行方式：打开 微信开发者工具, 导入 \x1B[32mdist/dev/mp-weixin\x1B[39m ',
      '运行。\n  rea',
      'dy in 350ms.\n',
    ]
    const output = chunks.map(chunk => processor.process(chunk)).join('') + processor.flush()
    const plain = stripVTControlCharacters(output)

    expect(onOutputDir).toHaveBeenCalledOnce()
    expect(onOutputDir).toHaveBeenCalledWith('dist/dev/mp-weixin')
    expect(onReady).toHaveBeenCalledOnce()
    expect(plain).not.toContain('正在编译中...')
    expect(plain).toContain('dev output directory:')
    expect(plain).toContain('微信开发者工具:')
    expect(plain).toContain('dist/dev/mp-weixin')
    expect(plain).toContain('ready in 350ms.')
  })

  it('将 Watching for changes 重写为 hmr update', () => {
    const processor = createUniDevOutputProcessor(vi.fn())
    const plain = stripVTControlCharacters(processor.process('Watching for changes\n') + processor.flush())
    expect(plain).toContain('[vite] hmr update')
  })
})
