
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { GoogleGenAI, Type } from "@google/genai";
import { KEY_DB, KEY_SETTINGS, KEY_WORKERS, THEME_KEY, AUTH_USER, AUTH_PASS, AUTH_KEY } from './constants';
import { Database, DayData, Settings, WorkerEntry, CleanSuggestion, StatementRow } from './types';
import { storageService } from './services/storageService';
import { geminiService } from './services/geminiService';

// --- Helper Functions ---
const nf = new Intl.NumberFormat('en-US');
const dec = (v: number | string, d = 2) => (Number(v || 0)).toFixed(d);
const money = (v: number | string) => {
  const n = +v || 0;
  const s = n < 0 ? '-' : '';
  return s + nf.format(Math.abs(n)) + ' YER';
};
const todayISO = () => {
  const z = new Date();
  return `${z.getFullYear()}-${String(z.getMonth() + 1).padStart(2, '0')}-${String(z.getDate()).padStart(2, '0')}`;
};

// --- Child Components (defined outside App to prevent re-renders) ---

const Login: React.FC<{ onLogin: () => void }> = ({ onLogin }) => {
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const userInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    userInputRef.current?.focus();
  }, []);

  const handleLogin = () => {
    if (user.trim() === AUTH_USER && pass === AUTH_PASS) {
      sessionStorage.setItem(AUTH_KEY, '1');
      if (remember) {
        localStorage.setItem(AUTH_KEY, '1');
      }
      setError('');
      onLogin();
    } else {
      setError('بيانات الدخول غير صحيحة');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleLogin();
    }
  };

  return (
    <section id="auth" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-white dark:bg-slate-800 rounded-2xl shadow-xl overflow-hidden">
        <header className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
          <h3 className="text-lg font-semibold">تسجيل الدخول</h3>
        </header>
        <div className="p-5 flex flex-col gap-5">
          <div className="relative">
            <input id="authUser" type="text" ref={userInputRef} value={user} onChange={(e) => setUser(e.target.value)} placeholder=" " className="block px-3.5 pb-2.5 pt-4 w-full text-sm text-slate-900 dark:text-white bg-transparent rounded-lg border border-slate-300 dark:border-slate-600 appearance-none focus:outline-none focus:ring-0 focus:border-blue-600 peer" />
            <label htmlFor="authUser" className="absolute text-sm text-slate-500 dark:text-slate-400 duration-300 transform -translate-y-4 scale-75 top-2 z-10 origin-[0] bg-white dark:bg-slate-800 px-2 peer-focus:px-2 peer-focus:text-blue-600 dark:peer-focus:text-blue-500 peer-placeholder-shown:scale-100 peer-placeholder-shown:-translate-y-1/2 peer-placeholder-shown:top-1/2 peer-focus:top-2 peer-focus:scale-75 peer-focus:-translate-y-4 rtl:peer-focus:translate-x-1/4 rtl:peer-focus:left-auto start-1">اسم المستخدم</label>
          </div>
          <div className="relative">
            <input id="authPass" type="password" value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={handleKeyDown} placeholder=" " className="block px-3.5 pb-2.5 pt-4 w-full text-sm text-slate-900 dark:text-white bg-transparent rounded-lg border border-slate-300 dark:border-slate-600 appearance-none focus:outline-none focus:ring-0 focus:border-blue-600 peer" />
            <label htmlFor="authPass" className="absolute text-sm text-slate-500 dark:text-slate-400 duration-300 transform -translate-y-4 scale-75 top-2 z-10 origin-[0] bg-white dark:bg-slate-800 px-2 peer-focus:px-2 peer-focus:text-blue-600 dark:peer-focus:text-blue-500 peer-placeholder-shown:scale-100 peer-placeholder-shown:-translate-y-1/2 peer-placeholder-shown:top-1/2 peer-focus:top-2 peer-focus:scale-75 peer-focus:-translate-y-4 rtl:peer-focus:translate-x-1/4 rtl:peer-focus:left-auto start-1">كلمة المرور</label>
          </div>

          <div className="flex items-center justify-between mt-2">
            <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
              <input id="rememberMe" type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="rounded text-blue-600 focus:ring-blue-500 dark:bg-slate-700 dark:border-slate-600"/>
              <span>تذكرني</span>
            </label>
            <button className="accent px-4 py-2 rounded-lg font-medium text-sm transition-all text-white bg-blue-600 hover:bg-blue-700 active:scale-95 shadow-md shadow-blue-500/30" onClick={handleLogin}>دخول</button>
          </div>
          <div id="authMsg" className="sub text-sm text-red-600" aria-live="polite" style={{minHeight:'16px'}}>{error}</div>
        </div>
      </div>
    </section>
  );
};

