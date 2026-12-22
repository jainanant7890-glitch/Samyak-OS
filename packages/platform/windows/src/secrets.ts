import {
  EncryptedSecretStore,
  type SafeStorageLike,
  type SecretBackendPolicy
} from '@samyak/core'

const INSECURE_BACKENDS = new Set(['basic_text', 'unknown', ''])

/**
 * Windows policy: Electron safeStorage must be available (DPAPI-backed on Windows).
 * If encryption is unavailable, key saving is disabled with a clear message.
 * There is no plaintext fallback.
 */
export const windowsSecretPolicy: SecretBackendPolicy = ({
  backend,
  encryptionAvailable
}) => {
  if (!encryptionAvailable) {
    return {
      available: false,
      reason:
        'Windows DPAPI secure storage is not available in this session. API key saving is disabled; no plaintext fallback is used.'
    }
  }
  if (INSECURE_BACKENDS.has(backend)) {
    return {
      available: false,
      reason:
        'Windows DPAPI secure storage is not the active backend. API key saving is disabled; no plaintext fallback is used.'
    }
  }
  return { available: true }
}

export const WINDOWS_BACKEND_NAME = 'dpapi'

/** Encrypted key store for Windows. Only ciphertext is written to disk. */
export function createWindowsSecretStore(
  filePath: string,
  safeStorage: SafeStorageLike,
  getBackend: () => string = () => WINDOWS_BACKEND_NAME
): EncryptedSecretStore {
  return new EncryptedSecretStore(filePath, safeStorage, getBackend, windowsSecretPolicy)
}
