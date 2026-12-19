import type { UniHelperConfig } from '@/config'

export type BuildPhase = 'dev' | 'build'

export interface CliContext {
  config: UniHelperConfig
  /** 是否按 uni-app x（仅蒸汽模式）处理 */
  uniAppX: boolean
  /** uni-app x 项目目录，普通 uni-app 恒为当前工作目录 */
  projectPath: string
}
