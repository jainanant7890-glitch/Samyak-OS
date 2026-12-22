import {
  EncryptedSecretStore,
  type SafeStorageLike,
  type SecretBackendPolicy
} from '@samyak/core'

const INSECURE_BACKENDS = new Set(['basic_text', 'unknown', ''])
const LINUX_SAFE_BACKEND = /^(gnome_libsecret|kwallet|kwallet5|kwallet6|kwalletmanager)/

/**
 * Linux policy: safeStorage must be backed by Secret Service (gnome-keyring/libsecret)
 * or KWallet. The insecure "basic_text" backend is refused. No plaintext fallback.
 */
export const linuxSecretPolicy: SecretBackendPolicy = ({
  backend,
  encryptionAvailable,
  platform
}) => {
  if (!encryptionAvailable) {
    return {
      available: false,
      reason: 'The OS credential store is not available in this session.'
    }
  }
  if (platform === 'linux' && !LINUX_SAFE_BACKEND.test(backend)) {
    return {
      available: false,
      reason:
        'No Secret Service or KWallet backend was found. Install and unlock gnome-keyring (libsecret) or KWallet, then try again.'
    }
  }
  if (INSECURE_BACKENDS.has(backend)) {
    return { available: false, reason: 'The OS credential store is not available.' }
  }
  return { available: true }
}

export class SecretServiceStore extends EncryptedSecretStore {
  constructor(filePath: string, safeStorage: SafeStorageLike, getBackend: () => string) {
    super(filePath, safeStorage, getBackend, linuxSecretPolicy)
  }
}
