export type ShiftKind = string;

export type ShiftType = { id: string; name: string; color: string; hours: number; counts: boolean };

export const TYPE_COLORS = ['#c98a12', '#3b4a7a', '#2f7d57', '#7a4e8c', '#2c7c93', '#a23b5a', '#5f6b34', '#6b6b76'];

export function defaultTypes(): ShiftType[] {
    return [
        { id: 'day', name: 'نهار', color: '#c98a12', hours: 12, counts: true },
        { id: 'night', name: 'ليل', color: '#3b4a7a', hours: 12, counts: true },
        { id: 'off', name: 'راحة', color: '#2f7d57', hours: 0, counts: false },
        { id: 'tamin', name: 'تأمين', color: '#7a4e8c', hours: 0, counts: false },
        { id: 'leave', name: 'إجازة', color: '#2c7c93', hours: 0, counts: false },
    ];
}

export function typesOf(r: Rota): ShiftType[] {
    return r.types && r.types.length > 0 ? r.types : defaultTypes();
}

export function typeOf(r: Rota, id: string): ShiftType {
    const found = typesOf(r).filter((t) => t.id === id)[0];
    return found || { id, name: id, color: '#6b6b76', hours: 0, counts: false };
}

export function typeName(r: Rota, id: string): string {
    return typeOf(r, id).name;
}

export function cycleOf(r: Rota): string[] {
    if (r.cycle && r.cycle.length > 0) return r.cycle;
    const out: string[] = [];
    for (let i = 0; i < r.dayCount; i += 1) out.push('day');
    for (let i = 0; i < r.nightCount; i += 1) out.push('night');
    for (let i = 0; i < r.offCount; i += 1) out.push('off');
    return out.length > 0 ? out : ['day'];
}

export type Rota = {
    dayCount: number;
    nightCount: number;
    offCount: number;
    shiftHours: number;
    dayStartHour: number;
    anchorDate: string; // YYYY-MM-DD, local calendar date
    anchorIndex: number; // 0-based position in the cycle on the anchor date
    reminderMinutes: number | null; // reserved for a later reminder feature
    reminderHour?: number; // legacy
    reminderEnabled?: boolean; // legacy
    dayAlarmHour?: number; // alarm time on day-shift days
    nightAlarmHour?: number; // alarm time on night-shift days
    alarmEnabled?: boolean;
    alarms?: Alarm[];
    theme?: 'dark' | 'amoled' | 'light';
    themePicked?: boolean;
    dynamic?: boolean; // colours pulled from the wallpaper
    autoUpdate?: boolean; // download in the background, one quiet install notification
    types?: ShiftType[];
    cycle?: string[];
    overrides?: Record<string, ShiftKind>; // per-day changes on top of the cycle
    marks?: Record<string, DayMark>; // legacy: absence/leave marks
    states?: Record<string, DayState>; // legacy per-day overrides
    log?: Record<string, Record>; // what he recorded for each day
};

export type MarkKind = 'absent' | 'leave';
export type DayState = 'tamin' | 'leave';
export type Choice = 'work' | 'tamin' | 'rest' | 'leave' | 'day' | 'night' | 'off';
export type Record = { choice: Choice; at: number };

export type Alarm = { id: string; h: number; m: number; target: 'day' | 'night' | 'all'; enabled: boolean };

export function defaultAlarms(): Alarm[] {
    return [
        { id: 'a1', h: 6, m: 0, target: 'day', enabled: true },
        { id: 'a2', h: 18, m: 0, target: 'night', enabled: true },
    ];
}

/** The next time this alarm will ring, or null if no matching day is ahead. */
export function nextFiring(r: Rota, alarm: Alarm, now: Date = new Date()): Date | null {
    const today = toISO(now);
    for (let i = 0; i < 60; i += 1) {
        const iso = addDaysISO(today, i);
        const k = kindOfIndex(r, indexAt(r, iso));
        if (alarm.target !== 'all' && k !== alarm.target) continue;
        const d = fromISO(iso);
        const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), alarm.h, alarm.m, 0, 0);
        if (at.getTime() > now.getTime()) return at;
    }
    return null;
}

export function clockLabel(h: number, m: number): string {
    const suffix = h < 12 ? 'ص' : 'م';
    const twelve = h % 12 === 0 ? 12 : h % 12;
    return `${twelve}:${pad(m)} ${suffix}`;
}

export type DayMark = { kind: MarkKind; note?: string };

