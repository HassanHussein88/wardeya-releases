import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Rota, ShiftKind, Choice, ShiftType, defaultRota, loadRota, saveRota, sanitize, dayName, monthName,
    toISO, fromISO, addDaysISO, displayAt, recordAt, withRecord, choiceLabel, kindLabel,
    untilStateChange, daysUntilRest, alarmDaysAhead, logEntries, withOverride,
    typesOf, typeOf, typeName, cycleOf, defaultTypes, TYPE_COLORS,
    Alarm, defaultAlarms, nextFiring, clockLabel,
    widgetPayload, shiftRange, shiftColor, alpha, setActivePalette, type WallpaperPalette,
} from './rota';
import {
    IconShift, IconBell, IconPalette, IconPulse, IconGear, IconChevron, IconPlus, IconMinus,
    IconCheck, IconClock, IconBattery, IconShield, IconLock, IconPhone, IconTrash, IconPencil,
    IconSun, IconMoon, IconCoffee, IconInfo, IconShare, IconQr,
} from './icons';
import { qrMatrix } from './qr';

const WEEK = ['سبت', 'حد', 'اتنين', 'تلات', 'أربع', 'خميس', 'جمعة'];
const PICK: Choice[] = ['day', 'night', 'off', 'tamin', 'leave'];

type Tab = 'shift' | 'alarms' | 'theme' | 'health' | 'share';

const DOWNLOAD_URL = 'https://github.com/HassanHussein88/wardeya-releases';
const NAME_PRESETS = ['صباحي', 'مسائي', 'ليل', 'نهار', 'راحة', 'تأمين', 'إجازة', 'أوفر تايم', 'تدريب', 'مرضي'];

const SHARE_LINE = 'ورديتي — تطبيق بيحسب دورتك على التقويم ويعمل منبه على أيام شغلك. نزّله من هنا:';

type Health = {
    exact: boolean;
    battery: boolean;
    notif: boolean;
    fullScreen: boolean;
    armed: boolean;
    next: number;
    brand: string;
    sdk: number;
};

type Bridge = {
    setAlarms: (alarmsJson: string, daysJson: string) => void;
    getRecords: () => string;
    saveRecords: (recordsJson: string) => void;
    requestNotificationPermission: () => void;
    alarmStatus: () => string;
    openExactAlarmSettings: () => void;
    openBatterySettings: () => void;
    openNotificationSettings: () => void;
    openFullScreenSettings: () => void;
    openAppSettings: () => void;
    healthStatus: () => string;
    getMissed: () => string;
    dismissMissed: () => void;
    setTheme?: (theme: string) => void;
    share?: (text: string) => void;
    setWidget?: (todayJson: string) => void;
    exportBackup?: (json: string) => void;
    importBackup?: () => void;
    getImportResult?: () => string;
    getUpdate?: () => string;
    updateState?: () => string;
    checkUpdateNow?: () => void;
    installUpdate?: () => void;
    dismissUpdate?: (code: number) => void;
    dynamicColors?: () => string;
    setAutoUpdate?: (on: boolean) => void;
    autoUpdateState?: () => string;
};

type UpdateInfo = { available: boolean; code?: number; name?: string; notes?: string; url?: string; dismissed?: number };
type UpdateState = { state: string; message: string; checked: number; why?: string };

function bridge(): Bridge | null {
    const b = (window as unknown as { AndroidBridge?: Bridge }).AndroidBridge;
    return b && typeof b.setAlarms === 'function' ? b : null;
}

function Stepper({ label, value, onChange, min, max, suffix }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; suffix?: string }) {
    return <div className="row">
        <span className="row-label">{label}</span>
        <div className="stepper">
            <button type="button" className="step" onClick={() => onChange(Math.max(min, value - 1))} aria-label={`أنقص ${label}`} disabled={value <= min}><IconMinus size={18} /></button>
            <span className="step-value">{value}{suffix ? <em>{suffix}</em> : null}</span>
            <button type="button" className="step" onClick={() => onChange(Math.min(max, value + 1))} aria-label={`زوّد ${label}`} disabled={value >= max}><IconPlus size={18} /></button>
        </div>
    </div>;
}

function kindOfRotaAt(r: Rota): ShiftKind {
    if (r.anchorIndex < r.dayCount) return 'day';
    if (r.anchorIndex < r.dayCount + r.nightCount) return 'night';
    return 'off';
}

function alarmNextText(rota: Rota, a: Alarm): string {
    if (!a.enabled) return 'مقفول — مش بيرن';
    const next = nextFiring(rota, a);
    if (!next) return 'مفيش يوم جاي مطابق';
    const iso = toISO(next);
    return `بيرن ${dayName(iso)} ${next.getDate()} ${monthName(iso)} — ${clockLabel(a.h, a.m)}`;
}

function daysLabel(n: number): string {
    if (n === 0) return 'النهاردة';
    if (n === 1) return 'بكرة';
    if (n === 2) return 'بعد يومين';
    return `بعد ${n} أيام`;
}

function monthGrid(year: number, month: number): Array<{ iso: string; inMonth: boolean }> {
    const first = new Date(year, month, 1);
    const offset = (first.getDay() + 1) % 7; // Saturday-first week
    const start = new Date(year, month, 1 - offset);
    const cells: Array<{ iso: string; inMonth: boolean }> = [];
    for (let i = 0; i < 42; i += 1) {
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
        cells.push({ iso: toISO(d), inMonth: d.getMonth() === month });
    }
    return cells;
}

type Tally = { byType: Record<string, number>; hours: number; logged: number };

function tallyMonth(r: Rota, year: number, month: number): Tally {
    const out: Tally = { byType: {}, hours: 0, logged: 0 };
    const last = new Date(year, month + 1, 0).getDate();
    for (let d = 1; d <= last; d += 1) {
        const iso = toISO(new Date(year, month, d));
        const kind = displayAt(r, iso).kind;
        out.byType[kind] = (out.byType[kind] || 0) + 1;
        const t = typeOf(r, kind);
        if (t.counts) out.hours += Math.max(0, t.hours || 0);
        const rec = recordAt(r, iso);
        if (rec && rec.choice !== 'work') {
            const lt = typeOf(r, rec.choice);
            if (lt.counts) out.logged += Math.max(0, lt.hours || 0);
        }
    }
    return out;
}

function QrCode({ text, size = 264 }: { text: string; size?: number }) {
    const matrix = useMemo(() => qrMatrix(text), [text]);
    const quiet = 4;
    const dim = matrix.length + quiet * 2;
    const cells: React.ReactNode[] = [];
    matrix.forEach((row, y) => row.forEach((dark, x) => {
        if (dark) cells.push(<rect key={`${x}-${y}`} x={x + quiet} y={y + quiet} width={1} height={1} />);
    }));
    return <svg
        width={size}
        height={size}
        viewBox={`0 0 ${dim} ${dim}`}
        shapeRendering="crispEdges"
        role="img"
        aria-label="كود QR لتحميل التطبيق"
        style={{ display: 'block', margin: '0 auto', background: '#fff', borderRadius: 18, padding: 0 }}
    >
        <rect x={0} y={0} width={dim} height={dim} fill="#ffffff" />
        <g fill="#0b0b0c">{cells}</g>
    </svg>;
}

function HealthRow({ ok, icon, title, note, action, actionLabel }: { ok: boolean | null; icon: React.ReactNode; title: string; note: string; action?: () => void; actionLabel?: string }) {
    return <div className="hrow">
        <div className="hrow-head">
            <span className="hrow-icon">{icon}</span>
            <span className="hrow-title">{title}</span>
            <span className={`hrow-state ${ok === null ? 'is-unknown' : ok ? 'is-ok' : 'is-bad'}`}>{ok === null ? 'اتأكد بنفسك' : ok ? 'تمام' : 'محتاج إذن'}</span>
        </div>
        <p className="hrow-note">{note}</p>
        {action && <button type="button" className="btn btn--ghost btn--sm" onClick={action}>{actionLabel || 'افتح الإعداد'}</button>}
    </div>;
}

