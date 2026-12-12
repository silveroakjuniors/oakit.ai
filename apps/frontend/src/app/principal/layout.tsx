'use client';

import { useState, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutDashboard, ClipboardList, Users, BarChart2, TrendingUp,
  FileText, DollarSign, Camera, Megaphone, BookOpen, CalendarDays,
  ChevronLeft, ChevronRight, ChevronDown, Menu, X, GraduationCap,
  Calculator, PenLine, Share2, MessageSquare, Mail, Send,
  Briefcase, Bell, FileSpreadsheet, AlertTriangle, Settings,
} from 'lucide-react';
import OakitLogo from '@/components/OakitLogo';
import { getToken, getRole } from '@/lib/auth';

// Brand colours
const BRAND = '#1B4332';
const ACCENT = '#E8960C';

const NAV_GROUPS: Array<{
  label: string | null;
  items: Array<{ href: string; label: string; Icon: any; exact?: boolean }>;
}> = [
  {
    label: null, // Dashboard — no heading, always visible
    items: [
      { href: '/principal', label: 'Dashboard', Icon: LayoutDashboard, exact: true },
    ],
  },
  {
    label: 'Academic',
    items: [
      { href: '/principal/attendance',       label: 'Attendance',         Icon: ClipboardList },
      { href: '/principal/homework',         label: 'Homework',           Icon: PenLine },
      { href: '/principal/teachers',         label: 'Teachers',           Icon: Users },
      { href: '/principal/teacher-performance', label: 'Performance',     Icon: TrendingUp },
      { href: '/principal/coverage',         label: 'Coverage',           Icon: BarChart2 },
      { href: '/principal/curriculum',       label: 'Curriculum',         Icon: BookOpen },
      { href: '/principal/calendar',         label: 'Calendar',           Icon: CalendarDays },
      { href: '/principal/overview',         label: 'Reports',            Icon: BarChart2 },
    ],
  },
  {
    label: 'Communication',
    items: [
      { href: '/principal/announcements',                     label: 'Announcements',    Icon: Megaphone },
      { href: '/principal/communication/circulars',           label: 'Circulars',        Icon: FileSpreadsheet },
      { href: '/principal/communication/send-email',          label: 'Send Email',       Icon: Send },
      { href: '/principal/email-config',                      label: 'Email Settings',   Icon: Mail },
      { href: '/principal/whatsapp',                          label: 'WhatsApp',         Icon: MessageSquare },
      { href: '/principal/social-media',                      label: 'Social Media',     Icon: Share2 },
      { href: '/principal/feed',                              label: 'School Feed',      Icon: Camera },
    ],
  },
  {
    label: 'Finance',
    items: [
      { href: '/principal/finance',                label: 'Overview',         Icon: DollarSign },
      { href: '/principal/finance/fees',           label: 'Collect Fee',      Icon: GraduationCap },
      { href: '/principal/finance/fee-structures', label: 'Fee Structures',   Icon: FileText },
      { href: '/principal/finance/concessions',    label: 'Concessions',      Icon: FileText },
      { href: '/principal/finance/expenses',       label: 'Expenses',         Icon: TrendingUp },
      { href: '/principal/finance/salary',         label: 'Salary',           Icon: Briefcase },
      { href: '/principal/salary-calculator',      label: 'Salary Calculator', Icon: Calculator },
      { href: '/principal/finance/reports',        label: 'Reports',          Icon: BarChart2 },
    ],
  },
  {
    label: 'HR & Staff',
    items: [
      { href: '/principal/hr', label: 'Staff HR', Icon: Briefcase },
    ],
  },
  {
    label: 'School',
    items: [
      { href: '/principal/smart-alerts', label: 'Smart Alerts', Icon: AlertTriangle },
      { href: '/principal/settings',     label: 'Settings',     Icon: Settings },
    ],
  },
];

function NavItem({ href, label, Icon, exact, collapsed, onClick }: {
  href: string; label: string; Icon: any; exact?: boolean;
  collapsed: boolean; onClick?: () => void;
}) {
  const pathname = usePathname();
  const isActive = exact
    ? pathname === href
    : pathname === href || (pathname.startsWith(href) && href !== '/principal' && href.length > 10);

  return (
    <Link href={href} onClick={onClick}
      className={`relative flex items-center gap-2.5 px-2.5 py-2 rounded-xl transition-all group ${
        collapsed ? 'justify-center' : ''
      }`}
      style={isActive ? {
        background: 'rgba(27,67,50,0.08)',
        border: '1px solid rgba(27,67,50,0.12)',
      } : {
        border: '1px solid transparent',
      }}
      title={collapsed ? label : undefined}
    >
      <Icon
        className="w-4 h-4 shrink-0 transition-colors"
        style={{ color: isActive ? BRAND : '#94a3b8' }}
      />
      {!collapsed && (
        <span
          className="text-[11px] font-medium truncate transition-colors"
          style={{ color: isActive ? BRAND : '#64748b' }}
        >
          {label}
        </span>
      )}
      {isActive && !collapsed && (
        <div className="ml-auto w-1.5 h-1.5 rounded-full shrink-0 flex-none"
          style={{ background: ACCENT }} />
      )}
      {/* Tooltip when collapsed */}
      {collapsed && (
        <div className="absolute left-full ml-3 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap z-50
          opacity-0 group-hover:opacity-100 pointer-events-none transition-all shadow-lg"
          style={{ background: '#1B4332', color: '#fff', border: '1px solid rgba(27,67,50,0.2)' }}>
          {label}
        </div>
      )}
      {/* Hover background */}
      {!isActive && (
        <span className="absolute inset-0 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"
          style={{ background: 'rgba(27,67,50,0.04)' }} />
      )}
    </Link>
  );
}

