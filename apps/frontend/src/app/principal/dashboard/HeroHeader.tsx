'use client';
import { LogOut, Bell, TrendingUp } from 'lucide-react';
import ThemeToggle from '@/components/ThemeToggle';
import AnimatedNumber from './AnimatedNumber';
import type { PrincipalContext } from './types';

interface Props {
  ctx: PrincipalContext;
  todayLabel: string;
  onSignOut: () => void;
  pendingCount: number;
}

export default function HeroHeader({ ctx, todayLabel, onSignOut, pendingCount }: Props) {
  const attendancePct = ctx.summary.total_students > 0
    ? Math.round((ctx.summary.total_present / ctx.summary.total_students) * 100)
    : 0;

  const stats = [
    {
      label: 'Students',
      value: ctx.summary.total_students,
      sub: `${ctx.summary.total_sections} sections`,
      color: '#E8960C',
      bg: 'rgba(232,150,12,0.12)',
    },
    {
      label: 'Present',
      value: ctx.summary.total_present,
      sub: `${attendancePct}% today`,
      color: '#52b788',
      bg: 'rgba(82,183,136,0.12)',
    },
    {
      label: 'Absent',
      value: ctx.summary.total_absent,
      sub: 'follow up',
      color: '#f87171',
      bg: 'rgba(248,113,113,0.12)',
    },
  ];

  return (
    <header
      className="relative overflow-hidden shrink-0"
      style={{
        background: 'linear-gradient(135deg, #1B4332 0%, #2d6a4f 60%, #3a8a65 100%)',
      }}
    >
      {/* Subtle decorative circles */}
      <div className="absolute -top-20 -right-20 w-80 h-80 rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(82,183,136,0.12) 0%, transparent 70%)' }} />
      <div className="absolute -bottom-10 -left-10 w-48 h-48 rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(232,150,12,0.08) 0%, transparent 70%)' }} />

      <div className="relative z-10">
        {/* Top bar */}
        <div className="flex items-center gap-4 px-5 pt-4 pb-3">
          {/* Greeting */}
          <div className="flex-1 min-w-0">
            <p className="text-white/50 text-[11px] font-medium leading-none mb-1 tracking-wide">{todayLabel}</p>
            <h1 className="text-white font-bold text-lg leading-tight truncate" style={{ letterSpacing: '-0.3px' }}>
              {ctx.greeting}
            </h1>
            {ctx.thought_for_day && (
              <p className="text-white/40 text-[11px] mt-1 italic truncate hidden sm:block leading-snug">
                "{ctx.thought_for_day}"
              </p>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {pendingCount > 0 && (
              <div className="relative flex items-center justify-center w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 transition-colors">
                <Bell className="w-4 h-4 text-white/70" />
                <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full text-[8px] font-bold text-white flex items-center justify-center shadow-sm">
                  {pendingCount > 9 ? '9+' : pendingCount}
                </span>
              </div>
            )}
            <ThemeToggle variant="icon" />
            <button
              onClick={onSignOut}
              className="w-8 h-8 flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 transition-colors text-white/60 hover:text-white"
              title="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Stats strip */}
        <div className="flex items-center gap-2 px-5 pb-4">
          {stats.map((s, i) => (
            <div key={i}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl flex-1"
              style={{ background: s.bg, border: '1px solid rgba(255,255,255,0.08)' }}
            >
              <div className="flex flex-col min-w-0">
                <p className="text-[9px] text-white/50 font-semibold uppercase tracking-wider leading-none mb-0.5">
                  {s.label}
                </p>
                <p className="text-xl font-black leading-none" style={{ color: s.color }}>
                  <AnimatedNumber value={s.value} />
                </p>
                <p className="text-[9px] text-white/35 mt-0.5 leading-none">{s.sub}</p>
              </div>
            </div>
          ))}

          {/* Quick health indicator */}
          <div className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-xl flex-1"
            style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.08)' }}>
            <TrendingUp className="w-4 h-4 shrink-0" style={{ color: '#E8960C' }} />
            <div className="min-w-0">
              <p className="text-[9px] text-white/50 font-semibold uppercase tracking-wider leading-none mb-0.5">Attendance</p>
              <p className="text-xl font-black leading-none" style={{ color: attendancePct >= 80 ? '#52b788' : attendancePct >= 60 ? '#E8960C' : '#f87171' }}>
                {attendancePct}%
              </p>
              <p className="text-[9px] text-white/35 mt-0.5 leading-none">school today</p>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
