
import React from 'react';

interface LayoutProps {
  children: React.ReactNode;
  title: string;
}

export const Layout: React.FC<LayoutProps> = ({ children, title }) => {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center p-4">
      <header className="w-full max-w-md my-8 flex flex-col items-center">
        <div className="w-16 h-16 bg-indigo-600 rounded-2xl flex items-center justify-center mb-4 shadow-lg shadow-indigo-200">
          <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-slate-800 text-center">{title}</h1>
        <p className="text-slate-500 text-sm mt-1">Sistem Kehadiran Asrama</p>
      </header>
      <main className="w-full max-w-md">
        {children}
      </main>
      <footer className="mt-auto py-8 text-slate-400 text-xs text-center">
        &copy; 2024 Sistem Pengurusan DormLate. Hak Cipta Terpelihara.
      </footer>
    </div>
  );
};
