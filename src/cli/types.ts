import type { UniHelperConfig } from '@/config'
import type { ProjectInfo } from '@/logics/project'

export type BuildPhase = 'dev' | 'build'

export interface CliContext {
  config: UniHelperConfig
  project: ProjectInfo
}
