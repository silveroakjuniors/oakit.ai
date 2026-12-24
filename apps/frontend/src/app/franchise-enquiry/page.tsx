'use client';
import { useState } from 'react';
import { API_BASE } from '@/lib/api';
import { MapPin, Phone, Mail, CheckCircle2, Star, ArrowRight, TrendingUp, Users, Award, Building2, Shield } from 'lucide-react';

const CITIES = ['Bangalore', 'Chennai', 'Hyderabad', 'Mumbai', 'Pune', 'Delhi NCR', 'Mysore', 'Mangalore', 'Coimbatore', 'Other'];

const STATS = [
  { value: '10+', label: 'Years of Excellence' },
  { value: '500+', label: 'Happy Children' },
  { value: '74%', label: 'Year 1 ROI' },
  { value: '14mo', label: 'Payback Period' },
];

const WHY = [
  { icon: Award,     title: 'Proven Brand',       desc: '10+ years trusted by Bangalore families' },
  { icon: TrendingUp,title: 'Strong Returns',      desc: 'ROI over 74% in Year 1 at 60 students' },
  { icon: Users,     title: 'Parent-First Tech',   desc: 'Oakit AI app keeps parents deeply connected' },
  { icon: Building2, title: 'Full Setup Support',  desc: 'Site to grand opening — we walk with you' },
  { icon: Shield,    title: 'Franchise Protection',desc: 'Exclusive territory rights for your area' },
  { icon: Star,      title: 'Curriculum Included', desc: 'AI-powered lesson plans, no extra effort' },
];

