/**
 * 知识库 vault 客户端桥：镜像 `gateway-bridge.ts` 的 postMessage 请求/响应
 * 模式。所有文件操作都经宿主（Tauri）执行——浏览器代码不直接接触文件系统；
 * 路径守卫与扩展名白名单在 Rust `service::vault` 层强制。
 */

/** vault 可用状态。`configured = false` 时进入创建/选择流程。 */
export interface VaultStatus {
  configured: boolean
  root?: string
  noteCount: number
}

/** 目录树条目（`kind`: `file` | `dir`）。 */
export interface VaultEntry {
  path: string
  name: string
  kind: 'file' | 'dir'
  size: number
  modifiedMs: number
}

/** 笔记内容。 */
export interface VaultFile {
  path: string
  content: string
  size: number
  modifiedMs: number
}

/** 已解析的链接目标。 */
export interface VaultLink {
  target: string
  resolved: boolean
}

/** 标题大纲条目。 */
export interface VaultHeading {
  level: number
  text: string
  slug: string
}

/** 单篇笔记在索引中的完整视图。 */
export interface VaultNoteInfo {
  path: string
  title: string
  tags: string[]
  links: VaultLink[]
  backlinks: string[]
  children: string[]
  headings: VaultHeading[]
  parent?: VaultLink
}

export interface VaultTagCount {
  tag: string
  count: number
}

export interface VaultIndex {
  notes: VaultNoteInfo[]
  tags: VaultTagCount[]
}

export interface VaultSearchHit {
  path: string
  kind: 'name' | 'content'
  line: number
  snippet: string
}

export interface VaultAsset {
  path: string
  dataUrl: string
}

export interface SyncStatus { configured: boolean; enabled: boolean; endpoint: string | null; account: string | null; vault: string | null; lastSuccess: number | null }
export interface SyncReport { uploaded: number; downloaded: number; conflicts: number }
export interface SyncVersion { path: string; rev: number; hash: string | null; time: number; device: string }

export type VaultMethod =
  | 'sync-status' | 'sync-connect' | 'sync-configure' | 'sync-run' | 'sync-history' | 'sync-restore'
  | 'status'
  | 'pick-folder'
  | 'set-root'
  | 'list'
  | 'read'
  | 'write'
  | 'create'
  | 'rename'
  | 'delete'
  | 'index'
  | 'search'
  | 'read-asset'
  | 'write-asset'

export interface VaultMethodParams {
  'sync-status': Record<string, never>
  'sync-connect': Record<string, never>
  'sync-configure': { mode: 'enable' | 'pause' | 'disconnect' }
  'sync-run': Record<string, never>
  'sync-history': { path: string; before: string }
  'sync-restore': { path: string; revision: string }
  status: Record<string, never>
  'pick-folder': Record<string, never>
  'set-root': { path?: string }
  list: Record<string, never>
  read: { path: string }
  write: { path: string, content: string, expectedContent?: string }
  create: { dir: string, name: string }
  rename: { path: string, newName: string }
  delete: { path: string }
  index: Record<string, never>
  search: { query: string }
  'read-asset': { path: string }
  'write-asset': { path: string, dataBase64: string }
}

export type VaultMethodResult<M extends VaultMethod> =
  M extends 'sync-status' | 'sync-connect' | 'sync-configure' ? SyncStatus
    : M extends 'sync-run' ? SyncReport
    : M extends 'sync-history' ? SyncVersion[]
    : M extends 'sync-restore' ? string
    : M extends 'status' ? VaultStatus
    : M extends 'set-root' ? VaultStatus
      : M extends 'pick-folder' ? string | null
        : M extends 'list' ? VaultEntry[]
          : M extends 'read' ? VaultFile
            : M extends 'write' ? null
              : M extends 'create' ? string
                : M extends 'rename' ? string
                  : M extends 'delete' ? null
                    : M extends 'index' ? VaultIndex
                      : M extends 'search' ? VaultSearchHit[]
                        : M extends 'read-asset' ? VaultAsset
                          : M extends 'write-asset' ? null
                            : never

