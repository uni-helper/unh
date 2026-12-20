export const TERMINAL_SKIP_OUTPUTS = [
  '编译器版本',
  '正在编译中...',
  '开始差量编译...',
  '请注意运行模式下，因日志输出、sourcemap 以及未压缩源码等原因，性能和包体积，均不及发行模式。',
] as const

/** HBuilder CLI（uni-app x）运行时的编译提示，和 uni-app 一样不展示 */
export const HBUILDER_SKIP_OUTPUTS = [
  ...TERMINAL_SKIP_OUTPUTS,
  'HBuilder Version:',
  ' 开始编译',
  'vite是按需编译',
  '当前 uvue/vue 文件默认 script lang',
  '当前样式隔离策略',
  '本地运行未开启 manifest.json 的 uniStatistics.debug',
  ' 编译成功。',
  'Web版常见问题参考:',
] as const

export const TERMINAL_DEV_FLAG = 'ready in'
