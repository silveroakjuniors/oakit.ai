'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Share2, ChevronRight, Briefcase, TrendingUp, TrendingDown, DollarSign, Clock } from 'lucide-react';
import Link from 'next/link';

import { apiGet } from '@/lib/api';
import { getToken, clearToken, getRoleRedirect } from '@/lib/auth';

import HeroHeader             from './dashboard/HeroHeader';
import SchoolHealthCharts     from './dashboard/SchoolHealthCharts';
import TeacherInsights        from './dashboard/TeacherInsights';
import CoverageChart          from './dashboard/CoverageChart';
import SectionsDrillDown      from './dashboard/SectionsDrillDown';
import BirthdayPanel          from './dashboard/BirthdayPanel';
import PendingApprovalsBanner from './dashboard/PendingApprovalsBanner';
import SchoolFeedPanel        from './dashboard/SchoolFeedPanel';
import InsightsPanel          from './dashboard/InsightsPanel';
import OakieFloatingChat      from './dashboard/OakieFloatingChat';
import type {
  PrincipalContext, EngagementTeacher, BirthdayKid,
  PendingApprovals, Message, SectionSummary,
} from './dashboard/types';

export default function PrincipalDashboard() {
  const router = useRouter();
  const token  = getToken() || '';

  const [ctx,              setCtx]              = useState<PrincipalContext | null>(null);
  const [loading,          setLoading]          = useState(true);
  const [initialMessages,  setInitialMessages]  = useState<Message[]>([]);
  const [safetyAlerts,     setSafetyAlerts]     = useState<any[]>([]);
  const [birthdays,        setBirthdays]        = useState<BirthdayKid[]>([]);
  const [engagement,       setEngagement]       = useState<EngagementTeacher[]>([]);
  const [schoolDays30d,    setSchoolDays30d]    = useState(0);
  const [pendingApprovals, setPendingApprovals] = useState<PendingApprovals>({
    concessions: 0, overrides: 0, cancellations: 0,
  });
  const [pendingLeave,     setPendingLeave]     = useState(0);
  const [financeGlance,    setFinanceGlance]    = useState<{
    collected: number; pending: number; expenses: number; net: number;
  } | null>(null);

  useEffect(() => {
    if (!token) { router.push('/login'); return; }
    const role = localStorage.getItem('oakit_role');
    if (role && !['principal', 'admin'].includes(role.toLowerCase())) {
      router.push(getRoleRedirect(role)); return;
    }

    (async () => {
    // Load context first — it's the critical call
    let ctxData: PrincipalContext;
    try {
      ctxData = await apiGet<PrincipalContext>('/api/v1/principal/context', token);
    } catch (err: any) {
      console.error('[principal/context]', err);
      // If it's a 401/403, redirect to login
      if (err?.message?.includes('401') || err?.message?.includes('403') || err?.message?.includes('Unauthorized')) {
        clearToken();
        router.push('/login');
        return;
      }
      // For any other error, show a minimal fallback context so the page still renders
      ctxData = {
        principal_name: 'Principal',
        greeting: 'Good day!',
        thought_for_day: '',
        today: new Date().toISOString().split('T')[0],
        sections: [],
        teacher_streaks: [],
        summary: {
          total_students: 0, total_present: 0, total_absent: 0,
          attendance_submitted: 0, plans_completed: 0, homework_sent: 0, total_sections: 0,
        },
      };
    }

    setCtx(ctxData);
    setInitialMessages([{ role: 'assistant', text: `${ctxData.greeting}${ctxData.thought_for_day ? `\n\n${ctxData.thought_for_day}` : ''}` }]);

    // Load everything else in parallel — all failures are silent
    const [safetyData, bdData, engData, [conc, ovr, cncl], leaveData, revData, plData] = await Promise.all([
      apiGet<{ alerts: any[] }>('/api/v1/admin/audit/safety-alerts', token).catch(() => ({ alerts: [] })),
      apiGet<BirthdayKid[]>('/api/v1/principal/birthdays?days=7', token).catch(() => []),
      apiGet<{ teachers: EngagementTeacher[]; school_days_30d: number }>(
        '/api/v1/principal/teachers/engagement', token
      ).catch(() => ({ teachers: [], school_days_30d: 0 })),
      Promise.all([
        apiGet<any[]>('/api/v1/financial/concessions/pending', token).catch(() => []),
        apiGet<any[]>('/api/v1/financial/payments/pending-overrides', token).catch(() => []),
        apiGet<any[]>('/api/v1/financial/payments/pending-cancellations', token).catch(() => []),
      ]),
      apiGet<any[]>('/api/v1/principal/hr/leave', token).catch(() => []),
      apiGet<{ total_collected: number; total_pending: number }>('/api/v1/financial/reports/revenue', token).catch(() => null),
      apiGet<{ total_income: number; total_expenses: number; net_profit: number }>(
        `/api/v1/financial/reports/profit-loss?from=${new Date().getFullYear()}-01-01`, token
      ).catch(() => null),
    ]);

    setSafetyAlerts(safetyData.alerts || []);
    setBirthdays((bdData || []).filter(
      (k: BirthdayKid) => k.name && typeof k.days_until === 'number' && k.id
    ));
    setEngagement(engData.teachers || []);
    setSchoolDays30d(engData.school_days_30d || 0);
    setPendingApprovals({
      concessions:   Array.isArray(conc) ? conc.length : 0,
      overrides:     Array.isArray(ovr)  ? ovr.length  : 0,
      cancellations: Array.isArray(cncl) ? cncl.length : 0,
    });
    setPendingLeave(Array.isArray(leaveData)
      ? leaveData.filter((l: any) => l.status === 'pending').length
      : 0);
    setFinanceGlance(revData || plData ? {
      collected: parseFloat(String(revData?.total_collected ?? 0)),
      pending:   parseFloat(String(revData?.total_pending   ?? 0)),
      expenses:  parseFloat(String(plData?.total_expenses   ?? 0)),
      net:       parseFloat(String(plData?.net_profit       ?? 0)),
    } : null);

    setLoading(false);
    })();
  }, []);

  /* ── derived ── */
  const todayLabel = ctx?.today
    ? new Date(ctx.today + 'T12:00:00').toLocaleDateString('en-IN', {
        weekday: 'long', day: 'numeric', month: 'long',
      })
    : '';

  const byClass: Record<string, SectionSummary[]> = {};
  (ctx?.sections || []).forEach(s => {
    if (!byClass[s.class_name]) byClass[s.class_name] = [];
    byClass[s.class_name].push(s);
  });

  const totalSections = ctx?.summary.total_sections ?? 0;
  const attPct    = ctx ? Math.round((ctx.summary.attendance_submitted / Math.max(totalSections, 1)) * 100) : 0;
  const planPct   = ctx ? Math.round(((ctx.summary.plans_completed ?? 0) / Math.max(totalSections, 1)) * 100) : 0;
  const avgCovPct = ctx?.sections.length
    ? Math.round(ctx.sections.reduce((s, sec) => s + (sec.coverage_pct ?? 0), 0) / ctx.sections.length)
    : 0;
  const pendingTotal = pendingApprovals.concessions + pendingApprovals.overrides + pendingApprovals.cancellations;

  /* ── loading / error ── */
  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-neutral-50">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-full border-4 border-[#1B4332]/20 border-t-[#1B4332] animate-spin" />
          <p className="text-sm text-neutral-500">Loading dashboard…</p>
        </div>
      </div>
    );
  }
  if (!ctx) {
    return (
      <div className="h-full flex items-center justify-center bg-neutral-50">
        <p className="text-sm text-neutral-500">Failed to load. Please refresh.</p>
      </div>
    );
  }

  /* ── render ── */
  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background: '#F7F8FA' }}>

      {/* ── Hero header (full width) ── */}
      <HeroHeader
        ctx={ctx}
        todayLabel={todayLabel}
        onSignOut={() => { clearToken(); router.push('/login'); }}
        pendingCount={pendingTotal}
      />

      {/* ── Dashboard body — responsive 2-col grid ── */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-7xl mx-auto px-4 py-5 space-y-3">

          {/* ── Top priority strip: alerts + pending ── */}
          {safetyAlerts.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-red-800">
                  {safetyAlerts.length} Content Alert{safetyAlerts.length > 1 ? 's' : ''}
                </p>
                <p className="text-xs text-red-600 mt-0.5">
                  <a href="/admin/audit" className="underline hover:text-red-700">Review in Audit Log</a>
                </p>
              </div>
            </div>
          )}

          <PendingApprovalsBanner pending={pendingApprovals} />

          {/* Leave approval quick-entry */}
          {pendingLeave > 0 && (
            <a href="/principal/hr"
              className="flex items-center justify-between bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 hover:bg-amber-100/60 transition-colors">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-amber-100 flex items-center justify-center shrink-0">
                  <Briefcase className="w-4 h-4 text-amber-700" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-amber-800">
                    {pendingLeave} Leave Request{pendingLeave !== 1 ? 's' : ''} Pending
                  </p>
                  <p className="text-xs text-amber-600">Tap to review and approve</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-amber-400" />
            </a>
          )}

          {/* ── School Health (key metrics) ── */}
          <SchoolHealthCharts
            ctx={ctx}
            avgCovPct={avgCovPct}
            attPct={attPct}
            planPct={planPct}
            byClass={byClass}
          />

          {/*
           * ── Main body: true 2-column layout on desktop ──
           * Each column stacks its items independently — no forced row heights,
           * no blank space from grid row alignment.
           * On mobile: left col first, then right col, in natural order.
           */}
          <div className="flex flex-col md:flex-row gap-4 items-start">

            {/* ── LEFT COLUMN ── */}
            <div className="w-full md:w-1/2 space-y-4">

              {/* Finance at a Glance */}
              <Link href="/principal/finance"
                className="block bg-white rounded-2xl shadow-sm p-4 hover:shadow-md transition-all group"
                style={{ border: '1px solid rgba(27,67,50,0.08)' }}>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                      style={{ background: '#1B4332' }}>
                      <DollarSign className="w-3.5 h-3.5 text-white" />
                    </div>
                    <p className="text-xs font-bold text-neutral-700 uppercase tracking-widest">Finance at a Glance</p>
                  </div>
                  <span className="text-xs text-[#1B4332] font-semibold group-hover:underline flex items-center gap-0.5">
                    Full Finance <ChevronRight className="w-3 h-3" />
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-emerald-50 rounded-xl p-3 border border-emerald-100">
                    <div className="flex items-center gap-1.5 mb-1">
                      <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="text-[9px] text-neutral-500 uppercase tracking-wide">Collected</span>
                    </div>
                    <p className="text-sm font-black text-emerald-700">
                      {financeGlance
                        ? (financeGlance.collected >= 100000 ? `₹${(financeGlance.collected/100000).toFixed(1)}L`
                          : financeGlance.collected >= 1000  ? `₹${(financeGlance.collected/1000).toFixed(0)}K`
                          : `₹${financeGlance.collected.toFixed(0)}`)
                        : '—'}
                    </p>
                  </div>
                  <div className="bg-red-50 rounded-xl p-3 border border-red-100">
                    <div className="flex items-center gap-1.5 mb-1">
                      <Clock className="w-3.5 h-3.5 text-red-500 shrink-0" />
                      <span className="text-[9px] text-neutral-500 uppercase tracking-wide">Pending</span>
                    </div>
                    <p className="text-sm font-black text-red-600">
                      {financeGlance
                        ? (financeGlance.pending >= 100000 ? `₹${(financeGlance.pending/100000).toFixed(1)}L`
                          : financeGlance.pending >= 1000   ? `₹${(financeGlance.pending/1000).toFixed(0)}K`
                          : `₹${financeGlance.pending.toFixed(0)}`)
                        : '—'}
                    </p>
                  </div>
                  <div className="bg-amber-50 rounded-xl p-3 border border-amber-100">
                    <div className="flex items-center gap-1.5 mb-1">
                      <TrendingDown className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span className="text-[9px] text-neutral-500 uppercase tracking-wide">Expenses</span>
                    </div>
                    <p className="text-sm font-black text-amber-700">
                      {financeGlance
                        ? (financeGlance.expenses >= 100000 ? `₹${(financeGlance.expenses/100000).toFixed(1)}L`
                          : financeGlance.expenses >= 1000  ? `₹${(financeGlance.expenses/1000).toFixed(0)}K`
                          : `₹${financeGlance.expenses.toFixed(0)}`)
                        : '—'}
                    </p>
                  </div>
                  <div className={`rounded-xl p-3 border ${financeGlance && financeGlance.net < 0 ? 'bg-red-50 border-red-100' : 'bg-[#1B4332]/5 border-[#1B4332]/10'}`}>
                    <div className="flex items-center gap-1.5 mb-1">
                      <DollarSign className={`w-3.5 h-3.5 shrink-0 ${financeGlance && financeGlance.net < 0 ? 'text-red-500' : 'text-[#1B4332]'}`} />
                      <span className="text-[9px] text-neutral-500 uppercase tracking-wide">Net</span>
                    </div>
                    <p className={`text-sm font-black ${financeGlance && financeGlance.net < 0 ? 'text-red-600' : 'text-[#1B4332]'}`}>
                      {financeGlance
                        ? (Math.abs(financeGlance.net) >= 100000
                          ? `${financeGlance.net < 0 ? '-' : '+'}₹${(Math.abs(financeGlance.net)/100000).toFixed(1)}L`
                          : Math.abs(financeGlance.net) >= 1000
                          ? `${financeGlance.net < 0 ? '-' : '+'}₹${(Math.abs(financeGlance.net)/1000).toFixed(0)}K`
                          : `${financeGlance.net < 0 ? '-' : '+'}₹${Math.abs(financeGlance.net).toFixed(0)}`)
                        : '—'}
                    </p>
                  </div>
                </div>
              </Link>

              {/* Sections drilldown */}
              <SectionsDrillDown byClass={byClass} totalStudents={ctx.summary.total_students} />

              {/* Coverage chart */}
              <CoverageChart sections={ctx.sections} byClass={byClass} />

              {/* School Feed */}
              <SchoolFeedPanel token={token} maxPosts={3} />
            </div>

            {/* ── RIGHT COLUMN ── */}
            <div className="w-full md:w-1/2 space-y-4">

              {/* School Insights (accordion) */}
              <InsightsPanel token={token} />

              {/* Teacher Insights */}
              {(engagement.length > 0 || ctx.teacher_streaks.length > 0) && (
                <TeacherInsights
                  engagement={engagement}
                  streaks={ctx.teacher_streaks}
                  schoolDays30d={schoolDays30d}
                />
              )}

              {/* Social Media */}
              <a
                href="/principal/social-media"
                className="flex items-center gap-4 bg-white rounded-2xl px-5 py-4 hover:shadow-md transition-all group"
                style={{ border: '1px solid rgba(27,67,50,0.08)' }}
              >
                <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: '#1B4332' }}>
                  <Share2 className="w-5 h-5 text-white" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-neutral-800 group-hover:text-[#1B4332] transition-colors">Social Media</p>
                  <p className="text-xs text-neutral-500 mt-0.5">Approve pending posts, view published history, manage platforms</p>
                </div>
                <ChevronRight className="w-5 h-5 text-neutral-300 group-hover:text-[#1B4332] shrink-0" />
              </a>

              {/* Birthdays */}
              <BirthdayPanel birthdays={birthdays} token={token} />
            </div>

          </div>
        </div>
      </div>

      {/* ── Floating Oakie chat button ── */}
      <OakieFloatingChat initialMessages={initialMessages} token={token} />
    </div>
  );
}