interface VaultRequestMessage {
  source: 'joyhouse-vault-client'
  type: 'joyhouse://vault/request'
  id: string
  method: VaultMethod
  params: Record<string, unknown>
}

interface VaultResponseMessage {
  source: 'joyhouse-desktop-vault'
  type: 'joyhouse://vault/response'
  id: string
  ok: boolean
  data?: unknown
  error?: {
    code: string
    message: string
  }
}

/** 带机器可读错误码的稳定失败类型。 */
export class JoyHouseVaultBridgeError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
    this.name = 'JoyHouseVaultBridgeError'
  }
}

function isVaultResponse(value: unknown): value is VaultResponseMessage {
  if (typeof value !== 'object' || value === null)
    return false
  const candidate = value as Partial<VaultResponseMessage>
  return candidate.source === 'joyhouse-desktop-vault'
    && candidate.type === 'joyhouse://vault/response'
    && typeof candidate.id === 'string'
    && typeof candidate.ok === 'boolean'
}

function targetOrigin(): string {
  if (typeof document === 'undefined' || document.referrer === '')
    return '*'
  try {
    const origin = new URL(document.referrer).origin
    return origin === 'null' ? '*' : origin
  }
  catch {
    return '*'
  }
}

/** 当前页面是否运行在 JoyHouse 桌面壳的 iframe 内。 */
export function hasJoyHouseDesktopHost(): boolean {
  return typeof window !== 'undefined' && window.parent !== window
}

/**
 * 请求桌面宿主执行一次 vault 操作。超时默认 8s（目录树/索引扫描较重），
 * `pick-folder` 等待用户操作给 10 分钟。
 */
export function requestJoyHouseVault<M extends VaultMethod>(
  method: M,
  params: VaultMethodParams[M] = {} as VaultMethodParams[M],
  timeoutMs = method === 'pick-folder' || method === 'sync-connect' ? 600_000 : method.startsWith('sync-') ? 180_000 : 8_000,
): Promise<VaultMethodResult<M>> {
  if (!hasJoyHouseDesktopHost()) {
    return Promise.reject(new JoyHouseVaultBridgeError(
      'DESKTOP_BRIDGE_UNAVAILABLE',
      'JoyHouse desktop host is unavailable',
    ))
  }

  const id = crypto.randomUUID()
  const request: VaultRequestMessage = {
    source: 'joyhouse-vault-client',
    type: 'joyhouse://vault/request',
    id,
    method,
    params: params as Record<string, unknown>,
  }

  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', onMessage)
      reject(new JoyHouseVaultBridgeError(
        'DESKTOP_BRIDGE_TIMEOUT',
        'JoyHouse desktop host did not answer in time',
      ))
    }, timeoutMs)

    function finish(): void {
      window.clearTimeout(timer)
      window.removeEventListener('message', onMessage)
    }

    function onMessage(event: MessageEvent<unknown>): void {
      if (event.source !== window.parent || !isVaultResponse(event.data) || event.data.id !== id)
        return
      finish()
      if (!event.data.ok) {
        reject(new JoyHouseVaultBridgeError(
          event.data.error?.code ?? 'VAULT_FAILED',
          event.data.error?.message ?? 'JoyHouse desktop vault request failed',
        ))
        return
      }
      resolve(event.data.data as VaultMethodResult<M>)
    }

    window.addEventListener('message', onMessage)
    window.parent.postMessage(request, targetOrigin())
  })
}

/**
 * vault 附件的预览 URL：优先 `vault://` 自定义协议，加载失败时回退
 * `read-asset` 的 data URL（部分 WebView 环境会拦截远程页面的自定义协议）。
 */
export function vaultAssetUrl(relPath: string): string {
  // Windows/WebView2 自定义协议形如 http://vault.localhost/...，
  // macOS/Linux 为 vault://localhost/...
  const encoded = relPath.split('/').map(encodeURIComponent).join('/')
  if (typeof navigator !== 'undefined' && navigator.userAgent.includes('Windows')) {
    return `http://vault.localhost/${encoded}`
  }
  return `vault://localhost/${encoded}`
}
