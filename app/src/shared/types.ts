export type TranscriptionTiming = 'live' | 'after-call' | 'manual'
export type SummaryTiming = 'after-call' | 'manual'
import type { CompanionStatus } from './companion'
import type { MeterPacket } from './speechWave'
import type { AudioUploadFile, AudioUploadStatus } from './audioUpload'
import type { RendererError } from './rendererError'
import type { WidgetLayout, WidgetSurface } from './widgetMorph'
import type { ContextChip, ContextTarget } from './askContext'
import type { FolderAppearance } from './folderAppearance'
import type { LiveWord } from './liveWords'
import type { Meeting, MeetingCard as StoredMeetingCard, Person, Segment, SnippetPart, Folder } from '../main/store'
import type { CalEvent, CalendarSource, CalendarStatus } from '../main/calendar'
/** a connected calendar link, as the window sees it: never its address */
export type CalendarLinkInfo = { id: string; name: string; host: string }
import type { Access, PermissionKind, PermissionStatus } from '../main/permissions'
import type { Capabilities } from './platform'
export type { Access, PermissionKind, PermissionStatus }
/** one first-run question: a permission, or open at login last */
export type OnboardingStep = { kind: PermissionKind; status: Access }
/** the first run: the intro screens (once), then one step per permission still open */
export type OnboardingPlan = { granola?: boolean; intro: boolean; steps: OnboardingStep[] }
/** a permission still off after the first run, for home's Finish setup */
export type MissingPermission = { kind: PermissionKind; status: Access; essential: boolean }
export type DeleteRecordingResult = 'deleted' | 'missing' | 'recording' | 'not-transcribed' | 'kept' | 'failed'

export type Theme = 'light' | 'dark' | 'system'
export type AppVisibility = 'both' | 'menu-bar' | 'dock'
/** The capture has stopped, but its final database state may still need an explicit retry. */
export type MeetingView = Meeting & { stopSavePending?: true; paused?: true }
export type FolderMeetingChoice = Pick<Meeting, 'id' | 'title' | 'startedAt'> & { inFolder: boolean }
export type MeetingCard = StoredMeetingCard & { paused?: true }