export default function FranchiseEnquiryPage() {
  const [form, setForm] = useState({ name: '', phone: '', email: '', city: '', message: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  const [apiError, setApiError] = useState('');

  function validate() {
    const e: Record<string, string> = {};
    if (!form.name.trim()) e.name = 'Your name is required';
    if (!form.phone.trim() || !/^\d{10}$/.test(form.phone.replace(/\D/g, ''))) e.phone = 'Enter a valid 10-digit number';
    if (!form.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = 'Enter a valid email address';
    if (!form.city) e.city = 'Select your city';
    return e;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setApiError('');
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setLoading(true);
    try {
      const r = await fetch(`${API_BASE}/api/v1/public/franchise-enquiry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await r.json();
      if (!r.ok) {
        if (r.status === 409) { setDuplicate(true); setSubmitted(true); return; }
        throw new Error(data.error || 'Submission failed');
      }
      setSubmitted(true);
    } catch (err: any) {
      setApiError(err.message || 'Something went wrong. Please try again.');
    } finally { setLoading(false); }
  }

  // ── Success screen ──────────────────────────────────────────────────────────
  if (submitted) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 py-16"
        style={{ background: 'linear-gradient(160deg, #1B4332 0%, #2d6a4f 50%, #0f2d20 100%)' }}>
        <div className="w-full max-w-md">
          {/* Mascot above card */}
          <div className="flex justify-center mb-[-40px] relative z-10">
            <img src="/pa.png" alt="Silver Oak Juniors Mascot" className="w-36 drop-shadow-2xl" />
          </div>
          <div className="bg-white rounded-3xl pt-14 pb-8 px-7 shadow-2xl text-center">
            {duplicate ? (
              <>
                <div className="inline-block bg-amber-50 border border-amber-200 rounded-full px-4 py-1 text-xs font-bold text-amber-700 mb-3">Already Registered</div>
                <h2 className="text-xl font-extrabold text-gray-900 mb-3">We know you!</h2>
                <p className="text-sm text-gray-500 leading-relaxed mb-5">
                  An enquiry with this email already exists. Check your inbox for the portal access link we sent earlier.
                </p>
              </>
            ) : (
              <>
                <div className="w-14 h-14 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-4">
                  <CheckCircle2 size={28} className="text-[#1B4332]" />
                </div>
                <div className="inline-block bg-[#1B4332]/8 border border-[#1B4332]/15 rounded-full px-4 py-1 text-xs font-bold text-[#1B4332] mb-3">Enquiry Received</div>
                <h2 className="text-2xl font-extrabold text-gray-900 mb-3">Welcome to the Family!</h2>
                <p className="text-sm text-gray-500 leading-relaxed mb-6">
                  Thank you, <b className="text-gray-800">{form.name}</b>! We have sent your exclusive Franchise Portal access to <b className="text-gray-800">{form.email}</b>. Check your inbox to explore your ROI calculator and onboarding journey.
                </p>
                <div className="bg-gray-50 rounded-2xl p-4 text-left space-y-3 mb-5">
                  {['Check your email for the portal access link', 'Set your password and explore the ROI calculator', 'Our franchise team will call you within 24 hours'].map((s, i) => (
                    <div key={i} className="flex items-center gap-3 text-xs text-gray-600">
                      <span className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold shrink-0"
                        style={{ background: '#1B4332' }}>{i + 1}</span>
                      {s}
                    </div>
                  ))}
                </div>
              </>
            )}
            <a href="mailto:franchise@silveroakjuniors.in"
              className="text-xs text-gray-400">Questions? <span className="text-[#1B4332] font-semibold">franchise@silveroakjuniors.in</span></a>
          </div>
        </div>
      </div>
    );
  }

  // ── Main page ───────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-white font-sans">

      {/* ── HERO ─────────────────────────────────────────────────────────────── */}
      <div className="relative overflow-hidden"
        style={{ background: 'linear-gradient(145deg, #1B4332 0%, #2d6a4f 55%, #1a5c3a 100%)' }}>

        {/* Decorative circles */}
        <div className="absolute top-0 right-0 w-96 h-96 rounded-full opacity-10"
          style={{ background: 'radial-gradient(circle, #E8960C, transparent 70%)', transform: 'translate(30%, -30%)' }} />
        <div className="absolute bottom-0 left-0 w-72 h-72 rounded-full opacity-10"
          style={{ background: 'radial-gradient(circle, #fff, transparent 70%)', transform: 'translate(-30%, 30%)' }} />

        <div className="relative z-10 max-w-6xl mx-auto px-5 pt-8 pb-0">
          {/* Top bar */}
          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center gap-3">
              <img src="/school-log.png" alt="Silver Oak Juniors" className="w-12 h-12 rounded-2xl object-contain bg-white/10 p-1" />
              <div>
                <p className="text-white font-extrabold text-sm leading-tight">Silver Oak Juniors</p>
                <p className="text-[#E8960C] text-xs font-semibold">Rooted Fearlessly</p>
              </div>
            </div>
            <a href="tel:+918884151721"
              className="flex items-center gap-2 bg-white/10 border border-white/20 backdrop-blur-sm rounded-full px-4 py-2 text-white text-xs font-semibold hover:bg-white/20 transition-all">
              <Phone size={12} /> +91 88841 51721
            </a>
          </div>

          {/* Hero content + mascot */}
          <div className="grid md:grid-cols-2 gap-6 items-end">
            <div className="pb-10 md:pb-16">
              <div className="inline-flex items-center gap-2 bg-[#E8960C]/20 border border-[#E8960C]/40 rounded-full px-4 py-1.5 mb-5">
                <span className="w-2 h-2 rounded-full bg-[#E8960C] animate-pulse" />
                <span className="text-[#E8960C] text-xs font-bold uppercase tracking-wide">Now accepting franchise applications</span>
              </div>
              <h1 className="text-4xl md:text-5xl font-extrabold text-white leading-tight mb-4">
                Own a Premium<br />
                <span className="text-[#E8960C]">Preschool</span><br />
                in Your City
              </h1>
              <p className="text-white/70 text-base leading-relaxed mb-8 max-w-md">
                Join India's first AI-powered preschool franchise. Low investment, proven model, strong returns — with full support from day one.
              </p>
              {/* Stats row */}
              <div className="grid grid-cols-4 gap-3">
                {STATS.map(s => (
                  <div key={s.label} className="bg-white/10 border border-white/15 rounded-2xl p-3 text-center backdrop-blur-sm">
                    <p className="text-white font-extrabold text-xl leading-tight">{s.value}</p>
                    <p className="text-white/55 text-[10px] mt-0.5 leading-tight">{s.label}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Mascot */}
            <div className="flex justify-center md:justify-end items-end">
              <img src="/pa.png" alt="Silver Oak Juniors Lion Mascot"
                className="w-56 md:w-72 select-none"
                style={{ filter: 'drop-shadow(0 20px 40px rgba(0,0,0,0.5))' }} />
            </div>
          </div>
        </div>
      </div>

      {/* ── MAIN CONTENT ─────────────────────────────────────────────────────── */}
      <div className="max-w-6xl mx-auto px-5 py-12 md:py-16">
        <div className="grid md:grid-cols-5 gap-10 items-start">

          {/* Left — Why SOJ (3 cols) */}
          <div className="md:col-span-3 space-y-8">

            {/* Why cards */}
            <div>
              <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-5">Why Silver Oak Juniors</p>
              <div className="grid grid-cols-2 gap-3">
                {WHY.map(w => (
                  <div key={w.title}
                    className="bg-white border border-gray-100 rounded-2xl p-4 hover:border-[#1B4332]/30 hover:shadow-md transition-all group">
                    <div className="w-9 h-9 rounded-xl flex items-center justify-center mb-3 transition-colors"
                      style={{ background: '#1B4332' + '15' }}>
                      <w.icon size={18} className="text-[#1B4332]" />
                    </div>
                    <p className="text-sm font-bold text-gray-900 mb-1">{w.title}</p>
                    <p className="text-xs text-gray-500 leading-relaxed">{w.desc}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Investment snapshot */}
            <div className="rounded-3xl overflow-hidden border border-amber-200"
              style={{ background: 'linear-gradient(135deg, #fffbeb, #fef3c7)' }}>
              <div className="px-6 py-4 border-b border-amber-200">
                <p className="text-xs font-bold text-amber-800 uppercase tracking-widest">Investment at a Glance</p>
              </div>
              <div className="px-6 py-5 grid grid-cols-2 gap-x-6 gap-y-3">
                {[
                  ['Total Setup Cost', 'Rs 12,50,000'],
                  ['Minimum Area', '2,000 sq ft'],
                  ['EOI to Begin', 'Rs 50,000'],
                  ['Break-even', '~14 months'],
                  ['Year 1 ROI', '74%+ (60 students)'],
                  ['Royalty', '10% of tuition'],
                ].map(([k, v]) => (
                  <div key={k} className="flex flex-col">
                    <span className="text-[11px] text-amber-700 font-semibold">{k}</span>
                    <span className="text-sm font-extrabold text-gray-900">{v}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Testimonials */}
            <div>
              <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-4">What Partners Say</p>
              <div className="space-y-3">
                {[
                  { q: 'The support from Silver Oak Juniors is unmatched. From site selection to launch, they were with us every step.', name: 'Priya R.', city: 'Bangalore', stars: 5 },
                  { q: 'The Oakit platform is what parents love most. It differentiates us from every other preschool in our area.', name: 'Mohammed A.', city: 'Mysore', stars: 5 },
                ].map((t, i) => (
                  <div key={i} className="bg-white border border-gray-100 rounded-2xl p-5">
                    <div className="flex gap-0.5 mb-2">
                      {Array.from({ length: t.stars }).map((_, j) => (
                        <Star key={j} size={12} className="text-[#E8960C]" fill="#E8960C" />
                      ))}
                    </div>
                    <p className="text-sm text-gray-600 leading-relaxed italic mb-3">"{t.q}"</p>
                    <p className="text-xs font-bold text-gray-800">{t.name} <span className="text-gray-400 font-normal">· {t.city}</span></p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right — Form (2 cols) */}
          <div className="md:col-span-2 sticky top-6">
            <div className="bg-white border border-gray-100 rounded-3xl shadow-2xl overflow-hidden">
              {/* Form header with logo */}
              <div className="relative px-6 pt-6 pb-5 text-center"
                style={{ background: 'linear-gradient(135deg, #1B4332, #2d6a4f)' }}>
                <div className="absolute top-0 right-0 w-24 h-24 opacity-10"
                  style={{ background: 'radial-gradient(circle, #E8960C, transparent 70%)', transform: 'translate(20%,-20%)' }} />
                <img src="/school-log.png" alt="Silver Oak Juniors"
                  className="w-14 h-14 rounded-2xl object-contain mx-auto mb-3 bg-white/10 p-1.5" />
                <h3 className="text-white font-extrabold text-lg">Register Your Interest</h3>
                <p className="text-white/60 text-xs mt-1">Get instant portal access with ROI calculator</p>
              </div>

              <div className="px-6 py-6">
                <form onSubmit={handleSubmit} noValidate className="space-y-4">

                  {/* Name */}
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-1.5 uppercase tracking-wide">Full Name <span className="text-[#E8960C]">*</span></label>
                    <input type="text" value={form.name} placeholder="e.g. Rajesh Sharma"
                      onChange={e => { setForm(p => ({ ...p, name: e.target.value })); setErrors(p => ({ ...p, name: '' })); }}
                      className={`w-full px-4 py-3.5 rounded-xl border text-sm focus:outline-none focus:ring-2 transition-all ${errors.name ? 'border-red-300 bg-red-50 focus:ring-red-100' : 'border-gray-200 focus:ring-[#1B4332]/20 focus:border-[#1B4332]'}`} />
                    {errors.name && <p className="text-xs text-red-500 mt-1">{errors.name}</p>}
                  </div>

                  {/* Phone */}
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-1.5 uppercase tracking-wide">Mobile Number <span className="text-[#E8960C]">*</span></label>
                    <input type="tel" value={form.phone} placeholder="10-digit mobile number" maxLength={10}
                      onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 10); setForm(p => ({ ...p, phone: v })); setErrors(p => ({ ...p, phone: '' })); }}
                      className={`w-full px-4 py-3.5 rounded-xl border text-sm focus:outline-none focus:ring-2 transition-all ${errors.phone ? 'border-red-300 bg-red-50 focus:ring-red-100' : 'border-gray-200 focus:ring-[#1B4332]/20 focus:border-[#1B4332]'}`} />
                    {errors.phone && <p className="text-xs text-red-500 mt-1">{errors.phone}</p>}
                  </div>

                  {/* Email */}
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-1.5 uppercase tracking-wide">Email Address <span className="text-[#E8960C]">*</span></label>
                    <input type="email" value={form.email} placeholder="you@example.com"
                      onChange={e => { setForm(p => ({ ...p, email: e.target.value })); setErrors(p => ({ ...p, email: '' })); }}
                      className={`w-full px-4 py-3.5 rounded-xl border text-sm focus:outline-none focus:ring-2 transition-all ${errors.email ? 'border-red-300 bg-red-50 focus:ring-red-100' : 'border-gray-200 focus:ring-[#1B4332]/20 focus:border-[#1B4332]'}`} />
                    {errors.email && <p className="text-xs text-red-500 mt-1">{errors.email}</p>}
                  </div>

                  {/* City */}
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-1.5 uppercase tracking-wide">City / Area <span className="text-[#E8960C]">*</span></label>
                    <select value={form.city} onChange={e => { setForm(p => ({ ...p, city: e.target.value })); setErrors(p => ({ ...p, city: '' })); }}
                      className={`w-full px-4 py-3.5 rounded-xl border text-sm focus:outline-none focus:ring-2 transition-all appearance-none bg-white ${errors.city ? 'border-red-300 focus:ring-red-100' : 'border-gray-200 focus:ring-[#1B4332]/20 focus:border-[#1B4332]'}`}>
                      <option value="">Select your city...</option>
                      {CITIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                    {errors.city && <p className="text-xs text-red-500 mt-1">{errors.city}</p>}
                  </div>

                  {/* Message */}
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-1.5 uppercase tracking-wide">Message <span className="text-gray-400 font-normal normal-case">(optional)</span></label>
                    <textarea value={form.message} rows={3}
                      placeholder="Any questions or details you'd like to share..."
                      onChange={e => setForm(p => ({ ...p, message: e.target.value }))}
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#1B4332]/20 focus:border-[#1B4332] resize-none transition-all" />
                  </div>

                  {apiError && (
                    <div className="bg-red-50 border border-red-100 rounded-xl px-4 py-3 text-sm text-red-600">{apiError}</div>
                  )}

                  <button type="submit" disabled={loading}
                    className="w-full py-4 rounded-2xl font-extrabold text-white text-sm flex items-center justify-center gap-2 disabled:opacity-60 active:scale-[0.98] transition-all"
                    style={{ background: 'linear-gradient(135deg, #1B4332 0%, #2d6a4f 100%)', boxShadow: '0 8px 24px rgba(27,67,50,0.4)' }}>
                    {loading
                      ? <span className="flex items-center gap-2"><span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> Submitting...</span>
                      : <><span>Get My Franchise Portal Access</span><ArrowRight size={16} /></>}
                  </button>

                  <div className="flex items-center justify-center gap-2 pt-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-400" />
                    <p className="text-[11px] text-gray-400">Your portal access is sent instantly by email</p>
                  </div>
                </form>
              </div>
            </div>

            {/* Contact below form */}
            <div className="mt-4 flex items-center justify-center gap-5 text-sm">
              <a href="tel:+918884151721" className="flex items-center gap-1.5 text-gray-500 hover:text-[#1B4332] font-medium transition-colors">
                <Phone size={14} /> +91 88841 51721
              </a>
              <span className="text-gray-200">|</span>
              <a href="mailto:franchise@silveroakjuniors.in" className="flex items-center gap-1.5 text-gray-500 hover:text-[#1B4332] font-medium transition-colors">
                <Mail size={14} /> Email Us
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* ── FOOTER ───────────────────────────────────────────────────────────── */}
      <div className="border-t border-gray-100 py-8 px-5"
        style={{ background: 'linear-gradient(135deg, #1B4332, #0f2d20)' }}>
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img src="/school-log.png" alt="Silver Oak Juniors" className="w-9 h-9 rounded-xl object-contain bg-white/10 p-1" />
            <div>
              <p className="text-white font-bold text-sm">Silver Oak Juniors</p>
              <p className="text-white/40 text-xs">Rooted Fearlessly</p>
            </div>
          </div>
          <p className="text-white/40 text-xs text-center">
            franchise@silveroakjuniors.in · Bangalore, India · &copy; {new Date().getFullYear()} Silver Oak Juniors
          </p>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg overflow-hidden bg-white/10 flex items-center justify-center">
              <img src="/favicon.ico" alt="Oakit" className="w-6 h-6 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display='none'; }} />
            </div>
            <p className="text-white/40 text-xs">Powered by <span className="text-white/60 font-semibold">oakit.ai</span></p>
          </div>
        </div>
      </div>
    </div>
  );
}