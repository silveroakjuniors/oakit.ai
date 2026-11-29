'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { getToken, getRole, clearToken } from '@/lib/auth';
import { LayoutDashboard, FolderKanban, Users, ChevronRight, LogOut, Building2 } from 'lucide-react';

const NAV = [
  { label: 'Dashboard',  href: '/franchise-admin',          icon: LayoutDashboard },
  { label: 'Projects',   href: '/franchise-admin/projects', icon: FolderKanban },
  { label: 'Vendors',    href: '/franchise-admin/vendors',  icon: Users },
];

export default function FranchiseAdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    const token = getToken();
    const role = getRole();
    if (!token || role?.toLowerCase() !== 'franchise_admin') {
      router.replace('/login');
      return;
    }
    setReady(true);
  }, []);

  if (!ready) return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-7 h-7 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: '#1B4332', borderTopColor: 'transparent' }} />
    </div>
  );

  return (
    <div className="min-h-screen flex" style={{ background: '#F7F8FA' }}>
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col transition-transform duration-200
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
          md:translate-x-0 md:static md:flex`}
        style={{ width: 220, background: '#1B4332', minHeight: '100vh' }}
      >
        {/* Logo area */}
        <div className="px-5 py-5 flex items-center gap-3 border-b border-white/10">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style={{ background: '#E8960C' }}>
            <Building2 size={16} className="text-white" />
          </div>
          <div>
            <p className="text-white font-black text-sm leading-tight">Silver Oak Juniors</p>
            <p className="text-white/40 text-[10px] font-medium">Franchisor Portal</p>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV.map(({ label, href, icon: Icon }) => {
            const active = href === '/franchise-admin'
              ? pathname === '/franchise-admin'
              : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-all
                  ${active
                    ? 'text-white'
                    : 'text-white/50 hover:text-white hover:bg-white/8'
                  }`}
                style={active ? { background: 'rgba(255,255,255,0.12)' } : {}}
              >
                <Icon size={16} />
                <span>{label}</span>
                {active && <ChevronRight size={12} className="ml-auto opacity-60" />}
              </Link>
            );
          })}
        </nav>

        {/* Sign out */}
        <div className="px-3 py-4 border-t border-white/10">
          <button
            onClick={() => { clearToken(); router.push('/login'); }}
            className="flex items-center gap-3 px-3 py-2.5 w-full rounded-xl text-sm font-semibold text-white/50 hover:text-white hover:bg-white/8 transition-all"
          >
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </aside>

      {/* Sidebar overlay (mobile) */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile top bar */}
        <header className="md:hidden sticky top-0 z-20 flex items-center gap-3 px-4 py-3 bg-white border-b border-gray-100">
          <button
            onClick={() => setSidebarOpen(true)}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100"
          >
            <div className="space-y-1">
              <span className="block w-5 h-0.5 bg-gray-700" />
              <span className="block w-5 h-0.5 bg-gray-700" />
              <span className="block w-5 h-0.5 bg-gray-700" />
            </div>
          </button>
          <p className="text-sm font-bold text-gray-900">Silver Oak Juniors</p>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
