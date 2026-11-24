import { invoke } from '@tauri-apps/api/core'

export interface PersonalGrant { id: string, kind: 'project' | 'practice', objectId: string, practiceId: string, title: string, expiresAt: string, stale?: boolean }
export interface LocalDraft { revision: string, text: string, operationId: string, sent: boolean }
export interface PersonalJob { id: string, grantId: string, leaseUntil: string, expiresAt: string, pendingResult: string | null }
export interface Recovery { grantId: string, practiceId: string, text: string }
export interface GrantList { lastGrant: string | null, displayUntil: number, recoveries: Recovery[], owner: string, grants: PersonalGrant[], offline: boolean, job: PersonalJob | null }
export interface OpenGrant {
  owner: string
  grant: PersonalGrant
  sources: { id: string, label: string, text: string }[]
  revision: string
  cacheUntil: string
  offline: boolean
  draft: LocalDraft | null
}

export function personal<T>(action: string, fields: Record<string, unknown> = {}) {
  return invoke<T>('joyhouse_personal', { operation: { action, ...fields } })
}

export async function readSelectedNote(file: File) {
  if (!/\.(?:md|markdown|txt)$/i.test(file.name) || file.size > 65536 || file.size === 0)
    throw new Error('PERSONAL_FILE')
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
  if (text.includes('\0') || !text.trim())
    throw new Error('PERSONAL_FILE')
  return text
}

/** First local paragraph bounded in the same UTF-16 units accepted by the server. */
export function prepareFromNote(note: string) {
  const paragraph = note.trim().split(/\r?\n\s*\n/).find(p => p.trim())?.trim() ?? ''
  return paragraph.slice(0, 300).replace(/[\uD800-\uDBFF]$/, '')
}
