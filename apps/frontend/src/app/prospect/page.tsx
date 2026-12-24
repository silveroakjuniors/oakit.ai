'use client';
import { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { API_BASE } from '@/lib/api';
import {
  TrendingUp, Building2, MapPin, CheckCircle2, ArrowRight,
  Star, Users, Award, ChevronRight, LogOut, Calculator,
  BarChart3, BookOpen, Briefcase, Download, Heart,
  IndianRupee, Percent, Clock, ThumbsUp
} from 'lucide-react';

// ── Types ─────────────────────────────────────────────────────────────────────
interface ProspectMe { name: string; email: string; city: string; status: string; }

// ── ROI Engine (matches Excel exactly) ───────────────────────────────────────
interface ROIInputs {
  pg: number; nursery: number; kg1: number; kg2: number;
  pgFee: number; nurseryFee: number; kg1Fee: number; kg2Fee: number;
  rent: number; staffCount: number; staffSalary: number;
  caretakerCount: number; caretakerSalary: number;
  utilities: number; marketing: number; maintenance: number; misc: number;
  discountPct: number;
}

interface YearResult {
  students: number; tuitionRev: number; addlRev: number; totalRev: number;
  netRev: number; royalty: number; gstOnRoyalty: number;
  totalExpenses: number; ebitda: number; margin: number; roi: number;
}

function calcYear(inputs: ROIInputs, year: number): YearResult {
  const feeMultiplier = Math.pow(1.05, year - 1);
  const studentMultiplier = Math.pow(1.15, year - 1);
  const students = Math.round((inputs.pg + inputs.nursery + inputs.kg1 + inputs.kg2) * studentMultiplier);
  const pgS = Math.round(inputs.pg * studentMultiplier);
  const nurseryS = Math.round(inputs.nursery * studentMultiplier);
  const kg1S = Math.round(inputs.kg1 * studentMultiplier);
  const kg2S = Math.round(inputs.kg2 * studentMultiplier);
  const tuitionRev = pgS * inputs.pgFee * feeMultiplier + nurseryS * inputs.nurseryFee * feeMultiplier +
    kg1S * inputs.kg1Fee * feeMultiplier + kg2S * inputs.kg2Fee * feeMultiplier;
  const addlRev = tuitionRev * 0.15;
  const totalRev = tuitionRev + addlRev;
  const netRev = totalRev * (1 - inputs.discountPct / 100);
  const royalty = tuitionRev * 0.10;
  const gstOnRoyalty = royalty * 0.18;
  const costMultiplier = Math.pow(1.10, year - 1);
  const monthlyFixed = (inputs.rent + inputs.staffCount * inputs.staffSalary +
    inputs.caretakerCount * inputs.caretakerSalary + inputs.utilities + inputs.marketing +
    inputs.maintenance + inputs.misc) * 12;
  const totalExpenses = monthlyFixed * costMultiplier + royalty + gstOnRoyalty;
  const ebitda = netRev - totalExpenses;
  const margin = (ebitda / netRev) * 100;
  const roi = (ebitda / 1250000) * 100;
  return { students, tuitionRev, addlRev, totalRev, netRev, royalty, gstOnRoyalty, totalExpenses, ebitda, margin, roi };
}

function paybackStr(y1: YearResult, y2: YearResult): string {
  if (y1.ebitda >= 1250000) return 'Under 1 Year';
  if (y1.ebitda > 0) {
    const rem = 1250000 - y1.ebitda;
    const months = Math.ceil((rem / y2.ebitda) * 12);
    return `1 Year ${months} Month${months !== 1 ? 's' : ''}`;
  }
  if (y1.ebitda + y2.ebitda >= 1250000) {
    const rem = 1250000 - Math.max(0, y1.ebitda);
    const months = Math.ceil((rem / y2.ebitda) * 12);
    return `${months > 12 ? '2 Years' : '1 Year ' + months + ' Months'}`;
  }
  return '2–3 Years';
}

const fmtINR = (n: number) => n < 0 ? `-Rs ${Math.abs(Math.round(n)).toLocaleString('en-IN')}` : `Rs ${Math.round(n).toLocaleString('en-IN')}`;
const fmtPct = (n: number) => `${n.toFixed(1)}%`;

const DEFAULTS_60: ROIInputs = { pg:10, nursery:20, kg1:20, kg2:10, pgFee:45000, nurseryFee:55000, kg1Fee:60000, kg2Fee:65000, rent:70000, staffCount:4, staffSalary:18000, caretakerCount:2, caretakerSalary:10000, utilities:4000, marketing:5000, maintenance:4000, misc:4000, discountPct:8 };
const DEFAULTS_40: ROIInputs = { pg:8, nursery:12, kg1:10, kg2:10, pgFee:45000, nurseryFee:55000, kg1Fee:60000, kg2Fee:65000, rent:70000, staffCount:4, staffSalary:18000, caretakerCount:2, caretakerSalary:10000, utilities:4000, marketing:5000, maintenance:4000, misc:4000, discountPct:5 };

// ── Slider ────────────────────────────────────────────────────────────────────
function Slider({ label, value, min, max, step = 1, prefix = '', suffix = '', onChange }: { label:string; value:number; min:number; max:number; step?:number; prefix?:string; suffix?:string; onChange:(v:number)=>void; }) {
  return (
    <div className="mb-5">
      <div className="flex justify-between items-center mb-1.5">
        <label className="text-xs font-semibold text-gray-600">{label}</label>
        <span className="text-sm font-bold text-[#1B4332]">{prefix}{value.toLocaleString('en-IN')}{suffix}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))}
        className="w-full h-2 rounded-full appearance-none cursor-pointer accent-[#1B4332]"
        style={{ background: `linear-gradient(to right, #1B4332 0%, #1B4332 ${((value-min)/(max-min))*100}%, #e5e7eb ${((value-min)/(max-min))*100}%, #e5e7eb 100%)` }} />
      <div className="flex justify-between text-[10px] text-gray-400 mt-0.5">
        <span>{prefix}{min.toLocaleString('en-IN')}{suffix}</span>
        <span>{prefix}{max.toLocaleString('en-IN')}{suffix}</span>
      </div>
    </div>
  );
}

