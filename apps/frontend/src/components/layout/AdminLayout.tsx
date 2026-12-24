'use client';

import { ReactNode, useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import OakitLogo from '@/components/OakitLogo';
import { clearToken, getToken } from '@/lib/auth';
import { apiGet } from '@/lib/api';
import {
  LayoutDashboard,
  Users,
  School,
  GraduationCap,
  BarChart3,
  Inbox,
  FileText,
  BookOpen,
  Music,
  CalendarDays,
  ClipboardList,
  DollarSign,
  Tag,
  CreditCard,
  Pencil,
  Gift,
  Receipt,
  Briefcase,
  TrendingUp,
  Megaphone,
  Search,
  AlertTriangle,
  Bot,
  FlaskConical,
  Shirt,
  Compass,
  Settings,
  LogOut,
  Share2,
  MessageSquare,
  Mail,
  Send,
  FileSpreadsheet,
  ChevronDown,
  ChevronRight,
  Bus,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

// ── Finance permission helpers ────────────────────────────────────────────────
// These mirror the backend PERMISSIONS constants.
const FIN_PERMS = {
  VIEW_FEES:            'VIEW_FEES',
  COLLECT_PAYMENT:      'COLLECT_PAYMENT',
  MANAGE_FEE_STRUCTURE: 'MANAGE_FEE_STRUCTURE',
  VIEW_EXPENSE:         'VIEW_EXPENSE',
  ADD_EXPENSE:          'ADD_EXPENSE',
  VIEW_SALARY:          'VIEW_SALARY',
  VIEW_REPORTS:         'VIEW_REPORTS',
  VIEW_RECONCILIATION:  'VIEW_RECONCILIATION',
  MANAGE_CONCESSION:    'MANAGE_CONCESSION',
} as const;

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  group: string;
  /** If set, item is only shown when user has this financial permission */
  requirePerm?: string;
}

const navItems: NavItem[] = [
  { href: '/admin',                  label: 'Dashboard',        icon: LayoutDashboard, group: 'main' },
  { href: '/admin/users',            label: 'Users & Roles',    icon: Users,           group: 'school' },
  { href: '/admin/classes',          label: 'Classes',          icon: School,          group: 'school' },
  { href: '/admin/students',           label: 'Students',           icon: GraduationCap, group: 'school' },
  { href: '/admin/students/dashboard', label: 'Students Dashboard', icon: BarChart3,     group: 'school' },
  { href: '/admin/enquiries',        label: 'Enquiries',        icon: Inbox,           group: 'school' },
  { href: '/admin/curriculum',       label: 'Curriculum',       icon: FileText,        group: 'content' },
  { href: '/admin/textbook-planner', label: 'Textbook Planner', icon: BookOpen,        group: 'content' },
  { href: '/admin/supplementary',    label: 'Activities',       icon: Music,           group: 'content' },
  { href: '/admin/calendar',         label: 'Calendar',         icon: CalendarDays,    group: 'content' },
  { href: '/admin/plans',            label: 'Daily Planner',    icon: ClipboardList,   group: 'content' },
  // Finance — each item gated by the relevant permission
  { href: '/admin/finance',                label: 'Overview',           icon: DollarSign,    group: 'finance', requirePerm: FIN_PERMS.COLLECT_PAYMENT },
  { href: '/admin/finance/fee-structures', label: 'Fee Structures',   icon: Tag,           group: 'finance', requirePerm: FIN_PERMS.MANAGE_FEE_STRUCTURE },
  { href: '/admin/finance/fees',           label: 'Fee Collection',   icon: CreditCard,    group: 'finance', requirePerm: FIN_PERMS.COLLECT_PAYMENT },
  { href: '/admin/finance/enquiries',      label: 'Admissions',       icon: Pencil,        group: 'school' },
  { href: '/admin/finance/concessions',    label: 'Concessions',      icon: Gift,          group: 'finance', requirePerm: FIN_PERMS.MANAGE_CONCESSION },
  { href: '/admin/finance/expenses',       label: 'Expenses',         icon: Receipt,       group: 'finance', requirePerm: FIN_PERMS.ADD_EXPENSE },
  { href: '/admin/finance/salary',         label: 'Salary',           icon: Briefcase,     group: 'finance', requirePerm: FIN_PERMS.VIEW_SALARY },
  { href: '/admin/finance/pending-fees',      label: 'Pending Fees',       icon: TrendingUp,    group: 'finance', requirePerm: FIN_PERMS.COLLECT_PAYMENT },
  { href: '/admin/finance/problematic-fees',  label: 'Problematic Fees',   icon: AlertTriangle, group: 'finance', requirePerm: FIN_PERMS.COLLECT_PAYMENT },
  { href: '/admin/reports',          label: 'Reports',          icon: BarChart3,       group: 'insights' },
  { href: '/admin/attendance',       label: 'Attendance',       icon: ClipboardList,   group: 'insights' },
  { href: '/admin/announcements',    label: 'Announcements',    icon: Megaphone,       group: 'insights' },
  { href: '/admin/audit',            label: 'Audit Log',        icon: Search,          group: 'insights' },
  { href: '/admin/smart-alerts',     label: 'Smart Alerts',     icon: AlertTriangle,   group: 'insights' },
  { href: '/admin/ai-usage',         label: 'Oakie Usage',      icon: Bot,             group: 'insights' },
  { href: '/admin/homework',         label: 'Homework',         icon: Pencil,          group: 'school' },
  { href: '/admin/quizzes',          label: 'Quizzes',          icon: FlaskConical,    group: 'school' },
  { href: '/admin/uniform',          label: 'Uniform Sizing',   icon: Shirt,           group: 'school' },
  { href: '/admin/student-portal',   label: 'Student Portal',   icon: GraduationCap,   group: 'system' },
  { href: '/admin/hr',               label: 'HR',               icon: Briefcase,       group: 'system' },
  { href: '/admin/setup',            label: 'Setup Wizard',     icon: Compass,         group: 'system' },
  { href: '/admin/settings',         label: 'Settings',         icon: Settings,        group: 'system' },
  { href: '/admin/communication/send-email',  label: 'Send Email',    icon: Send,            group: 'communication' },
  { href: '/admin/communication/circulars',   label: 'Circulars',     icon: FileSpreadsheet, group: 'communication' },
  { href: '/admin/social-media',     label: 'Social Media',     icon: Share2,          group: 'communication' },
  { href: '/admin/whatsapp',         label: 'WhatsApp',         icon: MessageSquare,   group: 'communication' },
  { href: '/admin/email-config',     label: 'Email Settings',   icon: Mail,            group: 'communication' },
  // Transportation
  { href: '/admin/transport',           label: 'Dashboard',        icon: LayoutDashboard, group: 'transport' },
  { href: '/admin/transport/enrolments',label: 'Enrolments',       icon: Users,           group: 'transport' },
  { href: '/admin/transport/locations', label: 'Location Requests',icon: Search,          group: 'transport' },
  { href: '/admin/transport/routes',    label: 'Routes & Stops',   icon: Compass,         group: 'transport' },
  { href: '/admin/transport/vehicles',  label: 'Vehicles',         icon: Bus,             group: 'transport' },
  { href: '/admin/transport/drivers',   label: 'Drivers',          icon: GraduationCap,   group: 'transport' },
  { href: '/admin/transport/vendors',   label: 'Vendors',          icon: Briefcase,       group: 'transport' },
  { href: '/admin/transport/live',      label: 'Live Tracking',    icon: TrendingUp,      group: 'transport' },
  { href: '/admin/transport/trips',     label: 'Trips',            icon: ClipboardList,   group: 'transport' },
  { href: '/admin/transport/reports',   label: 'Reports',          icon: FileSpreadsheet, group: 'transport' },
];

const NAV_GROUPS = [
  { key: 'main',     label: null },
  { key: 'school',   label: 'School' },
  { key: 'content',  label: 'Content' },
  { key: 'communication', label: 'Communication' },

  { key: 'finance',      label: 'Finance' },
  { key: 'transport',    label: 'Transportation' },
  { key: 'insights', label: 'Insights' },
  { key: 'system',   label: 'System' },
];

function SidebarContent({ pathname, permissions, onClose }: { pathname: string; permissions: string[]; onClose?: () => void }) {
  const router = useRouter();

  // Filter nav items based on financial permissions
  const visibleItems = navItems.filter(item => {
    if (!item.requirePerm) return true;
    return permissions.includes(item.requirePerm);
  });

  // Determine which group the active page belongs to
  const activeGroup = visibleItems.find(item =>
    pathname === item.href || (item.href !== '/admin' && pathname.startsWith(item.href))
  )?.group ?? 'main';

  // Collapsible state — start with active group open
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    NAV_GROUPS.forEach(g => { init[g.key] = g.key === activeGroup || g.key === 'main'; });
    return init;
  });

  function toggleGroup(key: string) {
    setOpenGroups(prev => ({ ...prev, [key]: !prev[key] }));
  }

  // Group icons
  const GROUP_ICONS: Record<string, LucideIcon> = {
    communication: Send,
    school:   School,
    content:  BookOpen,
    finance:  DollarSign,
    insights: BarChart3,
    system:   Settings,
  };

  return (
    <div className="flex flex-col h-full">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-neutral-100 flex items-center gap-3">
        <OakitLogo size="xs" variant="dark" showTagline />
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-3 flex flex-col gap-0.5 overflow-y-auto">
        {NAV_GROUPS.map(group => {
          const items = visibleItems.filter(i => i.group === group.key);
          if (items.length === 0) return null;

          // 'main' group (Dashboard) — always flat, no header
          if (!group.label) {
            return items.map(item => {
              const isActive = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link key={item.href} href={item.href} onClick={onClose}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                    isActive ? 'bg-primary/10 text-primary' : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800'
                  }`}>
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            });
          }

          const isOpen = openGroups[group.key] ?? false;
          const hasActiveChild = items.some(i =>
            pathname === i.href || (i.href !== '/admin' && pathname.startsWith(i.href))
          );
          const GroupIcon = GROUP_ICONS[group.key] ?? Settings;

          return (
            <div key={group.key} className="mt-1">
              {/* Collapsible group header */}
              <button
                onClick={() => toggleGroup(group.key)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold uppercase tracking-widest transition-colors ${
                  hasActiveChild
                    ? 'text-primary bg-primary/5'
                    : 'text-neutral-400 hover:text-neutral-600 hover:bg-neutral-50'
                }`}>
                <GroupIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="flex-1 text-left">{group.label}</span>
                {isOpen
                  ? <ChevronDown className="w-3 h-3 shrink-0" />
                  : <ChevronRight className="w-3 h-3 shrink-0" />}
              </button>

              {/* Children — slide in/out */}
              {isOpen && (
                <div className="mt-0.5 ml-2 pl-2 border-l border-neutral-100 flex flex-col gap-0.5">
                  {items.map(item => {
                    const isActive = pathname === item.href || (item.href !== '/admin' && pathname.startsWith(item.href));
                    const Icon = item.icon;
                    return (
                      <Link key={item.href} href={item.href} onClick={onClose}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150 ${
                          isActive
                            ? 'bg-primary/10 text-primary'
                            : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800'
                        }`}>
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Bottom sign out */}
      <div className="px-3 py-4 border-t border-neutral-100">
        <button onClick={() => { clearToken(); router.push('/login'); }}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition-all">
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [finPerms, setFinPerms] = useState<string[]>([]);
  const [authChecked, setAuthChecked] = useState(false);

  // Auth guard + financial permissions
  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace('/login');
      return;
    }
    // Decode role from JWT to enforce role-based access
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      const role = payload.role as string;
      if (role !== 'admin' && role !== 'principal') {
        // Not an admin or principal — redirect to their own portal
        if (role === 'teacher') { router.replace('/teacher'); return; }
        if (role === 'parent')  { router.replace('/parent'); return; }
        if (role === 'student') { router.replace('/student'); return; }
        router.replace('/login');
        return;
      }
    } catch {
      router.replace('/login');
      return;
    }
    setAuthChecked(true);
    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      if (payload.role === 'principal') {
        setFinPerms(['VIEW_FEES', 'COLLECT_PAYMENT', 'MANAGE_FEE_STRUCTURE', 'MANAGE_CONCESSION', 'APPROVE_CONCESSION', 'VIEW_REPORTS', 'SEND_REMINDER', 'VIEW_EXPENSE', 'VIEW_SALARY', 'VIEW_RECONCILIATION', 'PERFORM_RECONCILIATION', 'PUSH_PAYSLIP', 'EDIT_SALARY', 'VIEW_PROFIT', 'ADD_EXPENSE']);
        return;
      }
      if (payload.role === 'admin') {
        // Set role defaults immediately so sidebar shows without waiting for API
        setFinPerms(['VIEW_FEES', 'COLLECT_PAYMENT', 'MANAGE_FEE_STRUCTURE', 'MANAGE_CONCESSION', 'APPROVE_CONCESSION', 'SEND_REMINDER', 'ADD_EXPENSE']);
        // Then fetch actual permissions (may include per-user overrides) and update
        apiGet<{ permissions: string[] }>('/api/v1/financial/permissions', token)
          .then(data => { if (data.permissions?.length) setFinPerms(data.permissions); })
          .catch(() => {}); // keep defaults on error
        return;
      }
    } catch {}
    // For finance_manager and other roles — always fetch from API
    apiGet<{ permissions: string[] }>('/api/v1/financial/permissions', token)
      .then(data => setFinPerms(data.permissions || []))
      .catch(() => setFinPerms([]));
  }, [router]);

  if (!authChecked) return null;

  return (
    <div className="flex flex-col min-h-screen bg-neutral-50">
      {/* Top bar */}
      <header className="bg-white border-b border-neutral-200 flex items-center justify-between px-4 shrink-0 z-40 sticky top-0"
        style={{ paddingTop: 'max(12px, env(safe-area-inset-top))', paddingBottom: '12px', minHeight: '56px' }}>
        <div className="flex items-center gap-3">
          {/* Hamburger — mobile only */}
          <button onClick={() => setDrawerOpen(true)}
            className="lg:hidden w-9 h-9 flex items-center justify-center rounded-xl hover:bg-neutral-100 transition-colors text-neutral-500">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M2 3.5h12M2 8h12M2 12.5h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
            </svg>
          </button>
          {/* Breadcrumb */}
          <div className="hidden lg:flex items-center gap-2 text-sm">
            <span className="text-neutral-400 font-medium">Admin</span>
            <span className="text-neutral-300">/</span>
            <span className="text-neutral-700 font-semibold capitalize">
              {pathname.split('/').filter(Boolean).slice(1).join(' > ') || 'Dashboard'}
            </span>
          </div>
          <span className="lg:hidden text-sm font-semibold text-neutral-700">Admin Portal</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden sm:flex items-center gap-1.5 text-xs text-neutral-500 px-3 py-1.5 rounded-full font-medium">
            {new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
          </span>
          <button onClick={() => { clearToken(); router.push('/login'); }}
            className="flex items-center gap-1.5 text-xs text-neutral-500 hover:text-neutral-800 font-medium px-3 py-1.5 rounded-xl hover:bg-neutral-100 transition-colors min-h-[36px] border border-transparent hover:border-neutral-200">
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Desktop sidebar — white */}
        <aside className="hidden lg:flex flex-col w-56 shrink-0 bg-white border-r border-neutral-200">
          <SidebarContent pathname={pathname} permissions={finPerms} />
        </aside>

        {/* Mobile drawer backdrop */}
        {drawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} />
            <aside className="absolute left-0 top-0 h-full w-64 flex flex-col bg-white border-r border-neutral-200 animate-slide-in-right">
              <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-100">
                <OakitLogo size="xs" variant="dark" />
                <button onClick={() => setDrawerOpen(false)} className="text-neutral-400 hover:text-neutral-700 w-8 h-8 flex items-center justify-center rounded-lg">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                    <path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
                  </svg>
                </button>
              </div>
              <SidebarContent pathname={pathname} permissions={finPerms} onClose={() => setDrawerOpen(false)} />
            </aside>
          </div>
        )}

        {/* Main content */}
        <main className="flex-1 overflow-auto min-w-0">{children}</main>
      </div>
    </div>
  );
}
