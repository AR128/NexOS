const LOCAL_FILE_HEADER_SIG = 0x04034b50
const CENTRAL_DIR_HEADER_SIG = 0x02014b50
const EOCD_SIG = 0x06054b50
const UTF8_FLAG = 0x0800
const METHOD_STORE = 0
const METHOD_DEFLATE = 8
const MAX_CENTRAL_DIRECTORY_BYTES = 16 * 1024 * 1024

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

export function crc32Update(crc: number, chunk: Uint8Array): number {
  let c = crc ^ 0xffffffff
  for (let i = 0; i < chunk.length; i++) {
    c = CRC32_TABLE[(c ^ chunk[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

export function crc32Bytes(data: Uint8Array): number {
  return crc32Update(0, data)
}

function dateToDos(date: Date): { time: number; date: number } {
  const year = Math.max(1980, Math.min(2107, date.getFullYear()))
  const month = date.getMonth() + 1
  const day = date.getDate()
  const hours = date.getHours()
  const minutes = date.getMinutes()
  const seconds = Math.floor(date.getSeconds() / 2)
  return {
    time: (hours << 11) | (minutes << 5) | seconds,
    date: ((year - 1980) << 9) | (month << 5) | day,
  }
}

interface CentralDirRecord {
  nameBytes: Uint8Array
  method: number
  crc32: number
  compressedSize: number
  uncompressedSize: number
  dosTime: number
  dosDate: number
  localHeaderOffset: number
  isDirectory: boolean
}

export class ZipExporter {
  private readonly parts: BlobPart[] = []
  private readonly records: CentralDirRecord[] = []
  private offset = 0
  private readonly encoder = new TextEncoder()

  addDirectory(rawPath: string, updatedAt = Date.now()): void {
    const normalized = rawPath.endsWith('/') ? rawPath : `${rawPath}/`
    const nameBytes = this.encoder.encode(normalized)
    const { time, date } = dateToDos(new Date(updatedAt))

    const header = new Uint8Array(30 + nameBytes.length)
    const view = new DataView(header.buffer)
    view.setUint32(0, LOCAL_FILE_HEADER_SIG, true)
    view.setUint16(4, 20, true) // version needed: 2.0
    view.setUint16(6, UTF8_FLAG, true)
    view.setUint16(8, METHOD_STORE, true)
    view.setUint16(10, time, true)
    view.setUint16(12, date, true)
    view.setUint32(14, 0, true) // crc32
    view.setUint32(18, 0, true) // compressed size
    view.setUint32(22, 0, true) // uncompressed size
    view.setUint16(26, nameBytes.length, true)
    view.setUint16(28, 0, true) // extra len
    header.set(nameBytes, 30)

    this.records.push({
      nameBytes,
      method: METHOD_STORE,
      crc32: 0,
      compressedSize: 0,
      uncompressedSize: 0,
      dosTime: time,
      dosDate: date,
      localHeaderOffset: this.offset,
      isDirectory: true,
    })

    this.parts.push(header)
    this.offset += header.length
  }

  async addFile(
    rawPath: string,
    data: Uint8Array | Blob,
    options?: { compress?: boolean; updatedAt?: number },
  ): Promise<void> {
    const compress = options?.compress ?? true
    const updatedAt = options?.updatedAt ?? Date.now()
    const nameBytes = this.encoder.encode(rawPath)
    const { time, date } = dateToDos(new Date(updatedAt))

    const sourceBlob = data instanceof Blob ? data : new Blob([data.slice()])
    const uncompressedSize = sourceBlob.size

    let crc = 0
    const crcTransform = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        crc = crc32Update(crc, chunk)
        controller.enqueue(chunk)
      },
    })

    let method = METHOD_STORE
    let payloadBlob: Blob

    if (compress && uncompressedSize > 0 && typeof CompressionStream !== 'undefined') {
      method = METHOD_DEFLATE
      const compressedStream = sourceBlob
        .stream()
        .pipeThrough(crcTransform as TransformStream<Uint8Array, Uint8Array>)
        .pipeThrough(new CompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>)
      payloadBlob = await new Response(compressedStream).blob()
    } else {
      const passStream = sourceBlob.stream().pipeThrough(crcTransform as TransformStream<Uint8Array, Uint8Array>)
      payloadBlob = await new Response(passStream).blob()
    }

    const compressedSize = payloadBlob.size
    const header = new Uint8Array(30 + nameBytes.length)
    const view = new DataView(header.buffer)
    view.setUint32(0, LOCAL_FILE_HEADER_SIG, true)
    view.setUint16(4, 20, true)
    view.setUint16(6, UTF8_FLAG, true)
    view.setUint16(8, method, true)
    view.setUint16(10, time, true)
    view.setUint16(12, date, true)
    view.setUint32(14, crc >>> 0, true)
    view.setUint32(18, compressedSize >>> 0, true)
    view.setUint32(22, uncompressedSize >>> 0, true)
    view.setUint16(26, nameBytes.length, true)
    view.setUint16(28, 0, true)
    header.set(nameBytes, 30)

    this.records.push({
      nameBytes,
      method,
      crc32: crc >>> 0,
      compressedSize,
      uncompressedSize,
      dosTime: time,
      dosDate: date,
      localHeaderOffset: this.offset,
      isDirectory: false,
    })

    this.parts.push(header, payloadBlob)
    this.offset += header.length + compressedSize
  }

  finalize(): Blob {
    const centralDirStart = this.offset
    let centralDirSize = 0

    for (const rec of this.records) {
      const entry = new Uint8Array(46 + rec.nameBytes.length)
      const view = new DataView(entry.buffer)
      view.setUint32(0, CENTRAL_DIR_HEADER_SIG, true)
      view.setUint16(4, 0x0314, true) // Unix + 2.0
      view.setUint16(6, 20, true)
      view.setUint16(8, UTF8_FLAG, true)
      view.setUint16(10, rec.method, true)
      view.setUint16(12, rec.dosTime, true)
      view.setUint16(14, rec.dosDate, true)
      view.setUint32(16, rec.crc32, true)
      view.setUint32(20, rec.compressedSize, true)
      view.setUint32(24, rec.uncompressedSize, true)
      view.setUint16(28, rec.nameBytes.length, true)
      view.setUint16(30, 0, true) // extra len
      view.setUint16(32, 0, true) // comment len
      view.setUint16(34, 0, true) // disk number
      view.setUint16(36, 0, true) // internal attr
      // External attributes: directory (040755 << 16 | 0x10) vs regular file (100644 << 16)
      const extAttr = rec.isDirectory ? (0o040755 << 16) | 0x10 : 0o100644 << 16
      view.setUint32(38, extAttr >>> 0, true)
      view.setUint32(42, rec.localHeaderOffset, true)
      entry.set(rec.nameBytes, 46)

      this.parts.push(entry)
      centralDirSize += entry.length
      this.offset += entry.length
    }

    const eocd = new Uint8Array(22)
    const eocdView = new DataView(eocd.buffer)
    eocdView.setUint32(0, EOCD_SIG, true)
    eocdView.setUint16(4, 0, true)
    eocdView.setUint16(6, 0, true)
    eocdView.setUint16(8, this.records.length, true)
    eocdView.setUint16(10, this.records.length, true)
    eocdView.setUint32(12, centralDirSize, true)
    eocdView.setUint32(16, centralDirStart, true)
    eocdView.setUint16(20, 0, true)

    this.parts.push(eocd)
    return new Blob(this.parts, { type: 'application/zip' })
  }
}

export interface ZipEntryInfo {
  name: string
  method: number
  crc32: number
  compressedSize: number
  uncompressedSize: number
  localHeaderOffset: number
  externalAttributes: number
  isDirectory: boolean
  isSymlink: boolean
}

export class ZipFormatError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ZipFormatError'
  }
}