export const STORAGE_KEY = 'wardeya.settings.v1';

export function pad(n: number): string {
    return n < 10 ? `0${n}` : String(n);
}

export function toISO(d: Date): string {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromISO(iso: string): Date {
    const [y, m, d] = iso.split('-').map((v) => parseInt(v, 10));
    return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function startOfDay(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

export function daysBetween(aISO: string, bISO: string): number {
    const a = fromISO(aISO).getTime();
    const b = fromISO(bISO).getTime();
    return Math.round((b - a) / 86400000);
}

export function addDaysISO(iso: string, n: number): string {
    const d = fromISO(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
}

export function cycleLength(r: Rota): number {
    return Math.max(1, cycleOf(r).length);
}

export function indexAt(r: Rota, dateISO: string): number {
    const n = cycleLength(r);
    const diff = daysBetween(r.anchorDate, dateISO);
    const idx = ((r.anchorIndex + diff) % n + n) % n;
    return idx;
}

export function kindOfIndex(r: Rota, idx: number): ShiftKind {
    const cycle = cycleOf(r);
    const n = cycle.length;
    return cycle[((idx % n) + n) % n] || 'day';
}

export function kindAt(r: Rota, dateISO: string): ShiftKind {
    const override = r.overrides ? r.overrides[dateISO] : undefined;
    if (override) return override;
    return kindOfIndex(r, indexAt(r, dateISO));
}

export function isOverridden(r: Rota, dateISO: string): boolean {
    return Boolean(r.overrides && r.overrides[dateISO]);
}

export function markOf(r: Rota, dateISO: string): DayMark | null {
    const m = r.marks ? r.marks[dateISO] : undefined;
    if (!m) return null;
    if (m.kind !== 'absent' && m.kind !== 'leave') return null;
    return m;
}

export function withMark(r: Rota, dateISO: string, mark: DayMark | null): Rota {
    const next: Record<string, DayMark> = { ...(r.marks || {}) };
    if (mark === null) delete next[dateISO];
    else next[dateISO] = mark;
    return { ...r, marks: next };
}

/** His per-day change, if he made one. The rota supplies everything else. */
export function recordAt(r: Rota, dateISO: string): Record | null {
    const rec = r.log ? r.log[dateISO] : undefined;
    if (rec) return rec;
    const chosen = r.states ? r.states[dateISO] : undefined;
    if (chosen === 'tamin' || chosen === 'leave') return { choice: chosen, at: 0 };
    const legacy = markOf(r, dateISO);
    if (legacy && legacy.kind === 'leave') return { choice: 'leave', at: 0 };
    const over = r.overrides ? r.overrides[dateISO] : undefined;
    if (over === 'tamin') return { choice: 'tamin', at: 0 };
    return null;
}

export function overrideAt(r: Rota, dateISO: string): DayState | null {
    const rec = recordAt(r, dateISO);
    if (!rec) return null;
    if (rec.choice === 'tamin' || rec.choice === 'leave') return rec.choice;
    return null;
}

export function withRecord(r: Rota, dateISO: string, choice: Choice | null): Rota {
    const next: Record<string, Record> = { ...(r.log || {}) };
    if (choice === null) delete next[dateISO];
    else next[dateISO] = { choice, at: Date.now() };
    return { ...r, log: next };
}

export function choiceLabel(choice: string, r?: Rota): string {
    if (choice === 'work') return 'شغل زي الدور';
    if (r) return typeName(r, choice === 'rest' ? 'off' : choice);
    if (choice === 'day') return 'نهار';
    if (choice === 'night') return 'ليل';
    if (choice === 'off' || choice === 'rest') return 'راحة';
    if (choice === 'tamin') return 'تأمين';
    return 'إجازة';
}

export type Display = { kind: string; label: string; short: string; overridden: boolean; rotaKind: ShiftKind; color: string };

export function displayAt(r: Rota, dateISO: string): Display {
    const rotaKind = kindOfIndex(r, indexAt(r, dateISO));
    const rec = recordAt(r, dateISO);
    if (rec && rec.choice !== 'work') {
        const id = rec.choice === 'rest' ? 'off' : rec.choice;
        const t = typeOf(r, id);
        return { kind: t.id, label: t.name, short: t.name, overridden: rotaKind !== t.id, rotaKind, color: t.color };
    }
    const t = typeOf(r, rotaKind);
    return { kind: t.id, label: t.name, short: t.name, overridden: false, rotaKind, color: t.color };
}

/** kept for older callers: the state a day shows */
export function stateAt(r: Rota, dateISO: string): ShiftKind | DayState {
    return displayAt(r, dateISO).kind;
}

export function isChosen(r: Rota, dateISO: string): boolean {
    return Boolean(r.states && r.states[dateISO]);
}

export function withState(r: Rota, dateISO: string, state: DayState | null): Rota {
    const next: Record<string, DayState> = { ...(r.states || {}) };
    if (state === null) delete next[dateISO];
    else next[dateISO] = state;
    return { ...r, states: next };
}

export function stateLabel(state: DayState): string {
    return state === 'tamin' ? 'تأمين' : 'إجازة';
}

export function stateShort(state: DayState): string {
    return stateLabel(state);
}

/** Days until the shown day type changes, and what it changes to. */
export function untilStateChange(r: Rota, fromISO: string): { days: number; display: Display } {
    const now = displayAt(r, fromISO).kind;
    const span = cycleLength(r) + 1;
    for (let i = 1; i <= span; i += 1) {
        const d = displayAt(r, addDaysISO(fromISO, i));
        if (d.kind !== now) return { days: i, display: d };
    }
    return { days: span, display: displayAt(r, fromISO) };
}

/** Days until the next rest or leave day (0 when today already is one). */
export function daysUntilRest(r: Rota, fromISO: string): number | null {
    const span = cycleLength(r) + 1;
    for (let i = 0; i <= span; i += 1) {
        const d = displayAt(r, addDaysISO(fromISO, i));
        if (d.kind === 'off' || d.kind === 'leave') return i;
    }
    return null;
}

export function markLabel(m: DayMark | null): string {
    if (!m) return '';
    if (m.kind === 'absent') return 'غبت';
    return 'أخدت إجازة';
}

export function markShort(m: DayMark | null): string {
    if (!m) return '';
    return m.kind === 'absent' ? 'غ' : 'إ';
}

export function withOverride(r: Rota, dateISO: string, kind: ShiftKind | null): Rota {
    const next: Record<string, ShiftKind> = { ...(r.overrides || {}) };
    if (kind === null) delete next[dateISO];
    else next[dateISO] = kind;
    return { ...r, overrides: next };
}

export type Window = { start: Date; end: Date; kind: ShiftKind };

/** The working window that starts on this calendar date, or null for a day off. */
export function windowFor(r: Rota, dateISO: string): Window | null {
    const kind = kindAt(r, dateISO);
    if (kind === 'off') return null;
    const base = fromISO(dateISO);
    const startHour = kind === 'day' ? r.dayStartHour : r.dayStartHour + r.shiftHours;
    const start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), startHour, 0, 0, 0);
    const end = new Date(start.getTime() + r.shiftHours * 3600000);
    return { start, end, kind };
}

export function currentWindow(r: Rota, now: Date): Window | null {
    const today = toISO(now);
    for (const offset of [0, -1, -2]) {
        const w = windowFor(r, addDaysISO(today, offset));
        if (w && now.getTime() >= w.start.getTime() && now.getTime() < w.end.getTime()) return w;
    }
    return null;
}

export type NextEvent = { at: Date; kind: ShiftKind; dateISO: string; startsShift: boolean };

/** The next boundary: end of the running shift, or the start of the next working shift. */
export function nextEvent(r: Rota, now: Date): NextEvent {
    const cur = currentWindow(r, now);
    if (cur) {
        const kindAfter = kindAt(r, toISO(cur.end));
        return { at: cur.end, kind: kindAfter, dateISO: toISO(cur.end), startsShift: false };
    }
    const today = toISO(now);
    const span = cycleLength(r) + 2;
    for (let i = 0; i <= span; i += 1) {
        const iso = addDaysISO(today, i);
        const w = windowFor(r, iso);
        if (w && w.start.getTime() > now.getTime()) return { at: w.start, kind: w.kind, dateISO: iso, startsShift: true };
    }
    const fallback = new Date(now.getTime() + 12 * 3600000);
    return { at: fallback, kind: 'day', dateISO: toISO(fallback), startsShift: true };
}

/** The start of the next working shift strictly after now. */
export function nextShiftStart(r: Rota, now: Date): NextEvent {
    const today = toISO(now);
    const span = cycleLength(r) + 2;
    for (let i = 0; i <= span; i += 1) {
        const iso = addDaysISO(today, i);
        const w = windowFor(r, iso);
        if (w && w.start.getTime() > now.getTime()) return { at: w.start, kind: w.kind, dateISO: iso, startsShift: true };
    }
    const fallback = new Date(now.getTime() + 12 * 3600000);
    return { at: fallback, kind: 'day', dateISO: toISO(fallback), startsShift: true };
}

export type Status = {
    kind: ShiftKind;
    todayISO: string;
    current: Window | null;
    todayWindow: Window | null;
    next: NextEvent;
    nextShift: NextEvent;
    msUntilNext: number;
};

export function statusAt(r: Rota, now: Date): Status {
    const todayISO = toISO(now);
    const current = currentWindow(r, now);
    const next = nextEvent(r, now);
    return {
        kind: current ? current.kind : kindAt(r, todayISO),
        todayISO,
        current,
        todayWindow: windowFor(r, todayISO),
        next,
        nextShift: nextShiftStart(r, now),
        msUntilNext: Math.max(0, next.at.getTime() - now.getTime()),
    };
}

export function daysAhead(r: Rota, fromISO: string, count: number): Array<{ iso: string; kind: ShiftKind; index: number }> {
    const out: Array<{ iso: string; kind: ShiftKind; index: number }> = [];
    for (let i = 0; i < count; i += 1) {
        const iso = addDaysISO(fromISO, i);
        out.push({ iso, kind: kindAt(r, iso), index: indexAt(r, iso) });
    }
    return out;
}

export const DEFAULT_ANCHOR_DATE = '2026-01-05'; // starting point before the first-run setup sets a real one

/** How many days (1+) until the day type changes, and what it changes to. */
export function untilKindChange(r: Rota, fromISO: string): { days: number; kind: ShiftKind } {
    const nowKind = kindAt(r, fromISO);
    const span = cycleLength(r) + 1;
    for (let i = 1; i <= span; i += 1) {
        const iso = addDaysISO(fromISO, i);
        const k = kindAt(r, iso);
        if (k !== nowKind) return { days: i, kind: k };
    }
    return { days: span, kind: nowKind };
}

/** Days until the next rest day (0 when today is already a rest day). */
export function daysUntilOff(r: Rota, fromISO: string): number | null {
    const span = cycleLength(r) + 1;
    for (let i = 0; i <= span; i += 1) {
        if (kindAt(r, addDaysISO(fromISO, i)) === 'off') return i;
    }
    return null;
}

export function defaultRota(): Rota {
    return {
        dayCount: 2,
        nightCount: 2,
        offCount: 2,
        shiftHours: 12,
        dayStartHour: 8,
        anchorDate: DEFAULT_ANCHOR_DATE,
        anchorIndex: 0,
        reminderMinutes: null,
        reminderHour: 8,
        reminderEnabled: true,
        dayAlarmHour: 6,
        nightAlarmHour: 18,
        alarmEnabled: true,
        alarms: defaultAlarms(),
        theme: 'dark',
        themePicked: false,
    };
}

export function loadRota(): Rota | null {
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<Rota>;
        if (!parsed || typeof parsed.anchorDate !== 'string') return null;
        const merged = sanitize({ ...defaultRota(), ...parsed } as Rota);
        // nobody had picked a theme yet: land on liquid glass + dark mode
        if (!parsed.themePicked) merged.theme = 'dark';
        return merged;
    } catch (e) {
        return null;
    }
}

export function saveRota(r: Rota): void {
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(r));
    } catch (e) {
        // storage unavailable: the app keeps working for this session
    }
}

