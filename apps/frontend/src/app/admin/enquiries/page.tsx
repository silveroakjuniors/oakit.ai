'use client';

import { useState, useEffect, useRef } from 'react';
import { Card, Button } from '@/components/ui';
import { apiGet, apiPost, apiPut, API_BASE } from '@/lib/api';
import { getToken } from '@/lib/auth';
import { Plus, X, Mail, Eye, Send, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

interface Enquiry {
  id: string;
  student_name: string;
  parent_name: string;
  contact_number: string;
  email?: string;
  class_of_interest: string;
  child_age?: string;
  enquiry_date?: string;
  status: 'open' | 'converted' | 'closed';
  notes?: string;
  email_sent_at?: string;
  academic_year?: string;
  created_at: string;
}

interface Class {
  id: string;
  name: string;
  sections: { id: string; label: string }[];
}

/* ── Add Enquiry Form ──────────────────────────────────────────────────────── */
interface AddEnquiryForm {
  student_name: string;
  parent_name: string;
  contact_number: string;
  email: string;
  class_of_interest: string;
  child_age: string;
  notes: string;
  academic_year: string;
}

const EMPTY_FORM: AddEnquiryForm = {
  student_name: '', parent_name: '', contact_number: '',
  email: '', class_of_interest: '', child_age: '', notes: '',
  academic_year: '',
};

/* ── Email Preview Modal ───────────────────────────────────────────────────── */
function EmailPreviewModal({
  form,
  token,
  onConfirm,
  onClose,
}: {
  form: AddEnquiryForm;
  token: string;
  onConfirm: (sendEmail: boolean) => void;
  onClose: () => void;
}) {
  const [html, setHtml] = useState('');
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams({
      parentName: form.parent_name,
      studentName: form.student_name,
      classOfInterest: form.class_of_interest,
      childAge: form.child_age,
      contactNumber: form.contact_number,
      email: form.email,
      notes: form.notes,
    });

    fetch(`${API_BASE}/api/v1/admin/enquiries/email-preview?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.json())
      .then(d => {
        if (d.error) { setError(d.error); return; }
        setHtml(d.html);
        setTo(d.to);
        setSubject(d.subject);
      })
      .catch(() => setError('Failed to load email preview'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 shrink-0">
          <div className="flex items-center gap-2">
            <Mail size={18} className="text-primary" />
            <div>
              <p className="text-sm font-bold text-gray-900">Email Preview</p>
              <p className="text-xs text-gray-400 mt-0.5">Review before sending</p>
            </div>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X size={18} />
          </button>
        </div>

        {/* To / Subject bar */}
        <div className="px-5 py-3 border-b border-gray-100 bg-gray-50 shrink-0 space-y-1.5">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-xs font-semibold text-gray-500 w-14">To</span>
            <span className="text-gray-900 font-medium">{to}</span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className="text-xs font-semibold text-gray-500 w-14">Subject</span>
            <span className="text-gray-700">{subject}</span>
          </div>
        </div>

        {/* Preview body */}
        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="flex items-center justify-center h-40 gap-2 text-gray-400">
              <Loader2 size={18} className="animate-spin" />
              <span className="text-sm">Loading preview...</span>
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 text-red-500 text-sm p-4">
              <AlertCircle size={16} />
              {error}
            </div>
          ) : (
            <iframe
              srcDoc={html}
              className="w-full border-0 rounded-xl"
              style={{ minHeight: '480px' }}
              sandbox="allow-same-origin"
              title="Email preview"
            />
          )}
        </div>

        {/* Footer actions */}
        <div className="flex gap-3 px-5 py-4 border-t border-gray-100 shrink-0">
          <button
            onClick={() => onConfirm(false)}
            className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50"
          >
            Save without sending email
          </button>
          <button
            onClick={() => onConfirm(true)}
            disabled={loading || !!error}
            className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            style={{ background: 'linear-gradient(135deg,#1B4332,#2d6a4f)' }}
          >
            <Send size={14} />
            Send &amp; Save
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Add Enquiry Modal ─────────────────────────────────────────────────────── */
function AddEnquiryModal({
  onClose,
  onSaved,
  token,
}: {
  onClose: () => void;
  onSaved: () => void;
  token: string;
}) {
  const [form, setForm] = useState<AddEnquiryForm>(EMPTY_FORM);
  const [errors, setErrors] = useState<Partial<AddEnquiryForm>>({});
  const [showPreview, setShowPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saved, setSaved] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [dupWarning, setDupWarning] = useState<{ student_name: string; status: string; created_at: string } | null>(null);
  const [dupChecking, setDupChecking] = useState(false);
  const [academicYears, setAcademicYears] = useState<{ label: string; is_current: boolean }[]>([]);

  // Load academic year options and set smart default
  useEffect(() => {
    apiGet<{ years: { label: string; is_current: boolean }[]; default: string }>(
      '/api/v1/admin/enquiries/academic-years', token
    ).then(d => {
      setAcademicYears(d.years);
      setForm(f => ({ ...f, academic_year: f.academic_year || d.default || '' }));
    }).catch(() => {});
  }, [token]);

  function set(field: keyof AddEnquiryForm, value: string) {
    setForm(f => ({ ...f, [field]: value }));
    setErrors(e => ({ ...e, [field]: '' }));
    if (field === 'contact_number') setDupWarning(null);
  }

  async function checkPhone(value: string) {
    const cleaned = value.replace(/\D/g, '');
    if (cleaned.length !== 10) return;
    setDupChecking(true);
    try {
      const res = await fetch(`${API_BASE}/api/v1/admin/enquiries/check-phone?phone=${cleaned}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.exists) setDupWarning(data.enquiry);
      else setDupWarning(null);
    } catch { /* ignore */ }
    finally { setDupChecking(false); }
  }

  function validate(): boolean {
    const e: Partial<AddEnquiryForm> = {};
    if (!form.student_name.trim())     e.student_name = 'Child\'s name is required';
    if (!form.parent_name.trim())      e.parent_name = 'Parent name is required';
    if (!form.email.trim())            e.email = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))
                                       e.email = 'Enter a valid email address';
    if (!form.contact_number.trim())   e.contact_number = 'Contact number is required';
    else if (form.contact_number.replace(/\D/g, '').length !== 10)
                                       e.contact_number = 'Must be exactly 10 digits';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handleNext() {
    if (!validate()) return;
    setShowPreview(true);
  }

  async function handleConfirm(sendEmail: boolean) {
    setShowPreview(false);
    setSaving(true);
    setSaveError('');
    try {
      const payload = {
        student_name:      form.student_name.trim(),
        parent_name:       form.parent_name.trim(),
        contact_number:    form.contact_number.replace(/\D/g, ''),
        email:             form.email.trim().toLowerCase(),
        class_of_interest: form.class_of_interest.trim(),
        child_age:         form.child_age.trim(),
        notes:             form.notes.trim(),
        academic_year:     form.academic_year.trim() || null,
        send_email:        sendEmail,
      };
      const result = await apiPost<{ email_sent: boolean }>('/api/v1/admin/enquiries', payload, token);
      setSaved(true);
      setEmailSent(result.email_sent);
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Failed to save enquiry');
    } finally {
      setSaving(false);
    }
  }

  if (saved) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
        <div className="bg-white rounded-2xl w-full max-w-sm p-8 text-center shadow-2xl">
          <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 size={30} className="text-emerald-600" />
          </div>
          <h3 className="text-lg font-bold text-gray-900 mb-2">Enquiry Saved</h3>
          {emailSent ? (
            <p className="text-sm text-gray-500 mb-6">
              Confirmation email sent to <strong>{form.email}</strong>.
            </p>
          ) : (
            <p className="text-sm text-gray-500 mb-6">Enquiry recorded. No email was sent.</p>
          )}
          <Button onClick={() => { onSaved(); onClose(); }} className="w-full">Done</Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
        <div className="bg-white rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl">

          {/* Header */}
          <div className="sticky top-0 bg-white px-5 pt-5 pb-3 border-b border-gray-100 flex items-center justify-between z-10">
            <div>
              <h2 className="text-lg font-bold text-gray-900">New Enquiry</h2>
              <p className="text-xs text-gray-400 mt-0.5">Fill in the details to record an admissions enquiry</p>
            </div>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1">
              <X size={18} />
            </button>
          </div>

          <div className="p-5 space-y-4">

            {/* Child details */}
            <div className="space-y-1">
              <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">Child Details</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-gray-600 block mb-1">Child's Name <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    value={form.student_name}
                    onChange={e => set('student_name', e.target.value)}
                    placeholder="e.g. Arjun Sharma"
                    className={`w-full px-3 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 ${errors.student_name ? 'border-red-400 bg-red-50/40' : 'border-gray-200'}`}
                  />
                  {errors.student_name && <p className="text-xs text-red-500 mt-1">{errors.student_name}</p>}
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-600 block mb-1">Child's Age</label>
                  <input
                    type="text"
                    value={form.child_age}
                    onChange={e => set('child_age', e.target.value)}
                    placeholder="e.g. 3 years"
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs font-medium text-gray-600 block mb-1">Class Interested In</label>
                  <input
                    type="text"
                    value={form.class_of_interest}
                    onChange={e => set('class_of_interest', e.target.value)}
                    placeholder="e.g. Nursery, KG1, Grade 1"
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs font-medium text-gray-600 block mb-1">
                    Academic Year <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={form.academic_year}
                    onChange={e => set('academic_year', e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 bg-white"
                  >
                    <option value="">Select year...</option>
                    {academicYears.map(y => (
                      <option key={y.label} value={y.label}>
                        {y.label}{y.is_current ? ' (current)' : ''}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-gray-400 mt-1">
                    Which academic year is this admission for? In Nov–Dec, most enquiries are for the next year.
                  </p>
                </div>
              </div>
            </div>

            {/* Parent details */}
            <div className="space-y-1">
              <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">Parent Details</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-xs font-medium text-gray-600 block mb-1">Parent Name <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    value={form.parent_name}
                    onChange={e => set('parent_name', e.target.value)}
                    placeholder="e.g. Priya Sharma"
                    className={`w-full px-3 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 ${errors.parent_name ? 'border-red-400 bg-red-50/40' : 'border-gray-200'}`}
                  />
                  {errors.parent_name && <p className="text-xs text-red-500 mt-1">{errors.parent_name}</p>}
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-600 block mb-1">
                    Contact Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={form.contact_number}
                    onChange={e => set('contact_number', e.target.value.replace(/\D/g, '').slice(0, 10))}
                    onBlur={e => checkPhone(e.target.value)}
                    placeholder="10-digit mobile"
                    className={`w-full px-3 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 ${errors.contact_number ? 'border-red-400 bg-red-50/40' : 'border-gray-200'}`}
                  />
                  {dupChecking && <p className="text-xs text-gray-400 mt-1">Checking...</p>}
                  {dupWarning && (
                    <div className="mt-1.5 flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">
                      <AlertCircle size={14} className="text-amber-500 mt-0.5 shrink-0" />
                      <p className="text-xs text-amber-800 leading-relaxed">
                        An enquiry already exists for this number —&nbsp;
                        <strong>{dupWarning.student_name}</strong> ({dupWarning.status}),
                        recorded on {new Date(dupWarning.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.
                        You can still save a new one if needed.
                      </p>
                    </div>
                  )}
                  {errors.contact_number && <p className="text-xs text-red-500 mt-1">{errors.contact_number}</p>}
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-600 block mb-1">
                    Email <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={e => set('email', e.target.value)}
                    placeholder="parent@email.com"
                    className={`w-full px-3 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 ${errors.email ? 'border-red-400 bg-red-50/40' : 'border-gray-200'}`}
                  />
                  {errors.email && <p className="text-xs text-red-500 mt-1">{errors.email}</p>}
                </div>
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="text-xs font-medium text-gray-600 block mb-1">Notes (optional)</label>
              <textarea
                value={form.notes}
                onChange={e => set('notes', e.target.value)}
                placeholder="Any additional details about this enquiry..."
                rows={3}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 resize-none"
              />
            </div>

            {/* Email info banner */}
            <div className="flex items-start gap-2.5 bg-blue-50 border border-blue-100 rounded-xl px-4 py-3">
              <Mail size={15} className="text-blue-500 mt-0.5 shrink-0" />
              <p className="text-xs text-blue-700 leading-relaxed">
                After saving you will see a preview of the confirmation email. You can choose to send it to the parent or save without sending.
              </p>
            </div>

            {saveError && (
              <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-600">
                <AlertCircle size={15} />
                {saveError}
              </div>
            )}

            {/* Footer */}
            <div className="flex gap-3 pt-1">
              <button
                onClick={onClose}
                className="flex-1 py-2.5 rounded-xl border border-gray-200 text-sm font-medium text-gray-600 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                onClick={handleNext}
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl text-white text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
                style={{ background: 'linear-gradient(135deg,#1B4332,#2d6a4f)' }}
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Eye size={14} />}
                {saving ? 'Saving...' : 'Preview Email & Save'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Email preview layer */}
      {showPreview && (
        <EmailPreviewModal
          form={form}
          token={token}
          onConfirm={handleConfirm}
          onClose={() => setShowPreview(false)}
        />
      )}
    </>
  );
}

/* ── Conversion Wizard ──────────────────────────────────────────────────────── */
function ConvertWizard({ enquiry, onClose, onConverted }: {
  enquiry: Enquiry;
  onClose: () => void;
  onConverted: () => void;
}) {
  const [step, setStep] = useState(1);
  const [classes, setClasses] = useState<Class[]>([]);
  const [academicYears, setAcademicYears] = useState<{ label: string; is_current: boolean }[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [selectedYear, setSelectedYear] = useState('');
  const [admissionDate, setAdmissionDate] = useState('');
  const [feeCheck, setFeeCheck] = useState<{ available: boolean; message: string } | null>(null);
  const [feeChecking, setFeeChecking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [createdStudentId, setCreatedStudentId] = useState('');
  const token = getToken();

  const selectedClass = classes.find(c => c.id === selectedClassId);
  const selectedSection = selectedClass?.sections.find(s => s.id === selectedSectionId);

  useEffect(() => {
    if (!token) return;
    Promise.all([
      apiGet<Class[]>('/api/v1/admin/classes', token).catch(() => []),
      apiGet<{ years: { label: string; is_current: boolean }[]; default: string }>(
        '/api/v1/admin/enquiries/academic-years', token
      ).catch(() => ({ years: [], default: '' })),
    ]).then(([cls, yr]) => {
      setClasses(cls as Class[]);
      const { years, default: def } = yr as { years: { label: string; is_current: boolean }[]; default: string };
      setAcademicYears(years);
      // Pre-fill from enquiry if set, else use the smart default
      setSelectedYear(enquiry.academic_year || def || '');
    });
  }, [token]);

  // Check fee availability whenever class + year both selected
  useEffect(() => {
    if (!selectedClassId || !selectedYear || !token) { setFeeCheck(null); return; }
    setFeeChecking(true);
    apiGet<{ available: boolean; message: string }>(
      `/api/v1/admin/enquiries/fee-check?class_id=${selectedClassId}&academic_year=${encodeURIComponent(selectedYear)}`,
      token
    ).then(setFeeCheck).catch(() => setFeeCheck(null)).finally(() => setFeeChecking(false));
  }, [selectedClassId, selectedYear]);

  async function handleConvert() {
    if (!token || !selectedClassId || !selectedSectionId || !selectedYear) return;
    setLoading(true); setError('');
    try {
      // 1. Create student — includes academic_year and admission_date
      const student = await apiPost<{ id: string; name: string; fee_available: boolean }>(
        '/api/v1/admin/students',
        {
          name: enquiry.student_name,
          class_id: selectedClassId,
          section_id: selectedSectionId,
          father_name: enquiry.parent_name,
          parent_contact: enquiry.contact_number,
          academic_year: selectedYear,
          admission_date: admissionDate || null,
        },
        token
      );
      setCreatedStudentId(student.id);

      // 2. Mark enquiry as converted and link the student record
      await apiPut(`/api/v1/admin/enquiries/${enquiry.id}`, {
        status: 'converted',
        converted_student_id: student.id,
      }, token);

      setStep(3);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Conversion failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
      <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="sticky top-0 bg-white px-5 pt-5 pb-3 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Convert to Admission</h2>
            <p className="text-xs text-gray-500 mt-0.5">{enquiry.student_name} · {enquiry.parent_name}</p>
          </div>
          {step !== 3 && <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>}
        </div>

        {/* Step progress */}
        <div className="px-5 pt-4 pb-2">
          <div className="flex items-center gap-2">
            {[1, 2, 3].map(s => (
              <div key={s} className="flex-1 h-1 rounded-full" style={{ background: s <= step ? '#1B4332' : '#E5E7EB' }} />
            ))}
          </div>
          <div className="flex justify-between text-xs text-gray-400 mt-1">
            <span>Year &amp; Class</span><span>Confirm</span><span>Done</span>
          </div>
        </div>

        <div className="px-5 py-4">

          {/* ── STEP 1: Academic year + class + section ── */}
          {step === 1 && (
            <>
              <p className="text-sm text-gray-600 mb-4">Select the academic year and class for this student.</p>
              <div className="space-y-4">

                {/* Academic year */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">
                    Academic Year <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={selectedYear}
                    onChange={e => setSelectedYear(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 bg-white"
                  >
                    <option value="">Select year...</option>
                    {academicYears.map(y => (
                      <option key={y.label} value={y.label}>
                        {y.label}{y.is_current ? ' (current)' : ''}
                      </option>
                    ))}
                  </select>
                  {selectedYear && (
                    <p className="text-xs text-gray-400 mt-1">
                      Student will be enrolled for the <strong>{selectedYear}</strong> academic year.
                    </p>
                  )}
                </div>

                {/* Class */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Class <span className="text-red-500">*</span></label>
                  <select
                    value={selectedClassId}
                    onChange={e => { setSelectedClassId(e.target.value); setSelectedSectionId(''); }}
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 bg-white"
                  >
                    <option value="">Select class...</option>
                    {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>

                {/* Section */}
                {selectedClass && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">Section <span className="text-red-500">*</span></label>
                    <select
                      value={selectedSectionId}
                      onChange={e => setSelectedSectionId(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 bg-white"
                    >
                      <option value="">Select section...</option>
                      {selectedClass.sections.map(s => <option key={s.id} value={s.id}>Section {s.label}</option>)}
                    </select>
                  </div>
                )}

                {/* Admission date */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Admission Date (optional)</label>
                  <input
                    type="date"
                    value={admissionDate}
                    onChange={e => setAdmissionDate(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                  <p className="text-xs text-gray-400 mt-1">Leave blank to use today's date.</p>
                </div>

                {/* Fee availability indicator */}
                {selectedClassId && selectedYear && (
                  <div className={`rounded-xl px-4 py-3 text-xs flex items-start gap-2 border ${
                    feeChecking ? 'bg-gray-50 border-gray-200 text-gray-500' :
                    feeCheck?.available ? 'bg-green-50 border-green-200 text-green-800' :
                    'bg-amber-50 border-amber-200 text-amber-800'
                  }`}>
                    {feeChecking ? (
                      <Loader2 size={13} className="animate-spin mt-0.5 shrink-0" />
                    ) : feeCheck?.available ? (
                      <CheckCircle2 size={13} className="text-green-600 mt-0.5 shrink-0" />
                    ) : (
                      <AlertCircle size={13} className="text-amber-500 mt-0.5 shrink-0" />
                    )}
                    <span>{feeChecking ? 'Checking fee structure...' : feeCheck?.message}</span>
                  </div>
                )}
              </div>

              <div className="flex gap-2 mt-6">
                <Button variant="secondary" onClick={onClose} className="flex-1">Cancel</Button>
                <Button
                  onClick={() => setStep(2)}
                  disabled={!selectedClassId || !selectedSectionId || !selectedYear}
                  className="flex-1"
                >
                  Next
                </Button>
              </div>
            </>
          )}

          {/* ── STEP 2: Confirm ── */}
          {step === 2 && (
            <>
              <p className="text-sm text-gray-600 mb-4">Review the details before converting.</p>
              <div className="space-y-3 mb-4">
                {[
                  { label: 'Student', value: `${enquiry.student_name}${enquiry.child_age ? ` · Age ${enquiry.child_age}` : ''}` },
                  { label: 'Academic Year', value: selectedYear },
                  { label: 'Class', value: `${selectedClass?.name} · Section ${selectedSection?.label}` },
                  { label: 'Admission Date', value: admissionDate ? new Date(admissionDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Today' },
                  { label: 'Parent', value: `${enquiry.parent_name} · ${enquiry.contact_number}` },
                ].map(({ label, value }) => (
                  <div key={label} className="p-3 rounded-xl bg-gray-50 border border-gray-100">
                    <p className="text-xs font-bold text-gray-400 uppercase tracking-wide mb-1">{label}</p>
                    <p className="text-sm font-semibold text-gray-900">{value}</p>
                  </div>
                ))}
              </div>

              {/* Fee status */}
              {feeCheck && (
                <div className={`rounded-xl px-4 py-3 text-xs flex items-start gap-2 border mb-4 ${
                  feeCheck.available
                    ? 'bg-green-50 border-green-200 text-green-800'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}>
                  {feeCheck.available
                    ? <CheckCircle2 size={13} className="text-green-600 mt-0.5 shrink-0" />
                    : <AlertCircle size={13} className="text-amber-500 mt-0.5 shrink-0" />}
                  <span>{feeCheck.message}</span>
                </div>
              )}

              <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 mb-4 text-xs text-blue-800">
                Parent can log in with mobile: <strong>{enquiry.contact_number}</strong> as the initial password.
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 mb-4 text-xs text-red-600 flex items-start gap-2">
                  <AlertCircle size={13} className="mt-0.5 shrink-0" />
                  {error}
                </div>
              )}
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setStep(1)} className="flex-1">Back</Button>
                <Button onClick={handleConvert} loading={loading} className="flex-1">Confirm &amp; Convert</Button>
              </div>
            </>
          )}

          {/* ── STEP 3: Done ── */}
          {step === 3 && (
            <div className="text-center py-6">
              <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 size={30} className="text-emerald-600" />
              </div>
              <h3 className="text-lg font-bold text-gray-900 mb-2">Admission Confirmed!</h3>
              <p className="text-sm text-gray-600 mb-1">
                {enquiry.student_name} has been admitted to {selectedClass?.name} for <strong>{selectedYear}</strong>.
              </p>
              {feeCheck && !feeCheck.available && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2 mb-3">
                  No fee structure was available for {selectedYear} — fees can be assigned from the student profile once set up.
                </p>
              )}
              <p className="text-xs text-gray-400 mb-6">Parent can log in with mobile: {enquiry.contact_number}</p>
              <Button onClick={() => { onConverted(); onClose(); }} className="w-full">Done</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Main Page ─────────────────────────────────────────────────────────────── */
export default function EnquiriesPage() {
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'open' | 'converted' | 'closed'>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [convertingEnquiry, setConvertingEnquiry] = useState<Enquiry | null>(null);
  const token = getToken() || '';

  useEffect(() => { loadEnquiries(); }, [filter]);

  async function loadEnquiries() {
    if (!token) return;
    setLoading(true);
    try {
      const url = filter === 'all' ? '/api/v1/admin/enquiries' : `/api/v1/admin/enquiries?status=${filter}`;
      const data = await apiGet<Enquiry[]>(url, token);
      setEnquiries(Array.isArray(data) ? data : []);
    } catch { setEnquiries([]); }
    finally { setLoading(false); }
  }

  async function updateStatus(id: string, status: 'open' | 'converted' | 'closed') {
    if (!token) return;
    try {
      await apiPut(`/api/v1/admin/enquiries/${id}`, { status }, token);
      await loadEnquiries();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to update status');
    }
  }

  const statusColors = {
    open:      'bg-blue-50 text-blue-700 border-blue-200',
    converted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    closed:    'bg-gray-50 text-gray-500 border-gray-200',
  };

  const counts = {
    all:       enquiries.length,
    open:      enquiries.filter(e => e.status === 'open').length,
    converted: enquiries.filter(e => e.status === 'converted').length,
    closed:    enquiries.filter(e => e.status === 'closed').length,
  };

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Enquiries</h1>
          <p className="text-sm text-gray-500 mt-1">Manage admissions enquiries from parents</p>
        </div>
        <Button onClick={() => setShowAdd(true)} className="flex items-center gap-2">
          <Plus size={16} />
          Add Enquiry
        </Button>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2 mb-5 border-b border-gray-100 pb-2 overflow-x-auto">
        {(['all', 'open', 'converted', 'closed'] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            className={`px-4 py-2 text-sm font-medium rounded-lg whitespace-nowrap transition-colors ${
              filter === f ? 'bg-primary/10 text-primary border border-primary/20' : 'text-gray-500 hover:bg-gray-50'
            }`}>
            {f.charAt(0).toUpperCase() + f.slice(1)}
            {filter === 'all' && f === 'all' && counts.all > 0 ? ` (${counts.all})` : ''}
            {f !== 'all' && counts[f] > 0 ? ` (${counts[f]})` : ''}
          </button>
        ))}
      </div>

      {/* List */}
      {loading ? (
        <div className="py-16 text-center text-sm text-gray-400 flex items-center justify-center gap-2">
          <Loader2 size={16} className="animate-spin" /> Loading...
        </div>
      ) : enquiries.length === 0 ? (
        <Card className="p-10 text-center">
          <p className="text-sm text-gray-400">No enquiries found</p>
          {filter === 'all' && (
            <button onClick={() => setShowAdd(true)} className="mt-3 text-sm text-primary font-medium hover:underline">
              Add the first one
            </button>
          )}
        </Card>
      ) : (
        <div className="space-y-3">
          {enquiries.map(enq => (
            <Card key={enq.id} className="p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <h3 className="text-base font-semibold text-gray-900">{enq.student_name}</h3>
                    <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full border ${statusColors[enq.status]}`}>
                      {enq.status}
                    </span>
                    {enq.email_sent_at && (
                      <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1">
                        <Mail size={10} /> Email sent
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm text-gray-600">
                    <p><span className="font-medium text-gray-500">Parent:</span> {enq.parent_name}</p>
                    <p><span className="font-medium text-gray-500">Contact:</span> {enq.contact_number}</p>
                    {enq.email && <p className="sm:col-span-2"><span className="font-medium text-gray-500">Email:</span> {enq.email}</p>}
                    {enq.class_of_interest && <p><span className="font-medium text-gray-500">Class:</span> {enq.class_of_interest}</p>}
                    {enq.child_age && <p><span className="font-medium text-gray-500">Age:</span> {enq.child_age}</p>}
                    {enq.academic_year && <p><span className="font-medium text-gray-500">Year:</span> {enq.academic_year}</p>}
                  </div>
                  {enq.notes && <p className="text-xs text-gray-400 mt-1.5 italic">{enq.notes}</p>}
                  <p className="text-xs text-gray-400 mt-2">
                    {new Date(enq.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                </div>

                {/* Actions */}
                <div className="flex flex-col gap-2 shrink-0">
                  {enq.status === 'open' && (
                    <>
                      <Button size="sm" onClick={() => setConvertingEnquiry(enq)}>
                        Convert
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => updateStatus(enq.id, 'closed')}>
                        Close
                      </Button>
                    </>
                  )}
                  {enq.status === 'closed' && (
                    <Button size="sm" variant="secondary" onClick={() => updateStatus(enq.id, 'open')}>
                      Reopen
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Add Enquiry modal */}
      {showAdd && (
        <AddEnquiryModal
          token={token}
          onClose={() => setShowAdd(false)}
          onSaved={loadEnquiries}
        />
      )}

      {/* Conversion wizard */}
      {convertingEnquiry && (
        <ConvertWizard
          enquiry={convertingEnquiry}
          onClose={() => setConvertingEnquiry(null)}
          onConverted={loadEnquiries}
        />
      )}
    </div>
  );
}