/** What the window sees of the app: window.verbatim (the preload bridge, contextIsolation on) */
export type VerbatimApi = {
  reportRendererError(report: RendererError): void
  platform: NodeJS.Platform
  /** the computer the screens are for: the real one, or in fake mode the one VERBATIM_FAKE_PLATFORM pretends to be (shortcut keys follow it) */
  os: string
  /** what this computer can do (shared/platform.ts): Windows and Linux hide the calendar and names from calls */
  capabilities: Capabilities
  /** test mode: stand-ins for models, audio and calendars */
  fake: boolean
  /** whether to show iPhone pairing in Settings */
  phone: boolean
  setup: {
    state(): Promise<SetupState>
    /** called with each change; returns the way to stop listening */
    onState(cb: (s: SetupState) => void): () => void
    retry(): Promise<void>
    /** the models this computer uses, by name (Settings) */
    models(): Promise<import('./installedModels').InstalledModel[]>
    skipUpgrade(): Promise<void>
    downloadUpgrade(): Promise<void>
    removeUpgrade(): Promise<void>
  }
  /** the "Take notes?" and "Stop recording?" card */
  prompt: {
    state(): Promise<PromptView | null>
    act(action: PromptAction): void
  }
  /** the small recording widget */
  widget: {
    state(): Promise<WidgetView | null>
    onState(cb: (v: WidgetView | null) => void): () => void
    /** sound levels 0..1, about 10 a second */
    onLevel(cb: (lv: MeterPacket) => void): () => void
    open(): void
    stop(): void
    layout(): Promise<WidgetLayout | null>
    onLayout(cb: (layout: WidgetLayout) => void): () => void
    onPointer(cb: (point: { x: number; y: number }) => void): () => void
    onReset(cb: () => void): () => void
    surface(rect: WidgetSurface): void
    pressed(value: boolean): void
    /** moves the widget by screen-space deltas during a pointer drag */
    drag(dx: number, dy: number): void
    /** commits the clamped position after the pointer is released or cancelled */
    endDrag(): void
    /** the resting pill size, keeping its right edge fixed */
    size(w: number, h: number): void
  }
  /** clinical edition: consent before recording (specs/002-patient-data-protection) */
  consent: {
    wording(): Promise<{ text: string; version: string }>
    record(x: { persons: ConsentPersonInput[]; meetingId?: string; start?: { title?: string; folderId?: string } }): Promise<{ ok: true; start?: StartResult } | { ok: false; error: string }>
    withdraw(id: string): Promise<'withdrawn' | 'missing'>
    /** a start (new consultation) or a resume (meetingId) is waiting for consent */
    onNeeded(fn: (need: { start?: { title?: string; folderId?: string }; meetingId?: string }) => void): () => void
  }
  /** clinical edition: note sign-off (reviewed and final; its recording is deleted) */
  signOff: {
    get(id: string): Promise<{ at: number; by: string } | null>
    sign(id: string): Promise<{ at: number; by: string } | null>
    /** when this consultation's recording (null: none left) and the consultation itself will be deleted */
    retention(id: string): Promise<{ audioUntil: number | null; keptUntil: number } | null>
  }
  /** clinical edition (feature 003): where a draft's markers point */
  draft: {
    sources(id: string): Promise<DraftSourceView[]>
  }
  /** clinical edition (feature 003): who said each transcript line */
  roles: {
    get(id: string): Promise<LineRoleView[]>
    /** every line of that speaker (unless a line has its own role) */
    setSpeaker(id: string, speakerKey: string, role: RoleChoice): Promise<boolean>
    setLine(id: string, segmentId: number, role: RoleChoice): Promise<boolean>
    /** every suggested role becomes confirmed; how many */
    confirmAll(id: string): Promise<number>
    onChanged(fn: (meetingId: string) => void): () => void
  }
  /** clinical edition (feature 007): voice grouping of one-microphone consultations and imported files */
  voices: {
    /** null: not for grouping (telehealth) or never run */
    status(id: string): Promise<VoicesStatus | null>
    cancel(id: string): Promise<void>
    /** "Group voices": group a one-microphone consultation (again) */
    group(id: string): Promise<{ started: boolean; reason?: string }>
    onChanged(fn: (e: VoicesEvent) => void): () => void
  }
  /** clinical edition (feature 007 US5): the clinician's own voice. No audio crosses IPC, only state and a level */
  enrolment: {
    /** null: not this edition */
    status(): Promise<{ enrolled: boolean; enrolledAt?: number; stale?: boolean } | null>
    /** needs the explicit agreement; gives the three passages to read */
    start(o: { agreed: true }): Promise<{ ok: true; passages: string[] } | { ok: false; reason: 'not-agreed' | 'busy' | 'no-model' }>
    /** records passage `index` from the microphone (about 12 s) and checks it */
    passage(index: number): Promise<{ ok: true } | { ok: false; reason: 'too-short' | 'too-noisy' | 'no-speech' | 'not-started' | 'busy' }>
    finish(): Promise<{ ok: true } | { ok: false; reason: 'not-started' | 'passages' | 'no-model' }>
    cancel(): Promise<void>
    delete(): Promise<{ ok: true }>
    /** the microphone's level while a passage records, 0 to 1 */
    onLevel(fn: (level: number) => void): () => void
  }
  /** clinical edition (feature 004): letters from a signed-off note; the main process builds and checks every text */
  letters: {
    list(meetingId: string): Promise<LetterView[]>
    create(meetingId: string, kind: LetterKind, addressee: string): Promise<LetterView | { error: 'not-signed-off' | 'no-note' }>
    setBody(letterId: string, md: string, revision: number): Promise<{ revision: number; status: 'saved' | 'stale' | 'signed' | 'missing' }>
    /** "Write as prose": the notes model, then the letter checker. Asks first (error 'edited') unless confirmed */
    prose(letterId: string, confirmOverwrite?: boolean): Promise<LetterView | { error: 'edited' | 'model' | 'signed' | 'busy' | 'layout' }>
    restoreAssembled(letterId: string, confirmOverwrite?: boolean): Promise<LetterView | { error: 'edited' | 'signed' }>
    sources(letterId: string): Promise<LetterSourceView[]>
    signOff(letterId: string): Promise<LetterView | null>
    dismissOmitted(letterId: string): Promise<LetterView | null>
    delete(letterId: string): Promise<boolean>
    /** copy only (no file): plain and formatted text, the unreviewed warning first until signed off */
    copy(letterId: string): Promise<'copied' | 'failed'>
    onChanged(fn: (meetingId: string) => void): () => void
  }
  /** clinical edition (feature 006): first-run setup and "Check setup again" (contracts/setup-ipc.md) */
  firstRun: {
    state(): Promise<SetupView>
    onState(fn: (s: SetupView) => void): () => void
    check(step: SetupStepId): Promise<SetupView>
    recheckAll(): Promise<SetupView>
    setName(name: string): Promise<{ ok: true; name: string } | { ok: false; reason: 'NAME_INVALID' }>
    policy(): Promise<PolicyView>
    test: {
      start(o: { confirmedAlone: boolean }): Promise<{ ok: true } | { ok: false; reason: 'TEST_UNCONFIRMED' | 'TEST_BUSY' | 'MIC_DENIED' }>
      stop(): Promise<{ transcript: string; heard: boolean }>
      skip(): Promise<SetupView>
      discard(): Promise<void>
    }
    finish(): Promise<{ ok: boolean; next?: SetupStepId }>
    itSummary(step: SetupStepId): Promise<string | null>
  }
  /** clinical edition: the audit log (Settings → Audit log) */
  audit: {
    status(): Promise<{ ok: boolean; entries: number; problem?: string }>
    /** dates as YYYY-MM-DD, both optional */
    export(range: { from?: string; to?: string }): Promise<{ ok: boolean; integrity?: boolean; path?: string }>
  }
  meetings: {
    /** consumes the initial recording reminder once, never on Resume */
    takeRecordingReminder(): Promise<string | null>
    get(id: string): Promise<MeetingView | undefined>
    /** past and current meetings for home, newest first, a page at a time (before: the last card already shown) */
    cards(o: { before?: { at: number; id: string }; limit: number; /** only the meetings in this folder */ folder?: string }): Promise<MeetingCard[]>
    /** creates a written note without starting the microphone */
    createFolderNote(folderId: string): Promise<string>
    /** starts notes or opens the event's existing note with a guarded resume request */
    start(eventId: string | null, folderId?: string): Promise<StartResult>
    /** opens the note for this occurrence, creating a prepared note if needed; never records */
    prepare(eventId: string, day: number): Promise<StartResult>
    /** records into an existing prepared note, keeping its title, people and typed notes */
    startPrepared(id: string): Promise<StartResult>
    /** adds a new recording session to a finished note without replacing prior audio or transcript */
    resume(id: string): Promise<StartResult>
    /** stops the meeting recording now (the same as the widget's Stop) */
    stop(id: string): void
    /** pauses or resumes this active recording without finishing the note */
    setPaused(id: string, paused: boolean): Promise<boolean>
    setMicMuted(id: string, muted: boolean): Promise<boolean>
    /** retries saving the original stop time without stopping or finalizing the capture again */
    retryStopSave(id: string): Promise<boolean>
    /** the person's own title (tidied; blank keeps the old one) */
    rename(id: string, title: string): Promise<void>
    /** gone for good, audio too; refused while it records */
    delete(id: string): Promise<'deleted' | 'recording' | 'save-pending' | 'missing' | 'failed'>
    /** Delete in a list or a note: to the Trash, out of every list, search and chat until restored; refused while it records */
    trash(id: string): Promise<'trashed' | 'recording' | 'save-pending' | 'missing' | 'failed'>
    /** back from the Trash, in its folders as before */
    restore(id: string): Promise<void>
    /** what is in the Trash, the last moved there first (trashedAt set on each) */
    trashed(): Promise<MeetingCard[]>
    /** every meeting in the Trash deleted for good; failed: ones that couldn't go now */
    emptyTrash(): Promise<{ deleted: number; failed: number }>
    /** who was there, set by hand; unedited notes are written again with them */
    renameAttendee(id: string, index: number, name: string, expected: Person, email?: string | null): Promise<boolean>
    changeAttendee(id: string, action: 'add' | 'remove', person: Person, index?: number): Promise<boolean>
    setAttendees(id: string, people: Person[]): Promise<void>
    /** link: copies this calendar event's title and people; null: unlinks without changing either or rewriting notes */
    linkEvent(id: string, eventId: string | null, day?: number): Promise<void>
    /** called when any meeting starts, stops or changes; returns the way to stop listening */
    onChange(cb: () => void): () => void
  }
  /** the words heard in a meeting, live */
  transcript: {
    draft(meetingId:string):Promise<Segment[]>
    onDraft(cb:(meetingId:string)=>void):()=>void
    onReplaced(cb:(meetingId:string)=>void):()=>void
    run(meetingId:string,again:boolean):Promise<boolean>
    stop(meetingId:string):Promise<void>
    /** the meeting's lines; hidden: the echo lines hidden after the meeting too (each marked hidden); last: only the latest lines */
    get(meetingId: string, o?: { hidden?: boolean; last?: number }): Promise<Segment[]>
    /** brings hidden lines back: the ones given, or all of the meeting's */
    restore(meetingId: string, ids?: number[]): Promise<void>
    /** each line as it is saved (a me line a couple of seconds after it was said); returns the way to stop listening */
    onSegment(cb: (s: Omit<Segment, 'id'>) => void): () => void
    /** the meeting's saved lines changed (names from the call after it, echo lines shown again): read them again with get */
    onSpeakers(cb: (meetingId: string) => void): () => void
    /** current unfinished words are replayed on subscribe, then updated live (text empty: the partial is over) */
    onPartial(cb: (p: TranscriptPartial) => void): () => void
  }
  /** the person's own notes and the enhanced notes written after the meeting (Markdown) */
  notes: {
    get(meetingId: string): Promise<NoteView>
    /** saves what the person typed (sent without waiting, so a closing window still gets it out) */
    setMine(meetingId: string, md: string, revision: number): Promise<NoteSaveResult>
    /** saves the person's changes to the enhanced notes */
    setEnhanced(meetingId: string, md: string, revision: number): Promise<NoteSaveResult>
    /** final handoff before a renderer closes/reloads; failed text stays in main for retry */
    flushSync(meetingId: string, side: NoteSide, md: string, revision: number): NoteSaveResult
    /** graceful quit asks the live editor to flush its last debounced edit */
    onFlushRequest(cb: (closing: boolean) => Promise<boolean>): () => void
    /** the open note kept its unsaved edits over notes written again for new people */
    keptEdits(meetingId: string): void
    dismissPeopleChange(meetingId: string, membership: string): Promise<void>
    /** writes the enhanced notes again */
    writeAgain(meetingId: string, note?: string): Promise<void>
    stop(meetingId: string): Promise<void>
    /** status, the draft as it is written, and the saved notes; returns the way to stop listening */
    onChange(cb: (v: NoteView) => void): () => void
  }
  share: {
    /** opens the Mac share menu for the public Verbatim website, anchored in renderer CSS pixels */
    appLink(x: number, y: number): Promise<boolean>
    /** puts the notes or the transcript on the clipboard as text and HTML; nothing: there was nothing to copy */
    copy(meetingId: string, what: 'notes' | 'transcript', side: 'mine' | 'enhanced'): Promise<'copied' | 'nothing' | 'failed'>
    /** asks where to save a Markdown file, then writes it */
    save(meetingId: string, side: 'mine' | 'enhanced'): Promise<'saved' | 'cancelled' | 'failed'>
    /** clinical: an unsigned draft was copied, with its warning line (feature 003) */
    onUnreviewedCopied(fn: (meetingId: string) => void): () => void
  }
  /** every meeting in one file and back (Settings): import adds the ones that are not here, never changes one that is */
  /** AI apps on this Mac reading meetings through MCP (Settings) */
  mcp: {
    status(): Promise<McpStatus>
    set(on: boolean): Promise<McpStatus>
    setChanges(on: boolean): Promise<McpStatus>
    onClients(fn: (clients: string[]) => void): () => void
  }
  /** Settings → iPhone: pairing the iPhone app with this computer over the local network; null when it isn't running */
  companion: {
    openNetworkSettings(): Promise<void>
    status(): Promise<CompanionStatus | null>
    /** ok: false when it couldn't (the status says why when it knows: keychain, listen) */
    startPairing(): Promise<{ ok: boolean; status: CompanionStatus | null }>
    cancelPairing(): Promise<CompanionStatus | null>
    unpair(): Promise<CompanionStatus | null>
    onStatus(fn: (s: CompanionStatus) => void): () => void
  }
  updates: {
    status(): Promise<UpdateStatus>
    set(on: boolean): Promise<UpdateStatus>
    /** the result arrives through onStatus */
    check(): Promise<void>
    /** quits, installs the downloaded version and reopens; false while recording or with nothing downloaded */
    restart(): Promise<boolean>
    /** hides this version in the title bar until the app restarts; installation is unchanged */
    later(): Promise<void>
    onStatus(fn: (s: UpdateStatus) => void): () => void
  }
  /** Settings → Backup: a copy of each meeting in a folder */
  autoExport: {
    get(): Promise<AutoExportState>
    /** on without a folder asks for one; cancelled stays off */
    set(on: boolean): Promise<AutoExportState>
    choose(): Promise<AutoExportState>
    open(): Promise<void>
    /** answers "Also save your earlier meetings?": true saves them now */
    earlier(save: boolean): Promise<{ saved: number; failed: boolean }>
    onState(fn: (s: AutoExportState) => void): () => void
    onProgress(fn: (p: { done: number; total: number }) => void): () => void
  }
  granola: {
    connect(importAfterSignIn?: boolean): Promise<void>
    disconnect(): Promise<void>
    importConnected(): Promise<void>
    cancelConnect(): Promise<void>
    cancel(): Promise<void>
    offer(): Promise<boolean>
    dismiss(): Promise<void>
    status(): Promise<import('./granola').GranolaStatus>
    list(key?: string): Promise<void>
    remove(): Promise<void>
    importApi(): Promise<void>
    importCsv(text: string): Promise<void>
    onChange(cb: () => void): () => void
  }
  backup: {
    /** import waits while a meeting records */
    status(): Promise<{ recording: boolean }>
    /** asks where to save, then writes the zip */
    export(): Promise<{ ok: true; meetings: number } | { ok: false; error: 'cancelled' | 'failed' } | { ok: false; error: 'unsaved'; meetingId: string }>
    /** asks for a backup, then adds what is new in it */
    import(): Promise<{ ok: true; added: number; skipped: number } | { ok: false; error: 'cancelled' | 'recording' | 'newer' | 'invalid' | 'failed' }>
    /** the file just exported, in Finder */
    show(): void
  }
  /** a meeting's recording, played at verbatim-audio://<meetingId>/<track> */
  audioUpload: {
    pick(): Promise<AudioUploadFile | null>
    inspect(token: string): Promise<number>
    start(token: string, title: string, at: number): Promise<void>
    cancel(token: string): Promise<void>
    onStatus(cb: (token: string, status: AudioUploadStatus) => void): () => void
  }
  audio: {
    delete(id: string): Promise<DeleteRecordingResult>
    onDeleted(cb: (id: string) => void): () => void
    /** the tracks there are to play, once the recording is finished (none while it records) */
    tracks(meetingId: string): Promise<Array<'me' | 'them'>>
    /** every microphone, the one chosen (null: Auto) and the one in use; while recording, what the recorder uses */
    mics(): Promise<MicsView>
    /** records with this mic from now on (null: Auto), the meeting being recorded too; remembered for the next one */
    setMic(id: string | null): Promise<boolean>
    /** the mic in use changed while recording; fellBack: the chosen one went away and Auto took over */
    onMics(fn: (e: { fellBack: boolean }) => void): () => void
  }
  /** questions about one meeting, answered by the notes model from its transcript and notes */
  chat: {
    get(meetingId: string): Promise<ChatView>
    /** asks; the answer streams in through onChange */
    ask(meetingId: string, question: string): Promise<void>
    /** stops the answer being written, keeping what is there */
    stop(meetingId: string): void
    /** forgets the meeting's chat */
    clear(meetingId: string): Promise<void>
    onChange(cb: (v: ChatView) => void): () => void
  }
  /** questions across every meeting, in saved conversations (the Chat page) */
  conversations: {
    waitsForMeeting(): Promise<boolean>
    onRecordingWait(cb: (waiting: boolean) => void): () => void
    /** newest first */
    list(): Promise<ConversationSummary[]>
    current(chips: ContextChip[], fresh?: boolean): Promise<string>
    context(id: string, chips: ContextChip[]): Promise<void>
    removeContext(id: string, chip: ContextChip): Promise<void>
    draft(id: string, text: string): Promise<void>
    targets(query: string): Promise<ContextTarget[]>
    get(id: string): Promise<ConversationView | null>
    /** id null starts a new conversation; resolves to its id once the question is saved (null for an invalid request), or the active recording wait. The answer streams in through onChange */
    ask(id: string | null, question: string): Promise<string | null | { waitsForMeeting: true } | { waitsForTranscript: true }>
    /** a conversation about one meeting opened: its meeting is read into the model ahead of a question */
    warm(id: string): void
    stop(id: string): void
    rename(id: string, title: string): Promise<void>
    delete(id: string): Promise<void>
    onChange(cb: (v: ConversationView) => void): () => void
    onList(cb: (l: ConversationSummary[]) => void): () => void
  }
  /** the Mac's calendar: what is still to come today and tomorrow */
  calendar: {
    /** status: any calendar at all; systemStatus: the Mac's own calendars, apart from calendar links. link: a calendar link (removable) */
    list(): Promise<{ status: CalendarStatus; systemStatus?: CalendarStatus; calendars: (CalendarSource & { enabled: boolean; link?: boolean })[]; hideEventsWithoutCallLink: boolean }>
    setEnabled(id: string, enabled: boolean): Promise<boolean>
    setHideWithoutLink(hide: boolean): Promise<boolean>
    onChange(cb: () => void): () => void
    comingUp(): Promise<{ status: CalendarStatus; events: CalEvent[] }>
    /** not asked yet: asks; turned off: opens the Mac's settings */
    connect(): Promise<CalendarStatus>
    /** the events on the day of this time, earliest first (none without Calendar access) */
    day(at: number, purpose?: 'link-event'): Promise<{ status: CalendarStatus; events: AgendaEvent[]; unavailable?: string[] }>
    /** Windows and Linux: the calendar links connected (never their addresses) */
    links(): Promise<CalendarLinkInfo[]>
    /** connect a private calendar address; why not when it can't be */
    addLink(url: string): Promise<{ ok: true; id: string; name: string } | { ok: false; error: 'bad-url' | 'unreachable' | 'not-calendar' | 'public-address' | 'too-big' }>
    removeLink(id: string): Promise<boolean>
  }
  /** what Verbatim may use: read it, ask for it (the Mac's own prompt), or open its pane of System Settings */
  permissions: {
    status(): Promise<PermissionStatus>
    request(kind: PermissionKind): Promise<Access>
    open(kind: PermissionKind): Promise<void>
    /** quit and open Verbatim again, for a permission the Mac applies only then; false while recording */
    relaunch(): Promise<boolean>
  }
  /** first run: the intro and the questions still to ask (none once answered or put off); home's Finish setup after */
  onboarding: {
    plan(): Promise<OnboardingPlan>
    /** the intro was read or skipped: never shown again */
    introSeen(): Promise<void>
    done(): Promise<void>
    /** what home's Finish setup lists now (empty: nothing missing, or put away) */
    nudge(): Promise<MissingPermission[]>
    /** put Finish setup away until something else goes missing */
    dismissNudge(): Promise<void>
    restoreNudge(): Promise<void>
  }
  settings: {
    /** myName: what the person is called in meetings (their Mac's full name, macName, when they never changed it) */
    setDetectMeetingsAutomatically(on: boolean): Promise<void>
    get(): Promise<{ detectMeetingsAutomatically: boolean; theme: Theme; openAtLogin: boolean; showInMenuBar: boolean; showNextMeeting: boolean; showRecordingPill: boolean; appVisibility: AppVisibility; /** the language picked; '' follows the Mac */ language: string; /** the language in use */ locale: string; /** the Mac's language, among Verbatim's */ systemLocale: string; myName: string; macName: string; /** a recording stops by itself when its call ends (off: ask first) */ stopWhenCallEnds: boolean; recordingReminder: boolean; liveTranscript: boolean; transcriptionTiming: TranscriptionTiming; summaryTiming: SummaryTiming; includeRecordingCredit: boolean; keepRecordings: boolean; /** personal jargon, spelled as typed */ jargon: string[]; /** the language people speak in meetings */ spoken: import('./spoken').Spoken; /** default summary language; '' follows the meeting */ summaryLanguage: string }>
    /** blank goes back to the Mac's full name */
    setName(name: string): Promise<void>
    setTheme(v: Theme): Promise<void>
    setOpenAtLogin(on: boolean): Promise<void>
    setShowInMenuBar(on: boolean): Promise<void>
    setShowNextMeeting(on: boolean): Promise<void>
    setShowRecordingPill(on: boolean): Promise<void>
    setAppVisibility(choice: AppVisibility): Promise<void>
    setStopWhenCallEnds(on: boolean): Promise<void>
    setLiveTranscript(on: boolean): Promise<void>
    setTranscriptionTiming(value: TranscriptionTiming): Promise<void>
    setSummaryTiming(value: SummaryTiming): Promise<void>
    setRecordingReminder(on: boolean): Promise<void>
    setIncludeRecordingCredit(on: boolean): Promise<void>
    setKeepRecordings(on: boolean): Promise<void>
    /** saves the whole list; gives back what was kept */
    setJargon(terms: string[]): Promise<string[]>
    /** the interface language ('' follows the Mac); gives back the one now in use */
    setLanguage(id: string): Promise<string>
    setSummaryLanguage(id: string): Promise<void>
    /** every window hears the language change, wherever it was picked */
    onLanguage(cb: (locale: string) => void): () => void
    /** English only or Multi-language: the meeting being recorded and the next ones */
    setSpoken(v: import('./spoken').Spoken): Promise<void>
  }
  /** finds meetings by date, title, attendees, folders, transcript and notes; nothing typed: the latest. folder: only the meetings in it */
  search: { query(q: string, folder?: string, people?: Person[]): Promise<SearchResult[]>; people(): Promise<Person[]> }
  /** named folders of meetings; a meeting can be in several, and deleting a folder keeps its meetings */
  folders: {
    suggestion(meetingId: string): Promise<Folder | null>
    dismissSuggestion(meetingId: string): Promise<void>
    list(): Promise<Folder[]>
    /** All folder IDs in sidebar order. Rejects incomplete or stale lists. */
    reorder(ids: string[]): Promise<boolean>
    /** the folders this meeting is in */
    of(meetingId: string): Promise<Folder[]>
    /** undefined for a blank name */
    create(name: string, appearance?: FolderAppearance): Promise<Folder | undefined>
    appearance(id: string, appearance: FolderAppearance): Promise<boolean>
    rename(id: string, name: string): Promise<void>
    delete(id: string): Promise<void>
    meetingChoices(id: string): Promise<FolderMeetingChoice[]>
    addMany(id: string, meetingIds: string[]): Promise<boolean>
    add(id: string, meetingId: string): Promise<void>
    remove(id: string, meetingId: string): Promise<void>
    onChange(cb: () => void): () => void
  }
  sidebar: {
    /** null while the main window is not ready for workspace actions */
    setOpen(open: boolean | null): void
    onToggle(cb: () => void): () => void
  }
  nav: {
    takeAsk(): Promise<boolean>
    onAsk(cb: () => void): () => void
    /** shows a page in this window: '' for home, /note/<id> */
    go(route: string): void
    /** the page the app was last told to show, e.g. /note/<id>; empty for home */
    current(): Promise<string>
    onGo(cb: (route: string, resumeRequested?: boolean) => void): () => void
  }
}