// ── ROI Tab ───────────────────────────────────────────────────────────────────
function ROITab({ prospectEmail, token }: { prospectEmail: string; token: string; }) {
  const [mode, setMode] = useState<'60' | '40'>('60');
  const [inputs, setInputs] = useState<ROIInputs>(DEFAULTS_60);
  const [saved, setSaved] = useState(false);

  useEffect(() => { setInputs(mode === '60' ? DEFAULTS_60 : DEFAULTS_40); }, [mode]);

  function set(k: keyof ROIInputs) { return (v: number) => setInputs(p => ({ ...p, [k]: v })); }

  const y1 = useMemo(() => calcYear(inputs, 1), [inputs]);
  const y2 = useMemo(() => calcYear(inputs, 2), [inputs]);
  const y3 = useMemo(() => calcYear(inputs, 3), [inputs]);
  const cumRoi2 = y1.roi + y2.roi;
  const cumRoi3 = cumRoi2 + y3.roi;
  const payback = paybackStr(y1, y2);

  async function saveCalc() {
    setSaved(false);
    try {
      await fetch(`${API_BASE}/api/v1/prospect/roi-save`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, inputs, results: { y1, y2, y3, payback } }),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch {}
  }

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-br from-[#1B4332]/5 to-[#1B4332]/10 border border-[#1B4332]/15 rounded-2xl p-5">
        <h2 className="text-lg font-extrabold text-gray-900 mb-1">ROI Calculator</h2>
        <p className="text-sm text-gray-500">Adjust the inputs to model your centre. All formulas match the official Silver Oak Juniors financial projections.</p>
      </div>

      {/* Mode selector */}
      <div className="flex gap-2">
        {(['60','40'] as const).map(m => (
          <button key={m} onClick={() => setMode(m)}
            className={`flex-1 py-3 rounded-2xl text-sm font-bold transition-all border ${mode===m ? 'bg-[#1B4332] text-white border-[#1B4332]' : 'bg-white text-gray-500 border-gray-200 hover:border-[#1B4332]'}`}>
            {m} Student Scenario
          </button>
        ))}
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Inputs */}
        <div className="bg-white border border-gray-100 rounded-2xl p-5 space-y-1">
          <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-4">Students per Class</p>
          <Slider label="Play Group" value={inputs.pg} min={5} max={25} onChange={set('pg')} suffix=" students" />
          <Slider label="Nursery"    value={inputs.nursery} min={5} max={35} onChange={set('nursery')} suffix=" students" />
          <Slider label="KG 1"       value={inputs.kg1} min={5} max={35} onChange={set('kg1')} suffix=" students" />
          <Slider label="KG 2"       value={inputs.kg2} min={5} max={25} onChange={set('kg2')} suffix=" students" />
          <div className="border-t border-gray-100 pt-4 mt-2">
            <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-4">Annual Fees (Rs)</p>
            <Slider label="Play Group Fee" value={inputs.pgFee} min={30000} max={80000} step={1000} prefix="Rs " onChange={set('pgFee')} />
            <Slider label="Nursery Fee"    value={inputs.nurseryFee} min={35000} max={90000} step={1000} prefix="Rs " onChange={set('nurseryFee')} />
            <Slider label="KG 1 Fee"       value={inputs.kg1Fee} min={40000} max={100000} step={1000} prefix="Rs " onChange={set('kg1Fee')} />
            <Slider label="KG 2 Fee"       value={inputs.kg2Fee} min={45000} max={110000} step={1000} prefix="Rs " onChange={set('kg2Fee')} />
          </div>
          <div className="border-t border-gray-100 pt-4 mt-2">
            <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-4">Monthly Operating Costs</p>
            <Slider label="Monthly Rent" value={inputs.rent} min={30000} max={200000} step={5000} prefix="Rs " onChange={set('rent')} />
            <Slider label="Staff Count"  value={inputs.staffCount} min={2} max={10} onChange={set('staffCount')} suffix=" staff" />
            <Slider label="Salary / Staff" value={inputs.staffSalary} min={12000} max={40000} step={1000} prefix="Rs " onChange={set('staffSalary')} />
          </div>
        </div>

        {/* Results */}
        <div className="space-y-4">
          {/* Payback hero */}
          <div className="bg-gradient-to-br from-[#1B4332] to-[#2d6a4f] rounded-2xl p-5 text-white">
            <div className="flex items-center gap-2 mb-1"><Clock size={16} className="text-[#E8960C]" /><p className="text-xs font-bold text-white/70 uppercase">Payback Period</p></div>
            <p className="text-3xl font-extrabold">{payback}</p>
            <p className="text-white/60 text-xs mt-1">Initial investment: Rs 12,50,000</p>
          </div>

          {/* Year cards */}
          {[{yr:'Year 1',r:y1,cum:y1.roi},{yr:'Year 2',r:y2,cum:cumRoi2},{yr:'Year 3',r:y3,cum:cumRoi3}].map(({yr,r,cum}) => (
            <div key={yr} className={`bg-white border rounded-2xl p-4 ${r.ebitda < 0 ? 'border-red-100' : 'border-gray-100'}`}>
              <div className="flex items-center justify-between mb-3">
                <p className="text-sm font-bold text-gray-900">{yr} <span className="text-gray-400 font-normal text-xs">({r.students} students)</span></p>
                <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${r.roi >= 0 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                  ROI {fmtPct(r.roi)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-gray-50 rounded-xl p-2.5"><p className="text-gray-400">Net Revenue</p><p className="font-bold text-gray-800 mt-0.5">{fmtINR(r.netRev)}</p></div>
                <div className="bg-gray-50 rounded-xl p-2.5"><p className="text-gray-400">Total Expenses</p><p className="font-bold text-gray-800 mt-0.5">{fmtINR(r.totalExpenses)}</p></div>
                <div className={`rounded-xl p-2.5 col-span-2 ${r.ebitda >= 0 ? 'bg-green-50' : 'bg-red-50'}`}>
                  <div className="flex justify-between items-center">
                    <div><p className="text-gray-500">EBITDA</p><p className={`font-extrabold text-sm mt-0.5 ${r.ebitda >= 0 ? 'text-green-700' : 'text-red-600'}`}>{fmtINR(r.ebitda)}</p></div>
                    <div className="text-right"><p className="text-gray-500">Margin</p><p className="font-bold text-gray-700">{fmtPct(r.margin)}</p></div>
                  </div>
                </div>
              </div>
              <div className="mt-2.5 flex justify-between text-[11px]">
                <span className="text-gray-400">Cumulative ROI</span>
                <span className={`font-bold ${cum >= 0 ? 'text-[#1B4332]' : 'text-red-600'}`}>{fmtPct(cum)}</span>
              </div>
            </div>
          ))}

          <button onClick={saveCalc}
            className="w-full py-3 rounded-2xl border-2 border-[#1B4332] text-[#1B4332] text-sm font-bold flex items-center justify-center gap-2 hover:bg-[#1B4332]/5 transition-all">
            {saved ? <><CheckCircle2 size={15} /> Saved!</> : <><Download size={15} /> Save This Calculation</>}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Investment Tab ────────────────────────────────────────────────────────────
const SETUP_ITEMS = [
  { label: 'One-Time Franchise Fee', amount: 350000, note: 'Valid for 5 years' },
  { label: 'Licence & Legal', amount: 20000, note: 'GST, firm registration' },
  { label: 'Infrastructure & Setup', amount: 600000, note: 'Furniture, toys, play area' },
  { label: 'Play Area Safety', amount: 50000, note: 'Rubber mats or artificial grass' },
  { label: 'External Signage', amount: 80000, note: 'Boards, frames and fitting' },
  { label: 'Laptop & TV (32")', amount: 50000, note: 'Operations and daycare' },
  { label: 'CC Cameras', amount: 50000, note: 'Full premises coverage' },
  { label: 'ERP Software (Oakit)', amount: 25000, note: 'Annual subscription' },
  { label: 'Miscellaneous', amount: 25000, note: 'WiFi, sundry setup' },
];
const OPTIONAL_ITEMS = [
  { label: 'Building Advance (6 months)', amount: 400000, note: 'Fully refundable deposit' },
  { label: 'Digital Interactive Board', amount: 250000, note: '60" touch screen — not mandatory' },
];

function InvestmentTab() {
  const total = SETUP_ITEMS.reduce((s, i) => s + i.amount, 0);
  const maxAmt = Math.max(...SETUP_ITEMS.map(i => i.amount));
  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-br from-[#1B4332]/5 to-[#1B4332]/10 border border-[#1B4332]/15 rounded-2xl p-5">
        <h2 className="text-lg font-extrabold text-gray-900 mb-1">Investment Breakdown</h2>
        <p className="text-sm text-gray-500">Complete picture of what it costs to open your Silver Oak Juniors centre.</p>
      </div>

      <div className="bg-white border border-gray-100 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 bg-[#1B4332]">
          <p className="text-white text-xs font-bold uppercase tracking-wide">One-Time Setup Cost</p>
          <p className="text-white font-extrabold text-2xl mt-0.5">Rs {total.toLocaleString('en-IN')}</p>
        </div>
        <div className="divide-y divide-gray-50">
          {SETUP_ITEMS.map(item => (
            <div key={item.label} className="px-5 py-3.5">
              <div className="flex items-center justify-between mb-1.5">
                <div>
                  <p className="text-sm font-semibold text-gray-800">{item.label}</p>
                  <p className="text-xs text-gray-400">{item.note}</p>
                </div>
                <p className="text-sm font-bold text-gray-900 ml-4 shrink-0">Rs {item.amount.toLocaleString('en-IN')}</p>
              </div>
              <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full bg-[#1B4332] rounded-full" style={{ width: `${(item.amount/maxAmt)*100}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3 border-b border-amber-200">
          <p className="text-amber-800 text-xs font-bold uppercase tracking-wide">Optional / Additional</p>
          <p className="text-amber-700 text-xs mt-0.5">These are not included in the core setup cost above</p>
        </div>
        {OPTIONAL_ITEMS.map(item => (
          <div key={item.label} className="px-5 py-3.5 flex items-center justify-between border-b border-amber-100 last:border-0">
            <div>
              <p className="text-sm font-semibold text-gray-800">{item.label}</p>
              <p className="text-xs text-amber-700">{item.note}</p>
            </div>
            <p className="text-sm font-bold text-gray-900 ml-4 shrink-0">~Rs {item.amount.toLocaleString('en-IN')}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white border border-gray-100 rounded-2xl p-4 text-center">
          <p className="text-xs text-gray-400 mb-1">EOI to Get Started</p>
          <p className="text-xl font-extrabold text-[#1B4332]">Rs 50,000</p>
          <p className="text-[11px] text-gray-400 mt-0.5">Adjusted in final payment</p>
        </div>
        <div className="bg-white border border-gray-100 rounded-2xl p-4 text-center">
          <p className="text-xs text-gray-400 mb-1">Break-even</p>
          <p className="text-xl font-extrabold text-[#1B4332]">~14 Months</p>
          <p className="text-[11px] text-gray-400 mt-0.5">At 60 students</p>
        </div>
      </div>
    </div>
  );
}

// ── Journey Tab ───────────────────────────────────────────────────────────────
const JOURNEY_STEPS = [
  { num: 1, title: 'Submit Your Enquiry', desc: 'You\'ve done this! Your interest is registered with our franchise team.', done: true },
  { num: 2, title: 'Exploration Call', desc: 'Our franchise head will call you within 24 hours to understand your goals and answer questions.', done: false },
  { num: 3, title: 'Sign EOI + Rs 50,000', desc: 'Expression of Interest agreement is signed. Rs 50,000 is paid and adjusted later in your franchise fee.', done: false },
  { num: 4, title: 'Site Selection', desc: 'We help you identify and approve the right location — 2,000 sq ft minimum, good catchment area.', done: false },
  { num: 5, title: 'Infrastructure Setup', desc: 'Your centre is fitted out to brand standards. Our team approves the layout, safety, and signage.', done: false },
  { num: 6, title: 'Training & Oakit Onboarding', desc: 'Staff are trained on the Silver Oak Juniors curriculum and Oakit platform. Parents app goes live.', done: false },
  { num: 7, title: 'Grand Opening', desc: 'Launch with full franchisor support. Marketing, collateral, and your first admissions wave begins.', done: false },
];

function JourneyTab() {
  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-br from-[#1B4332]/5 to-[#1B4332]/10 border border-[#1B4332]/15 rounded-2xl p-5">
        <h2 className="text-lg font-extrabold text-gray-900 mb-1">Your Franchise Journey</h2>
        <p className="text-sm text-gray-500">From enquiry to grand opening — here is what every step looks like.</p>
      </div>
      <div className="relative">
        <div className="absolute left-5 top-0 bottom-0 w-0.5 bg-gray-100" />
        <div className="space-y-4">
          {JOURNEY_STEPS.map((step, i) => (
            <div key={i} className="flex gap-4 relative">
              <div className={`w-10 h-10 rounded-full border-2 flex items-center justify-center shrink-0 z-10 font-bold text-sm ${step.done ? 'bg-[#1B4332] border-[#1B4332] text-white' : 'bg-white border-gray-200 text-gray-400'}`}>
                {step.done ? <CheckCircle2 size={18} /> : step.num}
              </div>
              <div className={`flex-1 bg-white border rounded-2xl p-4 ${step.done ? 'border-[#1B4332]/20 bg-[#1B4332]/3' : 'border-gray-100'}`}>
                <div className="flex items-center gap-2 mb-1">
                  <p className="text-sm font-bold text-gray-900">{step.title}</p>
                  {step.done && <span className="text-[10px] px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-bold">Done</span>}
                </div>
                <p className="text-xs text-gray-500 leading-relaxed">{step.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Welcome Tab ───────────────────────────────────────────────────────────────
const WHY_CARDS = [
  { icon: Award, title: 'Proven System', desc: 'Curriculum, operations, and parent communication are fully built. You run the centre — we support you.' },
  { icon: TrendingUp, title: 'Strong Returns', desc: 'At 60 students, ROI exceeds 74% in Year 1 and payback is under 14 months.' },
  { icon: Users, title: 'Parent Trust', desc: 'Oakit AI platform gives parents real-time visibility into their child\'s learning. It is a powerful differentiator.' },
  { icon: Building2, title: 'Full Setup Support', desc: 'From site selection to grand opening, our team is on-ground with you at every step.' },
  { icon: BookOpen, title: 'AI-Powered Curriculum', desc: 'Teachers use Oakit to plan lessons, track coverage, and generate reports — no extra effort required.' },
  { icon: ThumbsUp, title: 'Brand Recognition', desc: 'Silver Oak Juniors is a trusted name in Bangalore with 10+ years of excellence in early education.' },
];

function WelcomeTab({ name }: { name: string }) {
  return (
    <div className="space-y-6">
      <div className="relative bg-gradient-to-br from-[#1B4332] to-[#2d6a4f] rounded-3xl overflow-hidden p-6 md:p-8">
        <div className="absolute top-0 right-0 w-40 h-40 rounded-full bg-white/10 -translate-y-10 translate-x-10" />
        <div className="absolute bottom-0 left-0 w-28 h-28 rounded-full bg-[#E8960C]/20 translate-y-10 -translate-x-6" />
        <div className="relative z-10">
          <div className="inline-flex items-center gap-2 bg-[#E8960C]/20 border border-[#E8960C]/30 rounded-full px-3 py-1 mb-4">
            <Star size={11} className="text-[#E8960C]" fill="#E8960C" />
            <span className="text-[#E8960C] text-xs font-bold">Exclusive Portal Access</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold text-white mb-3">Welcome, {name}!</h1>
          <p className="text-white/70 text-sm leading-relaxed max-w-lg">
            You are exploring one of the most exciting franchise opportunities in Indian early education. Use this portal to understand the ROI, the investment, and the journey ahead.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[{ label: 'Setup Cost', value: 'Rs 12.5L' }, { label: 'Payback', value: '14 Months' }, { label: 'Year 1 ROI', value: '74%+' }].map(s => (
          <div key={s.label} className="bg-white border border-gray-100 rounded-2xl p-3 text-center">
            <p className="text-lg font-extrabold text-[#1B4332]">{s.value}</p>
            <p className="text-[11px] text-gray-400 mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      <div>
        <h2 className="text-base font-extrabold text-gray-900 mb-4">Why Partner With Us</h2>
        <div className="grid md:grid-cols-2 gap-3">
          {WHY_CARDS.map(c => (
            <div key={c.title} className="bg-white border border-gray-100 rounded-2xl p-4 flex gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#1B4332]/8 flex items-center justify-center shrink-0">
                <c.icon size={18} className="text-[#1B4332]" />
              </div>
              <div>
                <p className="text-sm font-bold text-gray-900 mb-0.5">{c.title}</p>
                <p className="text-xs text-gray-500 leading-relaxed">{c.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5">
        <h3 className="text-sm font-extrabold text-amber-900 mb-3">Franchise Operations at a Glance</h3>
        <div className="space-y-2">
          {[['Minimum area','2,000 sq ft (4 rooms + reception)'],['Classes offered','Play Group, Nursery, KG1, KG2'],['Royalty','10% of tuition revenue + 18% GST'],['Support','Curriculum, training, Oakit platform included'],['EOI to begin','Rs 50,000 (adjusted in franchise fee)']].map(([k,v]) => (
            <div key={k} className="flex justify-between text-xs gap-4">
              <span className="text-amber-700 font-semibold shrink-0">{k}</span>
              <span className="text-gray-700 text-right">{v}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
const TABS = [
  { id: 'welcome', label: 'Overview', icon: Star },
  { id: 'roi', label: 'ROI Calculator', icon: Calculator },
  { id: 'investment', label: 'Investment', icon: IndianRupee },
  { id: 'journey', label: 'Journey', icon: ChevronRight },
];

export default function ProspectPortal() {
  const router = useRouter();
  const [tab, setTab] = useState<'welcome'|'roi'|'investment'|'journey'|'partner'>('welcome');
  const [me, setMe] = useState<ProspectMe | null>(null);
  const [loading, setLoading] = useState(true);
  const [expressed, setExpressed] = useState(false);
  const [expressing, setExpressing] = useState(false);

  function token() { return localStorage.getItem('prospect_token') || ''; }
  function logout() { localStorage.removeItem('prospect_token'); localStorage.removeItem('prospect_name'); router.push('/prospect/login'); }

  useEffect(() => {
    const t = token();
    if (!t) { router.push('/prospect/login'); return; }
    fetch(`${API_BASE}/api/v1/prospect/me`, { headers: { Authorization: `Bearer ${t}` } })
      .then(r => { if (r.status === 401) { logout(); return null; } return r.json(); })
      .then(d => { if (d) setMe(d); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function expressInterest() {
    setExpressing(true);
    try {
      await fetch(`${API_BASE}/api/v1/prospect/express-interest`, {
        method: 'POST', headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' }, body: '{}',
      });
      setExpressed(true);
      setMe(p => p ? { ...p, status: 'interested' } : p);
    } catch {} finally { setExpressing(false); }
  }

  if (loading) return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="w-7 h-7 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: '#1B4332', borderTopColor: 'transparent' }} />
    </div>
  );

  const name = me?.name || localStorage.getItem('prospect_name') || 'there';
  const isInterested = me?.status === 'interested' || me?.status === 'eoi_signed' || me?.status === 'converted' || expressed;

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-100 sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg overflow-hidden bg-white border border-gray-100">
              <img src="/school-log.png" alt="Silver Oak Juniors" className="w-full h-full object-contain" />
            </div>
            <div className="hidden sm:block">
              <p className="text-xs font-bold text-gray-900 leading-tight">Silver Oak Juniors</p>
              <p className="text-[10px] text-[#1B4332] font-medium">Franchise Portal</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-gray-500 hidden sm:block">{name}</span>
            {!isInterested && (
              <button onClick={expressInterest} disabled={expressing}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold disabled:opacity-60 transition-all"
                style={{ background: 'linear-gradient(135deg,#E8960C,#d4790a)' }}>
                <Heart size={12} /> {expressing ? 'Sending...' : 'Express Interest'}
              </button>
            )}
            {isInterested && (
              <span className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-green-100 text-green-700 text-xs font-bold">
                <CheckCircle2 size={12} /> Interest Noted
              </span>
            )}
            <button onClick={logout} className="p-2 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100">
              <LogOut size={16} />
            </button>
          </div>
        </div>
        {/* Tabs */}
        <div className="max-w-4xl mx-auto px-4 flex gap-1 overflow-x-auto pb-0 scrollbar-hide">
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id as any)}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 whitespace-nowrap transition-all -mb-px ${tab===t.id ? 'border-[#1B4332] text-[#1B4332]' : 'border-transparent text-gray-400 hover:text-gray-600'}`}>
              <t.icon size={13} /> {t.label}
            </button>
          ))}
          {(me?.status === 'eoi_signed' || me?.status === 'converted') && (
            <button onClick={() => setTab('partner')}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 whitespace-nowrap transition-all -mb-px ${tab==='partner' ? 'border-[#E8960C] text-[#E8960C]' : 'border-transparent text-[#E8960C]/60 hover:text-[#E8960C]'}`}>
              <Award size={13} /> My Project
            </button>
          )}
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6">
        {expressed && (
          <div className="mb-4 bg-green-50 border border-green-200 rounded-2xl px-5 py-3.5 flex items-center gap-3">
            <CheckCircle2 size={18} className="text-green-600 shrink-0" />
            <div>
              <p className="text-sm font-bold text-green-800">Interest Noted!</p>
              <p className="text-xs text-green-700">Our franchise team will reach out within 24 hours.</p>
            </div>
          </div>
        )}
        {tab === 'welcome' && <WelcomeTab name={name} />}
        {tab === 'roi' && <ROITab prospectEmail={me?.email || ''} token={token()} />}
        {tab === 'investment' && <InvestmentTab />}
        {tab === 'journey' && <JourneyTab />}
        {tab === 'partner' && (
          <div className="space-y-5">
            <div className="bg-gradient-to-br from-[#1B4332] to-[#2d6a4f] rounded-3xl p-6 md:p-8 text-center">
              <div className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 size={30} className="text-[#E8960C]" />
              </div>
              <h2 className="text-white font-extrabold text-xl mb-2">Your EOI is Signed — You are a Partner</h2>
              <p className="text-white/70 text-sm mb-6 max-w-md mx-auto leading-relaxed">
                Your onboarding project, document signing, vendor coordination and checklist are all available in your dedicated Partner Portal. Use the same email address and your partner password to log in.
              </p>
              <a href="/partner/login"
                className="inline-flex items-center gap-2 px-8 py-4 rounded-2xl font-bold text-sm"
                style={{ background: 'linear-gradient(135deg,#E8960C,#d4790a)' }}>
                <ArrowRight size={16} className="text-white" />
                <span className="text-white">Go to Partner Portal</span>
              </a>
            </div>
            <div className="bg-white border border-gray-100 rounded-2xl p-6">
              <h3 className="text-base font-extrabold text-gray-900 mb-4">What's in your Partner Portal</h3>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { icon: Briefcase, title: 'Onboarding Project', desc: '7-step checklist from site selection to grand opening. Each task is tracked.' },
                  { icon: BookOpen, title: 'Document Signing', desc: 'Upload and sign franchise agreements and deliverables digitally.' },
                  { icon: Users, title: 'Vendor Coordination', desc: 'Track all vendors assigned to your project — construction, furniture, fit-out.' },
                  { icon: Award, title: 'Meeting Records', desc: 'Log meetings with the franchise team. Action items tracked automatically.' },
                ].map(c => (
                  <div key={c.title} className="bg-gray-50 rounded-2xl p-4 flex gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#1B4332]/8 flex items-center justify-center shrink-0">
                      <c.icon size={18} className="text-[#1B4332]" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-gray-900 mb-0.5">{c.title}</p>
                      <p className="text-xs text-gray-500 leading-relaxed">{c.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-5 bg-amber-50 border border-amber-200 rounded-xl p-4">
                <p className="text-xs text-amber-800 font-medium">
                  <strong>Partner Portal Login:</strong> oakit.silveroakjuniors.in/partner/login — use your registered email address. If you haven't activated your partner account yet, check your inbox for the activation link from Silver Oak Juniors.
                </p>
              </div>
            </div>
          </div>
        )}
      </main>

      <div className="max-w-4xl mx-auto px-4 pb-10">
        {!isInterested && (
          <div className="bg-gradient-to-br from-[#1B4332] to-[#2d6a4f] rounded-3xl p-6 text-center">
            <h3 className="text-white font-extrabold text-lg mb-2">Ready to take the next step?</h3>
            <p className="text-white/70 text-sm mb-5">Express your interest and our franchise head will call you within 24 hours.</p>
            <button onClick={expressInterest} disabled={expressing}
              className="inline-flex items-center gap-2 px-8 py-4 rounded-2xl font-bold text-sm disabled:opacity-60"
              style={{ background: 'linear-gradient(135deg,#E8960C,#d4790a)' }}>
              {expressing ? 'Sending...' : <><Heart size={16} className="text-white" /><span className="text-white">I am Interested — Express Interest</span></>}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}