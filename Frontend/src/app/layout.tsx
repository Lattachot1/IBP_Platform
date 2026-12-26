import type { Metadata } from 'next';

import { AppShell } from '@/components/AppShell';

import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'UBE IBP Platform',
  description: 'Integrated business planning for the synthetic rubber plant: orders, stock, demand and price forecasts, production plan and deliveries',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased print:bg-white">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