/** First-run setup: the models this Mac needs. Ready (recording works) once the speech model is in place; the notes models keep downloading after. */
export type SetupState = {
  phase: 'checking' | 'downloading' | 'ready' | 'error'
  /** 0 to 1 over what ready waits for */
  fraction: number
  message?: string
  /** clinical first-run setup (feature 006): why it failed, as a reason code IT can act on */
  reason?: import('./setup').ReasonCode
  /** the same for the first notes model's download */
  notesReason?: import('./setup').ReasonCode
  /** feature 007: the voice models' download failed (it keeps being tried); grouping by voice waits for them */
  voicesError?: string
  voicesReason?: import('./setup').ReasonCode
  /** Speech is ready, but the first notes-model download failed. Recording and transcription still work. */
  notesError?: string
  /** First notes-model progress (0 to 1), retained on failure until retry or completion. */
  notesFraction?: number
  /** Size of the first notes model; ETA is absent until the downloader has an estimate. */
  notesTotalBytes?: number
  notesEtaSec?: number
  /** The first notes model is still downloading after ready, on every system. */
  notesDownloading?: boolean
  /** The better notes model downloads separately while the first one remains usable. */
  notesUpgradeDownloading?: boolean
  notesUpgradeFraction?: number
  notesUpgradeTotalBytes?: number
  notesUpgradeEtaSec?: number
  notesUpgradeError?: string
  /** Catalog size, present only on computers with a separate better model. */
  notesUpgradeBytes?: number
  /** The first model is ready; the embedding download is finishing before the upgrade starts. */
  notesUpgradePending?: boolean
  notesUpgradeSkipped?: boolean
  notesUpgradeInstalled?: boolean
  notesUpgradeChanging?: boolean
  /** Restoring the smaller model before removal; the better model remains usable. */
  notesRestoreFraction?: number
  notesRestoreTotalBytes?: number
  notesRestoreEtaSec?: number
}

