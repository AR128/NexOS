const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits))
}

/**
 * Streaming SHA-256 hasher that processes arbitrary-length data in 64-byte blocks
 * with constant memory overhead.
 */
export class IncrementalSha256 {
  private readonly h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ])
  private readonly buffer = new Uint8Array(64)
  private readonly w = new Uint32Array(64)
  private bufferLength = 0
  private totalBytes = 0
  private finalized = false

  update(chunk: Uint8Array): this {
    if (this.finalized) {
      throw new Error('Cannot update SHA-256 hasher after digest() has been called.')
    }
    let offset = 0
    this.totalBytes += chunk.length

    if (this.bufferLength > 0) {
      const needed = 64 - this.bufferLength
      const copyLen = Math.min(needed, chunk.length)
      this.buffer.set(chunk.subarray(0, copyLen), this.bufferLength)
      this.bufferLength += copyLen
      offset += copyLen
      if (this.bufferLength === 64) {
        this.compressBlock(this.buffer, 0)
        this.bufferLength = 0
      }
    }

    while (offset + 64 <= chunk.length) {
      this.compressBlock(chunk, offset)
      offset += 64
    }

    if (offset < chunk.length) {
      const remaining = chunk.length - offset
      this.buffer.set(chunk.subarray(offset), 0)
      this.bufferLength = remaining
    }

    return this
  }

  digestHex(): string {
    if (!this.finalized) {
      this.finalized = true
      const totalBits = this.totalBytes * 8
      this.buffer[this.bufferLength++] = 0x80

      if (this.bufferLength > 56) {
        this.buffer.fill(0, this.bufferLength, 64)
        this.compressBlock(this.buffer, 0)
        this.bufferLength = 0
      }

      this.buffer.fill(0, this.bufferLength, 56)
      const view = new DataView(this.buffer.buffer, this.buffer.byteOffset, 64)
      const highBits = Math.floor(totalBits / 0x100000000)
      const lowBits = totalBits >>> 0
      view.setUint32(56, highBits, false)
      view.setUint32(60, lowBits, false)
      this.compressBlock(this.buffer, 0)
    }

    let hex = ''
    for (let i = 0; i < 8; i++) {
      hex += this.h[i].toString(16).padStart(8, '0')
    }
    return hex
  }

  private compressBlock(block: Uint8Array, offset: number): void {
    const view = new DataView(block.buffer, block.byteOffset + offset, 64)
    const w = this.w
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(i * 4, false)
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }

    let a = this.h[0]
    let b = this.h[1]
    let c = this.h[2]
    let d = this.h[3]
    let e = this.h[4]
    let f = this.h[5]
    let g = this.h[6]
    let h = this.h[7]

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const ch = (e & f) ^ (~e & g)
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (S0 + maj) >>> 0

      h = g
      g = f
      f = e
      e = (d + temp1) >>> 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) >>> 0
    }

    this.h[0] = (this.h[0] + a) >>> 0
    this.h[1] = (this.h[1] + b) >>> 0
    this.h[2] = (this.h[2] + c) >>> 0
    this.h[3] = (this.h[3] + d) >>> 0
    this.h[4] = (this.h[4] + e) >>> 0
    this.h[5] = (this.h[5] + f) >>> 0
    this.h[6] = (this.h[6] + g) >>> 0
    this.h[7] = (this.h[7] + h) >>> 0
  }
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0')
  }
  return out
}

export async function sha256Bytes(data: Uint8Array): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
    const digest = await crypto.subtle.digest('SHA-256', buffer)
    return bytesToHex(new Uint8Array(digest))
  }
  return new IncrementalSha256().update(data).digestHex()
}

export async function sha256Stream(stream: ReadableStream<Uint8Array>): Promise<string> {
  const hasher = new IncrementalSha256()
  const reader = stream.getReader()
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value && value.length > 0) {
        hasher.update(value)
      }
    }
    return hasher.digestHex()
  } finally {
    reader.releaseLock()
  }
}

export async function sha256Blob(blob: Blob): Promise<string> {
  return sha256Stream(blob.stream() as ReadableStream<Uint8Array>)
}

export function constantTimeEqualHex(a: string, b: string): boolean {
  const normA = a.toLowerCase()
  const normB = b.toLowerCase()
  if (normA.length !== normB.length) return false
  let diff = 0
  for (let i = 0; i < normA.length; i++) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i)
  }
  return diff === 0
}
