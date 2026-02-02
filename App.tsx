
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Layout } from './components/Layout';
import { AppState, Student, AttendanceRecord, House, LateCategory } from './types';
import { VALID_FORMS, VALID_CLASSES, NAME_SEPARATORS, HOUSE_DORM_MAPPING } from './constants';
import { analyzeLateReason } from './services/geminiService';
import { supabase, isSupabaseConfigured } from './lib/supabase';

const DEFAULT_AVATAR = "https://api.dicebear.com/7.x/initials/svg?seed=Dorm";

const HouseBadge = ({ house }: { house: House }) => {
  const colors = {
    'Bendahara': 'bg-blue-50 text-blue-600 border-blue-100',
    'Laksamana': 'bg-red-50 text-red-600 border-red-100',
    'Temenggong': 'bg-emerald-50 text-emerald-600 border-emerald-100',
    'Syahbandar': 'bg-amber-50 text-amber-600 border-amber-100'
  };
  return <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${colors[house]}`}>{house}</span>;
};

const App: React.FC = () => {
  const [students, setStudents] = useState<Student[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState(isSupabaseConfigured);

  const fetchData = async () => {
    if (!supabase) return;
    setIsInitialLoading(true);
    try {
      const { data: stdData, error: stdErr } = await supabase.from('students').select('*');
      if (stdErr) throw stdErr;
      
      const mappedStudents: Student[] = (stdData || []).map(s => ({
        id: s.id,
        name: s.name,
        code: s.code,
        room: s.room,
        house: s.house,
        form: s.form,
        classLabel: s.class_label,
        imageUrl: s.image_url
      }));
      setStudents(mappedStudents);

      const { data: recData, error: recErr } = await supabase.from('attendance_records').select('*').order('timestamp', { ascending: false });
      if (recErr) throw recErr;

      const mappedRecords: AttendanceRecord[] = (recData || []).map(r => ({
        id: r.id,
        studentId: r.student_id,
        studentName: r.student_name,
        studentImageUrl: r.student_image_url,
        house: r.house,
        room: r.room,
        form: r.form,
        classLabel: r.class_label,
        timestamp: r.timestamp,
        reason: r.reason,
        aiAnalysis: r.ai_analysis,
        aiCategory: r.ai_category as LateCategory
      }));
      setRecords(mappedRecords);
    } catch (err) {
      console.error("Fetch Error:", err);
    } finally {
      setIsInitialLoading(false);
    }
  };

  useEffect(() => {
    if (isSupabaseConfigured) {
      fetchData();
    }
  }, []);

  const [view, setView] = useState<AppState>(AppState.IDENTIFICATION);
  const [code, setCode] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [lateReason, setLateReason] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [aiFeedback, setAiFeedback] = useState('');
  const [error, setError] = useState('');
  const [isSideMenuOpen, setIsSideMenuOpen] = useState(false);

  // Auth State
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);
  const [adminPasscode, setAdminPasscode] = useState('');
  const [isAdminAuthVisible, setIsAdminAuthVisible] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [authTarget, setAuthTarget] = useState<AppState | null>(null);
  
  // Dashboard Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterHouse, setFilterHouse] = useState<House | 'Semua'>('Semua');
  const [filterBatch, setFilterBatch] = useState<number | 'Semua'>('Semua');
  const [filterClass, setFilterClass] = useState<string | 'Semua'>('Semua');
  const [filterCategory, setFilterCategory] = useState<LateCategory | 'Semua'>('Semua');

  const [isStudentFormOpen, setIsStudentFormOpen] = useState(false);
  const [formFirstName, setFormFirstName] = useState('');
  const [formLastName, setFormLastName] = useState('');
  const [studentFormData, setStudentFormData] = useState<Partial<Student>>({
    house: 'Bendahara', form: 1, classLabel: 'Amanah', imageUrl: '', room: '1A1', code: ''
  });

  const analytics = useMemo(() => {
    const houseStats: Record<House, { demerits: number; top3Dorms: { room: string; count: number }[] }> = {
      'Temenggong': { demerits: 0, top3Dorms: [] },
      'Syahbandar': { demerits: 0, top3Dorms: [] },
      'Laksamana': { demerits: 0, top3Dorms: [] },
      'Bendahara': { demerits: 0, top3Dorms: [] }
    };
    
    const houseDormFrequency: Record<House, Record<string, number>> = {
      'Temenggong': {}, 'Syahbandar': {}, 'Laksamana': {}, 'Bendahara': {}
    };

    records.forEach(rec => {
      houseStats[rec.house].demerits++;
      if (!houseDormFrequency[rec.house][rec.room]) houseDormFrequency[rec.house][rec.room] = 0;
      houseDormFrequency[rec.house][rec.room]++;
    });

    (Object.keys(houseStats) as House[]).forEach(h => {
      houseStats[h].top3Dorms = Object.entries(houseDormFrequency[h])
        .map(([room, count]) => ({ room, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 3);
    });

    const filteredLogs = records.filter(rec => {
      const matchesHouse = filterHouse === 'Semua' || rec.house === filterHouse;
      const matchesBatch = filterBatch === 'Semua' || rec.form === filterBatch;
      const matchesClass = filterClass === 'Semua' || rec.classLabel === filterClass;
      const matchesCategory = filterCategory === 'Semua' || rec.aiCategory === filterCategory;
      const matchesSearch = rec.studentName.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesHouse && matchesBatch && matchesClass && matchesCategory && matchesSearch;
    });

    return { houseStats, filteredLogs };
  }, [records, filterHouse, filterBatch, filterClass, filterCategory, searchQuery]);

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length < 4) return;
    
    setIsVerifying(true);
    setError('');

    await new Promise(r => setTimeout(r, 1200));

    const student = students.find(s => s.code === code);
    
    if (student) {
      setSelectedStudent(student);
      setIsVerifying(false);
    } else {
      setIsVerifying(false);
      setError('KOD SALAH');
      setCode('');
    }
  };

  const proceedToReason = () => {
    setView(AppState.REASON_ENTRY);
    setLateReason('');
  };

  const handleConfirmLog = async () => {
    if (!selectedStudent || !supabase) return;
    if (!lateReason.trim()) { alert('Sila masukkan alasan anda.'); return; }
    setIsLoading(true);
    const now = new Date().toISOString();
    const result = await analyzeLateReason(selectedStudent.name, lateReason, now);
    
    const { error: insErr } = await supabase.from('attendance_records').insert([{
      student_id: selectedStudent.id,
      student_name: selectedStudent.name,
      student_image_url: selectedStudent.imageUrl || DEFAULT_AVATAR,
      house: selectedStudent.house,
      room: selectedStudent.room,
      form: selectedStudent.form,
      class_label: selectedStudent.classLabel,
      reason: lateReason,
      ai_analysis: result.ulasan,
      ai_category: result.category,
      timestamp: now
    }]);

    if (insErr) {
      alert("Gagal menyimpan rekod: " + insErr.message);
    } else {
      setAiFeedback(result.ulasan);
      await fetchData(); 
      setView(AppState.SUCCESS);
    }
    setIsLoading(false);
  };

  const triggerAuth = (target: AppState) => {
    if (isAdminAuthenticated) {
      setView(target);
      setIsSideMenuOpen(false);
    } else {
      setAuthTarget(target);
      setIsAdminAuthVisible(true);
      setAdminPasscode('');
      setAdminError('');
    }
  };

  const handleAdminAuthSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (adminPasscode === 'WEA0247') { 
      setIsAdminAuthenticated(true);
      setIsAdminAuthVisible(false);
      if (authTarget) {
        setView(authTarget);
        setAuthTarget(null);
        setIsSideMenuOpen(false);
      }
    } else {
      setAdminError('Kata laluan salah.');
      setAdminPasscode('');
    }
  };

  const handleLogout = () => {
    setIsAdminAuthenticated(false);
    setView(AppState.IDENTIFICATION);
    setIsSideMenuOpen(false);
  };

  if (!isSupabaseConfigured) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 p-6 md:p-12 overflow-y-auto">
        <div className="bg-white rounded-[3.5rem] p-10 md:p-16 max-w-2xl w-full shadow-2xl animate-in">
          <div className="flex items-start justify-between mb-10">
            <div className="w-20 h-20 bg-amber-100 rounded-[2.2rem] flex items-center justify-center">
              <svg className="w-10 h-10 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-black bg-slate-100 text-slate-500 px-3 py-1 rounded-full uppercase tracking-widest">Langkah Diperlukan</span>
            </div>
          </div>
          
          <h2 className="text-4xl font-black text-slate-900 uppercase tracking-tighter mb-4 leading-none">Konfigurasi<br/>Diperlukan</h2>
          <p className="text-slate-500 font-bold mb-10 leading-relaxed text-sm">Sila masukkan pembolehubah persekitaran (Environment Variables) dalam dashboard Vercel anda:</p>
          
          <div className="space-y-4 mb-12">
            {[
              { key: 'NEXT_PUBLIC_SUPABASE_URL', label: 'Supabase Project URL' },
              { key: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', label: 'Supabase Anon Key' },
              { key: 'API_KEY', label: 'Google Gemini API Key' }
            ].map(item => (
              <div key={item.key} className="group relative">
                <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1 ml-2">{item.label}</p>
                <div className="flex items-center gap-2 bg-slate-50 p-4 rounded-2xl border-2 border-slate-100 group-hover:border-indigo-100 transition-colors">
                  <code className="flex-1 text-[11px] font-mono font-bold text-slate-700 truncate">{item.key}</code>
                  <button onClick={() => navigator.clipboard.writeText(item.key)} className="text-[10px] font-black text-indigo-500 uppercase hover:text-indigo-700">Salin</button>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-indigo-50 p-8 rounded-[2.5rem] border border-indigo-100">
            <h4 className="text-indigo-900 font-black text-xs uppercase tracking-widest mb-4 flex items-center gap-2">
              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"></path></svg>
              Masalah Cari API Key?
            </h4>
            <p className="text-indigo-700/70 text-xs font-bold leading-relaxed mb-4">
              Jika projek kawan anda tidak muncul di Google AI Studio, jangan risau. Cukup klik butang <strong>"Create API key in new project"</strong> di sana. Ia percuma dan anda akan dapat key baru dalam 5 saat.
            </p>
            <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer" className="inline-block bg-indigo-600 text-white px-6 py-3 rounded-xl font-black text-[10px] uppercase tracking-widest shadow-lg shadow-indigo-200">Buka Google AI Studio</a>
          </div>
        </div>
      </div>
    );
  }

  if (isInitialLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="font-black text-slate-400 uppercase tracking-widest text-xs">Memuatkan ALETS...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] font-sans relative text-slate-900 overflow-x-hidden">
      {/* Sidebar Navigation */}
      <div className={`fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-[100] transition-opacity ${isSideMenuOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} onClick={() => setIsSideMenuOpen(false)} />
      <div className={`fixed top-0 left-0 h-full w-80 bg-white border-r z-[110] transition-transform duration-500 ${isSideMenuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="p-10 flex flex-col h-full">
          <div className="flex items-center gap-4 mb-14">
            <div className="w-12 h-12 bg-indigo-600 rounded-2xl flex items-center justify-center text-white font-black shadow-lg">AL</div>
            <div>
              <h2 className="text-xl font-black">ALETS</h2>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Dormitory Hub</p>
            </div>
          </div>
          <nav className="flex-1 space-y-3">
            <button onClick={() => { setView(AppState.IDENTIFICATION); setSelectedStudent(null); setIsSideMenuOpen(false); }} className={`w-full text-left px-6 py-4 rounded-2xl font-black text-sm ${view === AppState.IDENTIFICATION ? 'bg-indigo-50 text-indigo-600' : 'text-slate-400 hover:bg-slate-50'}`}>Sesi Pelajar</button>
            <button onClick={() => triggerAuth(AppState.ADMIN_DASHBOARD)} className={`w-full text-left px-6 py-4 rounded-2xl font-black text-sm ${view === AppState.ADMIN_DASHBOARD ? 'bg-indigo-50 text-indigo-600' : 'text-slate-400 hover:bg-slate-50'}`}>Analisis Asrama</button>
            <button onClick={() => triggerAuth(AppState.STUDENT_MANAGEMENT)} className={`w-full text-left px-6 py-4 rounded-2xl font-black text-sm ${view === AppState.STUDENT_MANAGEMENT ? 'bg-indigo-50 text-indigo-600' : 'text-slate-400 hover:bg-slate-50'}`}>Pengurusan Pelajar</button>
          </nav>
          {isAdminAuthenticated && (
            <div className="mt-auto pt-10 border-t">
              <button onClick={handleLogout} className="w-full text-red-500 font-black text-[10px] uppercase py-4 bg-red-50 rounded-2xl">Log Keluar Admin</button>
            </div>
          )}
        </div>
      </div>

      <button onClick={() => setIsSideMenuOpen(true)} className="fixed top-8 left-8 p-4 bg-white border rounded-2xl shadow-xl z-[90] hover:scale-110 transition-all">
        <svg className="w-6 h-6 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="3" d="M4 6h16M4 12h16M4 18h16" /></svg>
      </button>

      {/* Admin Auth Modal */}
      {isAdminAuthVisible && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[200] flex items-center justify-center p-4">
          <div className="bg-white rounded-[2.5rem] p-12 w-full max-sm shadow-2xl animate-in">
            <h3 className="text-xl font-black mb-4 text-center uppercase tracking-tighter">Admin Login</h3>
            <form onSubmit={handleAdminAuthSubmit} className="space-y-4">
              <input type="password" autoFocus className="w-full p-5 rounded-2xl border-2 bg-slate-50 text-center font-mono text-2xl outline-none" value={adminPasscode} onChange={(e) => setAdminPasscode(e.target.value)} placeholder="••••" />
              {adminError && <p className="text-red-500 text-xs text-center font-bold">{adminError}</p>}
              <button type="submit" className="w-full bg-slate-900 text-white font-black py-5 rounded-2xl">Sahkan</button>
              <button type="button" onClick={() => setIsAdminAuthVisible(false)} className="w-full text-slate-400 text-[10px] font-black uppercase text-center mt-4">Batal</button>
            </form>
          </div>
        </div>
      )}

      {/* View Switcher */}
      {view === AppState.IDENTIFICATION && (
        <Layout title="">
          <div className="flex flex-col items-center mb-10 animate-fade-in-up">
            <div className="w-24 h-24 bg-indigo-600 rounded-[2.5rem] flex items-center justify-center text-white mb-6 shadow-2xl shadow-indigo-200">
              <span className="text-3xl font-black">AL</span>
            </div>
            <h1 className="text-5xl font-black tracking-tighter text-slate-900 uppercase">ALETS</h1>
            <p className="text-slate-400 text-[10px] font-black uppercase tracking-[0.4em] mt-2">Dormitory Hub</p>
          </div>

          <div className="bg-white rounded-[3.5rem] p-12 shadow-sm border border-slate-100 relative overflow-hidden">
            {isVerifying && (
              <div className="absolute inset-0 bg-white/80 backdrop-blur-sm z-20 flex flex-col items-center justify-center animate-in">
                <div className="w-16 h-16 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mb-4" />
                <p className="font-black text-indigo-600 uppercase text-[10px] tracking-widest">Mengesahkan...</p>
              </div>
            )}

            {selectedStudent ? (
              <div className="text-center animate-pop-in relative z-30">
                <div className="w-32 h-32 rounded-[3rem] mx-auto overflow-hidden mb-6 border-4 border-indigo-50 shadow-xl">
                  <img src={selectedStudent.imageUrl || DEFAULT_AVATAR} className="w-full h-full object-cover" />
                </div>
                <p className="text-[10px] font-black text-indigo-500 uppercase tracking-widest mb-1">Identiti Disahkan</p>
                <h2 className="text-3xl font-black text-slate-900 uppercase tracking-tighter mb-2">{selectedStudent.name}</h2>
                <div className="flex items-center justify-center gap-2 mb-10">
                  <span className="bg-slate-100 px-3 py-1 rounded-full text-[10px] font-black text-slate-500">BILIK {selectedStudent.room}</span>
                  <HouseBadge house={selectedStudent.house} />
                </div>
                <button onClick={proceedToReason} className="w-full bg-indigo-600 text-white font-black py-6 rounded-[2rem] shadow-xl shadow-indigo-100 uppercase transition-all hover:scale-105 active:scale-95">MAKSUDKAN KEHADIRAN</button>
                <button onClick={() => { setSelectedStudent(null); setCode(''); }} className="mt-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">Bukan saya?</button>
              </div>
            ) : (
              <div className="animate-in">
                <h2 className="text-lg font-black mb-8 text-center uppercase tracking-widest text-slate-400">Masukkan Kod 4 Digit</h2>
                <form onSubmit={handleCodeSubmit} className="space-y-10">
                  <div className={`transition-transform ${error ? 'animate-shake' : ''}`}>
                    <input 
                      type="password" 
                      maxLength={4} 
                      className={`w-full text-center text-5xl tracking-[0.8em] font-mono py-10 bg-slate-50 border-2 rounded-[2.5rem] outline-none transition-all ${error ? 'border-red-200 text-red-500' : 'focus:border-indigo-500'}`} 
                      value={code} 
                      onChange={(e) => setCode(e.target.value)} 
                      placeholder="••••"
                      autoFocus
                    />
                  </div>
                  {error && <p className="text-red-500 text-xs text-center font-black tracking-widest">{error}</p>}
                  {students.length === 0 && (
                     <div className="bg-amber-50 p-4 rounded-2xl border border-amber-100">
                       <p className="text-[9px] text-amber-600 font-black uppercase text-center leading-relaxed">
                         Admin: Database kosong. Sila daftar pelajar dalam menu "Pengurusan Pelajar" (Gunakan WEA0247).
                       </p>
                     </div>
                  )}
                  <button type="submit" disabled={code.length < 4} className="w-full bg-slate-900 text-white font-black py-6 rounded-[2.5rem] shadow-2xl shadow-slate-200 uppercase transition-all disabled:opacity-20 active:scale-95">SEMAK IDENTITI</button>
                </form>
              </div>
            )}
          </div>
        </Layout>
      )}

      {view === AppState.REASON_ENTRY && selectedStudent && (
        <Layout title="Alasan Kelewatan">
          <div className="bg-white rounded-[3.5rem] p-10 shadow-sm border border-slate-100 mt-10 text-center animate-in">
            <div className="text-left space-y-6 mb-10">
              <div className="bg-slate-50 p-6 rounded-3xl border border-slate-100 flex items-center gap-4">
                 <img src={selectedStudent.imageUrl || DEFAULT_AVATAR} className="w-12 h-12 rounded-xl object-cover" />
                 <div>
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Pelajar</p>
                    <p className="font-black text-sm uppercase">{selectedStudent.name}</p>
                 </div>
              </div>
              <div className="space-y-4">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-4">Nyatakan Sebab:</label>
                <textarea 
                  className="w-full bg-slate-50 border-2 rounded-[2rem] p-8 text-sm font-bold focus:border-indigo-500 outline-none min-h-[160px] transition-all" 
                  placeholder="Mengapa anda lewat hari ini?" 
                  value={lateReason} 
                  onChange={(e) => setLateReason(e.target.value)} 
                />
              </div>
            </div>
            <button onClick={handleConfirmLog} disabled={isLoading} className="w-full bg-slate-900 text-white font-black py-7 rounded-[2.5rem] shadow-2xl shadow-slate-100 uppercase transition-all">{isLoading ? 'MENGANALISIS...' : 'SAHKAN KEHADIRAN'}</button>
            <button onClick={() => { setView(AppState.IDENTIFICATION); setSelectedStudent(null); }} disabled={isLoading} className="w-full text-slate-400 font-black text-[10px] uppercase mt-10 tracking-widest">Batal</button>
          </div>
        </Layout>
      )}

      {view === AppState.SUCCESS && (
        <Layout title="">
          <div className="bg-white rounded-[4rem] p-14 shadow-sm border border-slate-100 mt-10 text-center animate-pop-in">
            <div className="w-24 h-24 bg-emerald-100 rounded-[3rem] flex items-center justify-center mx-auto mb-10 shadow-lg shadow-emerald-50">
              <svg className="w-12 h-12 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeWidth="4" d="M5 13l4 4L19 7" /></svg>
            </div>
            <h2 className="text-3xl font-black mb-4 uppercase tracking-tighter">Terima Kasih</h2>
            <p className="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-10">Rekod Anda Telah Selamat Disimpan</p>
            <div className="bg-slate-50 p-8 rounded-[2.5rem] mb-12 border border-slate-100 relative">
              <div className="absolute -top-3 left-8 bg-indigo-600 text-white px-3 py-1 rounded-lg text-[8px] font-black uppercase tracking-widest">Ulasan AI</div>
              <p className="text-slate-600 text-sm leading-relaxed italic font-bold">"{aiFeedback}"</p>
            </div>
            <button onClick={() => { setView(AppState.IDENTIFICATION); setSelectedStudent(null); }} className="w-full bg-indigo-600 text-white font-black py-7 rounded-[2.5rem] shadow-2xl shadow-indigo-100 uppercase tracking-widest">Selesai</button>
          </div>
        </Layout>
      )}

      {view === AppState.ADMIN_DASHBOARD && (
        <div className="p-8 lg:p-12 xl:p-16 max-w-[1600px] mx-auto lg:ml-80 animate-in">
           <header className="mb-14 flex justify-between items-start">
            <div>
              <h2 className="text-5xl font-black text-slate-900 tracking-tighter uppercase leading-none">Analisis</h2>
              <p className="text-slate-400 font-bold uppercase text-[11px] tracking-[0.3em] mt-4">Statistik Disiplin ALETS</p>
            </div>
          </header>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            {(['Temenggong', 'Syahbandar', 'Laksamana', 'Bendahara'] as House[]).map(h => (
              <div key={h} className="bg-white p-8 rounded-[2.5rem] border border-slate-100">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{h}</p>
                <p className="text-5xl font-black mt-2">{analytics.houseStats[h].demerits}</p>
              </div>
            ))}
          </div>
          <button onClick={() => setView(AppState.IDENTIFICATION)} className="fixed bottom-10 right-10 bg-white border px-8 py-4 rounded-2xl shadow-xl font-black text-[10px] uppercase tracking-widest z-[150]">Tamat Analisis</button>
        </div>
      )}

      {view === AppState.STUDENT_MANAGEMENT && (
        <div className="p-8 lg:p-12 xl:p-16 max-w-[1600px] mx-auto lg:ml-80 animate-in">
          <header className="flex justify-between items-end mb-16">
            <div>
              <h2 className="text-5xl font-black text-slate-900 tracking-tighter uppercase leading-none">Database</h2>
              <p className="text-slate-400 font-bold uppercase text-[11px] tracking-[0.3em] mt-4">Profil Penghuni ALETS</p>
            </div>
            <button onClick={() => { setFormFirstName(''); setFormLastName(''); setStudentFormData({house: 'Bendahara', form: 1, classLabel: 'Amanah', room: '1A1', code: ''}); setIsStudentFormOpen(true); }} className="bg-indigo-600 text-white px-10 py-5 rounded-3xl font-black uppercase text-[10px] tracking-widest shadow-xl">Daftar Pelajar</button>
          </header>
          <div className="bg-white rounded-[3rem] p-8 border border-slate-100 shadow-sm">
             {students.map(s => (
               <div key={s.id} className="flex items-center justify-between p-6 border-b border-slate-50">
                  <div className="flex items-center gap-4">
                     <img src={s.imageUrl || DEFAULT_AVATAR} className="w-12 h-12 rounded-xl" />
                     <div>
                        <p className="font-black uppercase text-sm">{s.name}</p>
                        <p className="text-[10px] text-slate-400 font-bold uppercase">KOD: {s.code} • BILIK {s.room}</p>
                     </div>
                  </div>
               </div>
             ))}
          </div>
          <button onClick={() => setView(AppState.IDENTIFICATION)} className="fixed bottom-10 right-10 bg-white border px-8 py-4 rounded-2xl shadow-xl font-black text-[10px] uppercase tracking-widest z-[150]">Tamat Sesi</button>
        </div>
      )}

      {isStudentFormOpen && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-2xl flex items-center justify-center p-6 z-[200] animate-in">
          <div className="bg-white rounded-[4rem] p-12 w-full max-w-2xl shadow-2xl">
            <h3 className="text-3xl font-black mb-10 uppercase tracking-tighter">Tambah Pelajar</h3>
            <form onSubmit={async (e) => {
              e.preventDefault();
              const fullName = `${formFirstName} ${formLastName}`.trim().toUpperCase();
              const { error: insErr } = await supabase.from('students').insert([{
                name: fullName,
                code: studentFormData.code,
                room: studentFormData.room,
                house: studentFormData.house,
                form: studentFormData.form,
                class_label: studentFormData.classLabel,
                image_url: studentFormData.imageUrl || DEFAULT_AVATAR
              }]);
              if (insErr) alert(insErr.message);
              else { await fetchData(); setIsStudentFormOpen(false); }
            }} className="space-y-6">
              <input type="text" placeholder="NAMA DEPAN" required className="w-full p-4 border rounded-xl" value={formFirstName} onChange={(e) => setFormFirstName(e.target.value)} />
              <div className="grid grid-cols-2 gap-4">
                <input type="text" placeholder="NAMA BELAKANG" required className="w-full p-4 border rounded-xl" value={formLastName} onChange={(e) => setFormLastName(e.target.value)} />
                <input type="text" placeholder="KOD 4 DIGIT" maxLength={4} required className="w-full p-4 border rounded-xl text-center font-mono" value={studentFormData.code} onChange={(e) => setStudentFormData({...studentFormData, code: e.target.value})} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <select className="p-4 border rounded-xl" value={studentFormData.house} onChange={(e) => setStudentFormData({...studentFormData, house: e.target.value as House})}>
                   {['Bendahara', 'Laksamana', 'Temenggong', 'Syahbandar'].map(h => <option key={h} value={h}>{h}</option>)}
                </select>
                <input type="text" placeholder="BILIK" required className="p-4 border rounded-xl" value={studentFormData.room} onChange={(e) => setStudentFormData({...studentFormData, room: e.target.value})} />
              </div>
              <button type="submit" className="w-full bg-slate-900 text-white font-black py-5 rounded-2xl">SIMPAN PROFIL</button>
              <button type="button" onClick={() => setIsStudentFormOpen(false)} className="w-full text-slate-400 font-black text-[10px] uppercase">Batal</button>
            </form>
          </div>
        </div>
      )}

      <style>{`
        @keyframes shake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-8px); }
          75% { transform: translateX(8px); }
        }
        .animate-shake { animation: shake 0.2s ease-in-out 0s 2; }
        
        @keyframes popIn {
          from { opacity: 0; transform: scale(0.9) translateY(20px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
        .animate-pop-in { animation: popIn 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) forwards; }
        
        @keyframes fadeInUp {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in-up { animation: fadeInUp 0.8s ease-out forwards; }

        .animate-in { animation: popIn 0.3s ease-out forwards; }
      `}</style>
    </div>
  );
};

export default App;
