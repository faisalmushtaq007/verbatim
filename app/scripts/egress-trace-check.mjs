// Reads an `strace -f -e trace=socket,connect,bind,listen,sendto,sendmsg,sendmmsg,write` log and decides whether
// anything left the computer (specs/001-offline-lockdown, scripts/egress-os.sh).
// Fails on: a TCP connect to a non-loopback address; data sent to a non-loopback address (sendto/sendmsg with an
// address, or any send/write on a socket connected off loopback); a bind off loopback on a listening socket.
// Reports but allows: a UDP socket connected off loopback that never sends. Chromium does this to ask the kernel for a
// route (its IPv6 reachability probe); no packet leaves.
//   node scripts/egress-trace-check.mjs trace.log
import { readFileSync } from 'node:fs'

const lines = readFileSync(process.argv[2], 'utf8').split('\n')
const loopback = (addr) => /^127\./.test(addr) || addr === '::1' || /^::ffff:127\./.test(addr) || addr === '0.0.0.0' || addr === '::'
const addrOf = (line) => line.match(/inet_addr\("([^"]+)"\)/)?.[1] ?? line.match(/inet_pton\(AF_INET6, "([^"]+)"/)?.[1]

// strace -f splits a call over two lines when threads interleave: join "<unfinished ...>" with its "resumed" line
const pending = new Map()
const calls = []
for (const raw of lines) {
  const m = raw.match(/^(\d+)\s+(.*)$/)
  if (!m) continue
  const [, pid, rest] = m
  if (rest.endsWith('<unfinished ...>')) { pending.set(pid, rest.replace(/\s*<unfinished \.\.\.>$/, '')); continue }
  const resumed = rest.match(/^<\.\.\. \w+ resumed>(.*)$/)
  calls.push({ pid, text: resumed ? (pending.get(pid) ?? '') + resumed[1] : rest })
  if (resumed) pending.delete(pid)
}

const sockets = new Map() // `${pid}:${fd}` → { type, remote?, sent }
const failures = []
const probes = []
for (const { pid, text } of calls) {
  let m
  if ((m = text.match(/^socket\((AF_INET6?), (SOCK_\w+)[^)]*\)\s*=\s*(\d+)/))) {
    sockets.set(`${pid}:${m[3]}`, { type: m[2], sent: false })
  } else if ((m = text.match(/^connect\((\d+), \{sa_family=AF_INET6?,/))) {
    const addr = addrOf(text)
    if (!addr || loopback(addr)) continue
    const s = sockets.get(`${pid}:${m[1]}`) ?? { type: 'SOCK_STREAM', sent: false }
    s.remote = addr
    sockets.set(`${pid}:${m[1]}`, s)
    if (s.type !== 'SOCK_DGRAM') failures.push(`TCP connect to ${addr}: ${text.slice(0, 160)}`)
  } else if ((m = text.match(/^(sendto|sendmsg|sendmmsg|write)\((\d+),/))) {
    const s = sockets.get(`${pid}:${m[2]}`)
    const dest = addrOf(text)
    if (dest && !loopback(dest)) failures.push(`${m[1]} to ${dest}: ${text.slice(0, 160)}`)
    else if (s?.remote) { s.sent = true; failures.push(`${m[1]} on a socket connected to ${s.remote}`) }
  } else if ((m = text.match(/^bind\((\d+), \{sa_family=AF_INET6?,/))) {
    const addr = addrOf(text)
    const s = sockets.get(`${pid}:${m[1]}`)
    if (addr && (addr === '0.0.0.0' || addr === '::') && s?.type === 'SOCK_STREAM') failures.push(`listening socket bound to every interface: ${text.slice(0, 160)}`)
    else if (addr && !loopback(addr)) failures.push(`bind to ${addr}: ${text.slice(0, 160)}`)
  }
}
for (const s of sockets.values()) if (s.type === 'SOCK_DGRAM' && s.remote && !s.sent) probes.push(s.remote)

if (probes.length) console.log(`note: ${probes.length} UDP route lookup(s) without data to ${[...new Set(probes)].join(', ')} (no packet sent)`)
if (failures.length) { console.error(`FAIL: traffic off this computer:\n${[...new Set(failures)].join('\n')}`); process.exit(1) }
console.log(`ok: ${calls.length} calls traced, nothing sent off this computer`)
