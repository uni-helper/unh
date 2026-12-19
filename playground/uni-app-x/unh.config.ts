import { defineConfig } from '@uni-helper/unh'

export default defineConfig({
  uniappx: true,
  platform: {
    default: 'h5',
    alias: {
      h5: ['web', 'w'],
    },
  },
  hooks: {
    dev({ platform }) {
      console.log('dev', platform)
    },
    onDevAfter({ platform }) {
      console.log('onDevAfter', platform)
    },
    build({ platform }) {
      console.log('build', platform)
    },
    onBuildAfter({ platform }) {
      console.log('onBuildAfter', platform)
    },
  },
})