export type { Meeting, Person, Segment, SnippetPart, Folder } from '../main/store'
export type { CalEvent, CalendarSource, CalendarStatus } from '../main/calendar'
/** Calendar occurrence with its saved note, if one exists. No inferred or sample meetings. */
export type AgendaEvent = CalEvent & { note?: { id: string; state: Meeting['state']; source?: string } }
/** Start notes: the meeting's id, or why it didn't start (gone: the event left the calendar) */
export type ConsentPersonInput = { role: 'patient' | 'carer' | 'interpreter' | 'student' | 'other'; consented: boolean; method: 'verbal' | 'written' }
/** consent: the clinical edition is asking for consent first (specs/002); recording starts once it is saved */
export type StartResult = { id: string; alreadyRecording?: true; resumeRequested?: true } | { error: 'gone' | 'failed' | 'consent' }
/** one meeting found: parts is a piece of its notes or transcript, hit on the words matched */
export type SearchResult = {
  meetingId: string; title: string; startedAt: number; attendees: Person[]; folder?: Pick<Folder, 'id' | 'name' | 'color'>
  preview: string; parts: SnippetPart[]; confident?: boolean
}

/**
 * Where a meeting's enhanced notes are: idle (none yet, the meeting may still be on), waiting (for the transcript or
 * the model), writing (draft streaming in), done (enhanced saved), failed, or empty (nothing was said or typed)
 */
