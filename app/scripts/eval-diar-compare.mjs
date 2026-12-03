// Side by side: voice grouping evaluation results (eval/results/<date>/diarization*.json), one row per file.
//   node scripts/eval-diar-compare.mjs eval/results/2026-12-03/diarization-*.json
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'

const pct = (x) => (x === null || x === undefined ? '—' : `${(x * 100).toFixed(1)}%`)
const rows = process.argv.slice(2).map((f) => {
  const { summary: s, cases } = JSON.parse(readFileSync(f, 'utf8'))
  const speech = cases.reduce((n, c) => n + c.speechMs, 0)
  const part = (k) => (speech ? cases.reduce((n, c) => n + c[k], 0) / speech : null)
  const t = s.thresholds
  return {
    run: basename(f, '.json').replace(/^diarization-?/, '') || 'catalog',
    thresholds: [`cluster ${t.cluster}`, t.merge !== undefined && `merge ${t.merge}`, t.fold !== undefined && `fold ${t.fold}/${t.minVoiceMs}ms`, t.edgeMs && `edge ${t.edgeMs}/<${t.edgeLineMs}ms`].filter(Boolean).join(', '),
    cases: s.cases, DER: pct(s.der), miss: pct(part('missMs')), falseAlarm: pct(part('falseAlarmMs')), confusion: pct(part('confusionMs')),
    right: pct(s.correctShare), unassignedMax: pct(s.unassignedShare),
    unassignedMean: pct(cases.reduce((n, c) => n + c.unassignedShare, 0) / cases.length),
    unsure: pct(s.unsureShare), unsureTime: pct(s.unsureSpeechShare), leaks: s.clinicianLeaks, overLeaks: s.overlapLeaks ?? '—', ofTurns: s.patientTurns ?? '—', countExact: pct(s.speakerCountExact), extraVoices: s.meanExtraVoices?.toFixed(2),
    voices: [...new Set(cases.map((c) => c.voices))].sort().join('/'),
  }
})
console.table(rows)