function sanitizeOverrides(raw: Record<string, ShiftKind> | undefined): Record<string, ShiftKind> {
    const out: Record<string, ShiftKind> = {};
    if (!raw) return out;
    Object.keys(raw).forEach((k) => {
        const v = raw[k];
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && (v === 'day' || v === 'night' || v === 'off' || v === 'tamin')) out[k] = v;
    });
    return out;
}

function sanitizeAlarms(raw: Alarm[] | undefined): Alarm[] {
    if (!Array.isArray(raw) || raw.length === 0) return defaultAlarms();
    const out: Alarm[] = [];
    raw.slice(0, 24).forEach((a, i) => {
        if (!a || typeof a.h !== 'number' || typeof a.m !== 'number') return;
        out.push({
            id: typeof a.id === 'string' && a.id ? a.id : `a${i + 1}`,
            h: Math.max(0, Math.min(23, Math.round(a.h))),
            m: Math.max(0, Math.min(59, Math.round(a.m))),
            target: a.target === 'night' ? 'night' : a.target === 'all' ? 'all' : 'day',
            enabled: a.enabled !== false,
        });
    });
    return out.length > 0 ? out : defaultAlarms();
}

function sanitizeLog(raw: Record<string, Record> | undefined): Record<string, Record> {
    const out: Record<string, Record> = {};
    if (!raw) return out;
    Object.keys(raw).forEach((k) => {
        const v = raw[k];
        if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
        const ok = ['work', 'tamin', 'rest', 'leave', 'day', 'night', 'off'];
        if (ok.indexOf(v.choice) === -1) return;
        out[k] = { choice: v.choice, at: typeof v.at === 'number' ? v.at : 0 };
    });
    return out;
}