/** failed: the folder couldn't be written last time (tried again on the next change) */
export type AutoExportState = { on: boolean; folder: string | null; failed: boolean; offerEarlier: boolean }
export type NoteStatus = 'idle' | 'waiting' | 'writing' | 'done' | 'failed' | 'empty' | 'stopped'
export type NoteSide = 'mine' | 'enhanced'
export type NoteSaveResult = { revision: number; status: 'saved' | 'failed'; retained?: boolean; reason?: 'too-long' }
export type NoteView = {
  meetingId: string; mine: string; enhanced: string | null; edited: boolean; status: NoteStatus; draft: string
  /** a long meeting is read in parts before the notes are written: which one */
  part?: { part: number; of: number }
  /** Windows and Linux: waiting while the notes model loads (it can take a while there) */
  step?: 'loading'
  /** Show the notice for a changed attendee list until this membership is dismissed. */
  peopleChanged: boolean
  /** the notes were just written again (for new people): what they replaced, so an open editor with no edits since takes them */
  rewrittenFrom?: string
  /** My notes were just changed from the iPhone: what they replaced, so an open editor with no edits since takes them */
  mineFrom?: string
  /** latest acknowledged edit revision on each side; failed text is retained in main and overlaid above */
  saves?: Partial<Record<NoteSide, NoteSaveResult>>
}

