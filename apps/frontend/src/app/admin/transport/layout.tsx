'use client';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';

const NAV = [
  { href: '/admin/transport',           label: 'Dashboard' },
  { href: '/admin/transport/enrolments',label: 'Enrolments' },
  { href: '/admin/transport/fees',       label: 'Fees' },
  { href: '/admin/transport/locations', label: 'Location Requests' },
  { href: '/admin/transport/routes',    label: 'Routes & Stops' },
  { href: '/admin/transport/vehicles',  label: 'Vehicles' },
  { href: '/admin/transport/drivers',   label: 'Drivers' },
  { href: '/admin/transport/vendors',   label: 'Vendors' },
  { href: '/admin/transport/live',      label: 'Live Tracking' },
  { href: '/admin/transport/trips',     label: 'Trips' },
  { href: '/admin/transport/reports',   label: 'Reports' },
];

export default function TransportLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="min-h-screen bg-gray-50">
      {/* Sub-nav */}
      <div className="bg-white border-b border-gray-100 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex gap-1 overflow-x-auto py-2">
            {NAV.map(n => (
              <Link
                key={n.href}
                href={n.href}
                className={`whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  pathname === n.href
                    ? 'bg-primary text-white'
                    : 'text-gray-500 hover:bg-gray-100'
                }`}
                style={pathname === n.href ? { background: '#1B4332' } : {}}
              >
                {n.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
      <div className="max-w-7xl mx-auto px-4 py-6">
        {children}
      </div>
    </div>
  );
}