/** Days the rota itself says he is working, from today, for the notification schedule. */
export function workDaysAhead(r: Rota, fromISO: string, count: number): string[] {
    const out: string[] = [];
    for (let i = 0; i < count; i += 1) {
        const iso = addDaysISO(fromISO, i);
        const k = kindOfIndex(r, indexAt(r, iso));
        if (k === 'day' || k === 'night') out.push(iso);
    }
    return out;
}

/** The coming work days with their rota kind, for the native alarm scheduler. */
export function alarmDaysAhead(r: Rota, fromISO: string, count: number): Array<{ d: string; k: string; l: string }> {
    const out: Array<{ d: string; k: string; l: string }> = [];
    for (let i = 0; i < count; i += 1) {
        const iso = addDaysISO(fromISO, i);
        const k = kindOfIndex(r, indexAt(r, iso));
        out.push({ d: iso, k, l: typeName(r, k) });
    }
    return out;
}

/** Everything he recorded, newest first. */
export function logEntries(r: Rota): Array<{ iso: string; choice: Choice; at: number }> {
    const log = r.log || {};
    return Object.keys(log)
        .filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k))
        .map((k) => ({ iso: k, choice: log[k].choice, at: log[k].at || 0 }))
        .sort((a, b) => (a.iso < b.iso ? 1 : -1));
}