/** The words of a chunk still being spoken, read quickly: shown at once in a lighter style, replaced by the final line */
/**
 * What one side said that is not in a final line yet (one per track, replaced each time; text empty: nothing).
 * words: the same on meeting time, so a final line that arrives can take its own words away at once.
 */
export type TranscriptPartial = { meetingId: string; track: 'me' | 'them'; startMs: number; text: string; words?: LiveWord[] }

/** What the small card at the top right of the screen shows */
export type PromptView =
  | { kind: 'start'; key: string; app: string | null; /** the event's title; empty when there is none */ title: string }
  | { kind: 'stop'; meetingId: string; title: string }
export type PromptAction = 'take-notes' | 'close' | 'stop' | 'keep-going'

/** A microphone on this Mac: its Core Audio UID, its name, and whether the Mac uses it now (Auto records with that one) */
export type MicDevice = { id: string; name: string; isDefault: boolean }
/** The mic picker: the mics, the chosen one (null: Auto), the name in use, and the default's name for Auto */
export type MicsView = { devices: MicDevice[]; choice: string | null; using: string | null; defaultName: string | null }

/** What the recording widget shows: recording (time, hints) or the card after stopping */
export type MicState = 'on' | 'muting' | 'off' | 'unmuting' | 'still-off' | 'unconfirmed' | 'restoring-off'
export const micIsOff = (state?: MicState) => state === 'off' || state === 'still-off' || state === 'unmuting' || state === 'restoring-off'
export const micPendingAction = (state?: MicState) => state === 'restoring-off' ? 'muting' : state === 'muting' || state === 'unmuting' ? state : undefined

