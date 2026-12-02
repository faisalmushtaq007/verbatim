/**
 * Words that carry clinical judgement (specs/003-psychiatric-notes research §2, Principle II): diagnoses, inference
 * phrases, risk grades, triage, investigations, treatments and medications. A draft statement may contain one only if
 * the same term is in the lines it cites — then it is a record of what was said, not the scribe's judgement.
 * Acronyms are case-sensitive (GAD, not "gad"). Australian terms and generic drug names.
 */
export type Judgement = { id: string; kind: 'diagnosis' | 'inference' | 'risk' | 'triage' | 'investigation' | 'treatment' | 'medication'; re: RegExp }

const w = (s: string, flags = 'i') => new RegExp(`(?<![\\p{L}\\p{N}])(?:${s})(?![\\p{L}\\p{N}])`, `u${flags}`)

const DIAGNOSES: Array<[string, string, string?]> = [
  ['depression', 'major depressi\\w*|depressive (?:disorder|episode)|depression'], ['mdd', 'MDD', ''],
  ['anxiety-disorder', 'generali[sz]ed anxiety(?: disorder)?|panic disorder|social anxiety disorder|anxiety disorder'], ['gad', 'GAD', ''],
  ['bipolar', 'bipolar(?: affective)?(?: disorder)?|BPAD|mania|manic episode|hypomani\\w*'],
  ['psychosis', 'schizo\\w*|psychos[ie]s|psychotic(?: disorder| episode)?|first episode psychosis|FEP'],
  ['ptsd', 'PTSD|post-?traumatic stress(?: disorder)?|C-?PTSD'], ['ocd', 'OCD|obsessive[- ]compulsive(?: disorder)?'],
  ['adhd', 'ADHD|ADD|attention[- ]deficit'], ['autism', 'autis\\w*|ASD|Asperger\\w*'],
  ['personality', 'personality disorder|BPD|borderline(?: personality)?|EUPD|emotionally unstable personality|antisocial personality|narcissistic personality'],
  ['eating', 'eating disorder|anorexia(?: nervosa)?|bulimi\\w*|binge eating disorder|ARFID'],
  ['neurocognitive', 'dementia|delirium|neurocognitive disorder|cognitive impairment'],
  ['substance-disorder', '(?:alcohol|substance|opioid|cannabis|stimulant|methamphetamine) use disorder|alcohol dependence|dependence syndrome'],
  ['other-dx', 'adjustment disorder|dysthymi\\w*|cyclothymi\\w*|catatoni\\w*|somatic symptom disorder|conversion disorder|dissociative disorder'],
]
const INFERENCE = ['consistent with', 'suggestive of', 'in keeping with', 'indicative of', 'meets (?:the )?criteria', 'differential(?: diagnos[ie]s)?', 'diagnos(?:is|ed|e) (?:of|with)', 'likely (?:has|to have|diagnosis)', 'probable', 'presumptive']
const RISK = [
  '(?:low|moderate|medium|high|very high|imminent|significant|elevated|minimal|chronic|acute)(?:\\s+\\w+){0,2}\\s+risk',
  'risk (?:is|was|remains|appears|assessed as|rated as|considered)(?:\\s+\\w+)?\\s+(?:low|moderate|medium|high|imminent|significant|elevated|minimal)',
  'risk (?:level|rating|category|tier)',
  // "risk is assessed as low", "risk judged to be moderate" (found writing letters, specs/004)
  'risk (?:is |was |remains |has been )?(?:assessed|rated|considered|judged|estimated|deemed)(?: to be| as)? (?:low|moderate|medium|high|imminent|significant|elevated|minimal)']