function sanitizeStates(raw: Record<string, DayState> | undefined): Record<string, DayState> {
    const out: Record<string, DayState> = {};
    if (!raw) return out;
    Object.keys(raw).forEach((k) => {
        const v = raw[k];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
        if (v === 'tamin' || v === 'leave') out[k] = v;
    });
    return out;
}

function sanitizeMarks(raw: Record<string, DayMark> | undefined): Record<string, DayMark> {
    const out: Record<string, DayMark> = {};
    if (!raw) return out;
    Object.keys(raw).forEach((k) => {
        const v = raw[k];
        if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
        if (v.kind !== 'absent' && v.kind !== 'leave') return;
        const note = typeof v.note === 'string' ? v.note.slice(0, 120) : undefined;
        out[k] = note ? { kind: v.kind, note } : { kind: v.kind };
    });
    return out;
}

function sanitizeTypes(raw: ShiftType[] | undefined): ShiftType[] {
    const list = (raw || []).filter((t) => t && typeof t.id === 'string' && /^[a-z0-9_-]{1,24}$/i.test(t.id));
    const seen: Record<string, boolean> = {};
    const out: ShiftType[] = [];
    list.forEach((t) => {
        if (seen[t.id]) return;
        seen[t.id] = true;
        out.push({
            id: t.id,
            name: typeof t.name === 'string' && t.name.trim() ? t.name.trim().slice(0, 18) : t.id,
            color: /^#[0-9a-fA-F]{6}$/.test(t.color) ? t.color : TYPE_COLORS[out.length % TYPE_COLORS.length],
            hours: Math.max(0, Math.min(24, Math.round(typeof t.hours === 'number' ? t.hours : 0))),
            counts: t.counts === true,
        });
    });
    return out.length > 0 ? out : defaultTypes();
}

function sanitizeCycle(raw: string[] | undefined, types: ShiftType[] | undefined): string[] {
    const ids: Record<string, boolean> = {};
    (types && types.length ? types : defaultTypes()).forEach((t) => { ids[t.id] = true; });
    const list = (raw || []).filter((id) => typeof id === 'string' && ids[id]);
    return list.length > 0 ? list.slice(0, 60) : ['day', 'day', 'night', 'night', 'off', 'off'];
}

