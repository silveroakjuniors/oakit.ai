'use client';

import { useState, useEffect, useRef, FormEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Button, Card, Badge, Alert, GlassCard } from '@/UIComponents';
import { OakieMessageText } from '@/UIComponents/teacher/OakieMessage';
import { RawPlanModal } from '@/UIComponents/teacher/RawPlanModal';
import WeeklyPlanModal from '@/components/WeeklyPlanModal';
import { TopicsChecklist } from '@/UIComponents/teacher/TopicsChecklist';
import HomeworkModal from '@/components/HomeworkModal';
import PendingWorkList from '@/components/ui/PendingWorkList';
import PhotoSuggestions from '@/components/PhotoSuggestions';
import OakitLogo from '@/components/OakitLogo';
import EmailCaptureModal from '@/components/EmailCaptureModal';
import CircularsPopup from '@/components/CircularsPopup';
import { useSessionManager } from '@/hooks/useSessionManager';
import ThemeToggle from '@/components/ThemeToggle';
import InlineMicButton from '@/components/InlineMicButton';
import SessionRecorder from '@/components/SessionRecorder';
import type { SessionTopic } from '@/components/SessionRecorder';
import { API_BASE, apiGet, apiPost } from '@/lib/api';
import { getToken, getRole, clearToken, signOut } from '@/lib/auth';
import GoogleDriveUpload from '@/features/teacher/GoogleDriveUpload';
import { useRouter } from 'next/navigation';
import {
  CalendarDays, MessageCircle, HelpCircle, Flame, CheckCircle2,
  ChevronDown, ChevronUp, Send, Paperclip, BookOpen, Sparkles,
  LogOut, Clock, AlertCircle, ArrowRight, FileText, Users, Play, X, ClipboardList,
  Heart, VolumeX, TrendingUp, RefreshCw, Download, PenLine, Wallet, Megaphone, Share2,
  FileSpreadsheet
} from 'lucide-react';

interface Chunk { id: string; topic_label: string; content: string; activity_ids: string[]; page_start: number; }
interface SupplementaryActivity { plan_id: string; pool_name: string; activity_title: string; activity_description: string; status: string; }
interface DayPlan { plan_date: string; status: string; chunks: Chunk[]; special_label?: string; admin_note?: string; chunk_label_overrides?: Record<string, string>; supplementary_activities?: SupplementaryActivity[]; }
interface Message {
  role: 'user' | 'assistant';
  text: string;
  chunk_ids?: string[];
  covered_chunk_ids?: string[];
  activity_ids?: string[];
  completion_date?: string;
  settling_gate?: boolean;
  gate_date?: string;
  is_settling?: boolean;
  settling_day?: number;
  settling_total?: number;
  already_completed?: boolean;
  question_limit_reached?: boolean;
}
interface PendingDay { plan_date: string; chunks: { id: string; topic_label: string }[]; is_special_day?: boolean; special_day_label?: string; special_day_type?: string; }

type Tab = 'plan' | 'chat' | 'help';

interface SubjectCheckbox {
  actId: string;
  chunkId: string;
  label: string;
  alreadyDone: boolean;
  checked: boolean;
  onToggle: () => void;
}

// AiMessageText: renders Oakie response with optional subject checkboxes.
// When checkboxes are present, emoji-headed subject lines get an interactive checkbox overlay.
// All other formatting is delegated to OakieMessageText to avoid duplicated logic.
function AiMessageText({ text, subjectCheckboxes, onVideoHelp }: { text: string; subjectCheckboxes?: SubjectCheckbox[]; onVideoHelp?: (topic: string) => void }) {
  if (!subjectCheckboxes || subjectCheckboxes.length === 0) {
    return <OakieMessageText text={text} onVideoHelp={onVideoHelp} />;
  }

  // With checkboxes: re-render only emoji heading lines with checkbox UI,
  // everything else falls through to OakieMessageText line-by-line.
  const lines = text.split('\n');

  // Pre-scan: map heading line index → topic sub-text that follows it
  const topicAfterHeading: Record<number, string> = {};
  for (let idx = 0; idx < lines.length; idx++) {
    const t = lines[idx].trim();
    const emojiMatch = t.match(/^(\p{Emoji_Presentation}|\p{Emoji}\uFE0F)\s*(.+)/u);
    if (emojiMatch) {
      for (let j = idx + 1; j < Math.min(idx + 5, lines.length); j++) {
        const next = lines[j].trim();
        const topicMatch = next.match(/^Topic:\s*(.+)/i);
        if (topicMatch) { topicAfterHeading[idx] = topicMatch[1].trim(); break; }
      }
    }
  }

  return (
    <div className="flex flex-col gap-1 text-sm leading-relaxed">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-2" />;

        // Detect emoji heading lines (emoji at start, not a tip/break/warning)
        const emojiHeadingMatch = trimmed.match(/^(\p{Emoji_Presentation}|\p{Emoji}\uFE0F)\s*(.+)/u);
        const TIP_CODEPOINTS = [0x1F4A1, 0x2615, 0x26A0, 0x1F6A8]; // 💡☕⚠🚨
        const firstCP = trimmed.codePointAt(0) ?? 0;
        const isHeading = emojiHeadingMatch && !TIP_CODEPOINTS.includes(firstCP);

        if (isHeading) {
          const emoji = emojiHeadingMatch![1];
          const subjectName = emojiHeadingMatch![2].trim();
          const isNonSubject = /planner|week\s*\d|day\s*\d|section\s+[a-z]|objective|offline\s+support|teacher\s+note|resources?:|materials?:|tip:|note:/i.test(subjectName);
          const checkbox = !isNonSubject ? subjectCheckboxes.find(s =>
            s.label.toLowerCase() === subjectName.toLowerCase() ||
            subjectName.toLowerCase().includes(s.label.toLowerCase()) ||
            s.label.toLowerCase().includes(subjectName.toLowerCase())
          ) : undefined;
          return (
            <div key={i} className={`flex items-center justify-between gap-2 mt-3 first:mt-0 rounded-xl px-3 py-2.5 ${
              checkbox?.alreadyDone ? 'bg-emerald-50 border border-emerald-200' :
              checkbox?.checked    ? 'bg-primary-50 border border-primary-200' :
                                     'bg-primary-50/60 border border-primary-100'
            }`}>
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <span className="text-base shrink-0">{emoji}</span>
                <span className="font-semibold text-primary-700 text-sm truncate">{subjectName}</span>
                {checkbox?.alreadyDone && <span className="text-emerald-500 text-xs shrink-0 font-medium">✓ Done</span>}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {/* Play Video button — only on subject headings */}
                {onVideoHelp && !isNonSubject && (
                  <button
                    type="button"
                    onClick={() => onVideoHelp(topicAfterHeading[i] ? `${subjectName} ${topicAfterHeading[i]}` : subjectName)}
                    className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-red-500 hover:bg-red-50 transition-colors"
                  >
                    <Play className="w-3 h-3 fill-red-500" />
                    Video
                  </button>
                )}
                {/* Mark done checkbox — only on actual subjects */}
                {checkbox && !checkbox.alreadyDone && (
                  <input type="checkbox" checked={checkbox.checked} onChange={checkbox.onToggle}
                    className="w-5 h-5 rounded border-gray-300 text-primary focus:ring-primary shrink-0 cursor-pointer" />
                )}
                {checkbox?.alreadyDone && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
              </div>
            </div>
          );
        }

        // All other lines: reuse OakieMessageText single-line rendering via a wrapper
        return <OakieMessageText key={i} text={trimmed} onVideoHelp={onVideoHelp} />;
      })}
    </div>
  );
}

function extractSubjects(chunks: Chunk[]): string[] {
  const subjects = new Set<string>();
  const pat = /^(English Speaking|English|Math(?:ematics)?|GK|General Knowledge|Writing|Art(?:\s+and\s+Craft)?|Music|PE|Science|EVS|Hindi|Regional Language|Additional activities|Circle [Tt]ime|Morning [Mm]eet|Rhyme|Moral Story|Free Play|Outdoor Play|Story Time|Sensory Play|Motor Skills|Attendance|Assembly|Colouring|Drawing|Number Work|Letter Work|Phonics|Reading|Conversation|Show and Tell)/im;
  for (const chunk of chunks) {
    for (const line of chunk.content.split('\n')) { const m = line.match(pat); if (m) subjects.add(m[1].trim()); }
    if (chunk.topic_label) { const m = chunk.topic_label.match(pat); if (m) subjects.add(m[1].trim()); }
  }
  // Also try splitting by colon-separated activities
  if (subjects.size === 0) {
    for (const chunk of chunks) {
      const colonPat = /^([A-Z][A-Za-z\s&]+?):/gm;
      let m;
      while ((m = colonPat.exec(chunk.content)) !== null) {
        const label = m[1].trim();
        if (label.length > 2 && label.length < 40 && !label.startsWith('Resource')) subjects.add(label);
      }
    }
  }
  return Array.from(subjects).slice(0, 8);
}

function getHelpButtons(subjects: string[]) {
  return subjects.map(s => ({ label: s, question: `how do I conduct ${s.toLowerCase()} today` }));
}