export function App() {
    const stored = useMemo(() => loadRota(), []);
    const [rota, setRota] = useState<Rota>(() => stored || defaultRota());
    const [tab, setTab] = useState<Tab>('shift');
    const [settings, setSettings] = useState(false);
    const [slot, setSlot] = useState<number | null>(null);
    const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
    const [creating, setCreating] = useState<null | { name: string; color: string; hours: number; counts: boolean }>(null);
    const [renaming, setRenaming] = useState<string | null>(null);
    const [coloring, setColoring] = useState<string | null>(null);
    const [cursor, setCursor] = useState(() => {
        const n = new Date();
        return { year: n.getFullYear(), month: n.getMonth() };
    });
    const [picked, setPicked] = useState<string | null>(null);
    const [editing, setEditing] = useState<string | null>(null);
    const [showRota, setShowRota] = useState(false);
    const [tallyCursor, setTallyCursor] = useState(() => {
        const n = new Date();
        return { year: n.getFullYear(), month: n.getMonth() };
    });
    const [backupNote, setBackupNote] = useState<string | null>(null);
    const [onboarded, setOnboarded] = useState(Boolean(stored));
    const [step, setStep] = useState(0);
    const [setup, setSetup] = useState({ dayCount: 2, nightCount: 2, offCount: 2, shiftHours: 12, kind: 'day' as 'day' | 'night' | 'off' });
    const [health, setHealth] = useState<Health | null>(null);
    const [missed, setMissed] = useState<Array<{ id: string; at: number }>>([]);
    const [update, setUpdate] = useState<UpdateInfo | null>(null);
    const [upState, setUpState] = useState<UpdateState>({ state: 'idle', message: '', checked: 0 });
    const [updateNote, setUpdateNote] = useState<string | null>(null);
    const [updateClosing, setUpdateClosing] = useState(false);
    const [palette, setPalette] = useState<WallpaperPalette | null>(null);
    const [dynSupported, setDynSupported] = useState(false);
    const [dynMono, setDynMono] = useState(false);
    const [autoNote, setAutoNote] = useState('');
    const pickerRef = useRef<HTMLDivElement | null>(null);
    const swipe = useRef<{ x: number; y: number } | null>(null);

    const todayISO = toISO(new Date());
    const todayDisp = displayAt(rota, todayISO);
    const todayRecord = recordAt(rota, todayISO);
    const change = untilStateChange(rota, todayISO);
    const toRest = daysUntilRest(rota, todayISO);
    const cells = monthGrid(cursor.year, cursor.month);
    const monthTitle = `${monthName(`${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}-01`)} ${cursor.year}`;
    const entries = logEntries(rota).slice(0, 40);
    const alarms = rota.alarms || defaultAlarms();
    const types = typesOf(rota);
    const cycle = cycleOf(rota);
    const quickTypes = types.slice(0, 3);
    const tally = tallyMonth(rota, tallyCursor.year, tallyCursor.month);
    const tallyTitle = `${monthName(`${tallyCursor.year}-${String(tallyCursor.month + 1).padStart(2, '0')}-01`)} ${tallyCursor.year}`;
    const hoursLabel = `${tally.hours} ساعة`;

    // paint the theme before the first frame, not after it
    const themeNow = rota.theme || 'glass-dark';
    if (document.documentElement.getAttribute('data-theme') !== themeNow) {
        document.documentElement.setAttribute('data-theme', themeNow);
    }

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', rota.theme || 'glass-dark');
    }, [rota.theme]);

    const refreshHealth = () => {
        const b = bridge();
        if (!b) return;
        try { if (typeof b.healthStatus === 'function') setHealth(JSON.parse(b.healthStatus()) as Health); } catch (e) { /* ignore */ }
        try { if (typeof b.getMissed === 'function') setMissed(JSON.parse(b.getMissed()) as Array<{ id: string; at: number }>); } catch (e) { /* ignore */ }
    };

    // pull anything recorded from the notification
    useEffect(() => {
        const b = bridge();
        if (!b) return;
        try {
            const raw = b.getRecords();
            if (!raw) return;
            const native = JSON.parse(raw) as Record<string, { choice: Choice; at: number }>;
            const keys = Object.keys(native);
            if (keys.length === 0) return;
            setRota((current) => {
                const log = { ...(current.log || {}) };
                let changed = false;
                keys.forEach((k) => {
                    const incoming = native[k];
                    const mine = log[k];
                    if (!mine || (incoming.at || 0) > (mine.at || 0)) { log[k] = incoming; changed = true; }
                });
                return changed ? { ...current, log } : current;
            });
        } catch (e) { /* ignore bad bridge data */ }
    }, []);

    useEffect(() => { refreshHealth(); }, [tab]);

    // ---- update card: the native side asks GitHub, the page only shows what it found ----
    const readUpdate = () => {
        const bb = bridge();
        if (!bb) return;
        try { if (bb.getUpdate) setUpdate(JSON.parse(bb.getUpdate()) as UpdateInfo); } catch (e) { /* ignore */ }
        try { if (bb.updateState) setUpState(JSON.parse(bb.updateState()) as UpdateState); } catch (e) { /* ignore */ }
    };

    useEffect(() => {
        (window as unknown as { __wardeyaUpdate?: () => void }).__wardeyaUpdate = readUpdate;
        readUpdate();
    }, []);

    const installUpdate = () => {
        const bb = bridge();
        if (!bb || !bb.installUpdate) return;
        setUpState({ state: 'downloading', message: 'بينزّل النسخة الجديدة…', checked: upState.checked });
        try { bb.installUpdate(); } catch (e) { /* ignore */ }
    };

    const dismissUpdate = () => {
        if (updateClosing) return;
        const code = (update && update.code) || 0;
        const bb = bridge();
        // let the sheet land before it goes: fade and scale, never a snap
        setUpdateClosing(true);
        window.setTimeout(() => {
            if (bb && bb.dismissUpdate && code) { try { bb.dismissUpdate(code); } catch (e) { /* ignore */ } }
            if (code) { try { localStorage.setItem('wardeya.updateDismissed', String(code)); } catch (e) { /* ignore */ } }
            setUpdate({ available: false });
            setUpdateNote(null);
            setUpdateClosing(false);
        }, 220);
    };

    const checkUpdateNow = () => {
        const bb = bridge();
        if (!bb || !bb.checkUpdateNow) {
            setUpdateNote('التحديث بيتأكد جوه التطبيق على الموبايل.');
            return;
        }
        setUpdateNote('بيدوّر على تحديث…');
        try { bb.checkUpdateNow(); } catch (e) { /* ignore */ }
        window.setTimeout(() => {
            readUpdate();
            let found = false;
            let why = '';
            try { found = Boolean(bb.getUpdate && (JSON.parse(bb.getUpdate()) as UpdateInfo).available); } catch (e) { /* ignore */ }
            try { why = (bb.updateState ? (JSON.parse(bb.updateState()) as UpdateState).why : '') || ''; } catch (e) { /* ignore */ }
            setUpdateNote(found ? 'فيه نسخة جديدة تحت.' : (why ? `الفحص مش واصل: ${why}` : 'إنت على آخر نسخة.'));
        }, 5000);
    };

    // the widget's tap opens the app on today
    useEffect(() => {
        (window as unknown as { __openToday?: () => void }).__openToday = () => {
            setTab('shift');
            window.scrollTo({ top: 0, behavior: 'smooth' });
        };
    }, []);

    // the notification's tap opens today's picker
    useEffect(() => {
        (window as unknown as { __openPicker?: () => void }).__openPicker = () => {
            setTab('shift');
            setPicked(todayISO);
            window.setTimeout(() => pickerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
        };
    }, [todayISO]);

    // Material You: the wallpaper palette comes from the system, and a wallpaper change
    // re-reads it through this hook without reinstalling anything
    useEffect(() => {
        const read = () => {
            const bb = bridge();
            if (!bb || !bb.dynamicColors) { setDynSupported(false); setPalette(null); return; }
            try {
                const raw = JSON.parse(bb.dynamicColors()) as { supported?: boolean; mono?: boolean; a1?: string[]; a2?: string[]; a3?: string[] };
                if (!raw || !raw.supported) { setDynSupported(false); setDynMono(false); setPalette(null); return; }
                setDynSupported(true);
                if (raw.mono) { setDynMono(true); setPalette(null); return; }
                if (!raw.a1 || raw.a1.length === 0) { setDynSupported(false); setPalette(null); return; }
                setDynMono(false);
                setPalette({ a1: raw.a1, a2: raw.a2 && raw.a2.length ? raw.a2 : raw.a1, a3: raw.a3 && raw.a3.length ? raw.a3 : raw.a1 });
            } catch (e) { setDynSupported(false); setPalette(null); }
        };
        read();
        (window as unknown as { __wardeyaPalette?: () => void }).__wardeyaPalette = read;
    }, []);

    // keep the native alarm in step with the rota
    useEffect(() => {
        const b = bridge();
        if (!b) return;
        const days = alarmDaysAhead(rota, todayISO, 60);
        const list = alarms.map((a) => ({ id: a.id, h: a.h, m: a.m, target: a.target, enabled: a.enabled }));
        try { b.setAlarms(JSON.stringify(list), JSON.stringify(days)); } catch (e) { /* ignore */ }
        try { if (b.setTheme) b.setTheme(themeNow); } catch (e) { /* ignore */ }
        try { if (b.setAutoUpdate) b.setAutoUpdate(rota.autoUpdate === true); } catch (e) { /* ignore */ }
        try { if (b.autoUpdateState) setAutoNote((JSON.parse(b.autoUpdateState()) as { state?: string; note?: string }).state || ''); } catch (e) { /* ignore */ }
        try {
            // the widget gets the whole run of days, so it stays right across midnight
            // and when the rota rolls without the app being opened
            if (b.setWidget) b.setWidget(JSON.stringify(widgetPayload(rota)));
        } catch (e) { /* ignore */ }
    }, [rota, todayISO, palette]);

    const persist = (next: Rota) => {
        const clean = sanitize(next);
        setRota(clean);
        saveRota(clean);
        const b = bridge();
        if (b) { try { b.saveRecords(JSON.stringify(clean.log || {})); } catch (e) { /* ignore */ } }
        return clean;
    };

    const patch = (p: Partial<Rota>) => persist({ ...rota, ...p });

    const choose = (iso: string, choice: Choice) => {
        const base = choice === 'work' ? withOverride(rota, iso, null) : withOverride(rota, iso, choice as ShiftKind);
        persist(withRecord(base, iso, choice));
        setPicked(null);
    };

    const quickLog = (kind: string) => {
        persist(withRecord(withOverride(rota, todayISO, kind), todayISO, kind));
    };
    const clearToday = () => {
        persist(withRecord(withOverride(rota, todayISO, null), todayISO, null));
    };

    const setTheme = (value: Rota['theme']) => {
        persist({ ...rota, theme: value, themePicked: true });
        document.documentElement.setAttribute('data-theme', value || 'glass-dark');
        const b = bridge();
        if (b && b.setTheme && value) { try { b.setTheme(value); } catch (e) { /* ignore */ } }
    };

    const updateAlarm = (id: string, p: Partial<Alarm>) => patch({ alarms: alarms.map((a) => (a.id === id ? { ...a, ...p } : a)) });
    const removeAlarm = (id: string) => { patch({ alarms: alarms.filter((a) => a.id !== id) }); setEditing(null); };
    const addAlarm = () => {
        const id = `a${Date.now()}`;
        patch({ alarms: [...alarms, { id, h: 7, m: 0, target: 'day', enabled: true }] });
        setEditing(id);
    };

    const setAnchorToday = (typeId: string) => {
        const idx = cycle.indexOf(typeId);
        patch({ anchorDate: todayISO, anchorIndex: idx >= 0 ? idx : 0 });
    };
    const shiftMonth = (delta: number) => {
        const d = new Date(cursor.year, cursor.month + delta, 1);
        setCursor({ year: d.getFullYear(), month: d.getMonth() });
    };

    const exportBackup = () => {
        const bb = bridge();
        if (!bb || !bb.exportBackup) { setBackupNote('النسخ بيشتغل من التطبيق بس.'); return; }
        try {
            bb.exportBackup(JSON.stringify(sanitize(rota)));
            setBackupNote('اختار مكان الملف من اللي فتح دلوقتي.');
        } catch (e) { setBackupNote('مقدرتش أفتح ملفات الموبايل.'); }
    };
    const importBackup = () => {
        const bb = bridge();
        if (!bb || !bb.importBackup) { setBackupNote('الرجوع بيشتغل من التطبيق بس.'); return; }
        try { bb.importBackup(); } catch (e) { setBackupNote('مقدرتش أفتح ملفات الموبايل.'); return; }
        setBackupNote('اختار ملف النسخة.');
        window.setTimeout(() => {
            try {
                const raw = bb.getImportResult ? bb.getImportResult() : '';
                if (!raw) { setBackupNote('مفيش ملف اتقرا. جرّب تاني.'); return; }
                const parsed = JSON.parse(raw) as Partial<Rota>;
                if (!parsed || typeof parsed.anchorDate !== 'string') { setBackupNote('الملف مش نسخة ورديتي.'); return; }
                persist(sanitize({ ...defaultRota(), ...parsed } as Rota));
                setBackupNote('رجعت كل حاجة من النسخة.');
            } catch (e) { setBackupNote('الملف مش مقروء.'); }
        }, 1200);
    };

    const finishSetup = (skip = false) => {
        const base = skip
            ? { dayCount: 2, nightCount: 2, offCount: 2, shiftHours: 12, kind: 'day' as const }
            : setup;
        const idx = base.kind === 'day' ? 0 : base.kind === 'night' ? base.dayCount : base.dayCount + base.nightCount;
        const fresh = sanitize({
            ...defaultRota(),
            dayCount: base.dayCount,
            nightCount: base.nightCount,
            offCount: base.offCount,
            shiftHours: base.shiftHours,
            anchorDate: todayISO,
            anchorIndex: Math.min(idx, Math.max(0, base.dayCount + base.nightCount + base.offCount - 1)),
            theme: rota.theme || 'glass-dark',
        });
        persist(fresh);
        setOnboarded(true);
        setTab('shift');
    };

    const shareApp = () => {
        const bb = bridge();
        if (bb && bb.share) { try { bb.share(`${SHARE_LINE} ${DOWNLOAD_URL}`); return; } catch (e) { /* ignore */ } }
        setBackupNote('المشاركة بتشتغل من التطبيق.');
    };

    const b = bridge();
    const nextAlarmText = health && health.next > 0
        ? new Date(health.next).toLocaleString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })
        : 'مفيش منبه مسجّل';

    const tabs: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
        { id: 'shift', label: 'الوردية', icon: <IconShift /> },
        { id: 'alarms', label: 'منبهات', icon: <IconBell /> },
        { id: 'theme', label: 'الشكل', icon: <IconPalette /> },
        { id: 'health', label: 'الحالة', icon: <IconPulse /> },
        { id: 'share', label: 'شارك', icon: <IconShare /> },
    ];

    if (!onboarded) {
        const pattern = `${setup.dayCount}-${setup.nightCount}-${setup.offCount}`;
        return <div className="app" dir="rtl">
            <header className="topbar">
                <div>
                    <h1 className="topbar-title">{step === 0 ? 'أهلاً بيك' : step === 1 ? 'طول الشيفت' : 'النهاردة إيه؟'}</h1>
                    <p className="topbar-sub">{step === 0 ? 'دورك بيلف إزاي؟' : step === 1 ? 'الشيفت كام ساعة؟' : 'اختار شيفت النهاردة وخلاص'}</p>
                </div>
            </header>

            <div className="steps">
                {[0, 1, 2].map((i) => <span key={i} className={`step-dot ${i === step ? 'is-on' : ''} ${i < step ? 'is-done' : ''}`} />)}
            </div>

            {step === 0 && <section className="card">
                <h2 className="card-title">شكل الدور</h2>
                <p className="card-sub">أكتر دور شائع 2 نهار و2 ليل و2 راحة. لو دورك غير كده غيّره.</p>
                <div className="choice">
                    {[['2-2-2', 2, 2, 2], ['2-2-3', 2, 2, 3], ['3-3-3', 3, 3, 3]].map(([label, d, n, o]) => <button
                        key={String(label)}
                        type="button"
                        className={`choice-btn ${pattern === label ? 'is-on' : ''}`}
                        onClick={() => setSetup({ ...setup, dayCount: Number(d), nightCount: Number(n), offCount: Number(o) })}
                    >{label}</button>)}
                </div>
                <Stepper label="شيفتات نهار" value={setup.dayCount} min={0} max={14} onChange={(v) => setSetup({ ...setup, dayCount: v })} />
                <Stepper label="شيفتات ليل" value={setup.nightCount} min={0} max={14} onChange={(v) => setSetup({ ...setup, nightCount: v })} />
                <Stepper label="أيام راحة" value={setup.offCount} min={0} max={14} onChange={(v) => setSetup({ ...setup, offCount: v })} />
                <p className="hint">دورك: {pattern} — بيلف كل {Math.max(1, setup.dayCount + setup.nightCount + setup.offCount)} يوم.</p>
                <div className="stack" style={{ marginTop: 14 }}>
                    <button type="button" className="btn btn--block" onClick={() => setStep(1)}>التالي</button>
                    <button type="button" className="btn btn--ghost btn--block" onClick={() => finishSetup(true)}>تخطي — 2-2-2 و12 ساعة</button>
                </div>
            </section>}

            {step === 1 && <section className="card">
                <h2 className="card-title">الشيفت كام ساعة؟</h2>
                <p className="card-sub">ده اللي بيتحسب بيه إجمالي ساعات الشهر.</p>
                <div className="choice">
                    {[8, 10, 12].map((h) => <button
                        key={h}
                        type="button"
                        className={`choice-btn ${setup.shiftHours === h ? 'is-on' : ''}`}
                        onClick={() => setSetup({ ...setup, shiftHours: h })}
                    >{h} ساعة</button>)}
                </div>
                <Stepper label="أو بالساعة" value={setup.shiftHours} min={1} max={24} suffix="ساعة" onChange={(v) => setSetup({ ...setup, shiftHours: v })} />
                <div className="stack" style={{ marginTop: 14 }}>
                    <button type="button" className="btn btn--block" onClick={() => setStep(2)}>التالي</button>
                    <button type="button" className="btn btn--ghost btn--block" onClick={() => setStep(0)}>رجوع</button>
                </div>
            </section>}

            {step === 2 && <section className="card">
                <h2 className="card-title">شيفت النهاردة</h2>
                <p className="card-sub">التقويم بيبدأ من النهاردة، وباقي الأيام بتتحسب لوحدها.</p>
                <div className="quick">
                    {(['day', 'night', 'off'] as Array<'day' | 'night' | 'off'>).map((k) => <button
                        key={k}
                        type="button"
                        className={`quick-btn quick-btn--${k} ${setup.kind === k ? 'is-on' : ''}`}
                        onClick={() => setSetup({ ...setup, kind: k })}
                    >
                        {k === 'day' ? <IconSun /> : k === 'night' ? <IconMoon /> : <IconCoffee />}
                        <span className="quick-btn-label">{k === 'day' ? 'نهار' : k === 'night' ? 'ليل' : 'راحة'}</span>
                    </button>)}
                </div>
                <div className="stack" style={{ marginTop: 14 }}>
                    <button type="button" className="btn btn--block" onClick={() => finishSetup(false)}>يلا نبدأ</button>
                    <button type="button" className="btn btn--ghost btn--block" onClick={() => setStep(1)}>رجوع</button>
                </div>
            </section>}

            <p className="footnote">تقدر تغيّر أي حاجة من الشاشة بعدين — مفيش حاجة نهائية.</p>
        </div>;
    }

    setActivePalette(rota.dynamic && palette ? palette : null);

    const typeVars = (kind: string) => {
        const c = shiftColor(kind, rota.theme);
        return { '--c': c, '--c-soft': alpha(c, 0.13), '--c-edge': alpha(c, 0.34) } as React.CSSProperties;
    };
    const shiftHex = shiftColor(todayDisp.kind, rota.theme);
    const shiftVars = {
        '--accent': shiftHex,
        '--accent-soft': alpha(shiftHex, 0.14),
        '--accent-edge': alpha(shiftHex, 0.42),
        '--accent-glow': alpha(shiftHex, 0.15),
        '--accent-glow-2': alpha(shiftHex, 0.07),
    } as React.CSSProperties;

    return <div className="app" dir="rtl" style={shiftVars}>
        <header className="topbar">
            <div>
                <h1 className="topbar-title">{tab === 'shift' ? 'ورديتي' : tab === 'alarms' ? 'المنبهات' : tab === 'theme' ? 'الشكل' : tab === 'share' ? 'شارك ورديتي' : 'حالة المنبه'}</h1>
                <p className="topbar-sub">
                    {tab === 'shift' ? `${dayName(todayISO)} ${fromISO(todayISO).getDate()} ${monthName(todayISO)}`
                        : tab === 'alarms' ? `${alarms.filter((a) => a.enabled).length} منبه شغال`
                            : tab === 'theme' ? 'الستايل اللي يريحك'
                                : tab === 'share' ? 'ابعتها لصاحبك في دوسة'
                                    : 'اللي لازم يكون مظبوط عشان المنبه يرن'}
                </p>
            </div>
            {tab === 'shift' && <button type="button" className="icon-btn" onClick={() => setSettings((v) => !v)} aria-label={settings ? 'اقفل الإعدادات' : 'ظبط الدور'}>
                {settings ? <IconCheck /> : <IconGear />}
            </button>}
            {tab === 'alarms' && <button type="button" className="icon-btn" onClick={addAlarm} aria-label="زوّد منبه">
                <IconPlus />
            </button>}
        </header>

        <nav className="tabs">
            <span
                className="tab-pill"
                style={{ ['--ti' as any]: Math.max(0, tabs.findIndex((t) => t.id === tab)) }}
                aria-hidden
            />
            {tabs.map((t) => <button
                key={t.id}
                type="button"
                className={`tab ${tab === t.id ? 'is-on' : ''}`}
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id}
            >
                {t.icon}
                {t.id === 'theme' && update && update.available && <i className="tab-dot" aria-label="فيه تحديث" />}
                <span>{t.label}</span>
            </button>)}
        </nav>

        {tab === 'shift' && <div className="view" key="shift">
            {settings && <section className="card">
                <div className="card-head">
                    <h2 className="card-title">الدور بتاعك</h2>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSettings(false)}>قفل</button>
                </div>
                <p className="card-sub">اختار الشيفتات بالترتيب اللي بتشتغل بيه، وبعدها بيلف لوحده.</p>
                <div className="cycle">
                    {cycle.map((id, i) => <button
                        key={`${id}-${i}`}
                        type="button"
                        className={`cycle-slot ${slot === i ? 'is-on' : ''}`}
                        onClick={() => setSlot(slot === i ? null : i)}
                    >{typeName(rota, id)}</button>)}
                </div>
                {slot !== null && <div className="picker">
                    <p className="picker-title">بدّل اليوم {slot + 1} بـ</p>
                    <div className="choice">
                        {types.map((t) => <button
                            key={t.id}
                            type="button"
                            className={`choice-btn ${cycle[slot] === t.id ? 'is-on' : ''}`}
                            onClick={() => { patch({ cycle: cycle.map((c, i) => (i === slot ? t.id : c)) }); setSlot(null); }}
                        >{t.name}</button>)}
                    </div>
                    <div className="picker-foot">
                        <button type="button" className="btn btn--ghost btn--sm grow" onClick={() => { patch({ cycle: cycle.filter((c, i) => i !== slot) }); setSlot(null); }}>امسح اليوم ده</button>
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSlot(null)}>قفل</button>
                    </div>
                </div>}
                <div className="stack" style={{ marginTop: 10 }}>
                    <button type="button" className="btn btn--soft btn--block" onClick={() => patch({ cycle: [...cycle, types[0].id] })}><IconPlus size={18} /> زوّد يوم في الدور</button>
                </div>
                <p className="hint">الدور بيلف كل {cycle.length} يوم. اضغط على أي يوم عشان تغيّر نوعه.</p>

                <h3 className="card-sub" style={{ marginTop: 18 }}>يوم البداية</h3>
                <div className="choice">
                    {types.slice(0, 3).map((t) => <button
                        key={t.id}
                        type="button"
                        className={`choice-btn ${todayISO === rota.anchorDate && typeOf(rota, kindOfRotaAt(rota)).id === t.id ? 'is-on' : ''}`}
                        onClick={() => setAnchorToday(t.id)}
                    >{t.name}</button>)}
                </div>
                <div className="row">
                    <span className="row-label">أو اختار يوم تاني</span>
                    <input type="date" className="input" value={rota.anchorDate} onChange={(e) => patch({ anchorDate: e.target.value || todayISO })} />
                </div>
                <div className="row">
                    <span className="row-label">رقم اليوم في الدور</span>
                    <div className="stepper">
                        <button type="button" className="step" onClick={() => patch({ anchorIndex: Math.max(0, rota.anchorIndex - 1) })}><IconMinus size={18} /></button>
                        <span className="step-value">{rota.anchorIndex + 1}</span>
                        <button type="button" className="step" onClick={() => patch({ anchorIndex: Math.min(cycle.length - 1, rota.anchorIndex + 1) })}><IconPlus size={18} /></button>
                    </div>
                </div>
            </section>}

            {settings && <section className="card">
                <div className="card-head">
                    <h2 className="card-title">أنواع الشيفتات</h2>
                    <button type="button" className="btn btn--soft btn--sm" onClick={() => setCreating({ name: NAME_PRESETS[0], color: TYPE_COLORS[types.length % TYPE_COLORS.length], hours: 8, counts: true })}><IconPlus size={16} /> جديد</button>
                </div>
                <p className="card-sub">الاسم والساعات، وكل نوع تحدّد إذا كان بيتحسب في ساعات الشهر.</p>
                {creating && <div className="creator">
                    <p className="picker-title">شيفت جديد</p>
                    <div className="preset-grid">
                        {NAME_PRESETS.map((n) => <button
                            key={n}
                            type="button"
                            className={`preset ${creating.name === n ? 'is-on' : ''}`}
                            onClick={() => setCreating({ ...creating, name: n })}
                        >{n}</button>)}
                    </div>
                    <div className="type-controls">
                        <div className="inline">
                            <span className="row-label">ساعات</span>
                            <button type="button" className="step" onClick={() => setCreating({ ...creating, hours: Math.max(0, creating.hours - 1) })}><IconMinus size={16} /></button>
                            <span className="step-value">{creating.hours}</span>
                            <button type="button" className="step" onClick={() => setCreating({ ...creating, hours: Math.min(24, creating.hours + 1) })}><IconPlus size={16} /></button>
                        </div>
                        <button type="button" className={`toggle ${creating.counts ? 'is-on' : ''}`} onClick={() => setCreating({ ...creating, counts: !creating.counts })}>{creating.counts ? 'بيتحسب' : 'مش بيتحسب'}</button>
                    </div>
                    <div className="picker-foot">
                        <button type="button" className="btn btn--sm grow" onClick={() => {
                            const id = `t${Date.now().toString(36)}`;
                            patch({ types: [...types, { id, ...creating }] });
                            setCreating(null);
                        }}><IconCheck size={16} /> أضف</button>
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setCreating(null)}>إلغاء</button>
                    </div>
                    <input
                        className="input"
                        style={{ marginTop: 10 }}
                        placeholder="أو اكتب اسم من عندك"
                        value={NAME_PRESETS.indexOf(creating.name) >= 0 ? '' : creating.name}
                        onChange={(e) => setCreating({ ...creating, name: e.target.value.slice(0, 18) })}
                    />
                </div>}
                {types.map((t, i) => <div className="type-row" key={t.id}>
                    <div className="type-head">
                        <button type="button" className="input type-name type-name-btn" onClick={() => setRenaming(renaming === t.id ? null : t.id)}>{t.name}</button>
                    </div>
                    {renaming === t.id && <div className="preset-grid" style={{ marginTop: 8 }}>
                        {NAME_PRESETS.map((n) => <button
                            key={n}
                            type="button"
                            className={`preset ${t.name === n ? 'is-on' : ''}`}
                            onClick={() => { patch({ types: types.map((x) => (x.id === t.id ? { ...x, name: n } : x)) }); setRenaming(null); }}
                        >{n}</button>)}
                    </div>}
                    {renaming === t.id && <div className="preset-grid" style={{ marginTop: 8 }}>
                        {NAME_PRESETS.map((n) => <button
                            key={n}
                            type="button"
                            className={`preset ${t.name === n ? 'is-on' : ''}`}
                            onClick={() => { patch({ types: types.map((x) => (x.id === t.id ? { ...x, name: n } : x)) }); setRenaming(null); }}
                        >{n}</button>)}
                    </div>}
                    <div className="type-controls">
                        <div className="inline">
                            <span className="row-label">ساعات</span>
                            <button type="button" className="step" onClick={() => patch({ types: types.map((x) => (x.id === t.id ? { ...x, hours: Math.max(0, x.hours - 1) } : x)) })}><IconMinus size={16} /></button>
                            <span className="step-value">{t.hours}</span>
                            <button type="button" className="step" onClick={() => patch({ types: types.map((x) => (x.id === t.id ? { ...x, hours: Math.min(24, x.hours + 1) } : x)) })}><IconPlus size={16} /></button>
                        </div>
                        <button type="button" className={`toggle ${t.counts ? 'is-on' : ''}`} onClick={() => patch({ types: types.map((x) => (x.id === t.id ? { ...x, counts: !x.counts } : x)) })}>{t.counts ? 'بيتحسب' : 'مش بيتحسب'}</button>
                    </div>
                    <div className="type-actions">
                        <button type="button" className="btn btn--ghost btn--sm" disabled={i === 0} onClick={() => {
                            const next = types.slice();
                            const tmp = next[i - 1]; next[i - 1] = next[i]; next[i] = tmp;
                            patch({ types: next });
                        }}>فوق</button>
                        <button type="button" className="btn btn--ghost btn--sm" disabled={i === types.length - 1} onClick={() => {
                            const next = types.slice();
                            const tmp = next[i + 1]; next[i + 1] = next[i]; next[i] = tmp;
                            patch({ types: next });
                        }}>تحت</button>
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmDelete(t.id)}>امسح</button>
                    </div>
                    {confirmDelete === t.id && <div className="confirm">
                        <p className="hint">
                            {cycle.indexOf(t.id) >= 0 || Object.keys(rota.overrides || {}).indexOf(t.id) >= 0
                                ? 'النوع ده مستخدم في الدور أو في أيام مسجّلة. استبدله بنوع تاني قبل الحذف:'
                                : 'امسح النوع ده؟'}
                        </p>
                        <div className="choice">
                            {types.filter((x) => x.id !== t.id).map((x) => <button
                                key={x.id}
                                type="button"
                                className="choice-btn"
                                onClick={() => {
                                    const overrides: Record<string, string> = {};
                                    Object.keys(rota.overrides || {}).forEach((k) => { overrides[k] = rota.overrides![k] === t.id ? x.id : rota.overrides![k]; });
                                    const log: Record<string, { choice: string; at: number }> = {};
                                    Object.keys(rota.log || {}).forEach((k) => { log[k] = { ...rota.log![k], choice: rota.log![k].choice === t.id ? x.id : rota.log![k].choice }; });
                                    const alarmsNext = alarms.map((a) => (a.target === t.id ? { ...a, target: x.id as Alarm['target'] } : a));
                                    patch({ types: types.filter((y) => y.id !== t.id), cycle: cycle.map((c) => (c === t.id ? x.id : c)), overrides, log, alarms: alarmsNext });
                                    setConfirmDelete(null);
                                }}
                            >{x.name}</button>)}
                        </div>
                        <div className="picker-foot">
                            {cycle.indexOf(t.id) < 0 && <button type="button" className="btn btn--ghost btn--sm grow" onClick={() => { patch({ types: types.filter((y) => y.id !== t.id) }); setConfirmDelete(null); }}>امسح خالص</button>}
                            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirmDelete(null)}>إلغاء</button>
                        </div>
                    </div>}
                </div>)}
            </section>}


            <section className="hero">
                <span className="hero-tag"><IconClock size={13} /> النهاردة</span>
                <h2 className="hero-kind">{todayDisp.label}</h2>
                {shiftRange(rota, todayDisp.kind) ? <p className="hero-range">{shiftRange(rota, todayDisp.kind)}</p> : null}
                <p className="hero-meta">
                    {change.display.kind === todayDisp.kind
                        ? 'نفس اليوم كل مرة'
                        : <>بعد كده: <b style={{ color: shiftColor(change.display.kind, rota.theme) }}>{change.display.label}</b> — {daysLabel(change.days)}</>}
                    <br />
                    بكرة: {displayAt(rota, addDaysISO(todayISO, 1)).label}
                    {toRest !== null && (todayDisp.kind === 'day' || todayDisp.kind === 'night') ? ` · الراحة ${daysLabel(toRest)}` : ''}
                </p>
                <div className="hero-row">
                    <span className="hero-logged">{todayRecord ? `سجّلت: ${choiceLabel(todayRecord.choice, rota)}` : 'لسه ما سجلتش'}</span>
                    {todayRecord && <button type="button" className="btn btn--ghost btn--sm" onClick={clearToday}>شيل</button>}
                </div>
            </section>

            <section className="card">
                <h2 className="card-title">شيفت النهاردة</h2>
                <p className="card-sub">دوسة واحدة وخلاص — بيتسجّل على طول.</p>
                <div className="quick">
                    {quickTypes.map((t) => <button
                        key={t.id}
                        type="button"
                        className={`quick-btn ${todayRecord && todayRecord.choice === t.id ? 'is-on' : ''}`}
                        style={typeVars(t.id)}
                        onClick={() => quickLog(t.id)}
                    >
                        <span className="quick-btn-label">{t.name}</span>
                    </button>)}
                </div>
            </section>

            {missed.length > 0 && <section className="card">
                <div className="card-head">
                    <h2 className="card-title">منبهات فاتت</h2>
                    <IconBell size={18} />
                </div>
                <p className="card-sub">دول عدّوا من غير ما يرنوا. سجّل يومهم عشان متضيعش.</p>
                <ul className="missed-list">
                    {missed.slice(0, 4).map((m) => <li key={m.id}>
                        <span>{new Date(m.at).toLocaleString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}</span>
                        <button type="button" className="btn btn--soft btn--sm" onClick={() => setPicked(toISO(new Date(m.at)))}>سجّل</button>
                    </li>)}
                </ul>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => { if (b) { try { b.dismissMissed(); } catch (e) { /* ignore */ } } setMissed([]); }}>شفتهم كلهم</button>
            </section>}

            <section className="card">
                <div className="cal-head">
                    <button type="button" className="icon-btn" onClick={() => shiftMonth(1)} aria-label="الشهر الجاي"><IconChevron /></button>
                    <h2 className="cal-title">{monthTitle}</h2>
                    <button type="button" className="icon-btn" onClick={() => shiftMonth(-1)} aria-label="الشهر اللي فات" style={{ transform: 'scaleX(-1)' }}><IconChevron /></button>
                </div>
                <div className="cal-week">
                    {WEEK.map((d) => <span key={d}>{d}</span>)}
                </div>
                <div
                    className="cal-month"
                    onPointerDown={(e) => { swipe.current = { x: e.clientX, y: e.clientY }; }}
                    onPointerUp={(e) => {
                        if (!swipe.current) return;
                        const dx = e.clientX - swipe.current.x;
                        const dy = e.clientY - swipe.current.y;
                        swipe.current = null;
                        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) shiftMonth(dx < 0 ? 1 : -1);
                    }}
                >
                    {cells.map((c) => {
                        const d = displayAt(rota, c.iso);
                        return <button
                            type="button"
                            key={c.iso}
                            className={`cell cell--${d.kind} ${c.inMonth ? '' : 'is-out'} ${c.iso === todayISO ? 'is-today' : ''} ${d.overridden ? 'is-custom' : ''} ${picked === c.iso ? 'is-picked' : ''}`}
                            style={typeVars(d.kind)}
                            onClick={() => setPicked(c.iso)}
                            aria-label={`${dayName(c.iso)} ${fromISO(c.iso).getDate()} — ${d.label}`}
                        >
                            <span className="cell-num">{fromISO(c.iso).getDate()}</span>
                            <span className="cell-kind">{d.short}</span>
                        </button>;
                    })}
                </div>
                <div className="legend">
                    {types.map((t) => <span key={t.id} style={typeVars(t.id)}><i className="dot" />{t.name}</span>)}
                </div>

                {picked && <div className="picker" ref={pickerRef}>
                    <p className="picker-title">{dayName(picked)} {fromISO(picked).getDate()} {monthName(picked)}</p>
                    <div className="choice">
                        {types.map((t) => <button
                            key={t.id}
                            type="button"
                            className={`choice-btn ${recordAt(rota, picked)?.choice === t.id ? 'is-on' : ''}`}
                            style={typeVars(t.id)}
                            onClick={() => choose(picked, t.id)}
                        >{t.name}</button>)}
                    </div>
                    <div className="picker-foot">
                        <button type="button" className="btn btn--ghost btn--sm grow" onClick={() => choose(picked, 'work')}>شغل زي الدور</button>
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPicked(null)}>قفل</button>
                    </div>
                    <p className="hint">الدور بيقول اليوم ده: {kindLabel(displayAt(rota, picked).rotaKind)}.</p>
                </div>}
            </section>

            <section className="card">
                <div className="cal-head">
                    <button type="button" className="icon-btn" onClick={() => setTallyCursor((c) => ({ year: new Date(c.year, c.month + 1, 1).getFullYear(), month: new Date(c.year, c.month + 1, 1).getMonth() }))} aria-label="الشهر الجاي"><IconChevron /></button>
                    <h2 className="cal-title">تقرير {tallyTitle}</h2>
                    <button type="button" className="icon-btn" onClick={() => setTallyCursor((c) => ({ year: new Date(c.year, c.month - 1, 1).getFullYear(), month: new Date(c.year, c.month - 1, 1).getMonth() }))} aria-label="الشهر اللي فات" style={{ transform: 'scaleX(-1)' }}><IconChevron /></button>
                </div>
                <div className="strip">
                    {types.map((t) => <div className="st" key={t.id} style={typeVars(t.id)}>
                        <b>{tally.byType[t.id] || 0}</b>
                        <i>{t.name}</i>
                    </div>)}
                </div>
                <div className="row"><span className="row-label">الدور كان متوقع</span><span className="step-value">{hoursLabel}</span></div>
                <div className="row"><span className="row-label">اللي سجلته</span><span className="step-value">{tally.logged} ساعة</span></div>
                <div className="row"><span className="row-label">الفرق</span><span className="step-value" style={{ color: tally.logged - tally.hours === 0 ? 'var(--ink)' : 'var(--accent)' }}>{tally.logged - tally.hours > 0 ? '+' : ''}{tally.logged - tally.hours} ساعة</span></div>
                <p className="hint">الساعات بتتحسب من أنواع الشيفتات اللي معلّمة إنها بتتحسب. الباقي بيتعدّ أيام بس.</p>
            </section>

                        <section className="card">
                <div className="card-head">
                    <h2 className="card-title">سجل الأيام</h2>
                    <span className="card-sub" style={{ margin: 0 }}>{entries.length} يوم</span>
                </div>
                {entries.length === 0
                    ? <div className="empty">
                        <div className="empty-icon"><IconShift /></div>
                        <p className="empty-title">مفيش أيام مسجّلة</p>
                        <p className="empty-text">دوس على نهار أو ليل أو راحة فوق، أو على أي يوم في التقويم.</p>
                    </div>
                    : <ul className="log-list">
                        {entries.map((e) => <li key={e.iso}>
                            <span>{dayName(e.iso)} {fromISO(e.iso).getDate()} {monthName(e.iso)}</span>
                            <span className="log-chip" style={typeVars(e.choice)}>{typeName(rota, e.choice)}</span>
                        </li>)}
                    </ul>}
            </section>
        </div>}

        {tab === 'alarms' && <div className="view" key="alarms">
            <section className="card">
                {alarms.length === 0
                    ? <div className="empty">
                        <div className="empty-icon"><IconBell /></div>
                        <p className="empty-title">مفيش منبهات</p>
                        <p className="empty-text">زوّد منبه، واختار هو يرن في أيام النهار ولا أيام الليل ولا كل يوم.</p>
                        <button type="button" className="btn btn--block" onClick={addAlarm}><IconPlus size={18} /> زوّد منبه</button>
                    </div>
                    : <>
                        {alarms.map((a) => <div className="alarm" key={a.id}>
                            {editing === a.id
                                ? <>
                                    <div className="alarm-edit">
                                        <Stepper label="الساعة" value={a.h} min={0} max={23} onChange={(v) => updateAlarm(a.id, { h: v })} />
                                        <div className="row">
                                            <span className="row-label">الدقايق</span>
                                            <div className="stepper">
                                                <button type="button" className="step" onClick={() => updateAlarm(a.id, { m: (a.m + 55) % 60 })} aria-label="أنقص ٥ دقايق"><IconMinus size={18} /></button>
                                                <input
                                                    type="number"
                                                    className="input input--num"
                                                    min={0}
                                                    max={59}
                                                    value={a.m}
                                                    onChange={(e) => updateAlarm(a.id, { m: Math.max(0, Math.min(59, parseInt(e.target.value || '0', 10))) })}
                                                />
                                                <button type="button" className="step" onClick={() => updateAlarm(a.id, { m: (a.m + 5) % 60 })} aria-label="زوّد ٥ دقايق"><IconPlus size={18} /></button>
                                            </div>
                                        </div>
                                        <div className="choice">
                                            <button type="button" className={`choice-btn choice-btn--day ${a.target === 'day' ? 'is-on' : ''}`} style={typeVars('day')} onClick={() => updateAlarm(a.id, { target: 'day' })}>أيام النهار</button>
                                            <button type="button" className={`choice-btn choice-btn--night ${a.target === 'night' ? 'is-on' : ''}`} style={typeVars('night')} onClick={() => updateAlarm(a.id, { target: 'night' })}>أيام الليل</button>
                                            <button type="button" className={`choice-btn choice-btn--all ${a.target === 'all' ? 'is-on' : ''}`} onClick={() => updateAlarm(a.id, { target: 'all' })}>كل يوم</button>
                                        </div>
                                    </div>
                                    <div className="picker-foot">
                                        <button type="button" className="btn btn--sm grow" onClick={() => setEditing(null)}><IconCheck size={17} /> تم</button>
                                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => removeAlarm(a.id)}><IconTrash size={17} /> امسح</button>
                                    </div>
                                </>
                                : <>
                                    <div className="alarm-line">
                                        <span className="alarm-time">{clockLabel(a.h, a.m)}</span>
                                        <span className={`alarm-target alarm-target--${a.target}`}>{a.target === 'day' ? 'أيام النهار' : a.target === 'night' ? 'أيام الليل' : 'كل يوم'}</span>
                                        <span className="alarm-spacer" />
                                        <button type="button" className={`toggle ${a.enabled ? 'is-on' : ''}`} onClick={() => updateAlarm(a.id, { enabled: !a.enabled })}>{a.enabled ? 'شغال' : 'مقفول'}</button>
                                        <button type="button" className="icon-btn" onClick={() => setEditing(a.id)} aria-label="تعديل"><IconPencil size={18} /></button>
                                    </div>
                                    <p className="alarm-next">{alarmNextText(rota, a)}</p>
                                </>}
                        </div>)}
                        <button type="button" className="btn btn--ghost btn--block" style={{ marginTop: 12 }} onClick={addAlarm}><IconPlus size={18} /> زوّد منبه</button>
                    </>}
                <p className="hint">كل منبه بيرن في أقرب يوم يطابق نوعه، ومعاه زراير تسجيل على طول.</p>
            </section>

            <section className="card">
                <div className="hrow-head">
                    <span className="hrow-icon"><IconPulse /></span>
                    <span className="hrow-title">المنبه مش بيرن؟</span>
                </div>
                <p className="hrow-note">شوف شاشة الحالة — فيها كل إذن ناقص بزر يفتحه.</p>
                <button type="button" className="btn btn--soft btn--sm" onClick={() => setTab('health')}>افتح الحالة</button>
            </section>
        </div>}

        {tab === 'theme' && <div className="view" key="theme">
            <section className="card">
                <h2 className="card-title">ستايل التطبيق</h2>
                <p className="card-sub">أي واحد تدوس عليه بيتغيّر على طول ويفضل محفوظ.</p>
                <div className="themes">
                    {([
                        ['dark', 'غامق', ''],
                        ['amoled', 'أسود أموليد', 'pv--amoled'],
                        ['light', 'فاتح', 'pv--light'],
                    ] as Array<[string, string, string]>).map(([value, label, pv]) => <button
                        key={value}
                        type="button"
                        className={`theme-card ${(rota.theme || 'dark') === value ? 'is-on' : ''}`}
                        onClick={() => setTheme(value as Rota['theme'])}
                    >
                        <div className={`theme-preview ${pv}`}><i /><i /><i /></div>
                        <span className="theme-name">{label}</span>
                    </button>)}
                </div>
                <p className="hint">التلاتة نفس التصميم على أرضية مختلفة. أموليد أسود خالص للشاشات الأموليد، وفاتح لو بتحب الورق.</p>
            </section>

            {dynSupported && <section className="card">
                <div className="row">
                    <span className="row-label">ألوان ورق الحايط</span>
                    <button
                        type="button"
                        className={`toggle ${rota.dynamic ? 'is-on' : ''}`}
                        onClick={() => persist({ ...rota, dynamic: !rota.dynamic })}
                    >{rota.dynamic ? 'شغال' : 'مقفول'}</button>
                </div>
                <p className="hint">{rota.dynamic && dynMono
                    ? 'ورق الحايط بتاعك أبيض وأسود، مفيش لون يتسحب منه — فالتلات ألوان الأساسية شغالة زي ما هي. جرّب ورق فيه لون وهتلاقي التطبيق خد لونه.'
                    : 'لما تشغّلها، ألوان الشيفتات بتتسحب من ورق الحايط نفسه: نهار من لون الورق، وليل أبرد منه، وراحة ناحية الأخضر — وبتتغيّر لوحدها لو غيّرت الورق. الزجاج والشكل زي ما هو، اللون بس.'}</p>
            </section>}

            <section className="card">
                <div className="row">
                    <span className="row-label">تحديث تلقائي</span>
                    <button
                        type="button"
                        className={`toggle ${rota.autoUpdate ? 'is-on' : ''}`}
                        onClick={() => persist({ ...rota, autoUpdate: !rota.autoUpdate })}
                    >{rota.autoUpdate ? 'شغال' : 'مقفول'}</button>
                </div>
                <p className="hint">لما تشغّله، التطبيق ينزّل النسخة الجديدة لوحده في الخلفية ويتأكد من توقيعها، وبعدين يجيلك إشعار واحد: دوس تثبيت وخلاص. مش بيظهرلك كارت ولا بيقاطعك وانت شغال. أندرويد بيفرض دوسة تأكيد واحدة — مفيش طريقة تتشال من غير روت.</p>
                {rota.autoUpdate && autoNote === 'ready' && <p className="hint">آخر مرة: التحديث اتنزّل واتأكد، مستني تدوس تثبيت من الإشعار.</p>}
                {rota.autoUpdate && autoNote === 'permission' && <p className="hint">آخر مرة: اتنزّل، بس محتاج إذن التثبيت من مصادر غير معروفة.</p>}
                {rota.autoUpdate && autoNote === 'failed' && <p className="hint">آخر مرة: التحميل مقطّع. هيعيد لوحده في الفحص الجاي.</p>}
            </section>

            <section className="card">
                <h2 className="card-title">نسخة احتياطية</h2>
                <p className="card-sub">كل حاجة: الدور، المنبهات، السجل، والشكل — في ملف واحد تقدر تحتفظ بيه.</p>
                <div className="stack">
                    <button type="button" className="btn btn--block" onClick={exportBackup}>احفظ نسخة على الموبايل</button>
                    <button type="button" className="btn btn--ghost btn--block" onClick={importBackup}>رجّع من نسخة</button>
                </div>
                {backupNote && <p className="hint">{backupNote}</p>}
            </section>

            <section className="card">
                <h2 className="card-title">عن التطبيق</h2>
                <div className="row"><span className="row-label">النسخة</span><span className="card-sub" dir="ltr" style={{ margin: 0 }}>3.4 (22)</span></div>
                <div className="row"><span className="row-label">شغال من غير نت</span><span className="hrow-state is-ok">تمام</span></div>
                <div className="row"><span className="row-label">اتعمل بواسطة</span><span className="card-sub" style={{ margin: 0 }}>حسن حسين · HassanHussein88</span></div>
                <div className="row"><span className="row-label">الأذونات</span><span className="card-sub" style={{ margin: 0 }}>منبهات، إشعارات، نت للتحديث</span></div>
                <div className="row">
                    <span className="row-label">التحديثات</span>
                    <span className="row-value">
                        {update && update.available
                            ? <>
                                <span className="update-ver">نسخة {update.name}</span>
                                <button type="button" className="row-action" onClick={installUpdate} disabled={upState.state === 'downloading'}>
                                    {upState.state === 'downloading' ? 'بينزّل…' : 'تثبيت'}
                                </button>
                            </>
                            : <span className="card-sub" style={{ margin: 0 }}>{upState.checked > 0 ? (upState.why ? 'الفحص مش واصل' : 'على آخر نسخة') : 'بتتأكد لوحدها'}</span>}
                    </span>
                </div>
                {update && update.available && rota.autoUpdate && <p className="hint">التحديث التلقائي شغال — هينزّل لوحده ويجيلك إشعار تثبيت.</p>}
                {upState.message && upState.state !== 'idle' && <p className="hint">{upState.message}</p>}
                {updateNote && <p className="hint">{updateNote}</p>}
                {!updateNote && upState.why && upState.checked > 0 && <p className="hint">الفحص مش واصل: <span dir="ltr">{upState.why}</span></p>}
                {!update?.available && <button type="button" className="btn btn--ghost btn--block" style={{ marginTop: 10 }} onClick={checkUpdateNow}>دوّر على تحديث</button>}
                <p className="hint">كل حاجة بتتسجّل على الموبايل بس. مفيش سيرفر ولا تحليلات. النت بيتستخدم في حاجة واحدة: إنه يشوف فيه نسخة جديدة ولا لأ.</p>
            </section>
        </div>}

        {tab === 'share' && <div className="view" key="share">
            <section className="card">
                <h2 className="card-title">كود التحميل</h2>
                <p className="card-sub">خلّي صاحبك يصوّره بكاميرا الموبايل وينزّل التطبيق على طول.</p>
                <QrCode text={DOWNLOAD_URL} size={260} />
                <p className="qr-link">{DOWNLOAD_URL}</p>
                <div className="stack">
                    <button type="button" className="btn btn--block" onClick={shareApp}><IconShare size={18} /> ابعتها واتساب أو أي حاجة</button>
                </div>
                <p className="hint">اللينك بيفتح آخر نسخة على GitHub، والكود متولّد جوّا التطبيق من غير نت.</p>
            </section>

            <section className="card">
                <h2 className="card-title">قوله إيه</h2>
                <p className="card-sub">{SHARE_LINE}</p>
                <div className="stack">
                    <button type="button" className="btn btn--ghost btn--block" onClick={() => {
                        const bb = bridge();
                        if (bb && bb.share) { try { bb.share(`${SHARE_LINE} ${DOWNLOAD_URL}`); } catch (e) { /* ignore */ } }
                    }}>ابعت الرسالة باللينك</button>
                </div>
            </section>
        </div>}

        {tab === 'health' && <div className="view" key="health">
            <section className="card">
                <HealthRow
                    ok={health ? health.exact : null}
                    icon={<IconClock />}
                    title="منبهات دقيقة"
                    note="من غيرها الموبايل بيأخّر المنبه دقايق. لازم تكون مسموحة."
                    action={b ? () => b.openExactAlarmSettings() : undefined}
                />
                <HealthRow
                    ok={health ? health.battery : null}
                    icon={<IconBattery />}
                    title="البطارية من غير قيود"
                    note="لو التطبيق تحت توفير الطاقة، النظام بيقفل المنبه. خلّيه No restrictions."
                    action={b ? () => b.openBatterySettings() : undefined}
                    actionLabel="اسمح بالبطارية"
                />
                <HealthRow
                    ok={health ? health.notif : null}
                    icon={<IconBell />}
                    title="إذن الإشعارات"
                    note="من غيره المنبه بيصحّي النظام لكن مفيش صوت ولا زراير تسجيل."
                    action={b ? () => b.openNotificationSettings() : undefined}
                />
                <HealthRow
                    ok={health ? health.fullScreen : null}
                    icon={<IconLock />}
                    title="يظهر فوق شاشة القفل"
                    note="يخلي المنبه يفتح على الشاشة حتى لو الموبايل مقفول."
                    action={b ? () => b.openFullScreenSettings() : undefined}
                />
                <HealthRow
                    ok={null}
                    icon={<IconPhone />}
                    title="Auto-launch على ون بلس وأوبو"
                    note="ColorOS بيمنع التطبيقات من الشغل في الخلفية. خلّي Auto-launch شغال."
                    action={b ? () => b.openAppSettings() : undefined}
                    actionLabel="إعدادات التطبيق"
                />
                <HealthRow
                    ok={health ? health.armed : null}
                    icon={<IconShield />}
                    title="منبه مسجّل"
                    note={nextAlarmText}
                />
            </section>

            <section className="card">
                <div className="card-head">
                    <h2 className="card-title">منبهات فاتت</h2>
                    <IconBell size={18} />
                </div>
                {missed.length === 0
                    ? <div className="empty">
                        <div className="empty-icon"><IconCheck /></div>
                        <p className="empty-title">مفيش منبهات فايتة</p>
                        <p className="empty-text">لو حصل، هتلاقيها هنا وفي الشاشة الرئيسية.</p>
                    </div>
                    : <>
                        <ul className="missed-list">
                            {missed.map((m) => <li key={m.id}>
                                <span>{new Date(m.at).toLocaleString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}</span>
                                <button type="button" className="btn btn--soft btn--sm" onClick={() => { setTab('shift'); setPicked(toISO(new Date(m.at))); }}>سجّل</button>
                            </li>)}
                        </ul>
                        <button type="button" className="btn btn--ghost btn--sm" onClick={() => { if (b) { try { b.dismissMissed(); } catch (e) { /* ignore */ } } setMissed([]); }}>شفتهم كلهم</button>
                    </>}
            </section>
        </div>}

        <p className="footnote">ورديتي · شغال على الموبايل من غير نت</p>
    </div>;
}
