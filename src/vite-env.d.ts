/// <reference types="vite/client" />

interface NexosBuildMeta {
  name: string
  version: string
  mode: string
  builtAt: string
  dependencies: Record<string, string>
}

declare const __NEXOS_BUILD__: NexosBuildMeta
