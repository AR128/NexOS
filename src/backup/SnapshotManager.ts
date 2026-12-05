import { captureVfsSnapshot, waitForPendingVfsWrites } from '../vfs/fileSystem'
import { collectEnvironmentConfig } from './EnvironmentCollector'
import type { EnvironmentSnapshot } from './types'

let snapshotLock: Promise<void> = Promise.resolve()

export async function withSnapshotLock<T>(task: () => Promise<T>): Promise<T> {
  const previous = snapshotLock
  let release!: () => void
  snapshotLock = new Promise<void>((resolve) => {
    release = resolve
  })
  await previous.catch(() => undefined)
  try {
    return await task()
  } finally {
    release()
  }
}

export async function captureEnvironmentSnapshot(): Promise<EnvironmentSnapshot> {
  return withSnapshotLock(async () => {
    await waitForPendingVfsWrites()
    const [vfs, config] = await Promise.all([
      captureVfsSnapshot(),
      collectEnvironmentConfig(),
    ])
    return {
      capturedAt: new Date().toISOString(),
      vfs,
      config,
    }
  })
}