export type WidgetView = {
  transcriptionManual?: boolean; transcriptionDeferred?: boolean
  micState?: MicState
  kind: 'recording' | 'captured'
  paused?: true
  meetingId: string
  title: string
  /** time recorded as of `at` (main's clock); the page counts on from there while recording */
  elapsedMs: number
  at: number
  note: { tone: 'hint' | 'hiccup'; text: string; /** which warning a hint is for */ code?: 'no-mic' | 'no-system-audio'; missingAudio?: ('mic' | 'systemAudio')[] } | null
  /** the recording stopped because the audio helper kept failing */
  crashed: boolean
  /** the recording stopped by itself because the call ended */
  callEnded?: true
}

/** One question about a meeting and its answer: waiting (for the model), answering (streaming), done, stopped (by the person), failed */
export type ChatTurn = { id: number; question: string; answer: string; status: 'waiting' | 'answering' | 'done' | 'stopped' | 'failed' }
export type ChatView = {
  meetingId: string; turns: ChatTurn[]
  /** a Mac with little memory is recording: answers wait for the meeting to end */
  waitsForMeeting: boolean
  /** the first run is still downloading the notes model: answers wait for it */
  waitsForModel: boolean
}

/** [n] in the answer. atMs is the transcript position (null: notes); older saved sources have no excerpt. */
export type LibrarySource = {
  n: number; meetingId: string; title: string; startedAt: number; atMs: number | null; excerpt?: string
  /** Actual chunk segments and the note's stable speaker order; absent on older saved answers. */
  transcript?: { lines: Array<{ text: string; track: 'me' | 'them'; speaker: string | null; startMs: number }>; speakers: string[] }
}

