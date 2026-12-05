import bcrypt from 'bcryptjs'
import type { EncryptionMetadata } from './types'
import { ENCRYPTED_PAYLOAD_ENTRY_NAME } from './types'

const MAGIC = new Uint8Array([0x4e, 0x58, 0x45, 0x31]) // "NXE1"
const PBKDF2_ITERATIONS = 600_000
const BCRYPT_SALT_ROUNDS = 10
const SALT_BYTES = 16
const BASE_IV_BYTES = 8
export const DEFAULT_ENCRYPTION_CHUNK_SIZE = 1024 * 1024 // 1 MiB

export class EncryptionError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EncryptionError'
  }
}

export function validatePin(pin: string): void {
  if (!pin || pin.length < 4) {
    throw new EncryptionError('PIN must be at least 4 characters long.')
  }
  if (pin.length > 128) {
    throw new EncryptionError('PIN must not exceed 128 characters.')
  }
}

export async function hashPinWithBcrypt(pin: string): Promise<string> {
  validatePin(pin)
  const salt = await bcrypt.genSalt(BCRYPT_SALT_ROUNDS)
  return bcrypt.hash(pin, salt)
}

export async function verifyPinWithBcrypt(pin: string, pinHash: string): Promise<boolean> {
  if (!pin || !pinHash) return false
  return bcrypt.compare(pin, pinHash)
}

export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

async function deriveAesKey(
  pin: string,
  salt: Uint8Array,
  iterations: number,
  usage: 'encrypt' | 'decrypt',
): Promise<CryptoKey> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new EncryptionError('Web Crypto API is unavailable in this environment.')
  }
  const encoder = new TextEncoder()
  const pinBytes = encoder.encode(pin)
  try {
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      pinBytes,
      'PBKDF2',
      false,
      ['deriveKey'],
    )
    const saltBuffer = salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer
    return await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBuffer,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      [usage],
    )
  } finally {
    pinBytes.fill(0)
  }
}

function buildChunkIv(baseIv: Uint8Array, chunkIndex: number): ArrayBuffer {
  const iv = new Uint8Array(12)
  iv.set(baseIv, 0)
  new DataView(iv.buffer).setUint32(8, chunkIndex, false)
  return iv.buffer
}

function buildChunkAad(chunkIndex: number, isFinal: boolean): ArrayBuffer {
  const aad = new Uint8Array(5)
  new DataView(aad.buffer).setUint32(0, chunkIndex, false)
  aad[4] = isFinal ? 1 : 0
  return aad.buffer
}

export async function encryptBlob(
  plaintextBlob: Blob,
  pin: string,
  onChunkProgress?: (processedBytes: number, totalBytes: number) => void,
): Promise<{ encryptedBlob: Blob; metadata: EncryptionMetadata }> {
  validatePin(pin)

  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
  const baseIv = crypto.getRandomValues(new Uint8Array(BASE_IV_BYTES))
  const chunkSize = DEFAULT_ENCRYPTION_CHUNK_SIZE
  const [pinHash, key] = await Promise.all([
    hashPinWithBcrypt(pin),
    deriveAesKey(pin, salt, PBKDF2_ITERATIONS, 'encrypt'),
  ])

  const header = new Uint8Array(MAGIC.length + BASE_IV_BYTES)
  header.set(MAGIC, 0)
  header.set(baseIv, MAGIC.length)

  const parts: BlobPart[] = [header]
  const totalBytes = plaintextBlob.size
  let offset = 0
  let chunkIndex = 0

  if (totalBytes === 0) {
    const encrypted = await crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: buildChunkIv(baseIv, 0),
        additionalData: buildChunkAad(0, true),
      },
      key,
      new ArrayBuffer(0),
    )
    const lenPrefix = new Uint8Array(4)
    new DataView(lenPrefix.buffer).setUint32(0, encrypted.byteLength, false)
    parts.push(lenPrefix, encrypted)
  } else {
    while (offset < totalBytes) {
      const end = Math.min(offset + chunkSize, totalBytes)
      const isFinal = end >= totalBytes
      const sliceBuffer = await plaintextBlob.slice(offset, end).arrayBuffer()
      const encrypted = await crypto.subtle.encrypt(
        {
          name: 'AES-GCM',
          iv: buildChunkIv(baseIv, chunkIndex),
          additionalData: buildChunkAad(chunkIndex, isFinal),
        },
        key,
        sliceBuffer,
      )
      const lenPrefix = new Uint8Array(4)
      new DataView(lenPrefix.buffer).setUint32(0, encrypted.byteLength, false)
      parts.push(lenPrefix, encrypted)

      offset = end
      chunkIndex++
      onChunkProgress?.(offset, totalBytes)
    }
  }

  return {
    encryptedBlob: new Blob(parts, { type: 'application/octet-stream' }),
    metadata: {
      algorithm: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations: PBKDF2_ITERATIONS,
      salt: toBase64(salt),
      pinHash,
      chunkSize,
      payloadFile: ENCRYPTED_PAYLOAD_ENTRY_NAME,
    },
  }
}