export default function TeacherPlanner() {
  const router = useRouter();
  const token = getToken() || '';
  useSessionManager();
  const [today, setToday] = useState('');
  const [plan, setPlan] = useState<DayPlan | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [sectionId, setSectionId] = useState('');
  const [allSections, setAllSections] = useState<{ section_id: string; section_label: string; class_name: string; role: string }[]>([]);
  const [pendingWork, setPendingWork] = useState<PendingDay[]>([]);
  const [selectedChunks, setSelectedChunks] = useState<string[]>([]);
  const [submittingCompletion, setSubmittingCompletion] = useState(false);
  const [completionMsg, setCompletionMsg] = useState('');
  const [attendancePrompt, setAttendancePrompt] = useState(false);
  const [readinessReminder, setReadinessReminder] = useState(false);
  const [readinessMissCount, setReadinessMissCount] = useState(0);
  const [greeting, setGreeting] = useState('');
  const [todayCompleted, setTodayCompleted] = useState(false);
  // WhatsApp opt-in modal
  const [waOptInModal, setWaOptInModal] = useState<{ business_phone: string; display_name: string } | null>(null);
  const [waOptInAcking, setWaOptInAcking] = useState(false);
  const [tomorrowPlan, setTomorrowPlan] = useState<DayPlan | null>(null);
  const [completedSettlingDates, setCompletedSettlingDates] = useState<Set<string>>(new Set());
  const [inlineChecked, setInlineChecked] = useState<Record<string, Set<string>>>({});
  const [inlineSubmitting, setInlineSubmitting] = useState<string | null>(null);
  const [inlineMsg, setInlineMsg] = useState<Record<string, string>>({});
  const [exporting, setExporting] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('plan');
  const [activeVideo, setActiveVideo] = useState<string | null>(null);
  const [className, setClassName] = useState('');
  const [planVideos, setPlanVideos] = useState<{ topic: string; videoId: string; title: string }[]>([]);
  const [planVideosLoading, setPlanVideosLoading] = useState(false);
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [videoSearchTerm, setVideoSearchTerm] = useState('');
  // Homework & notes state
  const [homeworkText, setHomeworkText] = useState('');
  const [savingHomework, setSavingHomework] = useState(false);
  const [homeworkMsg, setHomeworkMsg] = useState('');
  const [existingHomework, setExistingHomework] = useState<{ raw_text: string; formatted_text: string } | null>(null);
  const [noteText, setNoteText] = useState('');
  const [noteFile, setNoteFile] = useState<File | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const [noteMsg, setNoteMsg] = useState('');
  const [notes, setNotes] = useState<{ id: string; note_text?: string; file_name?: string; file_size?: number; expires_at: string }[]>([]);
  const [showHomeworkPanel, setShowHomeworkPanel] = useState(false);
  const [showTopicsPanel, setShowTopicsPanel] = useState(false);
  const [showCompletionNotice, setShowCompletionNotice] = useState(true);
  const [expandedTopics, setExpandedTopics] = useState<Set<string>>(new Set());
  const [planViewMode, setPlanViewMode] = useState<'raw' | 'detailed'>('raw');
  const [detailedPlanText, setDetailedPlanText] = useState<string | null>(null);
  const [fetchingDetailedPlan, setFetchingDetailedPlan] = useState(false);
  const [showRawPlanModal, setShowRawPlanModal] = useState(false);
  const [showWeeklyPlanModal, setShowWeeklyPlanModal] = useState(false);
  const [oakiePlanText, setOakiePlanText] = useState<string | null>(null);
  const [showSessionRecorder, setShowSessionRecorder] = useState(false);

  // Google Drive config for class photos link
  const [config, setConfig] = useState<{
    google_drive_enabled: boolean;
    drive_folder_url: string | null;
    class_folder_name: string | null;
  } | null>(null);

  // Per-chunk homework state (Req 1.1–1.3, 6.5)
  interface HomeworkState { status: 'none' | 'saved'; record?: { id: string; chunk_id: string; topic_label?: string; raw_text: string; formatted_text: string; teacher_comments?: string } }
  const [homeworkByChunk, setHomeworkByChunk] = useState<Record<string, HomeworkState>>({});
  const [homeworkModalChunk, setHomeworkModalChunk] = useState<{ chunkId: string; label: string; content: string } | null>(null);


  // Homework submission tracking state
  const [students, setStudents] = useState<{ id: string; name: string }[]>([]);
  const [hwSubmissions, setHwSubmissions] = useState<Record<string, 'completed' | 'partial' | 'not_submitted'>>({});
  const [savingHwSubmissions, setSavingHwSubmissions] = useState(false);
  const [hwSubmissionsMsg, setHwSubmissionsMsg] = useState('');
  const [existingHwSubmissions, setExistingHwSubmissions] = useState<{ student_id: string; student_name: string; status: string }[]>([]);
  const [streak, setStreak] = useState<{ current_streak: number; best_streak: number; badge: string | null } | null>(null);
  const [showStreakCelebration, setShowStreakCelebration] = useState(false);
  const [showStreakInfo, setShowStreakInfo] = useState(false);
  const [announcements, setAnnouncements] = useState<{ id: string; title: string; body: string; created_at: string; author_name: string }[]>([]);
  const [activeAnnouncement, setActiveAnnouncement] = useState<{ id: string; title: string; body: string; created_at: string; author_name: string } | null>(null);
  const [showEmailCapture, setShowEmailCapture] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const initialLoadDone = useRef(false);
  const todayCompletedRef = useRef(false);

  useEffect(() => {
    if (!token) { router.push('/login'); return; }
    const role = getRole();
    if (!role || !['teacher', 'class teacher', 'supporting teacher'].includes(role.toLowerCase())) {
      router.replace('/login'); return;
    }
    if (initialLoadDone.current) return;
    initialLoadDone.current = true;
    loadAll();
  }, []);

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages]);

  async function loadAll() {
    const effectiveToday = await loadContext();
    await Promise.all([loadPlan(effectiveToday), loadPending(), loadHomeworkAndNotes(), loadStreak()]);
    // Load Drive config for the class photos button (non-critical)
    fetch(`${API_BASE}/api/v1/teacher/media/config`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    }).then(r => r.ok ? r.json() : null)
      .then(data => { if (data?.google_drive_enabled) setConfig(data); })
      .catch(() => {});
    // Run AI plan and announcements in parallel — don't let AI block announcements
    if (!todayCompletedRef.current) autoShowDailyPlan(effectiveToday);
    // Load announcements (non-critical)
    apiGet<{ id: string; title: string; body: string; created_at: string; author_name: string }[]>(
      '/api/v1/teacher/announcements', token
    ).then(data => {
      setAnnouncements(data);
    }).catch(() => {});

    // Email capture — show popup if teacher has no email set (once per session)
    if (!sessionStorage.getItem('email_capture_dismissed')) {
      apiGet<{ email: string | null }>('/api/v1/teacher/hr/profile', token)
        .then(p => { if (!p.email) setShowEmailCapture(true); })
        .catch(() => {});
    }
  }

  async function loadStreak() {
    try {
      const data = await apiGet<any>('/api/v1/teacher/streaks/me', token);
      setStreak(data);
    } catch { /* non-critical */ }
  }

  async function autoShowDailyPlan(effectiveToday: string) {
    // ── Local storage cache key: unique per teacher + date ──────────────────
    const cacheKey = `oakit_plan_${token.slice(-16)}_${effectiveToday}`;

    try {
      setAiLoading(true);

      // 1. Try cache first
      let res: any = null;
      let fromCache = false;
      try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          res = JSON.parse(cached);
          fromCache = true;
        }
      } catch { /* ignore parse errors */ }

      // 2. Only call AI if not cached
      if (!res) {
        res = await apiPost<any>('/api/v1/ai/query', { text: "what is my plan for today" }, token);
        // Save to localStorage — expires naturally when date changes (different key tomorrow)
        try {
          localStorage.setItem(cacheKey, JSON.stringify(res));
          // Clean up yesterday's cache entries to avoid localStorage bloat
          const prefix = `oakit_plan_${token.slice(-16)}_`;
          for (let i = localStorage.length - 1; i >= 0; i--) {
            const k = localStorage.key(i);
            if (k && k.startsWith(prefix) && k !== cacheKey) {
              localStorage.removeItem(k);
            }
          }
        } catch { /* storage full — ignore */ }
      }

      // 3. Build plan text with photo suggestions
      let planText = res.response || '';
      if (res.chunk_ids?.length > 0) {
        // Only fetch photo suggestions if not from cache (they're already in cached planText)
        if (!fromCache) {
          try {
            const photoData = await apiGet<{ suggestions: { emoji: string; title: string; description: string }[] }>(
              '/api/v1/teacher/plan/photo-suggestions', token
            );
            if (photoData.suggestions?.length > 0) {
              const photoBlock = [
                '',
                '---',
                '📸 **Photo Suggestions for Today\'s Feed**',
                '_Capture these moments and share with parents:_',
                '',
                ...photoData.suggestions.map((s, i) => `${i + 1}. ${s.emoji} **${s.title}** — ${s.description}`),
              ].join('\n');
              planText = planText + photoBlock;
              // Update cache with photo suggestions included
              try {
                const updatedRes = { ...res, response: planText };
                localStorage.setItem(cacheKey, JSON.stringify(updatedRes));
              } catch { /* ignore */ }
            }
          } catch { /* non-critical */ }
        }
        setOakiePlanText(res.response);
      }

      setMessages(prev => [...prev, {
        role: 'assistant', text: planText,
        chunk_ids: res.chunk_ids, covered_chunk_ids: res.covered_chunk_ids,
        activity_ids: res.activity_ids, completion_date: res.plan_date || effectiveToday,
        settling_gate: res.settling_gate, gate_date: res.gate_date,
        is_settling: res.is_settling, settling_day: res.settling_day,
        settling_total: res.settling_total, already_completed: res.already_completed,
      }]);
    } catch { /* ignore */ } finally { setAiLoading(false); }
  }  

  async function loadContext(switchToSectionId?: string): Promise<string> {
    try {
      const url = switchToSectionId
        ? `/api/v1/teacher/context?section_id=${switchToSectionId}`
        : '/api/v1/teacher/context';
      const data = await apiGet<any>(url, token);
      setAttendancePrompt(data.attendance_prompt);
      setGreeting(data.greeting);
      if (data.class_name) setClassName(data.class_name);
      if (data.section_id) setSectionId(data.section_id);
      if (data.all_sections?.length) setAllSections(data.all_sections);
      setTodayCompleted(data.today_completed || false);
      todayCompletedRef.current = data.today_completed || false;
      setTomorrowPlan(data.tomorrow_plan || null);
      if (data.readiness_reminder) { setReadinessReminder(true); setReadinessMissCount(data.readiness_miss_count || 0); }
      const effectiveToday = data.today || new Date().toISOString().split('T')[0];
      setToday(effectiveToday);
      setMessages([{ role: 'assistant', text: data.thought_for_day }]);
      // Check WhatsApp opt-in (non-blocking)
      apiGet<{ enabled: boolean; business_phone?: string; display_name?: string; opted_in?: boolean }>(
        '/api/v1/teacher/messages/whatsapp-optin-status', token,
      ).then(s => {
        if (s?.enabled && s.opted_in === false) {
          setWaOptInModal({ business_phone: s.business_phone || '', display_name: s.display_name || 'Silver Oak Juniors' });
        }
      }).catch(() => {});
      return effectiveToday;
    } catch {
      setMessages([{ role: 'assistant', text: "Hi! Ask me about today's plan or any classroom situation." }]);
      return new Date().toISOString().split('T')[0];
    }
  }

  // Switch to a different section — reload context + plan for that section
  async function switchSection(newSectionId: string) {
    setSectionId(newSectionId);
    setPlan(null);
    setSelectedChunks([]);
    setCompletionMsg('');
    const effectiveToday = await loadContext(newSectionId);
    await Promise.all([
      loadPlan(effectiveToday, newSectionId),
      loadPending(newSectionId),
      loadHomeworkAndNotes(newSectionId),
    ]);
  }

  async function loadPlan(effectiveToday?: string, overrideSectionId?: string) {
    try {
      const planUrl = overrideSectionId
        ? `/api/v1/teacher/plan/today?section_id=${overrideSectionId}`
        : '/api/v1/teacher/plan/today';
      const data = await apiGet<DayPlan & { section_id?: string }>(planUrl, token);
      setPlan(data);
      if (data.section_id) setSectionId(data.section_id);
      // Load per-chunk homework state (Req 1.2)
      if (data.chunks?.length) {
        try {
          const hwList = await apiGet<{ chunk_id: string; id: string; raw_text: string; formatted_text: string; teacher_comments?: string }[]>(
            '/api/v1/teacher/homework/today', token
          );
          const map: Record<string, HomeworkState> = {};
          for (const hw of hwList) {
            map[hw.chunk_id] = { status: 'saved', record: hw };
          }
          setHomeworkByChunk(map);
        } catch { /* non-critical */ }
      }
    } catch { /* ignore */ }
  }

  // On-demand video fetch — called when teacher clicks the Video button on a topic heading.
  // If no results, strips everything after " - " or " (" and retries once with the shorter query.
  async function handleVideoHelp(topic: string) {
    setVideoModalOpen(true);
    setPlanVideos([]);
    setPlanVideosLoading(true);

    const fetchVideos = (q: string) =>
      apiGet<{ videos: { topic: string; videoId: string; title: string }[] }>(
        `/api/v1/teacher/videos?topics=${encodeURIComponent(q)}&class=${encodeURIComponent(className)}`,
        token
      );

    try {
      const result = await fetchVideos(topic);
      if ((result.videos || []).length > 0) {
        setPlanVideos(result.videos);
        setVideoSearchTerm(topic);
      } else {
        // Fallback: strip " - ..." or " (..." suffix and retry
        const shorter = topic.replace(/\s*[-–(].*$/, '').trim();
        if (shorter && shorter !== topic) {
          setVideoSearchTerm(shorter);
          const retry = await fetchVideos(shorter);
          setPlanVideos(retry.videos || []);
        } else {
          setVideoSearchTerm(topic);
          setPlanVideos([]);
        }
      }
    } catch (err) {
      console.error('[videos]', err);
      setVideoSearchTerm(topic);
      setPlanVideos([]);
    } finally {
      setPlanVideosLoading(false);
    }
  }

  async function loadPending(overrideSectionId?: string) {
    try {
      const url = overrideSectionId
        ? `/api/v1/teacher/completion/pending?section_id=${overrideSectionId}`
        : '/api/v1/teacher/completion/pending';
      setPendingWork(await apiGet<PendingDay[]>(url, token));
    } catch { /* ignore */ }
  }

  async function loadHomeworkAndNotes(overrideSectionId?: string) {
    try {
      const suffix = overrideSectionId ? `?section_id=${overrideSectionId}` : '';
      const [hw, ns] = await Promise.all([
        apiGet<any>(`/api/v1/teacher/notes/homework${suffix}`, token).catch(() => null),
        apiGet<any[]>(`/api/v1/teacher/notes${suffix}`, token).catch(() => []),
      ]);
      if (hw) { setExistingHomework(hw); setHomeworkText(hw.raw_text || ''); }
      setNotes(ns || []);
    } catch { /* ignore */ }
  }

  async function loadStudents() {
    try {
      if (!sectionId) return;
      const data = await apiGet<{ id: string; name: string }[]>(`/api/v1/teacher/sections/${sectionId}/students`, token);
      setStudents(data || []);
    } catch { /* ignore */ }
  }

  async function loadHwSubmissions(date?: string) {
    try {
      const d = date || today;
      const data = await apiGet<{ student_id: string; student_name: string; status: string }[]>(
        `/api/v1/teacher/notes/homework/submissions?date=${d}`, token
      );
      setExistingHwSubmissions(data || []);
      // Pre-fill the submission state
      const map: Record<string, 'completed' | 'partial' | 'not_submitted'> = {};
      (data || []).forEach(s => { map[s.student_id] = s.status as any; });
      setHwSubmissions(map);
    } catch { /* ignore */ }
  }

  function toggleChunk(chunkId: string) {
    setSelectedChunks(prev => prev.includes(chunkId) ? prev.filter(id => id !== chunkId) : [...prev, chunkId]);
  }

  async function submitCompletion() {
    if (selectedChunks.length === 0) return;
    setSubmittingCompletion(true);
    try {
      await apiPost('/api/v1/teacher/completion', { covered_chunk_ids: selectedChunks, ...(sectionId ? { section_id: sectionId } : {}) }, token);
      setCompletionMsg(`? ${selectedChunks.length} topic${selectedChunks.length > 1 ? 's' : ''} marked as covered.`);
      setSelectedChunks([]);
      await loadPending();
    } catch (err: unknown) { setCompletionMsg(err instanceof Error ? err.message : 'Failed'); }
    finally { setSubmittingCompletion(false); }
  }

  async function markSpecialDayComplete(planDate: string) {
    try {
      await apiPost('/api/v1/teacher/completion', {
        covered_chunk_ids: [],
        completion_date: planDate,
        settling_day_note: 'Special day / event completed',
        ...(sectionId ? { section_id: sectionId } : {}),
      }, token);
      setCompletionMsg('✅ Special day marked as completed.');
      await loadPending();
    } catch (err: unknown) { setCompletionMsg(err instanceof Error ? err.message : 'Failed'); }
  }

  async function askSuggested(question: string) {
    if (aiLoading) return;
    setActiveTab('chat');
    setMessages(m => [...m, { role: 'user', text: question }]);
    setAiLoading(true);
    try {
      const res = await apiPost<any>('/api/v1/ai/query', { text: question }, token);
      setMessages(m => [...m, {
        role: 'assistant', text: res.response,
        chunk_ids: res.chunk_ids, covered_chunk_ids: res.covered_chunk_ids,
        activity_ids: res.activity_ids, completion_date: res.plan_date || today,
        settling_gate: res.settling_gate, gate_date: res.gate_date,
        is_settling: res.is_settling, settling_day: res.settling_day,
        settling_total: res.settling_total, already_completed: res.already_completed,
        question_limit_reached: res.question_limit_reached,
      }]);
      // Sync completion to DB if Oakie confirmed it
      if (res.already_completed || (res.covered_chunk_ids && res.covered_chunk_ids.length > 0 && plan?.chunks)) {
        const allChunkIds = plan?.chunks?.map((c: any) => c.id) || [];
        const coveredIds: string[] = res.covered_chunk_ids || [];
        const allCovered = allChunkIds.length > 0 && allChunkIds.every((id: string) => coveredIds.includes(id));
        if (allCovered || res.already_completed) {
          // Persist to DB only if not already saved
          if (!res.already_completed && allChunkIds.length > 0) {
            try {
              await apiPost('/api/v1/teacher/completion', {
                covered_chunk_ids: allChunkIds,
                completion_date: res.plan_date || today,
                ...(sectionId ? { section_id: sectionId } : {}),
              }, token);
              try { await apiPost('/api/v1/ai/reset-limit', {}, token); } catch { /* ignore */ }
            } catch { /* ignore */ }
          }
          const allSubjectKeys: string[] = [];
          (plan?.chunks || []).forEach((chunk: any) => {
            const subjects = extractSubjects([chunk]);
            if (subjects.length > 0) subjects.forEach(s => allSubjectKeys.push(`${chunk.id}:${s}`));
            else allSubjectKeys.push(chunk.id);
          });
          setSelectedChunks(allSubjectKeys);
          setTodayCompleted(true); todayCompletedRef.current = true;
          try { const ctx = await apiGet<any>('/api/v1/teacher/context', token); setTomorrowPlan(ctx.tomorrow_plan || null); } catch { /* ignore */ }
          await loadPending();
        }
      }
    } catch (e: unknown) {
      setMessages(m => [...m, { role: 'assistant', text: e instanceof Error ? e.message : 'Sorry, try again.' }]);
    } finally { setAiLoading(false); }
  }

  async function markSettlingComplete(date: string) {
    try {
      await apiPost('/api/v1/teacher/completion', {
        covered_chunk_ids: [], completion_date: date,
        settling_day_note: 'Settling day activities completed',
        ...(sectionId ? { section_id: sectionId } : {}),
      }, token);
      setTodayCompleted(true); todayCompletedRef.current = true;
      setCompletedSettlingDates(prev => new Set([...prev, date]));
      setMessages(m => [...m, { role: 'assistant', text: '? Today marked as completed\n\nParents have been notified. Well done! ??', completion_date: date }]);
      try { await apiPost('/api/v1/ai/reset-limit', {}, token); } catch { /* ignore */ }
      await loadPending();
      try { const ctx = await apiGet<any>('/api/v1/teacher/context', token); setTomorrowPlan(ctx.tomorrow_plan || null); } catch { /* ignore */ }
    } catch (e: unknown) { alert(e instanceof Error ? e.message : 'Failed to mark as completed'); }
  }

  async function sendMessage(e: FormEvent) {
    e.preventDefault();
    if (!input.trim() || aiLoading) return;
    const userMsg = input.trim();
    if (userMsg.length > 200) return; // blocked by UI already
    setInput('');
    setMessages(m => [...m, { role: 'user', text: userMsg }]);
    setAiLoading(true);
    // No history ? every question is independent
    try {
      const res = await apiPost<any>('/api/v1/ai/query', { text: userMsg }, token);
      setMessages(m => [...m, {
        role: 'assistant', text: res.response,
        chunk_ids: res.chunk_ids, covered_chunk_ids: res.covered_chunk_ids,
        activity_ids: res.activity_ids, completion_date: res.plan_date || today,
        question_limit_reached: res.question_limit_reached,
      }]);
      // If Oakie confirmed completion, sync the left panel AND persist to DB
      if (res.already_completed || (res.covered_chunk_ids && res.covered_chunk_ids.length > 0 && plan?.chunks)) {
        const allChunkIds = plan?.chunks?.map((c: any) => c.id) || [];
        const coveredIds: string[] = res.covered_chunk_ids || [];
        const allCovered = allChunkIds.length > 0 && allChunkIds.every((id: string) => coveredIds.includes(id));

        if (allCovered || res.already_completed) {
          // All done ? persist to DB if not already saved
          if (!res.already_completed && allChunkIds.length > 0) {
            try {
              await apiPost('/api/v1/teacher/completion', {
                covered_chunk_ids: allChunkIds,
                completion_date: res.plan_date || today,
                ...(sectionId ? { section_id: sectionId } : {}),
              }, token);
              try { await apiPost('/api/v1/ai/reset-limit', {}, token); } catch { /* ignore */ }
            } catch { /* ignore ? may already be saved */ }
          }
          // Tick everything in left panel
          const allSubjectKeys: string[] = [];
          (plan?.chunks || []).forEach((chunk: any) => {
            const subjects = extractSubjects([chunk]);
            if (subjects.length > 0) subjects.forEach(s => allSubjectKeys.push(`${chunk.id}:${s}`));
            else allSubjectKeys.push(chunk.id);
          });
          setSelectedChunks(allSubjectKeys);
          setTodayCompleted(true); todayCompletedRef.current = true;
          try { const ctx = await apiGet<any>('/api/v1/teacher/context', token); setTomorrowPlan(ctx.tomorrow_plan || null); } catch { /* ignore */ }
        } else if (coveredIds.length > 0) {
          // Partial ? persist covered ones to DB
          try {
            await apiPost('/api/v1/teacher/completion', {
              covered_chunk_ids: coveredIds,
              completion_date: res.plan_date || today,
              ...(sectionId ? { section_id: sectionId } : {}),
            }, token);
          } catch { /* ignore */ }
          // Tick covered ones in left panel
          const coveredSubjectKeys: string[] = [];
          (plan?.chunks || []).forEach((chunk: any) => {
            if (coveredIds.includes(chunk.id)) {
              const subjects = extractSubjects([chunk]);
              if (subjects.length > 0) subjects.forEach(s => coveredSubjectKeys.push(`${chunk.id}:${s}`));
              else coveredSubjectKeys.push(chunk.id);
            }
          });
          setSelectedChunks(prev => [...new Set([...prev, ...coveredSubjectKeys])]);
        }
        await loadPending();
      }
    } catch (e: unknown) {
      setMessages(m => [...m, { role: 'assistant', text: e instanceof Error ? e.message : 'Sorry, try again.' }]);
    } finally { setAiLoading(false); }
  }

  function toggleInlineChunk(msgIdx: number, actId: string) {
    const key = String(msgIdx);
    setInlineChecked(prev => {
      const set = new Set(prev[key] || []);
      set.has(actId) ? set.delete(actId) : set.add(actId);
      return { ...prev, [key]: set };
    });
  }

  async function submitInlineCompletion(msgIdx: number, msg: Message) {
    const key = String(msgIdx);
    const checked = Array.from(inlineChecked[key] || []);
    if (checked.length === 0) return;
    const checkedChunkIds = [...new Set(checked.map(id => id.split(':')[0]))];
    const chunkSubjects: Record<string, string[]> = {};
    (msg.activity_ids || []).forEach(actId => {
      const cid = actId.split(':')[0];
      if (!chunkSubjects[cid]) chunkSubjects[cid] = [];
      chunkSubjects[cid].push(actId);
    });
    const fullyCovered = checkedChunkIds.filter(cid => (chunkSubjects[cid] || [cid]).every(a => checked.includes(a)));
    const coverageIds = Object.keys(chunkSubjects).length > 0 ? fullyCovered : checkedChunkIds;
    setInlineSubmitting(key);
    try {
      await apiPost('/api/v1/teacher/completion', {
        covered_chunk_ids: coverageIds, completion_date: msg.completion_date,
        ...(sectionId ? { section_id: sectionId } : {}),
      }, token);
      const pending = (msg.chunk_ids?.length || 0) - coverageIds.length;
      setInlineMsg(prev => ({ ...prev, [key]: pending > 0
        ? ` ${checked.length} done. ${pending} topic${pending > 1 ? 's' : ''} carry forward.`
        : '? All done! Parents notified.' }));
      setInlineChecked(prev => ({ ...prev, [key]: new Set() }));
      try { await apiPost('/api/v1/ai/reset-limit', {}, token); } catch { /* ignore */ }
      await loadPending();
      if (pending === 0) {
        // Mark all topics as done in the left panel too
        setTodayCompleted(true); todayCompletedRef.current = true;
        // Select all chunks in the left panel to show them as done
        if (plan?.chunks) {
          const allSubjectKeys: string[] = [];
          plan.chunks.forEach((chunk: any) => {
            const subjects = extractSubjects([chunk]);
            if (subjects.length > 0) {
              subjects.forEach(s => allSubjectKeys.push(`${chunk.id}:${s}`));
            } else {
              allSubjectKeys.push(chunk.id);
            }
          });
          setSelectedChunks(allSubjectKeys);
        }
        try { const ctx = await apiGet<any>('/api/v1/teacher/context', token); setTomorrowPlan(ctx.tomorrow_plan || null); } catch { /* ignore */ }
      } else if (coverageIds.length > 0 && plan?.chunks) {
        // Partial completion ? tick the covered ones in the left panel
        const coveredSubjectKeys: string[] = [];
        plan.chunks.forEach((chunk: any) => {
          if (coverageIds.includes(chunk.id)) {
            const subjects = extractSubjects([chunk]);
            if (subjects.length > 0) {
              subjects.forEach(s => coveredSubjectKeys.push(`${chunk.id}:${s}`));
            } else {
              coveredSubjectKeys.push(chunk.id);
            }
          }
        });
        setSelectedChunks(prev => [...new Set([...prev, ...coveredSubjectKeys])]);
      }
    } catch (err: unknown) {
      setInlineMsg(prev => ({ ...prev, [key]: err instanceof Error ? err.message : 'Failed. Try again.' }));
    } finally { setInlineSubmitting(null); }
  }

  async function exportPdf(date: string, settlingText?: string) {
    setExporting(true);
    try {
      const params = new URLSearchParams({ date });
      if (settlingText) params.set('settling_text', settlingText);
      const res = await fetch(`${API_BASE}/api/v1/teacher/export/pdf?${params}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) { const d = await res.json(); throw new Error(d.error); }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `day-plan-${date}.pdf`; a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) { alert(err instanceof Error ? err.message : 'Export failed'); }
    finally { setExporting(false); }
  }

  const limitReached = (() => {
    // Only block if the most recent assistant message is a limit-reached response
    const lastAssistant = [...messages].reverse().find(m => m.role === 'assistant');
    return !!(lastAssistant?.question_limit_reached);
  })();
  const dateLabel = new Date(today + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

  // -- Plan Tab ----------------------------------------------------------
  const planTabContent = (
      <div className="p-4 flex flex-col gap-3" style={{ paddingBottom: 'calc(80px + env(safe-area-inset-bottom))' }}>
        {/* Attendance alert */}
        {attendancePrompt && (
          <Alert
            variant="warning"
            title="Attendance not marked yet"
            message="Mark attendance before the day gets busy."
            action={{ label: 'Mark now →', onClick: () => router.push('/teacher/attendance') }}
          />
        )}

        {/* Report readiness reminder */}
        {readinessReminder && (
          <Alert
            variant="warning"
            title={`${readinessMissCount} student${readinessMissCount > 1 ? 's' : ''} missing term report observations`}
            message="Add observations so report cards can be generated."
            action={{ label: 'Add observations →', onClick: () => router.push('/teacher/journey') }}
          />
        )}

        {/* Google Drive Upload */}
        <GoogleDriveUpload token={token} />

        {/* Today completed */}
        {todayCompleted ? (
          <>
            <GlassCard padding="none" className="overflow-hidden border border-primary-200/60">
              <div className="bg-gradient-to-br from-primary-600 via-primary-700 to-emerald-700 px-4 py-4">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center border border-white/20">
                    <CheckCircle2 className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">Today's plan complete!</p>
                    <p className="text-xs text-primary-200">Parents have been notified.</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => router.push('/teacher/homework')}
                    className="flex-1 py-2.5 text-xs bg-white/20 hover:bg-white/30 text-white rounded-xl font-semibold transition-colors border border-white/20 backdrop-blur-sm"
                  >
                    <PenLine className="w-3 h-3 inline mr-1" />Homework & Notes
                  </button>
                  <button
                    onClick={() => router.push('/teacher/journey')}
                    className="flex-1 py-2.5 text-xs bg-white/10 hover:bg-white/20 text-white rounded-xl font-medium transition-colors border border-white/15 backdrop-blur-sm"
                  >
                    <BookOpen className="w-3 h-3 inline mr-1" />Child Journey
                  </button>
                </div>
              </div>
            </GlassCard>
            {tomorrowPlan && (
              <Card padding="sm" className="border-blue-100 bg-gradient-to-br from-blue-50/80 to-indigo-50/80">
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-7 h-7 rounded-xl bg-blue-100 flex items-center justify-center">
                    <CalendarDays className="w-3.5 h-3.5 text-blue-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-blue-900">Prepare for tomorrow</p>
                    <p className="text-xs text-blue-500 font-medium">
                      {new Date(tomorrowPlan.plan_date + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-blue-700 font-medium">
                  {tomorrowPlan.status === 'holiday'   ? tomorrowPlan.special_label || 'Holiday' :
                   tomorrowPlan.status === 'settling'  ? tomorrowPlan.special_label || 'Settling Day' :
                   tomorrowPlan.status === 'revision'  ? tomorrowPlan.special_label || 'Revision Day' :
                   tomorrowPlan.status === 'exam'      ? tomorrowPlan.special_label || 'Exam Day' :
                   tomorrowPlan.status === 'event'     ? tomorrowPlan.special_label || 'Special Event' :
                   tomorrowPlan.chunks?.length > 0     ? tomorrowPlan.chunks.map((c: any) => c.topic_label || 'Activity').join(', ') :
                   tomorrowPlan.special_label          ? tomorrowPlan.special_label :
                   'Regular school day'}
                </p>
                <button onClick={() => askSuggested("what is my plan for tomorrow")}
                  className="mt-3 flex items-center gap-1.5 text-xs text-blue-700 font-semibold hover:text-blue-900 transition-colors">
                  <Sparkles className="w-3 h-3" /> Ask Oakie about tomorrow
                </button>
              </Card>
            )}
          </>
        ) : plan?.chunks?.length ? (
          <>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-primary-600" />
                <h2 className="text-sm font-semibold text-neutral-800">Today's Plan</h2>
                {plan.status === 'carried_forward' && (
                  <span className="text-[10px] font-semibold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-200">Carried forward</span>
                )}
              </div>
            </div>

            {/* Admin note */}
            {plan.admin_note && (
              <div className="flex items-start gap-2.5 px-3 py-2.5 rounded-xl border border-blue-200 bg-blue-50">
                <FileText className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                <p className="text-xs text-blue-700 leading-relaxed">{plan.admin_note}</p>
              </div>
            )}

            {/* Topics checklist */}
            {(() => {
              const activities: { chunkId: string; label: string; subjectKey: string }[] = [];
              plan.chunks.forEach((chunk: any) => {
                const subjects = extractSubjects([chunk]);
                if (subjects.length > 0) {
                  subjects.forEach(s => activities.push({ chunkId: chunk.id, label: s, subjectKey: `${chunk.id}:${s}` }));
                } else {
                  activities.push({ chunkId: chunk.id, label: chunk.topic_label || 'Activity', subjectKey: chunk.id });
                }
              });
              const allKeys = activities.map(a => a.subjectKey);
              const allChecked = allKeys.length > 0 && allKeys.every(k => selectedChunks.includes(k));

              const handleSubmit = () => {
                const coveredChunkIds = [...new Set(allKeys.filter(k => selectedChunks.includes(k)).map(k => k.split(':')[0]))];
                const checkedCount = coveredChunkIds.length;
                const uncheckedCount = allKeys.length - checkedCount;
                setSubmittingCompletion(true);
                apiPost('/api/v1/teacher/completion', { covered_chunk_ids: coveredChunkIds, ...(sectionId ? { section_id: sectionId } : {}) }, token)
                  .then(() => {
                    setCompletionMsg(allChecked ? '✓ All done! Parents notified.' : `✓ ${checkedCount} done. ${uncheckedCount} topic${uncheckedCount > 1 ? 's' : ''} carried forward.`);
                    setSelectedChunks([]);
                    if (allChecked) {
                      setTodayCompleted(true); todayCompletedRef.current = true;
                      apiPost('/api/v1/ai/reset-limit', {}, token).catch(() => {});
                      apiGet<any>('/api/v1/teacher/context', token).then(ctx => setTomorrowPlan(ctx.tomorrow_plan || null)).catch(() => {});
                    }
                    loadPending();
                  })
                  .catch((e: unknown) => setCompletionMsg(e instanceof Error ? e.message : 'Failed'))
                  .finally(() => setSubmittingCompletion(false));
              };

              return (
                <TopicsChecklist
                  activities={activities}
                  selectedChunks={selectedChunks}
                  onToggle={toggleChunk}
                  onSelectAll={() => allChecked ? setSelectedChunks([]) : setSelectedChunks(allKeys)}
                  onSubmit={handleSubmit}
                  onAsk={label => { setActiveTab('chat'); askSuggested(`How do I conduct ${label} today?`); }}
                  onPlayVideo={handleVideoHelp}
                  onExportPdf={() => exportPdf(today)}
                  onHomework={(chunkId, label) => {
                    const chunk = plan?.chunks?.find(c => c.id === chunkId);
                    setHomeworkModalChunk({ chunkId, label, content: chunk?.content || '' });
                  }}
                  homeworkSentChunks={new Set(Object.entries(homeworkByChunk).filter(([, v]) => v.status === 'saved').map(([k]) => k))}
                  submitting={submittingCompletion}
                  exporting={exporting}
                  completionMsg={completionMsg}
                  open={showTopicsPanel}
                  onToggleOpen={() => setShowTopicsPanel(p => !p)}
                  chunkLabelOverrides={plan.chunk_label_overrides}
                  completed={todayCompleted}
                />
              );
            })()}

            {/* Google Drive Photos Button */}
            {config?.google_drive_enabled && config?.drive_folder_url && (
              <a
                href={config.drive_folder_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between px-4 py-3 bg-white rounded-2xl border border-neutral-100 shadow-sm hover:shadow-md transition-all group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                    </svg>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-neutral-800">View Class Photos</p>
                    <p className="text-[10px] text-neutral-400 mt-0.5">{config.class_folder_name || 'Google Drive'}</p>
                  </div>
                </div>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="group-hover:stroke-emerald-600 transition-colors">
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                  <polyline points="15 3 21 3 21 9"/>
                  <line x1="10" y1="14" x2="21" y2="3"/>
                </svg>
              </a>
            )}

            {/* Quick help chips */}
            <div className="flex flex-col gap-1.5">
              {[
                { q: "a child is crying what do I do", label: "Child is upset" },
                { q: "children are not listening", label: "Not listening" },
                { q: "am I on track with the curriculum", label: "My progress" },
              ].map((item, i) => (
                <button key={i} onClick={() => { setActiveTab('chat'); askSuggested(item.q); }}
                  className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-primary-100 bg-primary-50/60 text-sm text-primary-700 hover:bg-primary-100 hover:border-primary-200 text-left transition-colors font-medium">
                  {item.label}
                </button>
              ))}
            </div>
          </>
        ) : plan?.status && !['no_plan', 'scheduled', 'carried_forward'].includes(plan.status) ? (
          <>
            <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50 p-4 shadow-sm">
              <p className="text-sm font-semibold text-blue-900 mb-3">
                {plan.status === 'settling' ? plan.special_label || 'Settling Day' :
                 plan.status === 'revision' ? plan.special_label || 'Revision Day' :
                 plan.status === 'exam'     ? plan.special_label || 'Exam Day' :
                 plan.status === 'event'    ? plan.special_label || 'Special Event' :
                 plan.status === 'holiday'  ? plan.special_label || 'Holiday' :
                 plan.special_label || plan.status}
              </p>
              <div className="flex flex-col gap-1.5">
                {[
                  { q: "how do I prepare children for today", label: "How to prepare?" },
                  { q: "what activities should I do today", label: "Activity ideas" },
                  { q: "a child is crying what do I do", label: "Child is upset" },
                  { q: "children are not listening", label: "Not listening" },
                ].map((item, i) => (
                  <button key={i} onClick={() => askSuggested(item.q)}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-blue-200 bg-white text-sm text-blue-700 hover:bg-blue-50 transition-colors text-left font-medium">
                    <ArrowRight className="w-3 h-3 shrink-0" /> {item.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="w-14 h-14 rounded-2xl bg-neutral-100 flex items-center justify-center mb-3">
              <CalendarDays className="w-7 h-7 text-neutral-300" />
            </div>
            <p className="text-sm font-medium text-neutral-500">No plan for today</p>
            <p className="text-xs text-neutral-400 mt-1">Ask Oakie in the chat tab</p>
          </div>
        )}

        {/* Quick action cards */}
        <div className="grid grid-cols-2 gap-2 mt-1">
          {[
            { label: 'Attendance', sub: attendancePrompt ? '⚠ Not marked yet' : 'View & update', icon: Users, gradient: attendancePrompt ? 'from-amber-500 to-orange-600' : 'from-blue-500 to-cyan-600', hover: attendancePrompt ? 'hover:border-amber-200 hover:bg-amber-50/40' : 'hover:border-blue-200 hover:bg-blue-50/40', path: '/teacher/attendance' },
            { label: 'Homework & Notes', sub: 'Send to parents', icon: BookOpen, gradient: 'from-primary-500 to-primary-700', hover: 'hover:border-primary-200 hover:bg-primary-50/40', path: '/teacher/homework' },
            { label: 'Child Journey', sub: 'Daily highlights', icon: BookOpen, gradient: 'from-emerald-500 to-teal-600', hover: 'hover:border-emerald-200 hover:bg-emerald-50/40', path: '/teacher/journey' },
            { label: 'Report Cards', sub: 'Generate for students', icon: ClipboardList, gradient: 'from-purple-500 to-indigo-600', hover: 'hover:border-purple-200 hover:bg-purple-50/40', path: '/teacher/reports' },
            { label: 'Class Feed', sub: 'Post photos', icon: Play, gradient: 'from-pink-500 to-rose-600', hover: 'hover:border-pink-200 hover:bg-pink-50/40', path: '/teacher/feed' },
            { label: 'Students', sub: 'Profiles & milestones', icon: Users, gradient: 'from-violet-500 to-purple-600', hover: 'hover:border-violet-200 hover:bg-violet-50/40', path: '/teacher/students' },
            { label: 'My HR', sub: 'Salary · Leave · Offer letter', icon: Wallet, gradient: 'from-teal-500 to-cyan-600', hover: 'hover:border-teal-200 hover:bg-teal-50/40', path: '/teacher/hr' },
            { label: 'Calendar', sub: 'Holidays & special days', icon: CalendarDays, gradient: 'from-cyan-500 to-sky-600', hover: 'hover:border-cyan-200 hover:bg-cyan-50/40', path: '/teacher/calendar' },
            { label: 'Class Performance', sub: 'Stats & insights', icon: TrendingUp, gradient: 'from-indigo-500 to-blue-600', hover: 'hover:border-indigo-200 hover:bg-indigo-50/40', path: '/teacher/class-performance' },
            { label: 'Attendance Trends', sub: 'Historical stats', icon: CalendarDays, gradient: 'from-emerald-500 to-teal-600', hover: 'hover:border-emerald-200 hover:bg-emerald-50/40', path: '/teacher/attendance-trends' },
            { label: 'Social Media', sub: 'Post school moments', icon: Share2, gradient: 'from-pink-500 to-rose-500', hover: 'hover:border-pink-200 hover:bg-pink-50/40', path: '/teacher/social-media' },
            { label: 'Circulars', sub: 'School notices', icon: FileSpreadsheet, gradient: 'from-green-600 to-emerald-600', hover: 'hover:border-green-200 hover:bg-green-50/40', path: '/teacher/circulars' },
          ].map(({ label, sub, icon: Icon, gradient, hover, path }) => (
            <button key={path} onClick={() => router.push(path)}
              className={`flex items-center gap-3 p-3.5 bg-white border border-neutral-100 rounded-2xl transition-all shadow-sm group ${hover}`}>
              <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${gradient} flex items-center justify-center shadow-sm shrink-0`}>
                <Icon className="w-4 h-4 text-white" />
              </div>
              <div className="text-left min-w-0">
                <p className="text-xs font-semibold text-neutral-800 truncate">{label}</p>
                <p className="text-[10px] text-neutral-400 mt-0.5">{sub}</p>
              </div>
            </button>
          ))}
        </div>

        {/* Pending work */}
        {pendingWork.length > 0 && (
          <Card padding="sm" className="mt-1">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-7 h-7 rounded-xl bg-amber-100 flex items-center justify-center">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
              </div>
              <h2 className="text-sm font-semibold text-neutral-800 flex-1">Pending from previous days</h2>
              <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">{pendingWork.reduce((s, d) => s + (d.is_special_day ? 1 : d.chunks.length), 0)}</span>
            </div>
            <PendingWorkList items={pendingWork} selectedChunks={selectedChunks} onToggleChunk={toggleChunk} onMarkSpecialDayComplete={markSpecialDayComplete} />
            {selectedChunks.length > 0 && (
              <div className="mt-3 pt-3 border-t border-neutral-100">
                {completionMsg && <p className="text-xs text-primary-600 mb-2 font-medium">{completionMsg}</p>}
                <Button size="sm" onClick={submitCompletion} loading={submittingCompletion} className="w-full">
                  Mark {selectedChunks.length} as Covered
                </Button>
              </div>
            )}
          </Card>
        )}

        {/* School Announcements */}
        {announcements.length > 0 && (
          <Card padding="sm" className="mt-1 border-primary-100 bg-primary-50/30">
            <div className="flex items-center gap-2 mb-3">
              <div className="w-7 h-7 rounded-xl bg-primary-100 flex items-center justify-center">
                <Megaphone className="w-3.5 h-3.5 text-primary-600" />
              </div>
              <h2 className="text-sm font-semibold text-neutral-800">School Announcements</h2>
              <span className="ml-auto text-[10px] font-semibold text-primary-600 bg-primary-100 px-2 py-0.5 rounded-full">{announcements.length}</span>
            </div>
            <div className="flex flex-col gap-2">
              {announcements.map(a => (
                <button
                  key={a.id}
                  onClick={() => setActiveAnnouncement(a)}
                  className="text-left border-l-4 border-primary-400 pl-3 py-1.5 hover:bg-primary-50 rounded-r-xl transition-colors w-full"
                >
                  <p className="text-sm font-semibold text-neutral-800 line-clamp-1">{a.title}</p>
                  <p className="text-xs text-neutral-500 mt-0.5 line-clamp-1">{a.body}</p>
                  <p className="text-[10px] text-neutral-400 mt-1">{new Date(a.created_at.split('T')[0] + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                </button>
              ))}
            </div>
          </Card>
        )}

        {/* Announcement detail modal */}
        {activeAnnouncement && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm px-4 pb-4 sm:pb-0"
            onClick={() => setActiveAnnouncement(null)}>
            <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden"
              onClick={e => e.stopPropagation()}>
              <div className="flex items-start justify-between px-5 pt-5 pb-3 border-b border-neutral-100">
                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-primary-100 flex items-center justify-center shrink-0">
                    <Megaphone className="w-4 h-4 text-primary-600" />
                  </div>
                  <p className="text-sm font-bold text-neutral-900 leading-snug">{activeAnnouncement.title}</p>
                </div>
                <button onClick={() => setActiveAnnouncement(null)}
                  className="ml-3 w-7 h-7 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center shrink-0 transition-colors">
                  <X className="w-3.5 h-3.5 text-neutral-500" />
                </button>
              </div>
              <div className="px-5 py-4">
                <p className="text-sm text-neutral-700 leading-relaxed whitespace-pre-wrap">{activeAnnouncement.body}</p>
              </div>
              <div className="px-5 pb-4 flex items-center justify-between">
                <p className="text-xs text-neutral-400">
                  By {activeAnnouncement.author_name} &middot; {new Date(activeAnnouncement.created_at.split('T')[0] + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                </p>
                <button onClick={() => setActiveAnnouncement(null)}
                  className="text-xs font-semibold text-primary-600 px-3 py-1.5 bg-primary-50 hover:bg-primary-100 rounded-xl transition-colors">
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
  );

  // -- Chat Tab (Right Panel) --------------------------------------------
  const chatTabContent = (
      <>
        {/* Header bar with export buttons */}
        <div className="shrink-0 flex items-center justify-between px-4 py-2.5 bg-white border-b border-neutral-100 gap-2" style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-primary-100 flex items-center justify-center">
              <Sparkles className="w-3.5 h-3.5 text-primary-600" />
            </div>
            <span className="text-xs font-semibold text-neutral-700">{dateLabel}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Session Recorder */}
            <button
              onClick={() => setShowSessionRecorder(true)}
              className="flex items-center gap-1 px-2.5 py-1.5 border border-red-200 bg-red-50 rounded-lg text-xs text-red-700 hover:bg-red-100 transition-colors"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
              Record Session
            </button>
            {/* Raw Plan popup */}
            <button
              onClick={() => setShowRawPlanModal(true)}
              className="flex items-center gap-1 px-2.5 py-1.5 border border-neutral-200 rounded-lg text-xs text-neutral-600 hover:bg-neutral-50 transition-colors"
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Raw Plan
            </button>
            {/* Weekly Plan */}
            <button
              onClick={() => setShowWeeklyPlanModal(true)}
              className="flex items-center gap-1 px-2.5 py-1.5 border border-primary-200 bg-primary-50 rounded-lg text-xs text-primary-700 hover:bg-primary-100 transition-colors"
            >
              <FileText className="w-3.5 h-3.5" />
              Week Plan
            </button>
            {/* Export Oakie's plan */}
            {oakiePlanText && (
              <button
                onClick={() => exportPdf(today, oakiePlanText)}
                disabled={exporting}
                className="flex items-center gap-1 px-2.5 py-1.5 border border-primary-200 bg-primary-50 rounded-lg text-xs text-primary-700 hover:bg-primary-100 transition-colors disabled:opacity-50"
              >
                <FileText className="w-3.5 h-3.5" />
                {exporting ? '�' : "Oakie's Plan PDF"}
              </button>
            )}
          </div>
        </div>

        {/* Raw Plan Modal */}
        <RawPlanModal
          open={showRawPlanModal}
          onClose={() => setShowRawPlanModal(false)}
          dateLabel={dateLabel}
          chunks={plan?.chunks || []}
          supplementaryActivities={plan?.supplementary_activities}
          exporting={exporting}
          onExportPdf={() => {
            const rawText = [
              ...(plan?.chunks || []).map((c: any) => `${c.topic_label || 'Topic'}\n${c.content || ''}`),
              ...(plan?.supplementary_activities || []).map((sa: any) => ` ${sa.pool_name}: ${sa.activity_title}${sa.activity_description ? '\n' + sa.activity_description : ''}`),
            ].join('\n\n');
            exportPdf(today, rawText);
            setShowRawPlanModal(false);
          }}
        />

        {/* Weekly Plan Modal */}
        <WeeklyPlanModal
          open={showWeeklyPlanModal}
          onClose={() => setShowWeeklyPlanModal(false)}
          token={token}
          sectionId={sectionId}
          today={today}
        />

        {/* Session Recorder Modal */}
        {showSessionRecorder && (
          <SessionRecorder
            token={token}
            sectionId={sectionId}
            today={today}
            topics={(plan?.chunks || []).map((c: any): SessionTopic => ({
              id: c.id,
              label: c.topic_label || 'Activity',
            }))}
            onClose={() => setShowSessionRecorder(false)}
          />
        )}

        {/* Homework Modal */}
        {homeworkModalChunk && (
          <HomeworkModal
            chunkId={homeworkModalChunk.chunkId}
            topicLabel={homeworkModalChunk.label}
            chunkContent={homeworkModalChunk.content}
            sectionId={sectionId}
            token={token}
            existingRecord={(() => {
              const r = homeworkByChunk[homeworkModalChunk.chunkId]?.record;
              if (!r) return null;
              return { ...r, chunk_id: r.chunk_id ?? homeworkModalChunk.chunkId, topic_label: r.topic_label ?? homeworkModalChunk.label };
            })()}
            onClose={() => setHomeworkModalChunk(null)}
            onSaved={record => {
              setHomeworkByChunk(prev => ({ ...prev, [record.chunk_id]: { status: 'saved', record } }));
              setHomeworkModalChunk(null);
            }}
          />
        )}

        {/* WhatsApp Opt-In modal for teachers */}
        {waOptInModal && (
          <div className="fixed inset-0 z-[200] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm px-4 pb-6 sm:pb-0">
            <div className="bg-white rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden">
              <div className="bg-gradient-to-r from-green-600 to-emerald-500 px-6 py-5 text-white text-center">
                <div className="w-11 h-11 bg-white/20 rounded-2xl flex items-center justify-center mx-auto mb-3">
                  <svg viewBox="0 0 24 24" className="w-6 h-6 fill-white"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                </div>
                <h2 className="text-base font-bold">{waOptInModal.display_name} is on WhatsApp</h2>
                <p className="text-xs text-white/80 mt-1">Enable updates for your teaching role</p>
              </div>
              <div className="px-6 py-5">
                <p className="text-sm text-neutral-600 mb-3 leading-relaxed">Get notified on WhatsApp for:</p>
                <div className="space-y-1.5 mb-5">
                  {['Attendance reminders if not marked by 10 AM','Homework acknowledgement alerts from parents','Important school announcements','Leave approval status','Social media post approval updates'].map((item, i) => (
                    <div key={i} className="flex items-center gap-2 text-xs text-neutral-700">
                      <div className="w-3.5 h-3.5 rounded-full bg-green-100 flex items-center justify-center shrink-0">
                        <svg className="w-2 h-2 text-green-600" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/></svg>
                      </div>
                      {item}
                    </div>
                  ))}
                </div>
                {/* One-tap opt-in */}
                <button
                  disabled={waOptInAcking}
                  onClick={async () => {
                    setWaOptInAcking(true);
                    try {
                      await fetch(`${API_BASE}/api/v1/teacher/messages/whatsapp-optin`, {
                        method: 'POST',
                        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                        body: JSON.stringify({ opt_in: true }),
                      });
                    } catch { /* non-critical */ }
                    setWaOptInModal(null);
                    setWaOptInAcking(false);
                  }}
                  className="w-full py-3 rounded-2xl bg-green-600 text-white text-sm font-bold hover:bg-green-700 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {waOptInAcking ? 'Saving...' : 'Yes, enable WhatsApp notifications'}
                </button>
                {/* Open WhatsApp to send confirmation message */}
                {waOptInModal.business_phone && (
                  <a
                    href={`https://wa.me/${waOptInModal.business_phone.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`Hi ${waOptInModal.display_name}, I am opting in to receive WhatsApp notifications for my teacher account on Oakit.`)}`}
                    target="_blank" rel="noopener noreferrer"
                    className="mt-2 w-full py-2.5 rounded-2xl border border-green-200 text-green-700 text-xs font-semibold text-center block hover:bg-green-50"
                  >
                    Or open WhatsApp to confirm directly
                  </a>
                )}
                <button onClick={() => setWaOptInModal(null)} className="mt-2 w-full text-xs text-neutral-400 hover:text-neutral-600 py-1">Maybe later</button>
              </div>
            </div>
          </div>
        )}

        {/* Video Help Modal */}
        {videoModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-4"
            onClick={() => setVideoModalOpen(false)}>
            <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl"
              onClick={e => e.stopPropagation()}>
              {/* Header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-100">
                <div className="flex items-center gap-2">
                  <Play className="w-4 h-4 text-red-500 fill-red-500" />
                  <span className="text-sm font-semibold text-neutral-800">
                    {planVideosLoading ? 'Finding video…' : planVideos[0]?.topic || 'Video Help'}
                  </span>
                </div>
                <button onClick={() => setVideoModalOpen(false)}
                  className="text-neutral-400 hover:text-neutral-600 transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Disclaimer */}
              <div className="mx-4 mt-3 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 flex items-start gap-2">
                <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-800 leading-snug">
                  Videos are auto-suggested from YouTube and may not always match your exact curriculum. Use your judgement before playing in class. For more options, search YouTube directly or ask Oakie for detailed help.
                </p>
              </div>

              {/* Video */}
              <div className="p-4">
                {planVideosLoading ? (
                  <div className="flex flex-col items-center justify-center gap-3 py-8">
                    <div className="w-10 h-10 rounded-full border-4 border-red-100 border-t-red-500 animate-spin" />
                    <p className="text-sm text-neutral-500">Fetching the best video for you…</p>
                  </div>
                ) : planVideos.length > 0 ? (
                  <>
                    <div className="rounded-xl overflow-hidden bg-black" style={{ aspectRatio: '16/9' }}>
                      <iframe
                        src={`https://www.youtube.com/embed/${planVideos[0].videoId}?rel=0`}
                        className="w-full h-full"
                        allow="encrypted-media; fullscreen"
                        allowFullScreen
                      />
                    </div>
                    <p className="text-[10px] text-neutral-400 mt-2 truncate">🎬 {planVideos[0].title}</p>
                  </>
                ) : (
                  <p className="text-sm text-neutral-400 text-center py-6">No video found for "<span className="font-medium text-neutral-600">{videoSearchTerm}</span>".</p>
                )}
              </div>

              {/* Footer */}
              <div className="px-4 pb-4 flex flex-col gap-2">
                {planVideos.length > 0 && (
                  <a
                    href={`https://www.youtube.com/results?search_query=${encodeURIComponent((planVideos[0]?.topic || '') + ' activity for kids')}`}
                    target="_blank" rel="noopener noreferrer"
                    className="w-full text-center py-2 rounded-xl border border-neutral-200 text-xs text-neutral-600 hover:bg-neutral-50 transition-colors"
                  >
                    🔍 More videos on YouTube
                  </a>
                )}
                <button
                  onClick={() => { setVideoModalOpen(false); setActiveTab('chat'); }}
                  className="w-full text-center py-2 rounded-xl bg-primary-50 border border-primary-100 text-xs text-primary-700 font-medium hover:bg-primary-100 transition-colors"
                >
                  Ask Oakie for detailed help instead
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Oakie chat — normal chat, no toggle */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-3"
          style={{ paddingBottom: '8px', background: 'linear-gradient(160deg, #f8fffe 0%, #f0fdf8 50%, #f8fffe 100%)', overflowAnchor: 'none' }}>
            <div className="flex-1 min-h-4" />
            {messages.map((msg, i) => (
            <motion.div key={i}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {msg.role === 'assistant' && (
                <div className="w-8 h-8 rounded-full overflow-hidden flex items-center justify-center shrink-0 mr-2 mt-1 self-start border-2 border-green-200 shadow-sm">
                  <img src="/oakie.png" alt="Oakie" className="w-full h-full object-cover" />
                </div>
              )}
              <div className={`max-w-[88%] rounded-2xl text-sm ${
                msg.role === 'user'
                  ? 'bg-green-500 text-white rounded-br-sm px-4 py-2.5 shadow-md shadow-green-500/25'
                  : 'bg-white border border-green-100 text-neutral-800 rounded-bl-sm overflow-hidden shadow-sm'
              }`}>
                {msg.role === 'user' ? (
                  <span className="whitespace-pre-wrap text-sm">{msg.text}</span>
                ) : (
                  <div>
                    {/* "Oakie says" label with PDF download on the right */}
                    <div className="flex items-center justify-between px-4 pt-2.5 pb-1">
                      <div className="flex items-center gap-1.5">
                        <Sparkles className="w-3 h-3 text-green-500" />
                        <span className="text-[10px] font-semibold text-green-600 uppercase tracking-wide">Oakie says</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => exportPdf(today, msg.text)}
                          disabled={exporting}
                          className="flex items-center gap-1 text-[10px] text-neutral-400 hover:text-primary-600 transition-colors disabled:opacity-50"
                        >
                          <FileText className="w-3 h-3" />
                          PDF
                        </button>
                      </div>
                    </div>
                    {msg.is_settling && msg.settling_day && (
                      <div className="px-4 pt-3 pb-1">
                        <span className="text-xs font-semibold bg-green-100 text-green-700 px-2.5 py-1 rounded-full">
                           Settling Day {msg.settling_day} of {msg.settling_total}
                        </span>
                      </div>
                    )}
                    <div className="px-4 py-3">
                      {(() => {
                        // Build subject checkboxes for inline rendering
                        const msgKey = String(i);
                        const isCompletable = !todayCompleted && !msg.is_settling && !msg.already_completed &&
                          msg.chunk_ids && msg.chunk_ids.length > 0 &&
                          msg.completion_date && msg.completion_date <= today;

                        if (!isCompletable) return <AiMessageText text={msg.text} onVideoHelp={msg.chunk_ids?.length ? handleVideoHelp : undefined} />;

                        const subjectMap: SubjectCheckbox[] = [];
                        const seen = new Set<string>();
                        (msg.activity_ids || []).forEach(actId => {
                          if (seen.has(actId)) return; seen.add(actId);
                          const ci = actId.indexOf(':');
                          const chunkId = ci > -1 ? actId.slice(0, ci) : actId;
                          const rawLabel = ci > -1 ? actId.slice(ci + 1).trim() : '';
                          subjectMap.push({
                            actId, chunkId,
                            label: rawLabel || 'Activity',
                            alreadyDone: !!(msg.covered_chunk_ids?.includes(chunkId)),
                            checked: inlineChecked[msgKey]?.has(actId) || false,
                            onToggle: () => toggleInlineChunk(i, actId),
                          });
                        });
                        if (subjectMap.length === 0 || subjectMap.every(s => s.label === 'Activity')) {
                          subjectMap.length = 0;
                          msg.chunk_ids!.forEach((chunkId, ci) => {
                            if (seen.has(chunkId)) return; seen.add(chunkId);
                            subjectMap.push({
                              actId: chunkId, chunkId, label: `Topic ${ci + 1}`,
                              alreadyDone: !!(msg.covered_chunk_ids?.includes(chunkId)),
                              checked: inlineChecked[msgKey]?.has(chunkId) || false,
                              onToggle: () => toggleInlineChunk(i, chunkId),
                            });
                          });
                        }
                        return <AiMessageText text={msg.text} subjectCheckboxes={subjectMap} onVideoHelp={handleVideoHelp} />;
                      })()}
                    </div>
                    {/* Settling gate */}
                    {msg.settling_gate && msg.gate_date && (
                      <div className="border-t border-amber-100 px-4 py-3 bg-amber-50">
                        <p className="text-xs text-amber-700 font-medium mb-2">
                          Mark {new Date(msg.gate_date + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })} as completed first
                        </p>
                        <Button size="sm" onClick={() => markSettlingComplete(msg.gate_date!)} className="w-full bg-amber-500 hover:bg-amber-600 text-white border-0">
                           Mark Previous Day as Completed
                        </Button>
                      </div>
                    )}
                    {/* Settling complete button — only for today or past */}
                    {msg.is_settling && !msg.settling_gate && !msg.already_completed &&
                     !completedSettlingDates.has(msg.completion_date || '') &&
                     msg.completion_date && msg.completion_date <= today && (
                      <div className="border-t border-green-100 px-4 py-3 bg-green-50/60">
                        <p className="text-xs text-green-700 mb-2">When you're done with today's settling activities:</p>
                        <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mb-3">
                          <p className="text-[11px] text-amber-800 font-medium">📌 Special Day — all activities must be completed together. Individual activities cannot be marked separately and will not carry forward to the next day.</p>
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => markSettlingComplete(msg.completion_date || today)} className="flex-1 bg-green-600 hover:bg-green-700 text-white border-0">
                             Mark Today as Completed
                          </Button>
                          <button onClick={() => exportPdf(msg.completion_date || today, msg.text)} disabled={exporting}
                            className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-500 active:bg-gray-50 disabled:opacity-50">
                             PDF
                          </button>
                        </div>
                        {inlineMsg[String(i)] && <p className="text-xs text-green-600 mt-2">{inlineMsg[String(i)]}</p>}
                      </div>
                    )}
                    {/* Submit + export ? removed from chat, completion is in Plan tab */}
                  </div>
                )}
              </div>
            </motion.div>
          ))}
          {aiLoading && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex justify-start">
              <div className="w-8 h-8 rounded-full overflow-hidden flex items-center justify-center shrink-0 mr-2 border-2 border-green-200 shadow-sm">
                <img src="/oakie.png" alt="Oakie" className="w-full h-full object-cover" />
              </div>
              <div className="bg-white border border-green-100 px-4 py-3 rounded-2xl rounded-bl-sm flex items-center gap-2 shadow-sm">
                <span className="text-xs text-green-600 font-medium">Oakie is thinking</span>
                <span className="inline-flex gap-1">
                  {[0, 150, 300].map(d => <span key={d} className="w-1.5 h-1.5 bg-green-400 rounded-full animate-bounce-dot" style={{ animationDelay: `${d}ms` }} />)}
                </span>
              </div>
            </motion.div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Chat input — always shown */}
        <div className="border-t border-neutral-100 bg-white px-3 pt-2 shrink-0"
          style={{ paddingBottom: 'max(8px, env(safe-area-inset-bottom))', boxShadow: '0 -1px 3px rgba(0,0,0,0.04)' }}>
          {limitReached && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 mb-2 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
              <p className="text-xs text-amber-700 font-medium">Mark activities as completed so Oakie can help more.</p>
            </div>
          )}
          {/* Subject chips — horizontal scroll */}
          {plan?.chunks?.length && !limitReached ? (
            <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide -mx-1 px-1">
              {getHelpButtons(extractSubjects(plan.chunks)).map((btn, i) => (
                <button key={i} type="button" onClick={() => setInput(`How do I conduct ${btn.label} today?`)}
                  className="flex items-center gap-1 px-3 py-2 rounded-full border border-primary-200 bg-primary-50 text-xs text-primary-700 whitespace-nowrap shrink-0 active:bg-primary-100 min-h-[36px] font-medium hover:border-primary-300 transition-colors">
                  <BookOpen className="w-3 h-3 shrink-0" /> {btn.label}
                </button>
              ))}
              {[{ label: 'Child crying' }, { label: 'Not listening' }].map((c, i) => (
                <button key={i} type="button" onClick={() => setInput(`What do I do if a child is ${c.label.toLowerCase()}?`)}
                  className="flex items-center gap-1 px-3 py-2 rounded-full border border-neutral-200 bg-white text-xs text-neutral-600 whitespace-nowrap shrink-0 active:bg-neutral-50 min-h-[36px] hover:border-neutral-300 transition-colors">
                  <Heart className="w-3 h-3 shrink-0 text-neutral-400" /> {c.label}
                </button>
              ))}
            </div>
          ) : null}
          <form onSubmit={sendMessage} className="flex gap-2 items-center pb-2">
            <InlineMicButton onTranscript={t => setInput(prev => prev ? prev + ' ' + t : t)} disabled={limitReached} />
            <div className="flex-1 relative">
              <input
                className="w-full px-4 py-3 rounded-2xl border border-neutral-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary-300/40 focus:border-primary-400 disabled:bg-neutral-50 disabled:text-neutral-400 bg-neutral-50/50 transition-colors"
                placeholder={limitReached ? "Mark activities first so Oakie can help more…" : "Ask Oakie anything…"}
                value={input}
                onChange={e => {
                  if (e.target.value.length <= 200) setInput(e.target.value);
                }}
                disabled={limitReached}
                maxLength={200}
              />
              {input.length > 150 && (
                <span className={`absolute right-3 top-1/2 -translate-y-1/2 text-2xs ${input.length >= 200 ? 'text-red-400' : 'text-neutral-400'}`}>
                  {200 - input.length}
                </span>
              )}
            </div>
            <motion.button type="submit" disabled={limitReached || aiLoading || !input.trim()}
              whileTap={{ scale: 0.92 }}
              className="w-11 h-11 rounded-full bg-primary-600 text-white flex items-center justify-center shrink-0 disabled:opacity-40 transition-all shadow-md shadow-primary-600/25 hover:bg-primary-700">
              {aiLoading ? (
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </motion.button>
          </form>
        </div>
      </>
  );

  // -- Help Tab ----------------------------------------------------------
  const helpTabContent = (
      <div className="p-4 flex flex-col gap-4" style={{ paddingBottom: 'calc(80px + env(safe-area-inset-bottom))' }}>

        {/* Teacher Guide card */}
        <div className="rounded-2xl border border-primary-200 bg-primary-50 overflow-hidden">
          <div className="px-4 py-3 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary-600 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-primary-800">Teacher User Guide</p>
              <p className="text-xs text-primary-600 leading-tight">Complete guide — attendance, plans, Oakie, social media, milestones</p>
            </div>
          </div>
          <div className="px-4 pb-4 flex gap-2">
            <a
              href="/guide-teacher"
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl bg-primary-600 text-white text-xs font-semibold hover:bg-primary-700 transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/></svg>
              Read Guide
            </a>
            <a
              href="/guide-teacher.html"
              download="oakit-teacher-guide.html"
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-primary-300 bg-white text-primary-700 text-xs font-semibold hover:bg-primary-50 transition-colors"
              title="Download for offline / print"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </a>
          </div>
        </div>

        {/* How Oakie works */}
        <div className="rounded-2xl overflow-hidden border border-primary-200 shadow-sm">
          <div className="bg-gradient-to-br from-primary-600 to-primary-800 px-4 py-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">How Oakie works</p>
              <p className="text-xs text-primary-200">Your AI teaching assistant</p>
            </div>
          </div>
          <div className="bg-white p-4 flex flex-col gap-3">
            {[
              { Icon: Sparkles,    title: 'Oakie plans your day on login',    desc: "Every morning, Oakie automatically loads your day's plan from the curriculum." },
              { Icon: FileText,    title: 'Raw Plan button',                  desc: 'Tap "Raw Plan" in the chat header to see today\'s topics and download as PDF.' },
              { Icon: MessageCircle, title: 'Ask Oakie anything',             desc: 'Type any question about your class — how to teach a subject, handle a situation, or get activity ideas.' },
              { Icon: CheckCircle2, title: 'Mark topics done in Plan tab',    desc: 'Tick off topics as you complete them. Parents are notified automatically.' },
              { Icon: RefreshCw,   title: 'Oakie carries topics forward',     desc: "Unticked topics automatically move to tomorrow's plan. You'll see them in Pending." },
              { Icon: Download,    title: 'Download any response as PDF',     desc: 'Every Oakie response has a PDF button. Tap it to download.' },
              { Icon: PenLine,     title: 'Homework & Notes',                 desc: 'Tap "Homework & Notes" to send homework, track completion, and send class notes to parents.' },
              { Icon: Flame,       title: 'Teaching Consistency',             desc: "Your streak badge shows how many consecutive days you've submitted completion." },
            ].map((item, i) => (
              <div key={i} className="flex gap-3 py-2 border-b border-neutral-50 last:border-0">
                <div className="w-7 h-7 rounded-lg bg-primary-50 flex items-center justify-center shrink-0 mt-0.5">
                  <item.Icon className="w-3.5 h-3.5 text-primary-500" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-neutral-800">{item.title}</p>
                  <p className="text-xs text-neutral-500 mt-0.5 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Ask Oakie examples */}
        <div className="bg-white border border-neutral-200 rounded-2xl p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <Sparkles className="w-4 h-4 text-primary-500" />
            <p className="text-sm font-semibold text-neutral-800">Try asking Oakie</p>
          </div>
          <div className="flex flex-col gap-3">
            {[
              { category: 'Your plan',          questions: ['What is my plan for today?', 'What topics are pending?', 'Am I on track with the curriculum?', 'What is my plan for tomorrow?'] },
              { category: 'Classroom situations', questions: ['A child is crying, what do I do?', 'Children are not listening', 'What if a child finishes early?', 'How do I handle a shy child?'] },
              { category: 'Teaching help',       questions: ['How do I conduct Circle Time today?', 'How do I teach Math today?', 'What questions should I ask during English?', 'Give me a story for story time'] },
              { category: 'Progress',            questions: ['Am I on track with the curriculum?', 'What did I cover last week?', 'What topics are still pending?'] },
            ].map((section, i) => (
              <div key={i}>
                <p className="text-xs font-semibold text-neutral-500 mb-1.5">{section.category}</p>
                <div className="flex flex-col gap-1">
                  {section.questions.map((q, j) => (
                    <button key={j} onClick={() => { setActiveTab('chat'); askSuggested(q); }}
                      className="text-left text-xs text-primary-700 px-3 py-2 rounded-xl bg-primary-50 border border-primary-100 hover:bg-primary-100 transition-colors flex items-center gap-1.5 font-medium">
                      <ArrowRight className="w-3 h-3 shrink-0 text-primary-400" /> {q}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Good to know */}
        <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50 p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-7 h-7 rounded-xl bg-amber-100 flex items-center justify-center">
              <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <p className="text-sm font-semibold text-amber-900">Good to know</p>
          </div>
          <ul className="text-xs text-amber-800 flex flex-col gap-2">
            {[
              'Oakie answers based on your curriculum only — not general knowledge',
              'Oakie can answer up to 5 activity questions per day — resets when you mark completion',
              'Classroom situation questions (crying child, not listening) are always unlimited',
              "Tomorrow's plan is only shown after today is marked as done",
              'Oakie can suggest YouTube video links for classroom topics',
            ].map((tip, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0 mt-1.5" />
                {tip}
              </li>
            ))}
          </ul>
        </div>

        <div className="text-center py-2">
          <button onClick={() => { signOut().then(() => router.push('/login')); }}
            className="flex items-center gap-1.5 text-xs text-neutral-400 hover:text-neutral-600 mx-auto transition-colors">
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>
      </div>
    );


  // -- Main render -------------------------------------------------------
  return (
    <div className="flex flex-col" style={{ height: '100dvh', background: 'var(--bg)' }}>
      {/* Email capture popup — shows once if teacher has no email set */}
      {showEmailCapture && (
        <EmailCaptureModal token={token} role='teacher' onClose={() => setShowEmailCapture(false)} />
      )}
      {/* Circular acknowledgement popup — shows unread school circulars */}
      <CircularsPopup />
      {/* -- Premium Header -- */}
      <header className="shrink-0 px-4 py-3 flex items-center justify-between relative overflow-hidden"
        style={{ background: 'linear-gradient(135deg, var(--brand-primary-dark) 0%, var(--brand-primary) 60%, var(--brand-primary-light) 100%)', boxShadow: '0 2px 16px rgba(31,122,90,0.30)' }}>
        {/* Animated background blob */}
        <div className="absolute -top-8 right-1/3 w-32 h-32 rounded-full pointer-events-none opacity-20"
          style={{ background: 'radial-gradient(circle, #86efac, transparent)', animation: 'pulse 5s ease-in-out infinite' }} />
        <div className="relative flex flex-col gap-0.5">
          {greeting && (
            <>
              <span className="text-sm text-white font-semibold truncate max-w-[220px] lg:max-w-xs animate-fade-in">
                {greeting.split('\n')[0]}
              </span>
              {greeting.split('\n')[1] && (
                <span className="text-[11px] text-white/70 font-normal truncate max-w-[220px] lg:max-w-sm">
                  {greeting.split('\n')[1]}
                </span>
              )}
            </>
          )}
        </div>
        <div className="relative flex items-center gap-2">
          {streak && streak.current_streak > 0 && (
            <div className="relative">
              <button
                onClick={() => setShowStreakInfo(s => !s)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-amber-300/50 hover:bg-amber-400/20 transition-colors active:scale-95"
                style={{ background: 'rgba(255,150,0,0.2)', boxShadow: '0 0 12px rgba(255,150,0,0.25)' }}>
                <Flame className="w-3.5 h-3.5 text-amber-300" />
                <span className="text-xs font-black text-amber-200">{streak.current_streak}</span>
                <span className="text-[10px] text-amber-300/80 hidden sm:block">day streak</span>
              </button>
              {showStreakInfo && (
                <div className="absolute right-0 top-10 z-50 bg-white rounded-2xl shadow-xl border border-neutral-100 p-4 w-64 animate-scale-in"
                  onClick={() => setShowStreakInfo(false)}>
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-8 h-8 rounded-xl bg-amber-100 flex items-center justify-center">
                      <Flame className="w-4 h-4 text-amber-500" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-neutral-800">Teaching Consistency</p>
                      <p className="text-xs text-neutral-500">{streak.current_streak} day{streak.current_streak > 1 ? 's' : ''} in a row</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs bg-neutral-50 rounded-xl px-3 py-2 mb-2">
                    <span className="text-neutral-500">Best consistency</span>
                    <span className="font-bold text-neutral-700">{streak.best_streak} days</span>
                  </div>
                  {streak.badge && <div className="text-xs text-amber-700 bg-amber-50 rounded-xl px-3 py-2 font-medium">{streak.badge}</div>}
                  <p className="text-[10px] text-neutral-400 mt-2 text-center">Tap to close</p>
                </div>
              )}
            </div>
          )}
          {todayCompleted && (
            <span className="flex items-center gap-1 text-xs bg-white/25 text-white px-2.5 py-1.5 rounded-full font-semibold animate-scale-in border border-white/30">
              <CheckCircle2 className="w-3 h-3" /> Done
            </span>
          )}
          <button
            onClick={() => router.push('/teacher/calendar')}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white/80 hover:text-white transition-colors active:scale-95 border border-white/20"
            title="Calendar"
          >
            <CalendarDays className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => router.push('/teacher/class-performance')}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white/80 hover:text-white transition-colors active:scale-95 border border-white/20"
            title="Class Performance"
          >
            <TrendingUp className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs text-white/70 hidden sm:block font-medium">{dateLabel}</span>
          <button
            onClick={() => { signOut().then(() => router.push('/login')); }}
            className="hidden lg:flex items-center gap-1 text-xs text-white/60 hover:text-white transition-colors ml-1 px-2 py-1 rounded-lg hover:bg-white/15"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden xl:block">Sign out</span>
          </button>
          <ThemeToggle variant="icon" />
        </div>
      </header>

      {/* Desktop: two-column layout | Tablet/Mobile: tab-based */}
      <div className="flex-1 min-h-0 overflow-hidden flex">

        {/* -- Desktop sidebar (lg+) -- */}
        <div className="hidden lg:flex flex-col w-80 xl:w-96 border-r border-neutral-100 bg-white overflow-y-auto shrink-0"
          style={{ boxShadow: '2px 0 8px rgba(0,0,0,0.04)' }}>
          <div className="flex border-b border-neutral-100 shrink-0 px-3 pt-3 gap-1">
            {(['plan', 'help'] as Tab[]).map(t => (
              <button key={t} onClick={() => setActiveTab(t)}
                className={`relative flex-1 py-2 text-sm font-medium rounded-xl transition-all ${
                  activeTab === t ? 'text-primary-700 bg-primary-50 shadow-sm' : 'text-neutral-400 hover:text-neutral-600 hover:bg-neutral-50'
                }`}>
                <span className="flex items-center justify-center gap-1.5">
                  {t === 'plan' ? <CalendarDays className="w-3.5 h-3.5" /> : <HelpCircle className="w-3.5 h-3.5" />}
                  {t === 'plan' ? 'Plan' : 'Help'}
                </span>
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto">
            {activeTab === 'plan' ? planTabContent : helpTabContent}
          </div>
        </div>

        {/* -- Main content area -- */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">

          {/* Tablet top tabs (md only) */}
          <div className="hidden md:flex lg:hidden border-b border-neutral-100 bg-white shrink-0 px-3 pt-2 gap-1"
            style={{ boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
            {([
              { id: 'plan', label: 'Plan', Icon: CalendarDays },
              { id: 'chat', label: 'Oakie', Icon: MessageCircle },
              { id: 'help', label: 'Help', Icon: HelpCircle },
            ] as { id: Tab; label: string; Icon: any }[]).map(tab => (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                className={`relative flex-1 py-2 text-sm font-medium rounded-xl transition-all ${
                  activeTab === tab.id ? 'text-primary-700 bg-primary-50 shadow-sm' : 'text-neutral-400 hover:text-neutral-600 hover:bg-neutral-50'
                }`}>
                <span className="flex items-center justify-center gap-1.5">
                  <tab.Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </span>
              </button>
            ))}
          </div>

          {/* Content panels — flex column fills remaining height */}
          {/* Desktop: always show chat */}
          <div className="hidden lg:flex flex-col flex-1 min-h-0 overflow-hidden">
            {chatTabContent}
          </div>

          {/* Mobile + Tablet: active tab */}
          <div className="flex flex-col flex-1 min-h-0 overflow-hidden lg:hidden">
            {activeTab === 'chat' ? (
              chatTabContent
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto">
                {activeTab === 'plan' && planTabContent}
                {activeTab === 'help' && helpTabContent}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* -- Bottom Nav — mobile only -- */}
      <nav className="md:hidden flex shrink-0"
        style={{
          background: 'rgba(255,255,255,0.97)',
          backdropFilter: 'blur(20px)',
          borderTop: '1px solid var(--border)',
          paddingBottom: 'env(safe-area-inset-bottom)',
          boxShadow: '0 -2px 12px rgba(0,0,0,0.06)',
        }}>
        {([
          { id: 'plan', Icon: CalendarDays, label: 'Plan' },
          { id: 'chat', Icon: MessageCircle, label: 'Oakie' },
          { id: 'help', Icon: HelpCircle, label: 'Help' },
          { id: 'social', Icon: Share2, label: 'Social' },
        ] as { id: Tab | 'social'; Icon: any; label: string }[]).map(tab => {
          const active = tab.id !== 'social' && activeTab === (tab.id as Tab);
          return (
            <button key={tab.id}
              onClick={() => tab.id === 'social' ? router.push('/teacher/social-media') : setActiveTab(tab.id as Tab)}
              className="flex-1 flex flex-col items-center py-2.5 gap-0.5 relative transition-all active:scale-95">
              {active && (
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-primary-600 rounded-full" />
              )}
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all ${active ? 'bg-primary-600 shadow-sm shadow-primary-600/30' : 'bg-transparent'}`}>
                <tab.Icon className={`w-4.5 h-4.5 ${active ? 'text-white' : 'text-neutral-400'}`} size={18} />
              </div>
              <span className={`text-[10px] font-semibold tracking-wide transition-colors ${active ? 'text-primary-600' : 'text-neutral-400'}`}>
                {tab.label}
              </span>
            </button>
          );
        })}
        {/* Guide icon — opens teacher guide in new tab with download option */}
        <a
          href="/guide-teacher"
          target="_blank"
          rel="noopener noreferrer"
          className="flex flex-col items-center py-2.5 gap-0.5 px-3 relative transition-all active:scale-95"
          title="Teacher Guide"
        >
          <div className="w-8 h-8 rounded-xl flex items-center justify-center bg-transparent">
            <BookOpen size={18} className="text-neutral-400" />
          </div>
          <span className="text-[10px] font-semibold tracking-wide text-neutral-400">Guide</span>
        </a>
      </nav>
    </div>
  );
}