export class ZipReader {
  private readonly blob: Blob
  readonly entries: ZipEntryInfo[]

  private constructor(blob: Blob, entries: ZipEntryInfo[]) {
    this.blob = blob
    this.entries = entries
  }

  static async open(blob: Blob, maxEntries = 10_000): Promise<ZipReader> {
    if (blob.size < 22) {
      throw new ZipFormatError('Selected file is not a valid ZIP archive (file too small).')
    }

    const tailSize = Math.min(blob.size, 65535 + 22)
    const tailOffset = blob.size - tailSize
    const tailBytes = new Uint8Array(await blob.slice(tailOffset, blob.size).arrayBuffer())
    const tailView = new DataView(tailBytes.buffer)

    let eocdPos = -1
    for (let i = tailBytes.length - 22; i >= 0; i--) {
      if (tailView.getUint32(i, true) === EOCD_SIG) {
        const commentLen = tailView.getUint16(i + 20, true)
        if (i + 22 + commentLen === tailBytes.length) {
          eocdPos = i
          break
        }
      }
    }

    if (eocdPos === -1) {
      throw new ZipFormatError('Selected file is not a valid ZIP archive (missing End of Central Directory).')
    }

    const diskNumber = tailView.getUint16(eocdPos + 4, true)
    const cdDisk = tailView.getUint16(eocdPos + 6, true)
    const totalEntries = tailView.getUint16(eocdPos + 10, true)
    const cdSize = tailView.getUint32(eocdPos + 12, true)
    const cdOffset = tailView.getUint32(eocdPos + 16, true)

    if (diskNumber !== 0 || cdDisk !== 0) {
      throw new ZipFormatError('Multi-disk ZIP archives are not supported.')
    }
    if (totalEntries > maxEntries) {
      throw new ZipFormatError(`Archive contains too many entries (${totalEntries} > ${maxEntries}).`)
    }
    if (cdSize > MAX_CENTRAL_DIRECTORY_BYTES) {
      throw new ZipFormatError('ZIP central directory exceeds the maximum allowed size.')
    }
    if (cdOffset + cdSize > tailOffset + eocdPos) {
      throw new ZipFormatError('ZIP central directory bounds are invalid.')
    }

    const cdBytes = new Uint8Array(await blob.slice(cdOffset, cdOffset + cdSize).arrayBuffer())
    const cdView = new DataView(cdBytes.buffer)
    const decoder = new TextDecoder('utf-8', { fatal: false })
    const entries: ZipEntryInfo[] = []

    let pos = 0
    for (let i = 0; i < totalEntries; i++) {
      if (pos + 46 > cdBytes.length || cdView.getUint32(pos, true) !== CENTRAL_DIR_HEADER_SIG) {
        throw new ZipFormatError('Corrupted ZIP central directory entry.')
      }

      const method = cdView.getUint16(pos + 10, true)
      const crc32 = cdView.getUint32(pos + 16, true)
      const compressedSize = cdView.getUint32(pos + 20, true)
      const uncompressedSize = cdView.getUint32(pos + 24, true)
      const nameLen = cdView.getUint16(pos + 28, true)
      const extraLen = cdView.getUint16(pos + 30, true)
      const commentLen = cdView.getUint16(pos + 32, true)
      const externalAttributes = cdView.getUint32(pos + 38, true)
      const localHeaderOffset = cdView.getUint32(pos + 42, true)

      const nameStart = pos + 46
      const nameEnd = nameStart + nameLen
      if (nameEnd + extraLen + commentLen > cdBytes.length) {
        throw new ZipFormatError('Truncated ZIP central directory entry.')
      }

      const name = decoder.decode(cdBytes.subarray(nameStart, nameEnd))
      const unixMode = (externalAttributes >>> 16) & 0o170000
      const isSymlink = unixMode === 0o120000
      const isDirectory = name.endsWith('/') || (externalAttributes & 0x10) !== 0

      entries.push({
        name,
        method,
        crc32,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
        externalAttributes,
        isDirectory,
        isSymlink,
      })

      pos = nameEnd + extraLen + commentLen
    }

    return new ZipReader(blob, entries)
  }

