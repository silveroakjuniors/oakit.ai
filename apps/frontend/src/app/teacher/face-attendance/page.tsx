'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Camera, CheckCircle2, XCircle, User, RefreshCw, Loader2, AlertCircle, UserCheck, Upload } from 'lucide-react';
import { getToken } from '@/lib/auth';
import { apiGet, apiPost } from '@/lib/api';
import { API_BASE } from '@/lib/api';

interface Section { section_id: string; section_label: string; class_name: string; }
interface Student { id: string; name: string; photo_url: string | null; face_enrolled: boolean; enrolled_at: string | null; }
interface Match { student_id: string; student_name: string; confidence: number; }
interface MarkResult { present: number; absent: number; total: number; message: string; }

type Step = 'section' | 'enroll' | 'capture' | 'review' | 'done';

export default function FaceAttendancePage() {
  const router = useRouter();
  const token = getToken() || '';
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const enrollInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>('section');
  const [sections, setSections] = useState<Section[]>([]);
  const [activeSection, setActiveSection] = useState<string>('');
  const [students, setStudents] = useState<Student[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);

  // Enrollment state
  const [enrollingStudent, setEnrollingStudent] = useState<Student | null>(null);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollMsg, setEnrollMsg] = useState('');

  // Recognition state
  const [cameraActive, setCameraActive] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const [matches, setMatches] = useState<Match[]>([]);
  const [presentIds, setPresentIds] = useState<Set<string>>(new Set());
  const [capturedPhoto, setCapturedPhoto] = useState<Blob | null>(null);
  const [totalEnrolled, setTotalEnrolled] = useState(0);

  // Mark attendance state
  const [marking, setMarking] = useState(false);
  const [markResult, setMarkResult] = useState<MarkResult | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) { router.push('/login'); return; }
    apiGet<{ all_sections: Section[] }>('/api/v1/teacher/context', token)
      .then(d => setSections(d.all_sections || []))
      .catch(() => {});
    return () => { stopCamera(); };
  }, []);

  async function loadStudents(sectionId: string) {
    setLoadingStudents(true);
    try {
      const data = await apiGet<Student[]>(`/api/v1/teacher/face-attendance/enrolled?section_id=${sectionId}`, token);
      setStudents(data);
    } catch { setError('Could not load students'); }
    finally { setLoadingStudents(false); }
  }

  function selectSection(id: string) {
    setActiveSection(id);
    loadStudents(id);
    setStep('enroll');
  }

  // ── Camera ────────────────────────────────────────────────────────────────
  async function startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      });
      if (videoRef.current) { videoRef.current.srcObject = stream; videoRef.current.play(); }
      setCameraActive(true);
    } catch { setError('Camera access denied. Please allow camera permission.'); }
  }

  function stopCamera() {
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop());
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }

  function captureFrame(): Blob | null {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return null;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')!.drawImage(video, 0, 0);
    return null; // returned async below
  }

  async function captureAndRecognize() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !activeSection) return;
    setRecognizing(true); setError('');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    canvas.getContext('2d')!.drawImage(video, 0, 0);
    canvas.toBlob(async (blob) => {
      if (!blob) { setRecognizing(false); return; }
      setCapturedPhoto(blob);
      try {
        const fd = new FormData();
        fd.append('section_id', activeSection);
        fd.append('photo', blob, 'classroom.jpg');
        const res = await fetch(`${API_BASE}/api/v1/teacher/face-attendance/recognize`, {
          method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Recognition failed');
        setMatches(data.matched || []);
        setTotalEnrolled(data.total_enrolled || 0);
        setPresentIds(new Set((data.matched || []).map((m: Match) => m.student_id)));
        stopCamera();
        setStep('review');
      } catch (e: any) { setError(e.message || 'Recognition failed'); }
      finally { setRecognizing(false); }
    }, 'image/jpeg', 0.92);
  }

  // ── Enrollment ────────────────────────────────────────────────────────────
  async function enrollFromFile(student: Student, file: File) {
    setEnrolling(true); setEnrollMsg('');
    try {
      const fd = new FormData();
      fd.append('student_id', student.id);
      fd.append('photo', file, file.name);
      const res = await fetch(`${API_BASE}/api/v1/teacher/face-attendance/enroll`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Enrollment failed');
      setEnrollMsg(`${student.name} enrolled`);
      setStudents(prev => prev.map(s => s.id === student.id ? { ...s, face_enrolled: true } : s));
    } catch (e: any) { setEnrollMsg(e.message || 'Failed'); }
    finally { setEnrolling(false); setTimeout(() => setEnrollMsg(''), 3000); }
  }

  // ── Mark attendance ───────────────────────────────────────────────────────
  async function markAttendance() {
    if (!activeSection) return;
    setMarking(true); setError('');
    try {
      const result = await apiPost<MarkResult>('/api/v1/teacher/face-attendance/mark', {
        section_id: activeSection,
        present_student_ids: [...presentIds],
        matched_data: matches,
      }, token);
      setMarkResult(result);
      setStep('done');
    } catch (e: any) { setError(e.message || 'Failed to mark attendance'); }
    finally { setMarking(false); }
  }

  const enrolledCount = students.filter(s => s.face_enrolled).length;
  const selectedSection = sections.find(s => s.section_id === activeSection);

  return (
    <div className="p-5 lg:p-7 max-w-2xl space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-neutral-900">Face Attendance</h1>
        <p className="text-sm text-neutral-500 mt-0.5">Mark attendance using face recognition</p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 bg-red-50 border border-red-100 rounded-xl px-3 py-2.5">
          <AlertCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
          <p className="text-xs text-red-700">{error}</p>
        </div>
      )}

      {/* Step 1: Select Section */}
      {step === 'section' && (
        <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-100 bg-neutral-50/50">
            <p className="text-sm font-semibold text-neutral-800">Select Section</p>
          </div>
          <div className="p-5">
            {loadingStudents ? (
              <p className="text-sm text-neutral-400">Loading sections...</p>
            ) : sections.length === 0 ? (
              <p className="text-sm text-neutral-400">No sections found.</p>
            ) : (
              <div className="space-y-2">
                {sections.map(s => (
                  <button
                    key={s.section_id}
                    onClick={() => selectSection(s.section_id)}
                    className="w-full flex items-center justify-between px-4 py-3 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-left transition-colors"
                  >
                    <div>
                      <p className="text-sm font-semibold text-neutral-800">{s.class_name}</p>
                      <p className="text-xs text-neutral-500">Section {s.section_label}</p>
                    </div>
                    <ChevronLeft className="w-4 h-4 text-neutral-400 rotate-180" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Step 2: Enroll Students */}
      {step === 'enroll' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-neutral-900">Enroll Faces</h2>
              <p className="text-sm text-neutral-500">Enroll student faces for recognition</p>
            </div>
            <button onClick={() => setStep('section')} className="px-3 py-2 text-xs text-neutral-600 hover:bg-neutral-100 rounded-lg transition-colors">
              ← Back
            </button>
          </div>
          
          <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-100 bg-neutral-50/50">
              <p className="text-sm font-semibold text-neutral-800">Students - {enrolledCount}/{students.length} enrolled</p>
            </div>
            <div className="p-5">
              {loadingStudents ? (
                <p className="text-sm text-neutral-400">Loading students...</p>
              ) : (
                <div className="space-y-3">
                  {students.map(s => (
                    <div key={s.id} className="flex items-center gap-3 p-3 rounded-xl border border-neutral-100 bg-neutral-50/50">
                      <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 bg-neutral-200 flex items-center justify-center text-neutral-500">
                        {s.photo_url ? (
                          <img src={s.photo_url} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <User size={16} />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-neutral-800 truncate">{s.name}</p>
                        <p className="text-xs text-neutral-500">{s.face_enrolled ? '✓ Enrolled' : 'Not enrolled'}</p>
                      </div>
                      {!s.face_enrolled && (
                        <button
                          onClick={() => setEnrollingStudent(s)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                        >
                          Enroll
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Step 3: Capture Face */}
      {step === 'capture' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-neutral-900">Capture Face</h2>
              <p className="text-sm text-neutral-500">Open camera to recognize students</p>
            </div>
            <button onClick={() => setStep('section')} className="px-3 py-2 text-xs text-neutral-600 hover:bg-neutral-100 rounded-lg transition-colors">
              ← Back
            </button>
          </div>

          <div className="bg-black rounded-2xl overflow-hidden aspect-video shadow-lg">
            <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
          </div>

          <button
            onClick={captureAndRecognize}
            disabled={cameraActive && !recognizing}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {recognizing ? <Loader2 className="animate-spin" size={18} /> : <Camera size={18} />}
            {recognizing ? 'Recognizing...' : 'Start Recognition'}
          </button>
        </div>
      )}

      {/* Step 4: Review Matches */}
      {step === 'review' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-neutral-900">Recognition Results</h2>
              <p className="text-sm text-neutral-500">{matches.length} student{matches.length !== 1 ? 's' : ''} recognized</p>
            </div>
            <button onClick={() => setStep('capture')} className="px-3 py-2 text-xs text-neutral-600 hover:bg-neutral-100 rounded-lg transition-colors">
              ← Back
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-100 bg-emerald-50/50">
              <p className="text-sm font-semibold text-emerald-800">Detected Students</p>
            </div>
            <div className="p-5">
              {matches.length === 0 ? (
                <div className="text-center py-8">
                  <UserCheck size={48} className="mx-auto text-neutral-300 mb-3" />
                  <p className="text-sm text-neutral-500">No students recognized</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {matches.map((m, i) => (
                    <div key={i} className="flex items-center gap-3 p-3 rounded-xl border border-emerald-100 bg-emerald-50/50">
                      <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold text-emerald-800">{m.student_name}</p>
                        <p className="text-xs text-emerald-600">{(m.confidence * 100).toFixed(1)}% confidence</p>
                      </div>
                      <button
                        onClick={() => setPresentIds(prev => prev.has(m.student_id) ? new Set([...prev].filter(id => id !== m.student_id)) : new Set([...prev, m.student_id]))}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${presentIds.has(m.student_id) ? 'bg-emerald-600 text-white' : 'bg-white border border-emerald-200 text-emerald-700'}`}
                      >
                        {presentIds.has(m.student_id) ? 'Present' : 'Absent'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <button
            onClick={markAttendance}
            disabled={marking}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50"
          >
            {marking ? 'Saving...' : 'Mark Attendance'}
          </button>
        </div>
      )}

      {/* Step 5: Done */}
      {step === 'done' && markResult && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-neutral-900">Attendance Marked</h2>
              <p className="text-sm text-neutral-500">Session completed successfully</p>
            </div>
            <button onClick={() => setStep('section')} className="px-3 py-2 text-xs text-neutral-600 hover:bg-neutral-100 rounded-lg transition-colors">
              Done
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-100 bg-emerald-50/50">
              <p className="text-sm font-semibold text-emerald-800">Summary</p>
            </div>
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-100">
                <span className="text-sm text-emerald-700">Present</span>
                <span className="text-lg font-bold text-emerald-600">{markResult.present}</span>
              </div>
              <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-red-50 border border-red-100">
                <span className="text-sm text-red-700">Absent</span>
                <span className="text-lg font-bold text-red-600">{markResult.absent}</span>
              </div>
              <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-neutral-50 border border-neutral-100">
                <span className="text-sm text-neutral-700">Total</span>
                <span className="text-lg font-bold text-neutral-800">{markResult.total}</span>
              </div>
            </div>
          </div>

          <button
            onClick={() => setStep('capture')}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2"
          >
            <RefreshCw size={18} />
            Capture Another Session
          </button>
        </div>
      )}

      {/* Enrollment Modal */}
      {enrollingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm px-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-neutral-100 flex items-center justify-between">
              <p className="text-base font-bold text-neutral-900">Enroll {enrollingStudent.name}</p>
              <button onClick={() => setEnrollingStudent(null)} className="w-7 h-7 rounded-full bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center">
                <XCircle className="w-4 h-4 text-neutral-500" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-4 p-4 rounded-xl bg-neutral-50 border border-neutral-100">
                <div className="w-16 h-16 rounded-full overflow-hidden bg-neutral-200 flex items-center justify-center">
                  <User size={32} className="text-neutral-400" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-neutral-800">{enrollingStudent.name}</p>
                  <p className="text-xs text-neutral-500">Upload a clear photo</p>
                </div>
              </div>

              <label className="cursor-pointer block px-4 py-3 border-2 border-dashed border-neutral-300 rounded-xl text-center hover:border-emerald-400 hover:bg-emerald-50/30 transition-colors">
                <Upload size={20} className="mx-auto text-emerald-500 mb-2" />
                <p className="text-sm font-semibold text-neutral-700">Click to upload photo</p>
                <p className="text-[10px] text-neutral-500">JPG, PNG or WebP</p>
                <input
                  ref={enrollInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) enrollFromFile(enrollingStudent, file);
                  }}
                />
              </label>

              {enrollMsg && (
                <div className={`text-xs p-3 rounded-xl ${enrollMsg.startsWith('✓') ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-red-50 text-red-700 border border-red-100'}`}>
                  {enrollMsg}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
