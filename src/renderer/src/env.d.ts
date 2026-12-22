import type { SamyakApi } from '@samyak/core/api-types'

declare global {
  interface Window {
    samyak: SamyakApi
  }
}

export {}
