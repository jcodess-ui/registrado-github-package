import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import QRCode from "qrcode";
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowUpRight, Bell, CalendarDays, Camera,
  Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, ClipboardCheck,
  Clock3, Download, Ellipsis, ExternalLink, FileText, Filter, LayoutDashboard, Link2,
  Mail, Menu, MoreHorizontal, Plus, Search, Send, Settings, ShieldCheck, SlidersHorizontal,
  Ticket, UserRound, Users, X, XCircle,
} from "lucide-react";

type Status = "Registered" | "Checked In" | "Pending" | "Cancelled";
type Attendee = {
  id: number;
  attendeeId: string;
  qrToken: string;
  qrImage?: string | null;
  fullName: string;
  email: string;
  organization: string;
  phone: string;
  status: Status;
  registeredAt: string;
  checkedInAt?: string | null;
  emailCount: number;
  lastEmailAt?: string | null;
  lastEmailStatus?: string | null;
};
type View = "Dashboard" | "Registration Form" | "QR Check-In Scanner" | "Email & Tickets" | "Settings";
type MailResult = { delivered: boolean; preview: boolean; detail: string; sentAt: string; attendeeId: string };

const eventDefaults = {
  name: "The Future of Interface Design",
  date: "December 12, 2026 · 9:30 AM",
  venue: "Southbank Forum, London",
  capacity: "120",
};
const statusOptions: Status[] = ["Registered", "Checked In", "Pending", "Cancelled"];
const filters = ["All", ...statusOptions] as const;
const initialSample: Attendee[] = [
  { id: 1, attendeeId: "REG-2026-1048", qrToken: "a3f49ac728ab0ff1f1ba", fullName: "Olivia Chen", email: "olivia.chen@northstar.design", organization: "Northstar Studio", phone: "+44 7700 900 271", status: "Checked In", registeredAt: "2026-11-24T10:15:00.000Z", checkedInAt: "2026-11-30T08:48:00.000Z", emailCount: 1, lastEmailStatus: "preview" },
  { id: 2, attendeeId: "REG-2026-1047", qrToken: "3b61b7db8a441ca9f72d", fullName: "Marcus Williams", email: "marcus@formandfield.co", organization: "Form & Field", phone: "+44 7700 900 186", status: "Registered", registeredAt: "2026-11-24T09:42:00.000Z", emailCount: 1, lastEmailStatus: "preview" },
  { id: 3, attendeeId: "REG-2026-1046", qrToken: "8cb184f933fa03d86a71", fullName: "Priya Kapoor", email: "priya.kapoor@studioaxis.com", organization: "Studio Axis", phone: "+44 7700 900 614", status: "Pending", registeredAt: "2026-11-23T16:10:00.000Z", emailCount: 0 },
  { id: 4, attendeeId: "REG-2026-1045", qrToken: "d05c5f06d503eba13daa", fullName: "James Okafor", email: "j.okafor@atelierwest.uk", organization: "Atelier West", phone: "+44 7700 900 438", status: "Registered", registeredAt: "2026-11-23T13:28:00.000Z", emailCount: 1, lastEmailStatus: "preview" },
  { id: 5, attendeeId: "REG-2026-1044", qrToken: "42cf94d17b57c9e11a04", fullName: "Sofia Laurent", email: "sofia@setform.paris", organization: "Setform", phone: "+33 6 12 34 56 78", status: "Cancelled", registeredAt: "2026-11-22T11:05:00.000Z", emailCount: 0 },
  { id: 6, attendeeId: "REG-2026-1043", qrToken: "c17a891b6bcd5f647a20", fullName: "Ethan Patel", email: "ethan.patel@commonroom.studio", organization: "Common Room", phone: "+44 7700 900 355", status: "Checked In", registeredAt: "2026-11-21T14:45:00.000Z", checkedInAt: "2026-11-30T08:51:00.000Z", emailCount: 1, lastEmailStatus: "preview" },
];
const STORAGE_KEY = "registrado.attendees.v1";
const EVENT_KEY = "registrado.event.v1";
const MAIL_KEY = "registrado.outbox.v1";

function readLocal(): Attendee[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved) as Attendee[];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initialSample));
  } catch { /* storage can be disabled */ }
  return initialSample;
}
function persistLocal(rows: Attendee[]) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(rows)); } catch { /* API remains available */ }
}
function readMail(): MailResult[] {
  try { return JSON.parse(localStorage.getItem(MAIL_KEY) ?? "[]") as MailResult[]; } catch { return []; }
}
function saveMail(row: MailResult) {
  try { localStorage.setItem(MAIL_KEY, JSON.stringify([row, ...readMail()].slice(0, 40))); } catch { /* non-blocking preview log */ }
}
function initials(name: string) { return name.split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase(); }
function displayDate(date: string) { return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(date)); }
function makeId(existing: Attendee[]) {
  let id = "";
  do { id = `REG-2026-${String(Math.floor(1000 + Math.random() * 9000))}`; } while (existing.some(person => person.attendeeId === id));
  return id;
}
function safeQr(decoded: string): { id: string; token?: string } {
  try {
    const payload = JSON.parse(decoded) as { id?: string; token?: string; attendeeId?: string };
    return { id: payload.id ?? payload.attendeeId ?? "", token: payload.token };
  } catch { return { id: decoded.trim() }; }
}

function Brand() {
  return <div className="brand-lockup"><img src="/registrado-logo.png" alt="Registrado logo" /><div><span>Registrado</span><small>EVENT DESK</small></div></div>;
}

function StatusBadge({ status }: { status: Status }) {
  const icon = status === "Checked In" ? <Check size={12} /> : status === "Pending" ? <Clock3 size={12} /> : status === "Cancelled" ? <X size={12} /> : <CheckCircle2 size={12} />;
  return <span className={`status-badge status-${status.toLowerCase().replaceAll(" ", "-")}`}>{icon}{status}</span>;
}

function IconButton({ label, children, onClick, className = "" }: { label: string; children: React.ReactNode; onClick: () => void; className?: string }) {
  return <button type="button" className={`icon-button ${className}`} aria-label={label} title={label} onClick={onClick}>{children}</button>;
}