export async function decryptBlob(
  encryptedBlob: Blob,
  pin: string,
  metadata: EncryptionMetadata,
  onChunkProgress?: (processedBytes: number, totalBytes: number) => void,
): Promise<Blob> {
  if (!pin) {
    throw new EncryptionError('A PIN is required to decrypt this backup.')
  }
  if (metadata.pinHash) {
    const pinMatches = await verifyPinWithBcrypt(pin, metadata.pinHash)
    if (!pinMatches) {
      throw new EncryptionError('Incorrect PIN.')
    }
  }
  if (metadata.algorithm !== 'AES-256-GCM' || metadata.kdf !== 'PBKDF2-SHA256') {
    throw new EncryptionError(`Unsupported encryption scheme: ${metadata.algorithm} / ${metadata.kdf}.`)
  }
  if (
    !Number.isInteger(metadata.iterations) ||
    metadata.iterations < 100_000 ||
    metadata.iterations > 10_000_000
  ) {
    throw new EncryptionError('Invalid key derivation iteration count in backup manifest.')
  }
  if (
    !Number.isInteger(metadata.chunkSize) ||
    metadata.chunkSize < 1024 ||
    metadata.chunkSize > 16 * 1024 * 1024
  ) {
    throw new EncryptionError('Invalid encryption chunk size in backup manifest.')
  }

  const headerSize = MAGIC.length + BASE_IV_BYTES
  if (encryptedBlob.size < headerSize + 4) {
    throw new EncryptionError('Encrypted payload is truncated or corrupted.')
  }

  const headerBytes = new Uint8Array(await encryptedBlob.slice(0, headerSize).arrayBuffer())
  for (let i = 0; i < MAGIC.length; i++) {
    if (headerBytes[i] !== MAGIC[i]) {
      throw new EncryptionError('Encrypted payload header is invalid.')
    }
  }
  const baseIv = headerBytes.subarray(MAGIC.length, headerSize)
  const salt = fromBase64(metadata.salt)
  if (salt.length !== SALT_BYTES) {
    throw new EncryptionError('Invalid encryption salt in backup manifest.')
  }

  const key = await deriveAesKey(pin, salt, metadata.iterations, 'decrypt')
  const totalBytes = encryptedBlob.size
  const decryptedParts: BlobPart[] = []
  let offset = headerSize
  let chunkIndex = 0
  let sawFinal = false

  while (offset < totalBytes) {
    if (offset + 4 > totalBytes) {
      throw new EncryptionError('Encrypted payload is truncated.')
    }
    const lenBytes = await encryptedBlob.slice(offset, offset + 4).arrayBuffer()
    const cipherLen = new DataView(lenBytes).getUint32(0, false)
    offset += 4

    if (cipherLen < 16 || cipherLen > metadata.chunkSize + 1024 || offset + cipherLen > totalBytes) {
      throw new EncryptionError('Encrypted payload chunk length is invalid or corrupted.')
    }

    const isFinal = offset + cipherLen === totalBytes
    const cipherBuffer = await encryptedBlob.slice(offset, offset + cipherLen).arrayBuffer()
    offset += cipherLen

    let plainBuffer: ArrayBuffer
    try {
      plainBuffer = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: buildChunkIv(baseIv, chunkIndex),
          additionalData: buildChunkAad(chunkIndex, isFinal),
        },
        key,
        cipherBuffer,
      )
    } catch {
      throw new EncryptionError('Incorrect PIN or corrupted backup archive.')
    }

    decryptedParts.push(plainBuffer)
    if (isFinal) sawFinal = true
    chunkIndex++
    onChunkProgress?.(offset, totalBytes)
  }

  if (!sawFinal) {
    throw new EncryptionError('Encrypted payload ended unexpectedly without a final block.')
  }

  return new Blob(decryptedParts, { type: 'application/zip' })
}