export function sanitize(r: Rota): Rota {
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)));
    const dayCount = clamp(r.dayCount, 0, 14);
    const nightCount = clamp(r.nightCount, 0, 14);
    const offCount = clamp(r.offCount, 0, 14);
    const total = dayCount + nightCount + offCount;
    return {
        dayCount,
        nightCount,
        offCount: total === 0 ? 1 : offCount,
        shiftHours: clamp(r.shiftHours, 1, 24),
        dayStartHour: clamp(r.dayStartHour, 0, 23),
        anchorDate: /^\d{4}-\d{2}-\d{2}$/.test(r.anchorDate) ? r.anchorDate : toISO(new Date()),
        anchorIndex: clamp(r.anchorIndex, 0, Math.max(0, (total === 0 ? 1 : total) - 1)),
        reminderMinutes: r.reminderMinutes == null ? null : clamp(r.reminderMinutes, 0, 600),
        reminderHour: clamp(typeof r.reminderHour === 'number' ? r.reminderHour : 8, 0, 23),
        reminderEnabled: r.reminderEnabled !== false,
        dayAlarmHour: clamp(typeof r.dayAlarmHour === 'number' ? r.dayAlarmHour : 6, 0, 23),
        nightAlarmHour: clamp(typeof r.nightAlarmHour === 'number' ? r.nightAlarmHour : 18, 0, 23),
        alarmEnabled: r.alarmEnabled !== false,
        alarms: sanitizeAlarms(r.alarms),
        types: sanitizeTypes(r.types),
        cycle: sanitizeCycle(r.cycle, r.types),
        theme: mapTheme(r.theme),
        themePicked: r.themePicked === true,
        dynamic: r.dynamic === true,
        autoUpdate: r.autoUpdate === true,
        overrides: sanitizeOverrides(r.overrides),
        marks: sanitizeMarks(r.marks),
        states: sanitizeStates(r.states),
        log: sanitizeLog(r.log),
    };
}

const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const AR_DAYS_SHORT = ['حد', 'اتنين', 'تلات', 'أربع', 'خميس', 'جمعة', 'سبت'];
const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

export function dayName(iso: string): string {
    return AR_DAYS[fromISO(iso).getDay()];
}

export function dayNameShort(iso: string): string {
    return AR_DAYS_SHORT[fromISO(iso).getDay()];
}

export function monthName(iso: string): string {
    return AR_MONTHS[fromISO(iso).getMonth()];
}

export function hourLabel(hour24: number): string {
    const h = ((hour24 % 24) + 24) % 24;
    const suffix = h < 12 ? 'ص' : 'م';
    const twelve = h % 12 === 0 ? 12 : h % 12;
    return `${twelve} ${suffix}`;
}

export function timeLabel(d: Date): string {
    const h = d.getHours();
    const twelve = h % 12 === 0 ? 12 : h % 12;
    return `${twelve}:${pad(d.getMinutes())} ${h < 12 ? 'ص' : 'م'}`;
}

export function durationLabel(ms: number): string {
    const totalMinutes = Math.max(0, Math.floor(ms / 60000));
    const days = Math.floor(totalMinutes / (60 * 24));
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
    const minutes = totalMinutes % 60;
    const parts: string[] = [];
    if (days > 0) parts.push(`${days} يوم`);
    if (hours > 0) parts.push(`${hours} ساعة`);
    if (minutes > 0 && days === 0) parts.push(`${minutes} دقيقة`);
    if (parts.length === 0) return 'أقل من دقيقة';
    return parts.join(' و');
}

export function kindLabel(kind: ShiftKind): string {
    if (kind === 'day') return 'شيفت نهار';
    if (kind === 'night') return 'شيفت ليل';
    if (kind === 'tamin') return 'تأمين';
    return 'راحة';
}

export function kindShort(kind: ShiftKind): string {
    if (kind === 'day') return 'نهار';
    if (kind === 'night') return 'ليل';
    if (kind === 'tamin') return 'تأمين';
    return 'راحة';
}

/* ---------- home screen widget ---------- */

export function isDarkTheme(theme?: string): boolean {
    return theme !== 'light';
}

/** One design language, three grounds. Old stored values map onto them. */
export function mapTheme(theme?: string): 'dark' | 'amoled' | 'light' {
    if (theme === 'light' || theme === 'glass') return 'light';
    if (theme === 'amoled') return 'amoled';
    return 'dark';
}