function useQrData(attendee: Attendee | null) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    let alive = true;
    if (!attendee) { setQr(""); return; }
    if (attendee.qrImage) { setQr(attendee.qrImage); return () => { alive = false; }; }
    QRCode.toDataURL(JSON.stringify({ id: attendee.attendeeId, token: attendee.qrToken }), { width: 340, margin: 2, errorCorrectionLevel: "H", color: { dark: "#082559", light: "#ffffff" } }).then(value => { if (alive) setQr(value); }).catch(() => setQr(""));
    return () => { alive = false; };
  }, [attendee]);
  return qr;
}

export default function Home() {
  const [attendees, setAttendees] = useState<Attendee[]>(() => readLocal());
  const [currentView, setCurrentView] = useState<View>(() => new URLSearchParams(window.location.search).get("view") === "register" ? "Registration Form" : "Dashboard");
  const [filter, setFilter] = useState<(typeof filters)[number]>("All");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [activeAttendee, setActiveAttendee] = useState<Attendee | null>(null);
  const [modal, setModal] = useState<"register" | "ticket" | "edit" | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error" | "info"; text: string } | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [apiState, setApiState] = useState<"connecting" | "online" | "local">("connecting");
  const [event, setEvent] = useState(() => {
    try { return { ...eventDefaults, ...JSON.parse(localStorage.getItem(EVENT_KEY) ?? "{}") }; } catch { return eventDefaults; }
  });
  const [mailLog, setMailLog] = useState<MailResult[]>(() => readMail());
  const [mailBusy, setMailBusy] = useState<string | null>(null);
  const [scanText, setScanText] = useState("");
  const [scannerBusy, setScannerBusy] = useState(false);
  const [scannerMessage, setScannerMessage] = useState("");
  const [cameraId, setCameraId] = useState("");
  const [cameraNames, setCameraNames] = useState<{ id: string; label: string }[]>([]);
  const [cameraRunning, setCameraRunning] = useState(false);
  const [registrationLinkCopied, setRegistrationLinkCopied] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState<Attendee | null>(null);
  const [form, setForm] = useState({ fullName: "", email: "", organization: "", phone: "" });
  const [formError, setFormError] = useState("");
  const [formBusy, setFormBusy] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const cameraContainer = "registrado-camera-reader";
  const ticketQr = useQrData(activeAttendee);
  const passQr = useQrData(selectedTicket);

  const notify = useCallback((text: string, kind: "success" | "error" | "info" = "success") => {
    setNotice({ text, kind });
    window.setTimeout(() => setNotice(null), 4200);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/attendees").then(async response => {
      if (!response.ok) throw new Error("Local fallback");
      return response.json() as Promise<Attendee[]>;
    }).then(remoteRows => {
      if (!active) return;
      const localRows = readLocal();
      const remoteIds = new Set(remoteRows.map(row => row.attendeeId));
      const unsyncedLocal = localRows.filter(row => !remoteIds.has(row.attendeeId));
      const merged = [...remoteRows, ...unsyncedLocal].sort((a, b) => +new Date(b.registeredAt) - +new Date(a.registeredAt));
      setAttendees(merged);
      persistLocal(merged);
      setApiState("online");
    }).catch(() => { if (active) setApiState("local"); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const onAwayClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest(".row-action-wrap")) setMenuId(null);
    };
    document.addEventListener("click", onAwayClick);
    return () => document.removeEventListener("click", onAwayClick);
  }, []);

  useEffect(() => {
    try { localStorage.setItem(EVENT_KEY, JSON.stringify(event)); } catch { /* optional */ }
  }, [event]);

  useEffect(() => {
    if (currentView !== "QR Check-In Scanner" || !cameraRunning) return;
    let cancelled = false;
    const create = async () => {
      try {
        const cameras = await Html5Qrcode.getCameras();
        if (cancelled) return;
        setCameraNames(cameras.map((camera, index) => ({ id: camera.id, label: camera.label || `Camera ${index + 1}` })));
        const id = cameraId || cameras[0]?.id;
        if (!id) throw new Error("No camera was detected. Use manual check-in below.");
        const scanner = new Html5Qrcode(cameraContainer);
        scannerRef.current = scanner;
        await scanner.start(id, { fps: 10, qrbox: { width: 230, height: 230 }, aspectRatio: 1 }, (decoded) => {
          if (cancelled) return;
          setCameraRunning(false);
          setScannerMessage("QR code detected. Verifying attendee…");
          const payload = safeQr(decoded);
          void processCheckIn(payload.id, payload.token, true);
        }, () => undefined);
      } catch (error) {
        if (!cancelled) {
          setCameraRunning(false);
          setScannerMessage(error instanceof Error ? error.message : "Camera unavailable. Use manual check-in below.");
        }
      }
    };
    void create();
    return () => {
      cancelled = true;
      const reader = scannerRef.current;
      scannerRef.current = null;
      if (reader?.isScanning) void reader.stop().then(() => reader.clear()).catch(() => undefined);
    };
  // Camera settings change only when the operator explicitly starts or changes camera.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentView, cameraRunning, cameraId]);

  const counts = useMemo(() => ({
    total: attendees.filter(row => row.status !== "Cancelled").length,
    checked: attendees.filter(row => row.status === "Checked In").length,
    pending: attendees.filter(row => row.status === "Pending").length,
    registered: attendees.filter(row => row.status === "Registered").length,
    cancelled: attendees.filter(row => row.status === "Cancelled").length,
  }), [attendees]);

  const filtered = useMemo(() => attendees.filter(row => {
    const matchesFilter = filter === "All" || row.status === filter;
    const term = search.trim().toLowerCase();
    const matchesSearch = !term || [row.fullName, row.email, row.organization, row.attendeeId, row.phone].some(value => value.toLowerCase().includes(term));
    return matchesFilter && matchesSearch;
  }), [attendees, filter, search]);

  const navItems: { name: View; icon: React.ReactNode; description: string }[] = [
    { name: "Dashboard", icon: <LayoutDashboard size={18} />, description: "Attendee records" },
    { name: "Registration Form", icon: <FileText size={18} />, description: "Public sign-up form" },
    { name: "QR Check-In Scanner", icon: <ScanIcon />, description: "On-site check-in" },
    { name: "Email & Tickets", icon: <Ticket size={18} />, description: "Ticket delivery" },
    { name: "Settings", icon: <Settings size={18} />, description: "Seminar details" },
  ];

  function updateRows(next: Attendee[]) {
    setAttendees(next);
    persistLocal(next);
  }

  async function syncStatus(row: Attendee, status: Status) {
    try {
      const response = await fetch(`/api/attendees/${encodeURIComponent(row.attendeeId)}/status`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
      if (response.ok) return await response.json() as Attendee;
    } catch { /* local fallback below */ }
    return { ...row, status, checkedInAt: status === "Checked In" ? new Date().toISOString() : null };
  }

  async function processCheckIn(id: string, token?: string, fromCamera = false) {
    const match = attendees.find(person => person.attendeeId.toLowerCase() === id.toLowerCase());
    if (!match) {
      setScannerMessage(`No attendee found for “${id || "that QR code"}”. Check the ID and try again.`);
      if (fromCamera) notify("Attendee not found. QR code was not accepted.", "error");
      return;
    }
    if (token && token !== match.qrToken) {
      setScannerMessage("QR verification failed. The code does not match this attendee record.");
      if (fromCamera) notify("QR verification failed.", "error");
      return;
    }
    if (match.status === "Checked In") {
      setScannerMessage(`${match.fullName} has already checked in.`);
      notify(`${match.fullName} is already checked in.`, "info");
      return;
    }
    if (match.status === "Cancelled") {
      setScannerMessage("This registration was cancelled. Check-in was not recorded.");
      notify("This registration was cancelled.", "error");
      return;
    }
    setScannerBusy(true);
    let updated: Attendee = { ...match, status: "Checked In", checkedInAt: new Date().toISOString() };
    try {
      const response = await fetch(`/api/attendees/${encodeURIComponent(match.attendeeId)}/check-in`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(token ? { qrToken: token } : {}) });
      if (response.status === 409) {
        const conflict = await response.json() as { error?: string };
        setScannerBusy(false);
        setScannerMessage(conflict.error || `${match.fullName} could not be checked in twice.`);
        notify(conflict.error || "This attendee has already checked in.", "info");
        return;
      }
      if (response.ok) { updated = await response.json() as Attendee; setApiState("online"); }
      else if (response.status === 503) setApiState("local");
    } catch { setApiState("local"); }
    updateRows(attendees.map(person => person.attendeeId === match.attendeeId ? { ...person, ...updated, status: "Checked In", checkedInAt: updated.checkedInAt ?? new Date().toISOString() } : person));
    setScannerBusy(false);
    setScanText("");
    setScannerMessage(`Checked In — ${match.fullName}, ${match.organization}`);
    notify(`${match.fullName} checked in.`, "success");
  }

  async function submitRegistration(eventObj: React.FormEvent<HTMLFormElement>) {
    eventObj.preventDefault();
    setFormError("");
    const normalized = { fullName: form.fullName.trim().replace(/\s+/g, " "), email: form.email.trim().toLowerCase(), organization: form.organization.trim(), phone: form.phone.trim() };
    if (normalized.fullName.length < 2 || normalized.organization.length < 2 || normalized.phone.replace(/\D/g, "").length < 7) {
      setFormError("Please enter a full name, organization, and valid contact number."); return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.email)) { setFormError("Enter a valid email address."); return; }
    if (attendees.some(row => row.email.toLowerCase() === normalized.email)) { setFormError("This email address is already registered."); return; }
    setFormBusy(true);
    const attendeeId = makeId(attendees);
    const record: Attendee = { id: Date.now(), attendeeId, qrToken: crypto.randomUUID().replaceAll("-", "").slice(0, 24), ...normalized, status: "Registered", registeredAt: new Date().toISOString(), emailCount: 0 };
    try {
      const response = await fetch("/api/attendees", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(record) });
      if (response.status === 409) { setFormError("This email address is already registered. Please use another email."); setFormBusy(false); return; }
      if (response.ok) {
        const saved = await response.json() as Attendee;
        record.id = saved.id; record.registeredAt = saved.registeredAt; record.qrImage = saved.qrImage;
        setApiState("online");
      }
    } catch { setApiState("local"); }
    const next = [record, ...attendees];
    updateRows(next);
    setSelectedTicket(record);
    setActiveAttendee(record);
    setForm({ fullName: "", email: "", organization: "", phone: "" });
    setFormBusy(false);
    setModal("ticket");
    setCurrentView("Dashboard");
    notify("Registration confirmed. Your QR ticket is ready.");
    void sendTicket(record, false);
  }

  async function sendTicket(row: Attendee, showNotice = true) {
    setMailBusy(row.attendeeId);
    let result: MailResult = { attendeeId: row.attendeeId, delivered: false, preview: true, detail: "Saved to the test inbox. Add Resend credentials in the server environment to deliver live email.", sentAt: new Date().toISOString() };
    try {
      const response = await fetch(`/api/attendees/${encodeURIComponent(row.attendeeId)}/email`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event }) });
      if (response.ok) result = await response.json() as MailResult;
      else if (response.status !== 503) {
        const body = await response.json() as { error?: string };
        result.detail = body.error || result.detail;
      }
    } catch { /* local test inbox remains available */ }
    saveMail(result);
    setMailLog(readMail());
    updateRows(attendees.map(person => person.attendeeId === row.attendeeId ? { ...person, emailCount: person.emailCount + 1, lastEmailAt: result.sentAt, lastEmailStatus: result.delivered ? "sent" : "preview" } : person));
    setMailBusy(null);
    if (showNotice) notify(result.delivered ? `Ticket email sent to ${row.email}.` : "Ticket saved to the test inbox preview.", result.delivered ? "success" : "info");
  }

  async function submitEdit(eventObj: React.FormEvent<HTMLFormElement>) {
    eventObj.preventDefault();
    if (!activeAttendee) return;
    setFormError("");
    const normalized = { fullName: form.fullName.trim().replace(/\s+/g, " "), email: form.email.trim().toLowerCase(), organization: form.organization.trim(), phone: form.phone.trim() };
    if (normalized.fullName.length < 2 || normalized.organization.length < 2 || normalized.phone.replace(/\D/g, "").length < 7) { setFormError("Please check the name, organization, and contact number."); return; }
    if (attendees.some(row => row.attendeeId !== activeAttendee.attendeeId && row.email.toLowerCase() === normalized.email)) { setFormError("Another attendee already uses this email address."); return; }
    setFormBusy(true);
    let updated: Attendee = { ...activeAttendee, ...normalized };
    try {
      const response = await fetch(`/api/attendees/${encodeURIComponent(activeAttendee.attendeeId)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(normalized) });
      if (response.status === 409) { const body = await response.json() as { error?: string }; setFormError(body.error || "This email address is already in use."); setFormBusy(false); return; }
      if (response.ok) { updated = await response.json() as Attendee; setApiState("online"); }
    } catch { setApiState("local"); }
    updateRows(attendees.map(row => row.attendeeId === updated.attendeeId ? updated : row));
    setActiveAttendee(updated);
    setFormBusy(false);
    setModal(null);
    notify("Attendee details updated.");
  }

  async function updateStatus(row: Attendee, status: Status) {
    const updated = await syncStatus(row, status);
    updateRows(attendees.map(person => person.attendeeId === row.attendeeId ? { ...person, ...updated, status } : person));
    setMenuId(null);
    notify(`${row.fullName} marked ${status.toLowerCase()}.`);
  }

  async function deleteAttendee(row: Attendee) {
    if (!window.confirm(`Delete ${row.fullName} (${row.attendeeId})? This cannot be undone.`)) return;
    try { await fetch(`/api/attendees/${encodeURIComponent(row.attendeeId)}`, { method: "DELETE" }); } catch { /* local fallback */ }
    updateRows(attendees.filter(person => person.attendeeId !== row.attendeeId));
    setMenuId(null);
    notify("Attendee removed.", "info");
  }

  function openRegistration() {
    setFormError(""); setForm({ fullName: "", email: "", organization: "", phone: "" }); setModal("register");
  }
  function openTicket(row: Attendee) { setActiveAttendee(row); setModal("ticket"); setMenuId(null); }
  function downloadTicket(row: Attendee, qr: string) {
    if (!qr) return;
    const anchor = document.createElement("a"); anchor.href = qr; anchor.download = `${row.attendeeId}-ticket.png`; anchor.click();
  }
  async function copyFormLink() {
    try { await navigator.clipboard.writeText(`${window.location.origin}/?view=register`); setRegistrationLinkCopied(true); window.setTimeout(() => setRegistrationLinkCopied(false), 2000); }
    catch { notify("Copy is unavailable here. Share this page URL with ?view=register.", "info"); }
  }
  function exportCsv() {
    const header = ["Attendee ID", "Full Name", "Email", "Organization", "Contact Number", "Status", "Registered Date"];
    const lines = [header, ...filtered.map(row => [row.attendeeId, row.fullName, row.email, row.organization, row.phone, row.status, displayDate(row.registeredAt)])].map(line => line.map(value => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");
    const anchor = document.createElement("a"); anchor.href = URL.createObjectURL(new Blob([lines], { type: "text/csv;charset=utf-8" })); anchor.download = "registrado-attendees.csv"; anchor.click(); URL.revokeObjectURL(anchor.href);
  }

  const scanIcon = <Camera size={18} />;
  const contentTitle = currentView;

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
      <div className="sidebar-top"><Brand /><button className="mobile-close" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={19} /></button></div>
      <div className="workspace-switch"><div className="workspace-icon">TF</div><div><span>Team workspace</span><small>Organizer account</small></div><ChevronDown size={15} /></div>
      <div className="nav-label">WORKSPACE</div>
      <nav className="main-nav" aria-label="Main navigation">{navItems.map(item => <button key={item.name} className={`nav-item ${currentView === item.name ? "active" : ""}`} onClick={() => { setCurrentView(item.name); setMobileNav(false); setMenuId(null); }}><span className="nav-icon">{item.icon}</span><span className="nav-copy">{item.name}<small>{item.description}</small></span>{item.name === "QR Check-In Scanner" && counts.checked > 0 && <span className="nav-count">{counts.checked}</span>}</button>)}</nav>
      <div className="sidebar-event"><div className="event-kicker"><CalendarDays size={14} /> NEXT SEMINAR</div><strong>{event.name}</strong><span>{event.date}</span><span>{event.venue}</span><button onClick={() => setCurrentView("Settings")}>Event details <ArrowUpRight size={13} /></button></div>
      <div className="sidebar-bottom"><div className="help-link"><CircleHelp size={17} /><span>Help &amp; support</span><ExternalLink size={13} /></div><div className="sidebar-profile"><div className="profile-avatar">JD</div><div className="profile-text"><strong>Jordan Davis</strong><span>Event organizer</span></div><Ellipsis size={19} /></div></div>
    </aside>
    {mobileNav && <button className="mobile-scrim" aria-label="Close menu" onClick={() => setMobileNav(false)} />}

    <main className="workspace">
      <header className="topbar"><button className="menu-toggle" onClick={() => setMobileNav(!mobileNav)} aria-label="Toggle navigation"><Menu size={20} /></button><label className="global-search"><Search size={17} /><input aria-label="Search attendees" placeholder="Search by name, email, organization, or ID..." value={search} onChange={event => setSearch(event.target.value)} /><kbd>⌘ K</kbd></label><div className="topbar-actions"><span className={`connection-state ${apiState}`}><i />{apiState === "online" ? "Synced" : apiState === "local" ? "Local mode" : "Connecting"}</span><button className="notification-button" aria-label={`${counts.pending} pending notifications`} onClick={() => { setFilter("Pending"); setCurrentView("Dashboard"); }}><Bell size={19} />{counts.pending > 0 && <span className="notification-dot" />}</button><span className="top-divider" /><button className="top-profile" onClick={() => setCurrentView("Settings")}><span className="profile-avatar small">JD</span><span>Jordan Davis</span><ChevronDown size={14} /></button></div></header>

      <div className="page-content">
        <div className="breadcrumbs"><span>Events</span><ChevronRight size={14} /><span>{event.name}</span><ChevronRight size={14} /><strong>{contentTitle}</strong></div>
        {currentView === "Dashboard" && <>
          <section className="page-heading"><div><div className="eyebrow">EVENT OVERVIEW <span className={`live-tag ${apiState}`}>{apiState === "online" ? <><span className="live-dot" />LIVE SYNC</> : apiState === "local" ? "LOCAL STORAGE" : "SYNCING"}</span></div><h1>Dashboard</h1><p>Here’s what’s happening with your upcoming seminar.</p></div><button className="button button-primary" onClick={openRegistration}><Plus size={17} /> Register attendee</button></section>
          <section className="event-strip"><div className="event-mark"><CalendarDays size={18} /></div><div className="event-strip-copy"><strong>{event.name}</strong><span>{event.date}<i />{event.venue}</span></div><div className="event-strip-capacity"><span>REGISTRATION</span><strong>{counts.total}<small> / {event.capacity}</small></strong></div><div className="event-progress"><span style={{ width: `${Math.min(100, (counts.total / Math.max(1, Number(event.capacity))) * 100)}%` }} /></div></section>
          <section className="stats-grid" aria-label="Registration summary"><StatCard icon={<Users size={17} />} label="Total registered" value={counts.total} note="Active registrations" tone="navy" /><StatCard icon={<ClipboardCheck size={17} />} label="Checked in" value={counts.checked} note={`${counts.total ? Math.round(counts.checked / counts.total * 100) : 0}% of attendees`} tone="mint" /><StatCard icon={<Clock3 size={17} />} label="Pending" value={counts.pending} note="Follow-up needed" tone="amber" /><StatCard icon={<Activity size={17} />} label="Check-in rate" value={`${counts.total ? Math.round(counts.checked / counts.total * 100) : 0}%`} note="On event day" tone="blue" /></section>
          <section className="records-section"><div className="records-heading"><div><h2>Attendee records <span className="record-count">{filtered.length}</span></h2><p>Manage registrations and check-in status.</p></div><div className="table-tools"><button className="button button-light" onClick={exportCsv}><ArrowDownToLine size={15} /> Export</button><button className="button button-light filter-button" onClick={() => setFilter(filter === "All" ? "Registered" : "All")}><SlidersHorizontal size={15} /> Filter</button></div></div>
            <div className="filter-row"><div className="filter-tabs">{filters.map(item => <button key={item} className={`filter-tab ${filter === item ? "selected" : ""}`} onClick={() => setFilter(item)}>{item}<span>{item === "All" ? attendees.length : attendees.filter(row => row.status === item).length}</span></button>)}</div><div className="table-search"><Search size={15} /><input aria-label="Filter current records" placeholder="Filter records" value={search} onChange={event => setSearch(event.target.value)} /></div></div>
            {selected.length > 0 && <div className="bulk-bar"><span>{selected.length} selected</span><button onClick={() => { const chosen = attendees.filter(row => selected.includes(row.attendeeId)); chosen.forEach(row => void updateStatus(row, "Checked In")); setSelected([]); }}><Check size={15} /> Mark checked in</button><button onClick={() => setSelected([])}>Clear selection</button></div>}
            <div className="attendee-table-wrap"><div className="attendee-table"><div className="table-head"><div className="col-select"><input type="checkbox" aria-label="Select all attendees" checked={filtered.length > 0 && filtered.every(row => selected.includes(row.attendeeId))} onChange={event => setSelected(event.target.checked ? filtered.map(row => row.attendeeId) : selected.filter(id => !filtered.some(row => row.attendeeId === id)))} /></div><span>ATTENDEE</span><span>EMAIL &amp; CONTACT</span><span>ORGANIZATION</span><span>REGISTERED</span><span>STATUS</span><span className="col-actions">ACTION</span></div>
              <div className="table-body">{filtered.map((row, index) => <div className={`attendee-row ${selected.includes(row.attendeeId) ? "row-selected" : ""}`} key={row.attendeeId} style={{ animationDelay: `${index * 30}ms` }}><div className="col-select"><input type="checkbox" aria-label={`Select ${row.fullName}`} checked={selected.includes(row.attendeeId)} onChange={event => setSelected(event.target.checked ? [...selected, row.attendeeId] : selected.filter(id => id !== row.attendeeId))} /></div><div className="attendee-cell"><div className={`person-avatar avatar-${index % 5}`}>{initials(row.fullName)}</div><div className="cell-copy"><strong>{row.fullName}</strong><span>{row.attendeeId}</span></div></div><div className="cell-copy email-cell"><strong>{row.email}</strong><span>{row.phone}</span></div><div className="cell-copy organization-cell"><strong>{row.organization}</strong><span>Attendee</span></div><div className="registered-cell">{displayDate(row.registeredAt)}</div><div><StatusBadge status={row.status} /></div><div className="row-action-wrap"><button className="row-menu-trigger" aria-label={`Actions for ${row.fullName}`} onClick={event => { event.stopPropagation(); setMenuId(menuId === row.attendeeId ? null : row.attendeeId); }}><MoreHorizontal size={19} /></button>{menuId === row.attendeeId && <div className="row-menu"><button onClick={() => openTicket(row)}><Ticket size={15} /> View QR ticket</button><button onClick={() => void updateStatus(row, "Checked In")} disabled={row.status === "Checked In"}><CheckCircle2 size={15} /> Mark checked in</button><button onClick={() => { setActiveAttendee(row); setSelectedTicket(row); void sendTicket(row); setCurrentView("Email & Tickets"); setMenuId(null); }} disabled={mailBusy === row.attendeeId}><Send size={15} /> Resend ticket email</button><button onClick={() => { setActiveAttendee(row); setForm({ fullName: row.fullName, email: row.email, organization: row.organization, phone: row.phone }); setModal("edit"); setMenuId(null); }}><SlidersHorizontal size={15} /> Edit attendee</button><button className="danger-action" onClick={() => void deleteAttendee(row)}><XCircle size={15} /> Delete attendee</button></div>}</div></div>)}{filtered.length === 0 && <div className="empty-state"><div><Users size={21} /></div><strong>{search || filter !== "All" ? "No matching attendees" : "No registrations yet"}</strong><p>{search || filter !== "All" ? "Try another search or status filter." : "Your first registrations will appear here."}</p>{!search && filter === "All" && <button className="button button-primary" onClick={openRegistration}><Plus size={16} /> Register attendee</button>}</div>}</div></div></div>
            <div className="table-footer"><span>Showing <strong>{filtered.length ? 1 : 0}–{filtered.length}</strong> of <strong>{filtered.length}</strong> attendees</span><div><button disabled aria-label="Previous page"><ChevronLeft size={15} /></button><button className="page-current">1</button><button disabled aria-label="Next page"><ChevronRight size={15} /></button></div></div>
          </section>
          <section className="dashboard-foot"><div><ShieldCheck size={16} /><span>Attendee details are stored securely.</span></div><button onClick={() => setCurrentView("Settings")}>Event settings <ArrowUpRight size={14} /></button></section>
        </>}

        {currentView === "Registration Form" && <section className="view-page registration-view"><div className="page-heading"><div><div className="eyebrow">PUBLIC SIGN-UP</div><h1>Registration form</h1><p>Share the form with attendees or register someone at the desk.</p></div><button className="button button-primary" onClick={copyFormLink}><Link2 size={16} /> {registrationLinkCopied ? "Link copied" : "Copy form link"}</button></div><div className="registration-layout"><div className="registration-preview"><div className="preview-topline"><span className="preview-event-dot" /> REGISTRATION IS OPEN <span className="preview-badge">FREE EVENT</span></div><div className="preview-hero"><div className="preview-date"><CalendarDays size={16} /> DEC 12, 2026 <i /> 9:30 AM</div><h2>{event.name}</h2><p>Join a day of ideas and practical conversation for people shaping the next generation of digital products.</p><div className="preview-location"><span><CalendarDays size={15} /> {event.venue}</span><span><Users size={15} /> Limited to {event.capacity} attendees</span></div></div><div className="form-card"><div className="form-card-title"><div><h3>Save your place</h3><p>All fields are required.</p></div><span className="secure-label"><ShieldCheck size={13} /> Secure registration</span></div><form className="registration-form" onSubmit={submitRegistration}><div className="form-grid"><Field label="Full name" value={form.fullName} onChange={value => setForm({ ...form, fullName: value })} placeholder="e.g. Alex Morgan" autoComplete="name" required /><Field label="Email address" type="email" value={form.email} onChange={value => setForm({ ...form, email: value })} placeholder="you@company.com" autoComplete="email" required /><Field label="Organization" value={form.organization} onChange={value => setForm({ ...form, organization: value })} placeholder="Company or studio" autoComplete="organization" required /><Field label="Contact number" type="tel" value={form.phone} onChange={value => setForm({ ...form, phone: value })} placeholder="+44 7700 900 123" autoComplete="tel" required /></div>{formError && <div className="form-error"><XCircle size={15} /> {formError}</div>}<button type="submit" className="button button-primary form-submit" disabled={formBusy}>{formBusy ? <><span className="mini-spinner" /> Saving registration…</> : <>Complete registration <ChevronRight size={16} /></>}</button><p className="privacy-copy">By registering, you agree to receive event-related email updates.</p></form></div></div><aside className="registration-side"><InfoCard icon={<Ticket size={17} />} title="Digital ticket" body="Your QR ticket is ready as soon as registration is complete." /><InfoCard icon={<Mail size={17} />} title="Ticket by email" body="A confirmation ticket is sent to your inbox. Check your spam folder if you don't see it." /><InfoCard icon={<ShieldCheck size={17} />} title="Your details" body="Your contact information is only used for this seminar and event check-in." /><div className="share-card"><span className="share-icon"><Link2 size={17} /></span><strong>Share this form</strong><span>Send the registration link directly to your guests.</span><button onClick={copyFormLink}>{registrationLinkCopied ? "Copied to clipboard" : "Copy public link"}<ArrowUpRight size={14} /></button></div></aside></div></section>}

        {currentView === "QR Check-In Scanner" && <section className="view-page scanner-view"><div className="page-heading"><div><div className="eyebrow">EVENT DAY TOOLS</div><h1>QR check-in scanner</h1><p>Scan a ticket or enter an attendee ID to record arrival.</p></div><span className="scanner-open"><span /> SCANNER READY</span></div><div className="scanner-layout"><div className="scanner-card"><div className="scanner-card-header"><div><span className="scanner-head-icon"><Camera size={18} /></span><div><h2>Camera scanner</h2><p>Use a device camera to read the QR ticket.</p></div></div><span className={`scanner-status ${cameraRunning ? "scanning" : ""}`}><i /> {cameraRunning ? "Scanning" : "Standby"}</span></div><div className={`camera-stage ${cameraRunning ? "camera-active" : ""}`}><div id={cameraContainer} className="camera-reader" />{!cameraRunning && <div className="camera-placeholder"><div className="camera-art"><div className="camera-ring"><Camera size={27} /></div><span className="scan-corner top-left" /><span className="scan-corner top-right" /><span className="scan-corner bottom-left" /><span className="scan-corner bottom-right" /></div><strong>Ready to scan</strong><span>Allow camera access when prompted.</span></div>}</div><div className="camera-controls">{cameraNames.length > 1 && <label className="camera-select-label">Camera<select value={cameraId} onChange={event => { setCameraRunning(false); setCameraId(event.target.value); }}><option value="">Default camera</option>{cameraNames.map(camera => <option key={camera.id} value={camera.id}>{camera.label}</option>)}</select></label>}{cameraRunning ? <button className="button button-light stop-scan" onClick={() => setCameraRunning(false)}><X size={16} /> Stop camera</button> : <button className="button button-primary start-scan" onClick={() => { setScannerMessage(""); setCameraRunning(true); }}><Camera size={16} /> Start camera</button>}</div>{scannerMessage && <div className={`scan-result ${scannerMessage.startsWith("Checked In") ? "scan-success" : scannerMessage.toLowerCase().includes("already") || scannerMessage.toLowerCase().includes("not found") || scannerMessage.toLowerCase().includes("cancelled") || scannerMessage.toLowerCase().includes("failed") ? "scan-warning" : "scan-info"}`}><CheckCircle2 size={18} /><span>{scannerMessage}</span></div>}</div><div className="manual-card"><div className="manual-header"><span className="manual-icon"><UserRound size={17} /></span><div><h2>Manual check-in</h2><p>Scan guns and barcode readers work as keyboard input.</p></div></div><form className="manual-form" onSubmit={event => { event.preventDefault(); void processCheckIn(scanText.trim()); }}><label htmlFor="attendee-id">Attendee ID</label><div className="manual-input"><Search size={17} /><input id="attendee-id" autoComplete="off" placeholder="e.g. REG-2026-1048" value={scanText} onChange={event => setScanText(event.target.value)} /><button type="submit" disabled={!scanText.trim() || scannerBusy}>{scannerBusy ? "Checking…" : "Check in"}</button></div><span className="manual-hint">Enter the ID printed below the QR code on the attendee ticket.</span></form><div className="scanner-today"><div><span>Checked in today</span><strong>{counts.checked}<small> / {counts.total}</small></strong></div><div className="checkin-mini-progress"><span style={{ width: `${counts.total ? Math.min(100, counts.checked / counts.total * 100) : 0}%` }} /></div><div className="recent-title">RECENT ARRIVALS</div><div className="recent-list">{attendees.filter(row => row.status === "Checked In").slice(0, 3).map(row => <div className="recent-row" key={row.attendeeId}><div className="person-avatar tiny">{initials(row.fullName)}</div><div><strong>{row.fullName}</strong><span>{row.organization}</span></div><span className="recent-time">{row.checkedInAt ? new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(row.checkedInAt)) : "Now"}</span></div>)}{counts.checked === 0 && <p className="recent-empty">No check-ins recorded yet.</p>}</div></div></div></div></section>}

        {currentView === "Email & Tickets" && <section className="view-page mail-view"><div className="page-heading"><div><div className="eyebrow">TICKET DELIVERY</div><h1>Email &amp; tickets</h1><p>Review confirmation tickets and check the test inbox preview.</p></div><span className="mail-provider-pill"><span /> TEST INBOX ACTIVE</span></div><div className="mail-summary-row"><div className="mail-summary"><span className="summary-icon blue"><Send size={17} /></span><div><span>Tickets prepared</span><strong>{mailLog.length || attendees.reduce((sum, person) => sum + person.emailCount, 0)}</strong></div></div><div className="mail-summary"><span className="summary-icon mint"><CheckCircle2 size={17} /></span><div><span>Live deliveries</span><strong>{mailLog.filter(item => item.delivered).length}</strong></div></div><div className="mail-summary"><span className="summary-icon amber"><Clock3 size={17} /></span><div><span>Preview only</span><strong>{mailLog.filter(item => item.preview).length}</strong></div></div></div><div className="mail-main-layout"><div className="mail-inbox-card"><div className="mail-card-heading"><div><h2>Test inbox <span className="inbox-live-dot" /></h2><p>Ticket previews are saved here even before email is configured.</p></div><span className="inbox-count">{mailLog.length} {mailLog.length === 1 ? "message" : "messages"}</span></div>{mailLog.length === 0 ? <div className="mail-empty"><div><Mail size={22} /></div><strong>Your test inbox is ready</strong><p>Choose an attendee to preview or resend their confirmation ticket.</p><button className="button button-primary" onClick={() => setCurrentView("Dashboard")}>View attendees <ArrowUpRight size={15} /></button></div> : <div className="mail-list">{mailLog.map((item, index) => { const row = attendees.find(attendee => attendee.attendeeId === item.attendeeId); return <button className={`mail-item ${selectedTicket?.attendeeId === item.attendeeId ? "mail-item-active" : ""}`} key={`${item.attendeeId}-${item.sentAt}-${index}`} onClick={() => setSelectedTicket(row ?? null)}><span className="mail-item-icon"><Ticket size={16} /></span><span className="mail-item-copy"><strong>{row?.fullName ?? item.attendeeId} <small>· Ticket confirmation</small></strong><span>To: {row?.email ?? "Attendee email"}</span><span>{new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.sentAt))}</span></span><span className={`mail-delivery ${item.delivered ? "delivered" : "preview"}`}>{item.delivered ? "Sent" : "Preview"}</span></button>; })}</div>}</div><div className="ticket-preview-panel"><div className="mail-card-heading"><div><h2>Ticket preview</h2><p>How the digital confirmation appears.</p></div><span className="preview-chip">PREVIEW</span></div>{selectedTicket ? <TicketVisual row={selectedTicket} qr={passQr} onDownload={() => downloadTicket(selectedTicket, passQr)} /> : <div className="ticket-placeholder"><Ticket size={22} /><strong>Select a ticket</strong><span>Choose a message from the test inbox.</span></div>}</div></div><div className="email-config-note"><span><Mail size={17} /></span><div><strong>Live email is optional</strong><p>For real delivery, configure <code>RESEND_API_KEY</code> and <code>EMAIL_FROM</code> in the server environment. Until then, tickets appear in the Test Inbox.</p></div><button onClick={() => setCurrentView("Settings")}>Email settings <ArrowUpRight size={14} /></button></div><div className="quick-resend"><div><h2>Resend a ticket</h2><p>Send a confirmation again, or refresh the test inbox preview.</p></div><select aria-label="Choose attendee to resend" value={selectedTicket?.attendeeId ?? ""} onChange={event => setSelectedTicket(attendees.find(row => row.attendeeId === event.target.value) ?? null)}><option value="">Choose attendee</option>{attendees.filter(row => row.status !== "Cancelled").map(row => <option value={row.attendeeId} key={row.attendeeId}>{row.fullName} — {row.email}</option>)}</select><button className="button button-primary" disabled={!selectedTicket || mailBusy === selectedTicket?.attendeeId} onClick={() => selectedTicket && void sendTicket(selectedTicket)}><Send size={15} /> {mailBusy === selectedTicket?.attendeeId ? "Sending…" : "Resend ticket"}</button></div></section>}

        {currentView === "Settings" && <section className="view-page settings-view"><div className="page-heading"><div><div className="eyebrow">WORKSPACE CONFIGURATION</div><h1>Seminar settings</h1><p>Update event details shown on the registration form and ticket.</p></div><button className="button button-primary" onClick={() => notify("Seminar details saved.")}><Check size={16} /> Save changes</button></div><div className="settings-layout"><div className="settings-card"><div className="settings-card-head"><span className="settings-head-icon"><CalendarDays size={17} /></span><div><h2>Event details</h2><p>These details appear on confirmation tickets and the sign-up page.</p></div></div><div className="settings-fields"><Field label="Seminar name" value={event.name} onChange={value => setEvent({ ...event, name: value })} /><Field label="Date and time" value={event.date} onChange={value => setEvent({ ...event, date: value })} /><Field label="Venue" value={event.venue} onChange={value => setEvent({ ...event, venue: value })} /><Field label="Registration capacity" value={event.capacity} onChange={value => setEvent({ ...event, capacity: value })} type="number" /></div></div><div className="settings-card email-settings-card"><div className="settings-card-head"><span className="settings-head-icon email"><Mail size={17} /></span><div><h2>Email configuration</h2><p>Live mail is sent through the Resend API when credentials are available.</p></div></div><div className="email-ready-row"><span className="settings-status-dot" /><span><strong>Test inbox is ready</strong><small>Ticket previews are saved automatically.</small></span><button className="button button-light" onClick={() => setCurrentView("Email & Tickets")}>Open inbox <ArrowUpRight size={14} /></button></div><div className="env-config"><code>RESEND_API_KEY</code><span>Server environment variable</span><code>EMAIL_FROM</code><span>Verified sender address</span></div><p className="settings-note">Provider credentials are server-only and are never exposed in the browser. Add both values to activate live confirmation email delivery.</p></div><div className="settings-card access-card"><div className="settings-card-head"><span className="settings-head-icon mint"><ShieldCheck size={17} /></span><div><h2>Registration &amp; check-in</h2><p>Keep the sign-up and event-day check-in links close.</p></div></div><div className="settings-link-row"><div><strong>Public registration form</strong><span>Share with attendees before the event.</span></div><button className="button button-light" onClick={copyFormLink}><Link2 size={15} /> {registrationLinkCopied ? "Copied" : "Copy link"}</button></div><div className="settings-link-row"><div><strong>QR check-in</strong><span>Open camera or manual check-in at the entrance.</span></div><button className="button button-light" onClick={() => setCurrentView("QR Check-In Scanner")}><Camera size={15} /> Open scanner</button></div></div></div></section>}
      </div>
      <footer className="app-footer"><span>Registrado <i>·</i> {event.name}</span><span className="footer-links"><button onClick={() => setCurrentView("Settings")}>Settings</button><button onClick={() => setCurrentView("QR Check-In Scanner")}>Check-in desk</button></span></footer>
    </main>

    {notice && <div className={`toast toast-${notice.kind}`} role="status"><span>{notice.kind === "success" ? <CheckCircle2 size={17} /> : notice.kind === "error" ? <XCircle size={17} /> : <CircleHelp size={17} />}</span>{notice.text}<button onClick={() => setNotice(null)} aria-label="Dismiss notification"><X size={15} /></button></div>}

    {modal && <div className="modal-backdrop" role="presentation" onClick={() => { setModal(null); setFormError(""); }}><div className={`modal-card ${modal === "ticket" ? "ticket-modal" : ""}`} role="dialog" aria-modal="true" aria-label={modal === "register" ? "Register attendee" : modal === "edit" ? "Edit attendee" : "Digital ticket"} onClick={event => event.stopPropagation()}><div className="modal-heading"><div><span className="eyebrow">{modal === "register" ? "NEW REGISTRATION" : modal === "edit" ? "ATTENDEE DETAILS" : "DIGITAL CONFIRMATION"}</span><h2>{modal === "register" ? "Register an attendee" : modal === "edit" ? "Edit attendee" : "Your seminar ticket"}</h2></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close dialog"><X size={18} /></button></div>{(modal === "register" || modal === "edit") && <form className="modal-form" onSubmit={modal === "register" ? submitRegistration : submitEdit}><Field label="Full name" value={form.fullName} onChange={value => setForm({ ...form, fullName: value })} placeholder="Alex Morgan" required /><Field label="Email address" type="email" value={form.email} onChange={value => setForm({ ...form, email: value })} placeholder="you@company.com" required /><Field label="Organization" value={form.organization} onChange={value => setForm({ ...form, organization: value })} placeholder="Company or studio" required /><Field label="Contact number" type="tel" value={form.phone} onChange={value => setForm({ ...form, phone: value })} placeholder="+44 7700 900 123" required />{formError && <div className="form-error"><XCircle size={15} /> {formError}</div>}<div className="modal-actions"><button type="button" className="button button-light" onClick={() => setModal(null)}>Cancel</button><button className="button button-primary" type="submit" disabled={formBusy}>{modal === "edit" ? "Save changes" : formBusy ? "Saving…" : <><Plus size={15} /> Register attendee</>}</button></div></form>}{modal === "ticket" && activeAttendee && <TicketVisual row={activeAttendee} qr={ticketQr} onDownload={() => downloadTicket(activeAttendee, ticketQr)} />}</div></div>}
  </div>;
}

function ScanIcon() { return <span className="scan-nav-icon"><span /><span /><span /><span /></span>; }
function StatCard({ icon, label, value, note, tone }: { icon: React.ReactNode; label: string; value: string | number; note: string; tone: string }) {
  return <div className="stat-card"><span className={`stat-icon ${tone}`}>{icon}</span><div className="stat-content"><span>{label}</span><strong>{value}</strong><small>{note}</small></div><span className="stat-sparkline"><i /><i /><i /><i /><i /><i /><i /></span></div>;
}
function Field({ label, value, onChange, placeholder, type = "text", autoComplete, required = false }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; type?: string; autoComplete?: string; required?: boolean }) {
  return <label className="field-label">{label}<input type={type} value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} autoComplete={autoComplete} required={required} min={type === "number" ? 1 : undefined} /></label>;
}
function InfoCard({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return <div className="info-card"><span className="info-icon">{icon}</span><strong>{title}</strong><p>{body}</p></div>;
}
function TicketVisual({ row, qr, onDownload }: { row: Attendee; qr: string; onDownload: () => void }) {
  const [seminar] = useState(() => { try { return { ...eventDefaults, ...JSON.parse(localStorage.getItem(EVENT_KEY) ?? "{}") }; } catch { return eventDefaults; } });
  return <div className="ticket-visual"><div className="ticket-art"><div className="ticket-top"><Brand /><span className="ticket-confirmed"><CheckCircle2 size={13} /> CONFIRMED</span></div><div className="ticket-event-label">ADMIT ONE <i /> DIGITAL PASS</div><h3>{seminar.name}</h3><div className="ticket-event-meta"><span><CalendarDays size={14} /> {seminar.date}</span><span><Activity size={14} /> {seminar.venue}</span></div><div className="ticket-dashline"><span /><i /><span /></div><div className="ticket-attendee-info"><div><span>ATTENDEE</span><strong>{row.fullName}</strong><small>{row.organization}</small></div><div className="ticket-id"><span>REGISTRATION ID</span><strong>{row.attendeeId}</strong></div></div><div className="ticket-qr-wrap">{qr ? <img src={qr} alt={`QR ticket for ${row.fullName}`} /> : <div className="qr-loading"><span className="mini-spinner" /></div>}<span>SCAN AT THE DOOR</span></div><div className="ticket-bottom"><span>Keep this pass handy on event day.</span><span>REGISTRADO <i>·</i> 2026</span></div></div><button className="button button-primary download-ticket" onClick={onDownload} disabled={!qr}><Download size={16} /> Download QR ticket</button><p className="ticket-email-note"><Mail size={14} /> A copy is saved to the test inbox after registration.</p></div>;
}