const TRIAGE = ['triage(?:d)?(?: category)?', 'ATS\\s*[1-5]', 'MHTS\\s*[A-G1-5]?', 'category [1-5]']
const INVESTIGATIONS = ['blood tests?', 'FBC', 'EUC', 'LFTs?', 'TFTs?', 'TSH', 'ECG', 'EEG', 'MRI', 'CT (?:scan|brain|head)', 'urine drug screen', 'UDS', 'lithium level', 'serum level', 'pathology', 'imaging', 'neuropsych(?:ological)? (?:testing|assessment)']
/** investigations written as acronyms: matched case-sensitively, so ordinary words never trip them */
const ACRONYM_IX = new Set(['FBC', 'EUC', 'LFTs?', 'TFTs?', 'TSH', 'ECG', 'EEG', 'MRI', 'UDS'])
const TREATMENTS = ['recommend\\w*', 'advis(?:e|ed) (?:to|that)', 'consider(?:ing)? (?:starting|commencing|increasing|reducing|ceasing|a trial|trialling)', 'commenc\\w*', 'up-?titrat\\w*', 'titrat\\w*',
  '(?:increase|decrease|reduce|wean)(?:d)? (?:the )?dose', 'start(?:ed|ing)? (?:on |an? )?(?:antidepressant|antipsychotic|mood stabili[sz]er|SSRI|SNRI)', 'refer(?:ral|red)? (?:to|for)',
  'admi(?:t|ssion|tted)', 'involuntary', 'treatment order', 'CBT', 'DBT', 'ECT', 'TMS', 'psychotherapy', 'should (?:start|commence|have|be)']
/** generic medication names (Australian), also the known list for the misheard-drug check (auEnglish.ts) */
export const MEDICATIONS = ['sertraline', 'fluoxetine', 'escitalopram', 'citalopram', 'paroxetine', 'fluvoxamine', 'venlafaxine', 'desvenlafaxine', 'duloxetine', 'mirtazapine', 'agomelatine', 'vortioxetine',
  'amitriptyline', 'nortriptyline', 'clomipramine', 'moclobemide', 'quetiapine', 'olanzapine', 'risperidone', 'paliperidone', 'aripiprazole', 'brexpiprazole', 'lurasidone', 'ziprasidone',
  'haloperidol', 'chlorpromazine', 'clozapine', 'amisulpride', 'lithium', '(?:sodium )?valproate', 'lamotrigine', 'carbamazepine', 'diazepam', 'lorazepam', 'oxazepam', 'clonazepam',
  'alprazolam', 'temazepam', 'zopiclone', 'zolpidem', 'melatonin', 'methylphenidate', 'dexamfetamine', 'lisdexamfetamine', 'atomoxetine', 'guanfacine', 'naltrexone', 'acamprosate',
  'disulfiram', 'buprenorphine', 'methadone', 'propranolol', 'prazosin', 'clonidine', 'promethazine', 'olanzapine pamoate']

export const JUDGEMENTS: Judgement[] = [
  ...DIAGNOSES.map(([id, s, flags]) => ({ id: `dx:${id}`, kind: 'diagnosis' as const, re: w(s, flags ?? 'i') })),
  ...INFERENCE.map((s, i) => ({ id: `inf:${i}`, kind: 'inference' as const, re: w(s) })),
  ...RISK.map((s, i) => ({ id: `risk:${i}`, kind: 'risk' as const, re: w(s) })),
  ...TRIAGE.map((s, i) => ({ id: `triage:${i}`, kind: 'triage' as const, re: w(s, i === 1 || i === 2 ? '' : 'i') })),
  ...INVESTIGATIONS.map((s, i) => ({ id: `ix:${i}`, kind: 'investigation' as const, re: w(s, ACRONYM_IX.has(s) ? '' : 'i') })),
  ...TREATMENTS.map((s, i) => ({ id: `tx:${i}`, kind: 'treatment' as const, re: w(s, /^(CBT|DBT|ECT|TMS)$/.test(s) ? '' : 'i') })),
  ...MEDICATIONS.map((s) => ({ id: `med:${s}`, kind: 'medication' as const, re: w(s) })),
]

/** the judgement terms (by id) a text contains */
export function findJudgements(text: string): Judgement[] {
  return JUDGEMENTS.filter((j) => j.re.test(text))
}

/** the terms in `statement` that its `sources` don't contain: each one is the scribe's own judgement */
export function unsupportedJudgements(statement: string, sources: string): Judgement[] {
  return findJudgements(statement).filter((j) => !j.re.test(sources))
}
