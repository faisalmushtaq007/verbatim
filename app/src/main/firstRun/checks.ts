/**
 * The checks behind Verbatim's first-run steps (specs/006-installer-first-run research §3–4). Each returns a
 * StepResult with a reason code IT can act on; none reads or writes patient data.
 */
import { randomBytes } from 'node:crypto'
import { ChecksumError, DiskSpaceError } from '../downloader'
import { keystoreStatus, type SafeStorageLike } from '../protection/keys'
import type { Access, PermissionKind, PermissionStatus } from '../permissions'
import type { Installed } from '../setup'
import type { SetupState } from '../../shared/types'
import type { ReasonCode, StepResult } from '../../shared/setup'

const ok = (now: number, extra: Partial<StepResult> = {}): StepResult => ({ status: 'passed', checkedAt: now, ...extra })
const fail = (now: number, reason: ReasonCode): StepResult => ({ status: 'failed', checkedAt: now, reason })

/**
 * The keystore really protects keys: not Linux's plain-text fallback, protection unlocked at launch (the data keys
 * exist and read back), and a fresh random probe survives a round trip. The probe is never stored.
 */
export function checkKeystore(ss: SafeStorageLike, o: { platform?: string; unlocked: boolean; now?: number }): StepResult {
  const now = o.now ?? Date.now()
  const platform = o.platform ?? process.platform
  if (!ss.isEncryptionAvailable()) return fail(now, 'KEYSTORE_UNAVAILABLE')
  if (keystoreStatus(ss, platform) !== 'ok') return fail(now, 'KEYSTORE_BASIC_TEXT')
  if (!o.unlocked) return fail(now, 'KEYSTORE_UNAVAILABLE')
  try {
    const probe = randomBytes(32).toString('hex')
    if (ss.decryptString(ss.encryptString(probe)) !== probe) return fail(now, 'KEYSTORE_ROUNDTRIP')
  } catch { return fail(now, 'KEYSTORE_ROUNDTRIP') }
  return ok(now)
}

const has = (kinds: readonly PermissionKind[], k: PermissionKind) => kinds.includes(k)

/**
 * The microphone is required. Call audio (telehealth) never is: a pass records whether it is on, with a warning when
 * not. A computer that doesn't ask (Windows, Linux) counts as allowed unless the last recording found the mic blocked.
 */
export function checkPermissions(st: PermissionStatus, o: { kinds: readonly PermissionKind[]; now?: number }): StepResult {
  const now = o.now ?? Date.now()
  const mic: Access = has(o.kinds, 'mic') ? st.mic : st.mic === 'denied' ? 'denied' : 'granted'
  if (mic === 'restricted') return fail(now, 'MIC_BLOCKED_BY_ORG')
  if (mic !== 'granted') return fail(now, 'MIC_DENIED')
  const telehealth = !has(o.kinds, 'systemAudio') || st.systemAudio === 'granted'
  return ok(now, { telehealth, ...(!telehealth && { reason: 'CALL_AUDIO_DENIED' as const }) })
}

/** what went wrong with a model download, as a reason code (research §3) */
export function downloadReason(err: unknown): ReasonCode {
  if (err instanceof DiskSpaceError) return 'DISK_SPACE'
  if (err instanceof ChecksumError) return 'CHECKSUM'
  const code = (err as { code?: unknown; cause?: { code?: unknown } } | null)?.code ?? (err as { cause?: { code?: unknown } } | null)?.cause?.code
  const msg = err instanceof Error ? `${err.message} ${(err as { cause?: { message?: string } }).cause?.message ?? ''}` : String(err)
  if (code === 'DOWNLOAD_HOST_REFUSED' || code === 'EGRESS_BLOCKED') return 'HOSTS_BLOCKED'
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|certificate|TLS|SSL/i.test(String(code)) || /certificate|TLS|SSL/i.test(msg)) return 'TLS_FAILED'
  if (/stopped receiving data|stall/i.test(msg)) return 'DOWNLOAD_STALLED'
  // only a network failure means the hosts are out of reach; anything else (a helper missing or crashing) is not IT's network
  if (/^(ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|UND_ERR_\w+)$/.test(String(code)) || /net::ERR_|fetch failed|getaddrinfo/i.test(msg)) return 'HOSTS_BLOCKED'
  return 'MODELS_SETUP_FAILED'
}

/**
 * The models step from the download's own state: it passes once the speech model and the first notes model are in
 * place and verified (the better notes model is never required, FR-011). 'running' while the download goes on.
 */
export function modelsResult(s: SetupState, installed: Installed | undefined, now = Date.now()): StepResult | 'running' {
  if (s.phase === 'error') return fail(now, s.reason ?? 'MODELS_SETUP_FAILED')
  if (s.phase !== 'ready') return 'running'
  // feature 007: the voice models are part of setup, verified like the others (they are small and land after the notes model)
  if (installed?.asr && installed.llm && installed.diar) return ok(now)
  if (s.notesError) return fail(now, s.notesReason ?? 'MODELS_SETUP_FAILED')
  if (s.voicesError) return fail(now, s.voicesReason ?? 'MODELS_SETUP_FAILED')
  return 'running'
}
