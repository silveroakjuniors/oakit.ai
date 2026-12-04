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
      { href: '/principal/planner',          label: 'Planner',            Icon: CalendarDays },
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
      className={`relative flex items-center gap-2.5 px-3 py-2 rounded-xl transition-all group ${
        isActive
          ? 'bg-white/15 text-white'
          : 'text-white/55 hover:bg-white/8 hover:text-white'
      } ${collapsed ? 'justify-center' : ''}`}
      title={collapsed ? label : undefined}
    >
      <Icon
        className={`w-4 h-4 shrink-0 transition-colors ${
          isActive ? '' : 'text-white/40 group-hover:text-white/70'
        }`}
        style={isActive ? { color: ACCENT } : {}}
      />
      {!collapsed && (
        <span className="text-xs font-medium truncate">{label}</span>
      )}
      {isActive && !collapsed && (
        <div className="ml-auto w-1.5 h-1.5 rounded-full shrink-0" style={{ background: ACCENT }} />
      )}
      {collapsed && (
        <div className="absolute left-full ml-2 px-2.5 py-1.5 bg-neutral-900 text-white text-xs rounded-lg
          opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50 transition-opacity shadow-lg">
          {label}
        </div>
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
    // Dashboard — always flat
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
          className="w-full flex items-center justify-between px-3 py-1.5 mb-0.5 rounded-lg transition-colors hover:bg-white/5"
        >
          <p className="text-[9px] font-bold text-white/30 uppercase tracking-widest">
            {group.label}
          </p>
          <ChevronDown
            size={10}
            className={`text-white/25 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      ) : (
        <div className="border-t border-white/10 my-2" />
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
  }, [router]);

  if (!authChecked) return null;

  const SidebarInner = ({ onItemClick }: { onItemClick?: () => void }) => (
    <div className="flex flex-col h-full" style={{ background: `linear-gradient(180deg, ${BRAND} 0%, #0d2b1d 100%)` }}>
      {/* Logo + collapse */}
      <div className={`flex items-center border-b border-white/10 shrink-0 ${collapsed ? 'justify-center px-2 py-4' : 'justify-between px-4 py-4'}`}>
        {!collapsed && <OakitLogo size="xs" variant="light" />}
        <button
          onClick={() => setCollapsed(c => !c)}
          className="hidden lg:flex w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 items-center justify-center text-white/60 hover:text-white transition-all"
        >
          {collapsed ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
        </button>
      </div>

      {/* Nav */}
      <div className="flex-1 overflow-y-auto py-3 px-2 space-y-3">
        {NAV_GROUPS.map((group, i) => (
          <NavGroup key={i} group={group} collapsed={collapsed} onItemClick={onItemClick} />
        ))}
      </div>

      {/* Bottom */}
      <div className={`border-t border-white/10 p-2 shrink-0 ${collapsed ? 'flex justify-center' : ''}`}>
        {!collapsed && (
          <p className="text-[9px] text-white/20 px-3 py-1 font-medium">Principal Portal</p>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen lg:h-screen lg:overflow-hidden" style={{ background: '#F0F2F5' }}>
      {/* Desktop sidebar */}
      <aside className={`hidden lg:flex flex-col shrink-0 transition-all duration-200 ${collapsed ? 'w-14' : 'w-52'}`}>
        <SidebarInner />
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute left-0 top-0 bottom-0 w-60 flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-4 py-4 border-b border-white/10"
              style={{ background: BRAND }}>
              <OakitLogo size="xs" variant="light" />
              <button onClick={() => setMobileOpen(false)}
                className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center text-white/60">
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
        <div className="lg:hidden flex items-center gap-3 px-4 py-3 bg-white border-b border-neutral-100 shrink-0"
          style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
          <button onClick={() => setMobileOpen(true)}
            className="w-8 h-8 flex items-center justify-center rounded-xl hover:bg-neutral-100 text-neutral-500">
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
