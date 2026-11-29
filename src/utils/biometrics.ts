function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBuffer(base64url: string): Uint8Array<ArrayBuffer> {
  const padded =
    base64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((base64url.length + 3) % 4);
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getWebAuthnRpId(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const host = window.location.hostname?.trim();
  if (!host) return undefined;
  // IPv4/IPv6 literals cannot be used as WebAuthn rp.id
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    return undefined;
  }
  return host;
}

function isEmbeddedIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export async function isPlatformBiometricsAvailable(): Promise<boolean> {
  try {
    if (
      typeof window === 'undefined' ||
      !window.isSecureContext ||
      !window.PublicKeyCredential ||
      typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function'
    ) {
      return false;
    }
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function enrollDeviceBiometrics(): Promise<{
  enrolled: boolean;
  credentialId?: string;
  error?: string;
}> {
  if (typeof window === 'undefined' || !window.isSecureContext) {
    return {
      enrolled: false,
      error: 'Biometric lock requires an HTTPS connection or installed PWA.',
    };
  }

  if (!window.PublicKeyCredential || !navigator.credentials) {
    return {
      enrolled: false,
      error:
        'Platform biometric hardware (Fingerprint / Face Unlock) is not available in this browser.',
    };
  }

  // Call navigator.credentials.create directly inside the user tap without
  // preceding async awaits so Android Chrome preserves transient user activation.
  const rpId = getWebAuthnRpId();
  const rp: PublicKeyCredentialRpEntity = {
    name: 'NotesX Secure Archive',
    ...(rpId ? { id: rpId } : {}),
  };

  const makeCreateOptions = (
    authenticatorSelection: AuthenticatorSelectionCriteria
  ): CredentialCreationOptions => {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const userId = new Uint8Array(16);
    crypto.getRandomValues(userId);
    return {
      publicKey: {
        challenge,
        rp,
        user: {
          id: userId,
          name: `notesx-vault-${Date.now()}`,
          displayName: 'NotesX Vault Owner',
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection,
        attestation: 'none',
        timeout: 60000,
      },
    };
  };

  try {
    let cred: PublicKeyCredential | null = null;
    try {
      // Primary: Android / iOS platform fingerprint & face sensor (discoverable-preferred for compatibility across GPM & local Keystore)
      cred = (await navigator.credentials.create(
        makeCreateOptions({
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
          requireResidentKey: false,
        })
      )) as PublicKeyCredential | null;
    } catch (primaryErr) {
      const primaryName = primaryErr instanceof Error ? primaryErr.name : '';
      // Retry without strict required UV / platform constraint for OEM Android sensors (Class 2 / older FIDO2 HAL)
      if (
        primaryName === 'ConstraintError' ||
        primaryName === 'NotSupportedError' ||
        primaryName === 'NotReadableError'
      ) {
        cred = (await navigator.credentials.create(
          makeCreateOptions({
            authenticatorAttachment: 'platform',
            userVerification: 'preferred',
            residentKey: 'discouraged',
          })
        )) as PublicKeyCredential | null;
      } else {
        throw primaryErr;
      }
    }

    if (cred?.rawId) {
      return {
        enrolled: true,
        credentialId: bufferToBase64Url(cred.rawId),
      };
    }

    return {
      enrolled: false,
      error: 'Biometric registration did not return a credential.',
    };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : '';
    if (name === 'SecurityError') {
      return {
        enrolled: false,
        error: isEmbeddedIframe()
          ? 'Open NotesX in a full Chrome tab or install it to your Android Home Screen to use Biometric Unlock.'
          : 'Biometric origin check failed on this host. Ensure you opened NotesX over HTTPS.',
      };
    }
    if (name === 'NotAllowedError') {
      return {
        enrolled: false,
        error: isEmbeddedIframe()
          ? 'Embedded preview blocked the Android biometric prompt. Open NotesX directly in Chrome or launch the installed PWA.'
          : msg && /policy|permission/i.test(msg)
            ? 'Browser permissions policy blocked biometrics here. Open directly in Chrome or install as PWA.'
            : 'Biometric prompt was cancelled, timed out, or requires an Android screen lock (PIN/Fingerprint) to be set.',
      };
    }
    return {
      enrolled: false,
      error: msg || 'Unable to register device biometrics.',
    };
  }
}

export async function verifyDeviceBiometrics(credentialId?: string): Promise<{
  verified: boolean;
  reason?: string;
}> {
  if (!credentialId) {
    return {
      verified: false,
      reason:
        'No hardware biometric passkey is registered yet. Unlock with your PIN/Password and register biometrics in Security Settings.',
    };
  }

  if (typeof window === 'undefined' || !window.isSecureContext) {
    return {
      verified: false,
      reason: 'Biometric unlock requires HTTPS or an installed PWA.',
    };
  }

  if (typeof navigator === 'undefined' || !navigator.credentials || !window.PublicKeyCredential) {
    return {
      verified: false,
      reason: 'WebAuthn credentials API is unavailable in this browser.',
    };
  }

  const rpId = getWebAuthnRpId();
  const buildGetOptions = (
    uv: UserVerificationRequirement,
    includeTransports: boolean
  ): CredentialRequestOptions => {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    return {
      publicKey: {
        challenge,
        ...(rpId ? { rpId } : {}),
        allowCredentials: [
          {
            type: 'public-key',
            id: base64UrlToBuffer(credentialId),
            ...(includeTransports ? { transports: ['internal', 'hybrid'] as AuthenticatorTransport[] } : {}),
          },
        ],
        userVerification: uv,
        timeout: 60000,
      },
    };
  };

  try {
    let assertion: PublicKeyCredential | null = null;
    try {
      // Omit restrictive single-transport filter so Android Credential Manager & local keystore both match cleanly
      assertion = (await navigator.credentials.get(
        buildGetOptions('required', false)
      )) as PublicKeyCredential | null;
    } catch (primaryErr) {
      const primaryName = primaryErr instanceof Error ? primaryErr.name : '';
      if (
        primaryName === 'ConstraintError' ||
        primaryName === 'NotSupportedError' ||
        primaryName === 'NotReadableError'
      ) {
        assertion = (await navigator.credentials.get(
          buildGetOptions('preferred', true)
        )) as PublicKeyCredential | null;
      } else {
        throw primaryErr;
      }
    }

    if (assertion?.response) {
      return { verified: true };
    }

    return {
      verified: false,
      reason: 'Biometric verification did not complete.',
    };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : '';
    if (name === 'SecurityError') {
      return {
        verified: false,
        reason: isEmbeddedIframe()
          ? 'Open NotesX in a standalone Android Chrome tab or installed PWA to unlock with Fingerprint / Face.'
          : 'Origin mismatch for this saved biometric key. Unlock with PIN/Password and re-register in Security Settings.',
      };
    }
    if (name === 'NotAllowedError') {
      return {
        verified: false,
        reason: isEmbeddedIframe()
          ? 'Biometric prompt was blocked inside the embedded frame. Open the app directly in Chrome or as an installed PWA.'
          : 'Fingerprint / Face Unlock was cancelled, timed out, or the passkey changed. Enter PIN/Password or re-register in Settings.',
      };
    }
    if (name === 'InvalidStateError') {
      return {
        verified: false,
        reason:
          'Saved biometric credential was not recognized on this device. Unlock with PIN/Password and re-register biometrics.',
      };
    }
    return {
      verified: false,
      reason: msg || 'Biometric authentication failed.',
    };
  }
}