/** One colour per shift state, resolved for the ground it sits on. The colour carries the state. */
const SHIFT_DARK: { [k: string]: string } = { day: '#e8a15c', night: '#6e8fe0', off: '#7ab893' };
const SHIFT_LIGHT: { [k: string]: string } = { day: '#b4632a', night: '#3d5aa8', off: '#2f7d57' };
const NEUTRAL_DARK = '#9aa0aa';
const NEUTRAL_LIGHT = '#6a665c';

export const ACCENT_DARK = SHIFT_DARK.day;
export const ACCENT_LIGHT = SHIFT_LIGHT.day;

/**
 * Wallpaper palette (Material You), handed over by the Android side as six tones per accent.
 * Tones are [100, 200, 300, 500, 600, 700].
 */
export type WallpaperPalette = { a1: string[]; a2: string[]; a3: string[] };

let ACTIVE_PALETTE: WallpaperPalette | null = null;

export function setActivePalette(p: WallpaperPalette | null): void {
    ACTIVE_PALETTE = p && p.a1 && p.a1.length > 0 ? p : null;
}

export function paletteActive(): boolean {
    return ACTIVE_PALETTE !== null;
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
    const h = (hex || '').replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const n = parseInt(full, 16);
    if (isNaN(n)) return { h: 35, s: 60, l: 60 };
    const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    if (d === 0) return { h: 0, s: 0, l: l * 100 };
    const s = d / (1 - Math.abs(2 * l - 1));
    let hh: number;
    if (max === r) hh = ((g - b) / d) % 6;
    else if (max === g) hh = (b - r) / d + 2;
    else hh = (r - g) / d + 4;
    return { h: (hh * 60 + 360) % 360, s: s * 100, l: l * 100 };
}

function hslToHex(h: number, s: number, l: number): string {
    const sn = Math.max(0, Math.min(100, s)) / 100;
    const ln = Math.max(0, Math.min(100, l)) / 100;
    const c = (1 - Math.abs(2 * ln - 1)) * sn;
    const hp = ((h % 360) + 360) % 360 / 60;
    const x = c * (1 - Math.abs((hp % 2) - 1));
    const m = ln - c / 2;
    let r = 0, g = 0, b = 0;
    if (hp < 1) { r = c; g = x; } else if (hp < 2) { r = x; g = c; } else if (hp < 3) { g = c; b = x; }
    else if (hp < 4) { g = x; b = c; } else if (hp < 5) { r = x; b = c; } else { r = c; b = x; }
    const to = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
    return '#' + to(r) + to(g) + to(b);
}

function hueDistance(a: number, b: number): number {
    const d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
}

function closest(hue: number, options: number[], away: number[]): number {
    let best = options[0];
    let bestScore = -1;
    for (let i = 0; i < options.length; i += 1) {
        const h = ((options[i] % 360) + 360) % 360;
        let score = 999;
        for (let j = 0; j < away.length; j += 1) score = Math.min(score, hueDistance(h, away[j]));
        if (score > bestScore) { bestScore = score; best = h; }
    }
    return best;
}

/**
 * Three shift colours built from the wallpaper.
 *
 * نهار takes the palette's own hue, so the app visibly belongs to the wallpaper. ليل keeps the
 * semantic blue (218°) unless the wallpaper is already blue there, in which case it moves to the
 * violet side rather than sliding into the green that راحة owns. راحة keeps the green (150°).
 * A hue that would collide is moved to the largest free gap, and a lightness ladder (day
 * brightest, rest dimmest) separates them again at a glance.
 */
function dynamicShiftColors(theme?: string): { day: string; night: string; off: string } {
    const dark = isDarkTheme(theme);
    const p = ACTIVE_PALETTE as WallpaperPalette;
    const pick = (tones: string[]) => (dark ? tones[2] || tones[1] : tones[5] || tones[4]) || '';
    const one = hexToHsl(pick(p.a1) || '#e8a15c');
    const sat = Math.max(dark ? 46 : 48, Math.min(dark ? 78 : 72, Math.max(one.s, 42)));
    const dayHue = one.h;

    let nightHue: number;
    if (hueDistance(dayHue, 218) >= 60) {
        nightHue = 218;
    } else {
        // the wallpaper already sits where night wants to be: take the cool side away from green
        nightHue = closest(dayHue, [dayHue + 60, dayHue - 60], [150]);
    }

    let offHue = 150;
    if (hueDistance(offHue, dayHue) < 50 || hueDistance(offHue, nightHue) < 45) {
        offHue = closest(150, [150, 110, 190, dayHue + 120, nightHue + 120], [dayHue, nightHue]);
    }

    const ladder = dark ? { day: 72, night: 65, off: 60 } : { day: 40, night: 34, off: 30 };
    return {
        day: hslToHex(dayHue, sat, ladder.day),
        night: hslToHex(nightHue, sat, ladder.night),
        off: hslToHex(offHue, sat, ladder.off),
    };
}