function NavGroup({ group, collapsed, onItemClick }: {
  group: typeof NAV_GROUPS[0]; collapsed: boolean; onItemClick?: () => void;
}) {
  const pathname = usePathname();
  const hasActive = group.items.some(i =>
    i.exact ? pathname === i.href : (pathname.startsWith(i.href) && i.href !== '/principal')
  );
  const [open, setOpen] = useState(hasActive || !group.label);

  if (!group.label) {
    return (
      <div className="space-y-0.5">
        {group.items.map(item => (
          <NavItem key={item.href} {...item} collapsed={collapsed} onClick={onItemClick} />
        ))}
      </div>
    );
  }

  return (
    <div>
      {!collapsed ? (
        <button
          onClick={() => setOpen(o => !o)}
          className="w-full flex items-center justify-between px-2.5 py-1.5 mb-1 rounded-lg transition-colors hover:bg-neutral-50"
        >
          <p className="text-[9px] font-bold uppercase tracking-[0.1em]" style={{ color: '#94a3b8' }}>
            {group.label}
          </p>
          <ChevronDown size={10} style={{ color: '#cbd5e1' }}
            className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      ) : (
        <div className="my-2 mx-2" style={{ borderTop: '1px solid #e2e8f0' }} />
      )}
      {(open || collapsed) && (
        <div className="space-y-0.5">
          {group.items.map(item => (
            <NavItem key={item.href} {...item} collapsed={collapsed} onClick={onItemClick} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function PrincipalLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);

  useEffect(() => {
    const token = getToken();
    if (!token) { router.replace('/login'); return; }
    const role = getRole();
    if (!role || !['principal', 'admin', 'super_admin'].includes(role.toLowerCase())) {
      router.replace('/login'); return;
    }
    setAuthChecked(true);

    // Principal portal always uses light mode — dark mode is not fully themed here
    const wasDark = document.documentElement.classList.contains('dark');
    document.documentElement.classList.remove('dark');
    return () => {
      // Restore dark mode if it was active when leaving principal portal
      if (wasDark) document.documentElement.classList.add('dark');
    };
  }, [router]);

  if (!authChecked) return null;

  const SidebarInner = ({ onItemClick }: { onItemClick?: () => void }) => (
    <div className="flex flex-col h-full bg-white"
      style={{ borderRight: '1px solid #e8f0ea' }}>

      {/* Logo + collapse */}
      <div className={`flex items-center shrink-0 ${collapsed ? 'justify-center px-2 py-4' : 'justify-between px-4 py-4'}`}
        style={{ borderBottom: '1px solid #f1f5f2' }}>
        {!collapsed && <OakitLogo size="xs" />}
        <button
          onClick={() => setCollapsed(c => !c)}
          className="hidden lg:flex w-7 h-7 rounded-lg items-center justify-center transition-all hover:bg-neutral-100"
          style={{ color: '#94a3b8' }}
        >
          {collapsed ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
        </button>
      </div>

      {/* Nav */}
      <div className="flex-1 overflow-y-auto py-3 px-2 space-y-2"
        style={{ scrollbarWidth: 'none' }}>
        {NAV_GROUPS.map((group, i) => (
          <NavGroup key={i} group={group} collapsed={collapsed} onItemClick={onItemClick} />
        ))}
      </div>

      {/* Bottom — principal badge */}
      <div className={`shrink-0 p-3 ${collapsed ? 'flex justify-center' : ''}`}
        style={{ borderTop: '1px solid #f1f5f2' }}>
        {!collapsed ? (
          <div className="flex items-center gap-2.5 px-2 py-2 rounded-xl bg-neutral-50"
            style={{ border: '1px solid #e8f0ea' }}>
            <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
              style={{ background: `linear-gradient(135deg, ${BRAND}, #2d6a4f)` }}>
              P
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-semibold text-neutral-700 truncate">Principal</p>
              <p className="text-[9px] text-neutral-400">Silver Oak Juniors</p>
            </div>
            <div className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" title="Online" />
          </div>
        ) : (
          <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white"
            style={{ background: `linear-gradient(135deg, ${BRAND}, #2d6a4f)` }}>
            P
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen lg:h-screen lg:overflow-hidden" style={{ background: '#F7F8FA' }}>
      {/* Desktop sidebar */}
      <aside className={`hidden lg:flex flex-col shrink-0 transition-all duration-200 ${collapsed ? 'w-14' : 'w-52'}`}>
        <SidebarInner />
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="absolute left-0 top-0 bottom-0 w-64 flex flex-col shadow-2xl bg-white">
            <div className="flex items-center justify-between px-4 py-4"
              style={{ borderBottom: '1px solid #f1f5f2' }}>
              <OakitLogo size="xs" />
              <button onClick={() => setMobileOpen(false)}
                className="w-7 h-7 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-500">
                <X size={14} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <SidebarInner onItemClick={() => setMobileOpen(false)} />
            </div>
          </aside>
        </div>
      )}

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Mobile top bar */}
        <div className="lg:hidden flex items-center gap-3 px-4 py-3 bg-white shrink-0"
          style={{ borderBottom: '1px solid #e8f0ea', paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
          <button onClick={() => setMobileOpen(true)}
            className="w-8 h-8 flex items-center justify-center rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-600">
            <Menu size={16} />
          </button>
          <OakitLogo size="xs" />
        </div>
        <main className="flex-1 min-h-0 overflow-y-auto lg:overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