  getEntry(name: string): ZipEntryInfo | undefined {
    return this.entries.find((e) => e.name === name)
  }

  async readEntryBlob(entry: ZipEntryInfo, maxUncompressedBytes = 256 * 1024 * 1024): Promise<Blob> {
    if (entry.uncompressedSize > maxUncompressedBytes) {
      throw new ZipFormatError(`Entry "${entry.name}" exceeds maximum allowed size.`)
    }
    if (entry.localHeaderOffset + 30 > this.blob.size) {
      throw new ZipFormatError(`Invalid local header offset for "${entry.name}".`)
    }

    const lfhBytes = new Uint8Array(
      await this.blob.slice(entry.localHeaderOffset, entry.localHeaderOffset + 30).arrayBuffer(),
    )
    const lfhView = new DataView(lfhBytes.buffer)
    if (lfhView.getUint32(0, true) !== LOCAL_FILE_HEADER_SIG) {
      throw new ZipFormatError(`Invalid local file header signature for "${entry.name}".`)
    }

    const nameLen = lfhView.getUint16(26, true)
    const extraLen = lfhView.getUint16(28, true)
    const dataStart = entry.localHeaderOffset + 30 + nameLen + extraLen
    const dataEnd = dataStart + entry.compressedSize
    if (dataEnd > this.blob.size) {
      throw new ZipFormatError(`Compressed data for "${entry.name}" extends past end of archive.`)
    }

    const compressedSlice = this.blob.slice(dataStart, dataEnd)
    let rawStream: ReadableStream<Uint8Array>

    if (entry.method === METHOD_STORE) {
      rawStream = compressedSlice.stream() as ReadableStream<Uint8Array>
    } else if (entry.method === METHOD_DEFLATE) {
      if (typeof DecompressionStream === 'undefined') {
        throw new ZipFormatError('DecompressionStream is unavailable in this environment.')
      }
      rawStream = compressedSlice
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>)
    } else {
      throw new ZipFormatError(`Unsupported ZIP compression method (${entry.method}) for "${entry.name}".`)
    }

    let actualSize = 0
    let actualCrc = 0
    const verifyTransform = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        actualSize += chunk.length
        if (actualSize > maxUncompressedBytes || actualSize > entry.uncompressedSize + 1024) {
          controller.error(new ZipFormatError(`Decompressed size mismatch for "${entry.name}" (possible ZIP bomb).`))
          return
        }
        actualCrc = crc32Update(actualCrc, chunk)
        controller.enqueue(chunk)
      },
    })

    const verifiedBlob = await new Response(rawStream.pipeThrough(verifyTransform)).blob()
    if (actualSize !== entry.uncompressedSize) {
      throw new ZipFormatError(`Size mismatch for "${entry.name}": expected ${entry.uncompressedSize}, got ${actualSize}.`)
    }
    if ((actualCrc >>> 0) !== (entry.crc32 >>> 0)) {
      throw new ZipFormatError(`CRC-32 checksum mismatch for "${entry.name}".`)
    }

    return verifiedBlob
  }

  async readEntryText(entry: ZipEntryInfo, maxBytes = 16 * 1024 * 1024): Promise<string> {
    const blob = await this.readEntryBlob(entry, maxBytes)
    return blob.text()
  }
}
