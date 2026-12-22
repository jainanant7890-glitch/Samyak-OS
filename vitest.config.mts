import { defineConfig } from 'vitest/config'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '@samyak/core': resolve(rootDir, 'packages/core/src/index.ts'),
      '@samyak/core/api-types': resolve(rootDir, 'packages/core/src/api-types.ts'),
      '@samyak/platform-windows': resolve(rootDir, 'packages/platform/windows/src/index.ts'),
      '@samyak/platform-linux': resolve(rootDir, 'packages/platform/linux/src/index.ts')
    }
  },
  test: {
    environment: 'node',
    include: ['packages/core/test/**/*.test.ts', 'test/**/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 30000
  }
})