/** نهار عسلي، ليل أزرق، راحة أخضر هادي — أو التلاتة من ورق الحايط لو Material You شغال. */
export function shiftColor(kind: string, theme?: string): string {
    const dark = isDarkTheme(theme);
    if (ACTIVE_PALETTE) {
        const dyn = dynamicShiftColors(theme);
        if (kind === 'day') return dyn.day;
        if (kind === 'night') return dyn.night;
        if (kind === 'off') return dyn.off;
    }
    const map = dark ? SHIFT_DARK : SHIFT_LIGHT;
    return map[kind] || (dark ? NEUTRAL_DARK : NEUTRAL_LIGHT);
}

/** "#e8a15c" + 0.14 -> "rgba(232, 161, 92, 0.14)" */
export function alpha(hex: string, a: number): string {
    const h = (hex || '').replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    const n = parseInt(full, 16);
    if (isNaN(n)) return hex;
    return 'rgba(' + ((n >> 16) & 255) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255) + ', ' + a + ')';
}

export function widgetColor(r: Rota, kind: string, theme?: string): string {
    return shiftColor(kind, theme);
}

/** The hours a shift kind covers: the rota's own length for نهار/ليل, the type's own for anything custom. */
function shiftHoursOf(r: Rota, kindId: ShiftKind): number {
    const t = typeOf(r, kindId);
    const builtin = t.id === 'day' || t.id === 'night';
    const hours = builtin ? r.shiftHours : t.hours > 0 ? t.hours : t.counts ? r.shiftHours : 0;
    return hours > 0 ? hours : 0;
}

/** When a shift that starts on this calendar date begins and ends, or null on a day off. */
export function shiftWindowOf(r: Rota, dateISO: string): { start: number; end: number } | null {
    const kindId = displayAt(r, dateISO).kind;
    const hours = shiftHoursOf(r, kindId);
    if (!hours) return null;
    const base = fromISO(dateISO);
    const startHour = kindId === 'night' ? r.dayStartHour + r.shiftHours : r.dayStartHour;
    const start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), startHour, 0, 0, 0);
    return { start: start.getTime(), end: start.getTime() + hours * 3600000 };
}

/** The clock window a shift kind covers, as text: "8 ص – 8 م". Empty on a day off. */
export function shiftRange(r: Rota, kindId: ShiftKind): string {
    const hours = shiftHoursOf(r, kindId);
    if (!hours) return '';
    const t = typeOf(r, kindId);
    const startHour = t.id === 'night' ? r.dayStartHour + r.shiftHours : r.dayStartHour;
    const start = ((startHour % 24) + 24) % 24;
    const end = (start + hours) % 24;
    return `${hourLabel(start)} – ${hourLabel(end)}`;
}

/** A day as the native side sees it. s/e are the shift's start and end, missing on a day off. */
export type WidgetDay = { d: string; k: string; l: string; r: string; c: string; s?: number; e?: number };

/** How the widget says "in N days". */
export function widgetDaysLabel(n: number): string {
    if (n <= 1) return 'بكرة';
    if (n === 2) return 'بعد يومين';
    return `بعد ${n} أيام`;
}

/**
 * Everything the home screen widget shows, worked out for the coming weeks so the
 * native side stays right across midnight and when the rota rolls without the app
 * being opened.
 */
export function widgetPayload(r: Rota, now: Date = new Date()): { v: number; date: string; theme: string; days: WidgetDay[] } {
    const todayISO = toISO(now);
    const theme = mapTheme(r.theme);
    const days: WidgetDay[] = [];
    for (let i = 0; i < 64; i += 1) {
        const iso = addDaysISO(todayISO, i);
        const d = displayAt(r, iso);
        const win = shiftWindowOf(r, iso);
        days.push({
            d: iso, k: d.kind, l: d.label, r: shiftRange(r, d.kind), c: widgetColor(r, d.kind, theme),
            ...(win ? { s: win.start, e: win.end } : {}),
        });
    }
    return { v: 2, date: todayISO, theme, days };
}