// --- Main App Component ---
export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  
  // Data State
  const [db, setDb] = useState<Database>({});
  const [settings, setSettings] = useState<Settings>({});
  const [allWorkerNames, setAllWorkerNames] = useState<string[]>([]);
  const [currentDate, setCurrentDate] = useState(todayISO());
  const [hourlyRate, setHourlyRate] = useState(1000);

  // UI State
  const [status, setStatus] = useState({ msg: 'جاهز', ok: true, key: 0 });
  const [currentView, setCurrentView] = useState<'main' | 'statement' | 'print'>('main');
  const [statementWorker, setStatementWorker] = useState<string | null>(null);
  
  // Modal Visibility State
  const [isManageNamesOpen, setIsManageNamesOpen] = useState(false);
  const [isSmartAddOpen, setIsSmartAddOpen] = useState(false);
  const [isSummaryOpen, setIsSummaryOpen] = useState(false);
  const [isMessageOpen, setIsMessageOpen] = useState(false);
  const [isCleanNamesOpen, setIsCleanNamesOpen] = useState(false);

  // --- Effects ---

  // Initial Load: Auth, Theme, Data
  useEffect(() => {
    // Auth Check
    const isAuthed = sessionStorage.getItem(AUTH_KEY) === '1' || localStorage.getItem(AUTH_KEY) === '1';
    setIsAuthenticated(isAuthed);

    // Theme
    const initialTheme = localStorage.getItem(THEME_KEY) as 'light' | 'dark' || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    setTheme(initialTheme);

    // Data
    if (isAuthed) {
        const loadedDb = storageService.readDb();
        // Add unique IDs to rows for React keys
        for(const key in loadedDb) {
            if(loadedDb[key] && loadedDb[key].rows) {
                loadedDb[key].rows = loadedDb[key].rows.map(r => ({...r, id: crypto.randomUUID()}));
            }
        }
        setDb(loadedDb);

        const loadedSettings = storageService.readSettings();
        setSettings(loadedSettings);
        setHourlyRate(loadedSettings.defaultRate ?? 1000);
        
        const loadedWorkers = storageService.readWorkers();
        setAllWorkerNames(loadedWorkers);
    }
  }, [isAuthenticated]);
  
  // Update HTML class for dark mode
  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);
  
  // Persist DB changes to localStorage
  useEffect(() => {
      if(isAuthenticated) {
          storageService.writeDb(db);
      }
  }, [db, isAuthenticated]);

  // --- Memos for Derived State ---
  
  const currentDayData: DayData | undefined = useMemo(() => db[currentDate], [db, currentDate]);
  
  const totals = useMemo(() => {
    let sH = 0, sW = 0, sR = 0, sD = 0;
    const rate = currentDayData?.rate ?? hourlyRate;
    if (currentDayData?.rows) {
        currentDayData.rows.forEach(row => {
            const wage = (row.hours || 0) * rate;
            const due = wage - (row.received || 0);
            sH += row.hours || 0;
            sW += wage;
            sR += row.received || 0;
            sD += due;
        });
    }
    return { tHours: dec(sH), tWages: money(sW), tReceived: money(sR), tDue: money(sD), tDueRaw: sD };
  }, [currentDayData, hourlyRate]);

  // --- Event Handlers ---

  const handleLogin = () => setIsAuthenticated(true);
  
  const handleLogout = () => {
    sessionStorage.removeItem(AUTH_KEY);
    localStorage.removeItem(AUTH_KEY);
    setIsAuthenticated(false);
  };

  const toggleTheme = () => setTheme(prev => prev === 'light' ? 'dark' : 'light');

  const pulse = (msg: string, ok = true) => {
    setStatus({ msg, ok, key: Date.now() });
    setTimeout(() => setStatus({ msg: 'جاهز', ok: true, key: 0 }), 1500);
  };

  const handleSaveSettings = () => {
    const newSettings = { ...settings, defaultRate: hourlyRate };
    setSettings(newSettings);
    storageService.writeSettings(newSettings);
    pulse('تم حفظ الإعدادات');
  };

  const updateDayData = (updater: (dayData: DayData) => DayData) => {
    setDb(prevDb => {
        const day = prevDb[currentDate] ?? { rate: hourlyRate, rows: [] };
        const updatedDay = updater(day);
        return { ...prevDb, [currentDate]: updatedDay };
    });
  };

  const handleAddRow = (prefill?: Partial<WorkerEntry>) => {
    updateDayData(day => ({
        ...day,
        rows: [...day.rows, { id: crypto.randomUUID(), name: '', hours: 0, received: 0, note: '', ...prefill }]
    }));
  };

  const handleUpdateRow = (updatedRow: WorkerEntry) => {
    updateDayData(day => ({
        ...day,
        rows: day.rows.map(row => row.id === updatedRow.id ? updatedRow : row)
    }));
    // Also update the master list of names
    if (updatedRow.name && !allWorkerNames.includes(updatedRow.name.trim())) {
        const newNames = [...allWorkerNames, updatedRow.name.trim()];
        setAllWorkerNames(newNames);
        storageService.writeWorkers(newNames);
    }
  };

  const handleDeleteRow = (rowId: string) => {
    updateDayData(day => ({
        ...day,
        rows: day.rows.filter(row => row.id !== rowId)
    }));
  };
  
  const handleRateChange = (rate: number) => {
    setHourlyRate(rate);
    updateDayData(day => ({...day, rate: rate}));
  };

  const handleDateChange = (date: string) => {
    setCurrentDate(date);
    const day = db[date];
    if (day) {
        setHourlyRate(day.rate);
    } else {
        setHourlyRate(settings.defaultRate ?? 1000);
    }
  };
  
  const handleOpenStatement = (workerName: string) => {
    setStatementWorker(workerName);
    setCurrentView('statement');
  };

  // --- Render Logic ---

  if (!isAuthenticated) {
    return <Login onLogin={handleLogin} />;
  }
  
  // This is a placeholder for a more complex component structure
  // that would be split into files in a real-world scenario.
  if (currentView === 'statement' && statementWorker) {
    // This would be a WorkerStatement.tsx component
    return <div>Worker Statement for {statementWorker} <button onClick={() => setCurrentView('main')}>Back</button></div>;
  }

  return (
    <>
      <main className="app max-w-7xl mx-auto my-4 sm:my-6 bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        {/* Header */}
        <header className="top flex flex-col md:flex-row gap-4 justify-between items-start p-5 bg-gradient-to-r from-white dark:from-slate-800 via-blue-50 dark:via-slate-900 to-emerald-50 dark:to-slate-900 border-b border-slate-200 dark:border-slate-700">
            <section className="flex flex-col gap-3 min-w-[220px]">
                <h1 className="text-2xl font-bold text-slate-800 dark:text-white">محاسبة العمال بالساعة</h1>
                <div id="status" key={status.key} className={`status inline-flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium transition-colors ${status.ok ? 'bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-200' : 'bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-200'}`}>
                    <span className={`w-2.5 h-2.5 rounded-full ${status.ok ? 'bg-green-500 shadow-[0_0_10px_theme(colors.green.500)]' : 'bg-red-500 shadow-[0_0_10px_theme(colors.red.500)]'}`}></span>
                    <span>{status.msg}</span>
                </div>
            </section>
            
            <section className="flex flex-col gap-4 flex-1 w-full md:w-auto">
                <div className="row flex flex-wrap gap-2">
                    <label className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <span className="text-sm font-medium text-slate-600 dark:text-slate-400">التاريخ:</span>
                        <input type="date" value={currentDate} onChange={(e) => handleDateChange(e.target.value)} className="px-2 py-1.5 sm:px-3 sm:py-2 bg-slate-50 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"/>
                    </label>
                    <label className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <span className="text-sm font-medium text-slate-600 dark:text-slate-400">أجر/ساعة:</span>
                        <input type="number" value={hourlyRate} onChange={(e) => handleRateChange(Number(e.target.value))} min="0" step="1" className="w-28 px-2 py-1.5 sm:px-3 sm:py-2 bg-slate-50 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"/>
                    </label>
                    <button onClick={handleSaveSettings} className="ok px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm rounded-lg font-semibold transition-all text-white bg-green-600 hover:bg-green-700 active:scale-95 shadow-md shadow-green-500/30">💾 حفظ الإعدادات</button>
                </div>
                
                <nav className="actions flex flex-wrap gap-2">
                    <button onClick={() => handleAddRow()} className="accent px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm rounded-lg font-semibold transition-all text-white bg-blue-600 hover:bg-blue-700 active:scale-95 shadow-md shadow-blue-500/30">+ إضافة عامل</button>
                    <button onClick={() => setIsSmartAddOpen(true)} className="accent px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm rounded-lg font-semibold transition-all text-white bg-purple-600 hover:bg-purple-700 active:scale-95 shadow-md shadow-purple-500/30">✨ إضافة ذكية</button>
                    <button onClick={() => setIsSummaryOpen(true)} className="accent px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm rounded-lg font-semibold transition-all text-white bg-indigo-600 hover:bg-indigo-700 active:scale-95 shadow-md shadow-indigo-500/30">✨ تلخيص اليوم</button>
                    <button className="px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm rounded-lg font-semibold transition-all border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 hover:bg-slate-50 dark:hover:bg-slate-600 active:scale-95">Excel (اليوم)</button>
                    <button className="px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm rounded-lg font-semibold transition-all border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 hover:bg-slate-50 dark:hover:bg-slate-600 active:scale-95">Excel (الكل)</button>
                    <button className="px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm rounded-lg font-semibold transition-all border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 hover:bg-slate-50 dark:hover:bg-slate-600 active:scale-95">طباعة/PDF</button>
                    <button onClick={() => setIsManageNamesOpen(true)} className="px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm rounded-lg font-semibold transition-all border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 hover:bg-slate-50 dark:hover:bg-slate-600 active:scale-95">إدارة الأسماء</button>
                    <button onClick={() => setIsCleanNamesOpen(true)} className="accent px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm rounded-lg font-semibold transition-all text-white bg-pink-600 hover:bg-pink-700 active:scale-95 shadow-md shadow-pink-500/30">✨ تنظيف وإعداد</button>
                    <button onClick={toggleTheme} className="px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm rounded-lg font-semibold transition-all text-slate-800 bg-yellow-300 hover:bg-yellow-400 dark:bg-slate-700 dark:text-yellow-300 dark:hover:bg-slate-600 active:scale-95" title="تبديل الوضع">{theme === 'light' ? '🌙' : '☀️'}</button>
                    <button onClick={handleLogout} className="px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm rounded-lg font-semibold transition-all text-red-700 bg-red-100 hover:bg-red-200 dark:bg-red-900 dark:text-red-200 dark:hover:bg-red-800 active:scale-95" title="إنهاء الجلسة">خروج</button>
                </nav>
            </section>
        </header>
        
        {/* Content */}
        <section className="content p-4 sm:p-5">
            <datalist id="workersList">
                {allWorkerNames.map(name => <option key={name} value={name} />)}
            </datalist>
            
            {/* Table */}
            <div className="overflow-x-auto">
              <table id="table" className="w-full" aria-label="سجل اليوم">
                <thead className="border-b border-slate-200 dark:border-slate-700">
                  <tr className="hidden md:table-row">
                    <th className="text-xs font-semibold text-slate-500 uppercase tracking-wider p-3 pb-2 text-right">الاسم</th>
                    <th className="num text-xs font-semibold text-slate-500 uppercase tracking-wider p-3 pb-2 text-left">عدد الساعات</th>
                    <th className="num text-xs font-semibold text-slate-500 uppercase tracking-wider p-3 pb-2 text-left">الأجر</th>
                    <th className="num text-xs font-semibold text-slate-500 uppercase tracking-wider p-3 pb-2 text-left">المبالغ المستلمة</th>
                    <th className="num text-xs font-semibold text-slate-500 uppercase tracking-wider p-3 pb-2 text-left">المتبقي</th>
                    <th className="text-xs font-semibold text-slate-500 uppercase tracking-wider p-3 pb-2 text-right">ملاحظة</th>
                    <th className="text-xs font-semibold text-slate-500 uppercase tracking-wider p-3 pb-2 text-right"></th>
                  </tr>
                </thead>
                <tbody id="tbody" className="divide-y divide-slate-200 dark:divide-slate-700 md:divide-y-0">
                  {/* Rows will be rendered here */}
                  {/* Placeholder, this part is complex and needs a dedicated component */}
                </tbody>
              </table>
            </div>

            {/* Totals */}
            <section className="totals mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-label="الإجماليات">
                <div className="total bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-4">
                    <div className="lbl text-sm font-medium text-slate-500 dark:text-slate-400 uppercase">إجمالي الساعات</div>
                    <div className="val text-xl sm:text-2xl font-bold mt-1 text-slate-800 dark:text-white">{totals.tHours}</div>
                </div>
                <div className="total bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-4">
                    <div className="lbl text-sm font-medium text-slate-500 dark:text-slate-400 uppercase">إجمالي الأجور</div>
                    <div className="val text-xl sm:text-2xl font-bold mt-1 text-green-600 dark:text-green-500">{totals.tWages}</div>
                </div>
                <div className="total bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-4">
                    <div className="lbl text-sm font-medium text-slate-500 dark:text-slate-400 uppercase">إجمالي المبالغ المستلمة</div>
                    <div className="val text-xl sm:text-2xl font-bold mt-1 text-blue-600 dark:text-blue-500">{totals.tReceived}</div>
                </div>
                <div className="total bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-4">
                    <div className="lbl text-sm font-medium text-slate-500 dark:text-slate-400 uppercase">الإجمالي المتبقي</div>
                    <div className={`val text-xl sm:text-2xl font-bold mt-1 ${totals.tDueRaw > 0 ? 'text-red-600 dark:text-red-500' : totals.tDueRaw < 0 ? 'text-green-600 dark:text-green-500' : 'text-slate-700 dark:text-slate-300'}`}>{totals.tDue}</div>
                </div>
            </section>
        </section>
      </main>

      {/* Modals will be rendered here */}

    </>
  );
}
