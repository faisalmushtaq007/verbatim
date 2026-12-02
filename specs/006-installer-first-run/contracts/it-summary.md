# Contract: IT summary (copyable, patient-free)

Plain text, at most 12 lines, built by `itSummary(step, ctx)` in `shared/setup.ts`.

```text
Verbatim setup check failed
App: Verbatim 0.6.0 (release)            # or (pilot – not for clinical use)
System: Windows 11 23H2 x64
Step: Models
Problem: HOSTS_BLOCKED – the approved model download hosts could not be reached
Fix: allow outbound HTTPS to huggingface.co and us.aws.cdn.hf.co (see IT deployment guide)
Checked: 2026-12-02 14:05 AEDT
```

**MUST include**: app name, version, build kind, OS name, version and architecture, step label, reason code, the
one-line problem, the fix, and the check time (local time with zone).

**MUST NOT include** (unit-tested denylist):

- The display name or OS login.
- Any path under the user's profile.
- Transcript, note, letter or consent text.
- Policy values other than validity.
- Audit entries.
- Network addresses of the computer.

**Fix texts** by reason code:

| Code | Fix |
|---|---|
| `KEYSTORE_UNAVAILABLE` | Windows: the user profile must be fully loaded (DPAPI). macOS: the login keychain must be unlocked. Linux: install and unlock GNOME Keyring or KWallet |
| `KEYSTORE_BASIC_TEXT` | Linux: a Secret Service keyring (GNOME Keyring or KWallet) must be running for this user |
| `KEYSTORE_ROUNDTRIP` | The keystore refused to decrypt; reset this user's keychain entry for Verbatim, then check again |
| `MIC_DENIED` | Allow microphone access for Verbatim in system privacy settings |
| `MIC_BLOCKED_BY_ORG` | A device-management policy blocks the microphone for Verbatim; allow it in the MDM or Group Policy profile |
| `MIC_NONE` | No microphone was found; connect one |
| `HOSTS_BLOCKED` / `TLS_FAILED` | Allow outbound HTTPS, without TLS inspection, to the hosts in the IT deployment guide |
| `DISK_SPACE` | Free the stated space on the drive that holds the user's profile |
| `CHECKSUM` | A model file did not match its pinned checksum and was discarded; check again (if it repeats, a proxy may be altering downloads) |
| `DOWNLOAD_STALLED` | The download kept stalling; check the proxy or firewall timeout |
| `POLICY_INVALID` | The department policy file at the platform path is invalid: <problem list from the validator, no values> |

The clinician fixes `NAME_INVALID`, `NO_SPEECH`, `TEST_BUSY`, `TEST_UNCONFIRMED` and `CALL_AUDIO_DENIED` (a
warning) on the spot, so these codes have no IT fix and offer no IT summary.
