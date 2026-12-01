# Contract: Model Downloads (app ↔ Hugging Face, hospital firewall)

**Consumers**: Hospital IT (firewall/proxy rules), privacy reviewers, CI, the app's
`allowlistedFetch` and egress guard.

## What is downloaded

Only models listed in the app's bundled catalog (`catalog/catalog.json`), chosen by the
app for the computer's hardware, as in upstream Yogurt: on first launch (starter notes
model first, then speech, search and the picked notes model), later in the background
(bigger notes/speech models, other-language speech models), with automatic retries
(1 min, 5 min, then every 10 min) and resume from partial files.

## Where from

| Host | Why |
|------|-----|
| `huggingface.co` | Every catalog URL |
| `us.aws.cdn.hf.co` | Hugging Face's file storage: every catalog URL answered `302` to it, then `206` (traced 2026-12-01, tasks T008) |

Exact names, no wildcards; the list lives in `app/src/shared/downloadHosts.ts`. Hugging Face may send another
region to another CDN host: before deployment, run `node app/scripts/trace-download-hosts.mjs` from the hospital's
network and add any new host it prints (code-reviewed).

HTTPS (443) only. Downloads use the system proxy and system-trusted certificates
(TLS-inspecting hospital proxies work).

## What is sent

- `GET <catalog URL>` (then redirect hops), optional `Range: bytes=<n>-` to resume.
- No body, no cookies, no credentials, no app-set identifying headers; generic
  User-Agent.
- Never consultation, patient, clinician or settings data.

Hugging Face and its CDN see: the computer's public IP (or the proxy's), time, and which
catalog files were fetched.

## Guarantees (clinical edition)

1. A URL not in the catalog is never requested.
2. A redirect to a host outside the allowlist, or to non-`https:`, aborts the download.
3. Every file is checked against the catalog SHA-256 before use; a mismatch is deleted and
   re-downloaded once, then reported by model name.
4. No other code path may reach allowlisted hosts (egress guard).
5. A consultation (record → transcribe → draft → copy) makes zero network connections.
6. If downloads are blocked, past consultations stay readable and setup keeps retrying.