/** One question across meetings and its answer as it is written; sources: what [1], [2]… in the answer point to */
/** what an answer is doing before its first words: the model loading, searching meetings, or reading what it found */
export type AskStep = { kind: 'loading' | 'searching' | 'reading'; title?: string; meetings?: number }
export type ConversationTurn = { id: number; question: string; answer: string; scope?: ContextTarget[]; status: ChatTurn['status']; sources: LibrarySource[]; step?: AskStep }
export type ConversationView = {
  waitsForTranscript?: boolean
  id: string; title: string; chips: ContextTarget[]; draft: string; draftChips: ContextTarget[]; firstChips: ContextTarget[] | null; turns: ConversationTurn[]
  /** a Mac with little memory is recording: answers wait for the meeting to end */
  waitsForMeeting: boolean
  /** the first run is still downloading the notes model: answers wait for it */
  waitsForModel: boolean
}
/** a saved conversation in the Chat page's list */
export type ConversationSummary = { id: string; title: string; updatedAt: number; chips: ContextTarget[]; draft: string }

/** enabled: in Settings. clients: apps connected now. command: the program to give an AI app */
/** changes: AI apps may also change meetings, notes and a few settings (off unless turned on) */
export type McpStatus = { enabled: boolean; changes: boolean; clients: string[]; command: string }
/** Settings → Updates. available: this build updates itself (not in development or a preview); next: the version found */
export type UpdateStatus = { version: string; available: boolean; on: boolean; state: 'idle' | 'checking' | 'latest' | 'downloading' | 'ready' | 'error'; next?: string; dismissed?: boolean }

/** one marker of a clinical draft (L3, N2): the transcript line or typed-note piece it cites */
export type LetterKind = 'gp' | 'referrer' | 'discharge'
export type LetterView = {
  id: string; meetingId: string; kind: LetterKind; addressee: string; layoutVersion: string; form: 'assembled' | 'prose'
  body: string; edited: boolean; omitted: number; createdAt: number; signedAt: number | null; signedBy: string | null; revision: number
  /** a prose version is being written */
  writing: boolean
}
/** a letter chip: the note section and statement, and through the note's own markers the transcript lines */
export type LetterSourceView = { marker: string; section: string; text: string; lines: DraftSourceView[] }
export type DraftSourceView = { marker: string; text: string; role: string | null; startMs: number | null }

export type RoleChoice = { role: 'clinician' | 'patient' | 'other' | 'unassigned'; otherRole?: 'carer' | 'family' | 'interpreter' | 'student' | 'other' }
/** a line's role: mic (two tracks, certain), suggested (the model guessed), confirmed (the clinician said) */
export type LineRoleView = RoleChoice & { segmentId: number; speakerKey: string; status: 'mic' | 'suggested' | 'confirmed'
  /** feature 007: 1…6, null = grouping could not place it, absent = not grouped */
  voice?: number | null
  /** feature 007: false → placed without confidence (FR-008) */
  confident?: boolean
  /** feature 007: the label of the voice itself (absent: the voice is not labelled) */
  voiceRole?: RoleChoice & { status: 'suggested' | 'confirmed' } }

/** feature 007: a consultation's voice grouping */
export type VoicesState = 'waiting' | 'running' | 'done' | 'failed' | 'cancelled' | 'unavailable'
export type VoicesReason = 'no-model' | 'model-unverified' | 'no-recording' | 'helper-failed' | 'cancelled' | 'timeout' | 'asr-lag'
/** state absent: never grouped. canGroup: "Group voices" would start now */
export type VoicesStatus = { state?: VoicesState; progress: number; reason?: VoicesReason; voices?: number; matched?: boolean; canGroup: boolean }
export type VoicesEvent = { meetingId: string; state: VoicesState; progress: number }

/** feature 006: what the setup screen shows */
export type SetupView = {
  record: import('./setup').SetupRecord
  next: SetupStepId | null
  /** finished (Finish pressed) and nothing required has failed since: recording may start */
  complete: boolean
  buildKind: import('./edition').BuildKind
  /** the name the field starts with: the Mac's full name where the computer has one, else empty */
  suggestedName: string
  /** a check is running now */
  checking?: SetupStepId
}
export type SetupStepId = import('./setup').SetupStepId
export type PolicySource = 'department' | 'default'
export type PolicyView = {
  path: string
  found: boolean
  valid: boolean
  problems: string[]
  settings: Array<{ key: string; label: string; value: string; source: PolicySource }>
}
