import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import Sidebar from './components/Sidebar';
import Home from './pages/Home';
import CreateSession from './pages/CreateSession';
import CSVImport from './pages/CSVImport';
import QuickLogger from './pages/QuickLogger';
import Settings from './pages/Settings';
import LiveJournal from './pages/LiveJournal';
import Accounts from './pages/Accounts';
import MT5ReportImport from './pages/MT5ReportImport';
import ReportPrint from './pages/ReportPrint';
import RiskCalculator from './components/RiskCalculator';
import Landing from './pages/Landing';

// Heavy pages lazy loaded for optimal bundle size & initial load speed
const Dashboard = React.lazy(() => import('./pages/Dashboard'));
const CompareSessions = React.lazy(() => import('./pages/CompareSessions'));
const WebhookMonitor = React.lazy(() => import('./pages/WebhookMonitor'));
const Integrations = React.lazy(() => import('./pages/Integrations'));
const SetupReview = React.lazy(() => import('./pages/SetupReview'));
const MT5ReportDashboard = React.lazy(() => import('./pages/MT5ReportDashboard'));
const EAControlCenter = React.lazy(() => import('./pages/EAControlCenter'));
const MT5Connections = React.lazy(() => import('./pages/MT5Connections'));
const MarketData = React.lazy(() => import('./pages/MarketData'));
const PropFirmSimulator = React.lazy(() => import('./pages/PropFirmSimulator'));
const MonteCarlo = React.lazy(() => import('./pages/MonteCarlo'));
const Backtest = React.lazy(() => import('./pages/Backtest'));
const LiveTerminal = React.lazy(() => import('./pages/LiveTerminal'));

const PageLoader = () => (
  <div className="flex items-center justify-center min-h-[400px] w-full">
    <div className="flex flex-col items-center gap-2">
      <div className="w-8 h-8 border-2 border-indigo-500/20 border-t-indigo-500 rounded-full animate-spin" />
      <span className="text-xs text-gray-500 font-medium">Loading...</span>
    </div>
  </div>
);
import { useJournalStore } from './store/useJournalStore';
import { useLiveJournalStore } from './store/useLiveJournalStore';
import { AlertTriangle, Clock, Wifi, WifiOff, RefreshCw } from 'lucide-react';
import WidgetErrorBoundary from './components/WidgetErrorBoundary';
import OnboardingFlow from './components/onboarding/OnboardingFlow';
import { useOnboarding } from './hooks/useOnboarding';
import { MobileBottomNav } from './components/MobileBottomNav';
import { AuthProvider, useAuth } from './context/AuthContext';
import ProtectedRoute from './components/auth/ProtectedRoute';
import { apiUrl, apiFetch, defaultHeaders } from './utils/api';

interface AnimatedRoutesProps {
  isAuthenticated: boolean;
}

function AnimatedRoutes({ isAuthenticated }: AnimatedRoutesProps) {
  const location = useLocation();
  const isLanding = location.pathname === '/landing' || (location.pathname === '/' && !isAuthenticated);
  const isBacktest = location.pathname === '/backtest';
  const isLiveTerminal = location.pathname === '/live-terminal';
  const isFullBleed = isBacktest || isLiveTerminal || isLanding;

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location.pathname}
        initial={isFullBleed ? undefined : { opacity: 0, y: 15 }}
        animate={isFullBleed ? { opacity: 1 } : { opacity: 1, y: 0 }}
        exit={isFullBleed ? undefined : { opacity: 0, y: -15 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className={
          isBacktest || isLiveTerminal
            ? "w-full h-full max-w-none p-0 flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
            : isLanding
            ? "w-full max-w-none p-0 flex-1 flex flex-col min-w-0 min-h-0 overflow-x-hidden"
            : "w-full max-w-none px-3.5 sm:px-6 lg:px-8 2xl:px-12 py-4 md:py-6 pb-24 md:pb-8"
        }
      >
        <WidgetErrorBoundary>
          <React.Suspense fallback={<PageLoader />}>
            <Routes location={location} key={location.pathname}>
              <Route
                path="/"
                element={
                  isAuthenticated ? (
                    <Navigate to="/dashboard" replace />
                  ) : (
                    <Landing />
                  )
                }
              />
              <Route path="/landing"                       element={<Landing />} />
              <Route path="/sessions"                     element={<ProtectedRoute><Home /></ProtectedRoute>} />
              <Route path="/dashboard"                    element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
              <Route path="/create-session"               element={<ProtectedRoute><CreateSession /></ProtectedRoute>} />
              <Route path="/csv-import"                   element={<ProtectedRoute><CSVImport /></ProtectedRoute>} />
              <Route path="/mt5-import"                   element={<ProtectedRoute><MT5ReportImport /></ProtectedRoute>} />
              <Route path="/mt5-report"                   element={<ProtectedRoute><MT5ReportDashboard /></ProtectedRoute>} />
              <Route path="/reports/mt5/:reportId/print"     element={<ProtectedRoute><ReportPrint kind="mt5" /></ProtectedRoute>} />
              <Route path="/reports/session/:sessionId/print" element={<ProtectedRoute><ReportPrint kind="session" /></ProtectedRoute>} />
              <Route path="/reports/live/:accountId/print"   element={<ProtectedRoute><ReportPrint kind="live" /></ProtectedRoute>} />
              <Route path="/quick-logger"                 element={<ProtectedRoute><QuickLogger /></ProtectedRoute>} />
              <Route path="/compare-sessions"             element={<ProtectedRoute><CompareSessions /></ProtectedRoute>} />
              <Route path="/webhook-monitor"              element={<ProtectedRoute><WebhookMonitor /></ProtectedRoute>} />
              <Route path="/settings"                     element={<ProtectedRoute><Settings /></ProtectedRoute>} />
              <Route path="/live-journal"                 element={<ProtectedRoute><LiveJournal /></ProtectedRoute>} />
              <Route path="/live-terminal"                element={<ProtectedRoute><LiveTerminal /></ProtectedRoute>} />
              <Route path="/accounts"                     element={<ProtectedRoute><Accounts /></ProtectedRoute>} />
              <Route path="/mt5-connections"              element={<ProtectedRoute><MT5Connections /></ProtectedRoute>} />
              <Route path="/market-data"                  element={<ProtectedRoute><MarketData /></ProtectedRoute>} />
              <Route path="/integrations"                 element={<ProtectedRoute><Integrations /></ProtectedRoute>} />
              <Route path="/ea-control"                   element={<ProtectedRoute><EAControlCenter /></ProtectedRoute>} />
              <Route path="/setup-review"                 element={<ProtectedRoute><SetupReview /></ProtectedRoute>} />
              <Route path="/risk-calculator"              element={<ProtectedRoute><RiskCalculator /></ProtectedRoute>} />
              <Route path="/prop-sim"                     element={<ProtectedRoute><PropFirmSimulator /></ProtectedRoute>} />
              <Route path="/monte-carlo"                  element={<ProtectedRoute><MonteCarlo /></ProtectedRoute>} />
              <Route path="/backtest"                     element={<ProtectedRoute><Backtest /></ProtectedRoute>} />
              <Route path="*"                             element={<Navigate to="/" replace />} />
            </Routes>
          </React.Suspense>
        </WidgetErrorBoundary>
      </motion.div>
    </AnimatePresence>
  );
}

function AppContent() {
  const location = useLocation();
  const isPublicRoute = location.pathname === '/' || location.pathname === '/landing';
  const { error, fetchSettings, fetchSessions } = useJournalStore();
  const { listenToSSE, sseStatus } = useLiveJournalStore();
  const { completed, isReady, completeOnboarding } = useOnboarding();
  const { isAuthenticated } = useAuth();
  const [time, setTime] = useState(new Date());
  const [transitioning, setTransitioning] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [apiStatus, setApiStatus] = useState<'checking' | 'connected' | 'offline'>('checking');

  // Combined REST API health check
  const checkApiHealth = useCallback(async () => {
    try {
      await Promise.allSettled([fetchSettings(), fetchSessions()]);
      const res = await apiFetch(apiUrl('/health'), {
        headers: defaultHeaders(),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        setApiStatus('connected');
        return;
      }
      const store = useJournalStore.getState();
      if (!store.error && (store.sessions.length > 0 || store.settings)) {
        setApiStatus('connected');
      } else {
        setApiStatus('offline');
      }
    } catch {
      const store = useJournalStore.getState();
      if (!store.error && (store.sessions.length > 0 || store.settings)) {
        setApiStatus('connected');
      } else {
        setApiStatus('offline');
      }
    }
  }, [fetchSettings, fetchSessions]);

  useEffect(() => {
    if (isAuthenticated) {
      checkApiHealth();
      listenToSSE();

      const timer = setInterval(() => {
        checkApiHealth();
      }, 30000);

      const onFocus = () => {
        checkApiHealth();
      };
      window.addEventListener('focus', onFocus);

      return () => {
        clearInterval(timer);
        window.removeEventListener('focus', onFocus);
      };
    }
  }, [isAuthenticated, checkApiHealth, listenToSSE]);

  // Combined health check / API status logic:
  // - If SSE is live: 'live' -> 'REALTIME LIVE' (green)
  // - If REST API is successful: 'api_connected' -> 'API CONNECTED' (green)
  // - If connecting/checking: 'connecting' -> 'CONNECTING' (yellow)
  // - Only if BOTH API and SSE fail: 'offline' -> 'OFFLINE' (red)
  const connectionStatus: 'live' | 'api_connected' | 'connecting' | 'offline' = useMemo(() => {
    if (sseStatus === 'live') {
      return 'live';
    }
    if (apiStatus === 'connected') {
      return 'api_connected';
    }
    if (sseStatus === 'connecting' || apiStatus === 'checking') {
      return 'connecting';
    }
    return 'offline';
  }, [sseStatus, apiStatus]);

  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const handleOnboardingComplete = (userName: string) => {
    completeOnboarding(userName);
    setTransitioning(true);
    window.setTimeout(() => {
      setTransitioning(false);
    }, 240);
  };

  const padZ = (n: number) => String(n).padStart(2, '0');
  const timeStr = `${padZ(time.getHours())}:${padZ(time.getMinutes())}:${padZ(time.getSeconds())}`;
  const dateStr = time.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

  // Onboarding guard: only intercept internal protected routes when authenticated
  if (!isPublicRoute && isAuthenticated) {
    if (!isReady) {
      return <div className="min-h-screen bg-[#FAF9F6]" />;
    }

    if (!completed) {
      return (
        <div className="min-h-screen bg-[#FAF9F6]">
          <OnboardingFlow onComplete={handleOnboardingComplete} />
          {transitioning && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.24, ease: 'easeOut' }}
              className="fixed inset-0 z-50 bg-[#FAF9F6]"
            />
          )}
        </div>
      );
    }
  }

  const isFullTerminalPath = (pathname: string) =>
    pathname === '/backtest' || pathname === '/live-terminal';

  return (
    <AppShell
      mobileNavOpen={mobileNavOpen}
      setMobileNavOpen={setMobileNavOpen}
      isBacktestPath={isFullTerminalPath}
      connectionStatus={connectionStatus}
      error={error}
      timeStr={timeStr}
      dateStr={dateStr}
      isAuthenticated={isAuthenticated}
    />
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <Router>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </Router>
    </MotionConfig>
  );
}

interface AppShellProps {
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  isBacktestPath: (pathname: string) => boolean;
  connectionStatus: 'live' | 'api_connected' | 'connecting' | 'offline';
  error: string | null;
  timeStr: string;
  dateStr: string;
  isAuthenticated: boolean;
}

function AppShell({ mobileNavOpen, setMobileNavOpen, isBacktestPath, connectionStatus, error, timeStr, dateStr, isAuthenticated }: AppShellProps) {
  const location = useLocation();
  const isLanding = location.pathname === '/landing' || (location.pathname === '/' && !isAuthenticated);
  const isBacktest = isBacktestPath(location.pathname);
  const hideChrome = isBacktest || isLanding;

  return (
    <div
      className={`app-shell ${
        isBacktest
          ? '!block !fixed !inset-0 !w-full !h-[100dvh] !max-h-[100dvh] !min-h-0 !overflow-hidden !overscroll-none bg-white'
          : isLanding
            ? '!block min-h-[100dvh] bg-white'
            : ''
      }`}
    >
      {!hideChrome && (
        <Sidebar mobileOpen={mobileNavOpen} setMobileOpen={setMobileNavOpen} connectionStatus={connectionStatus} />
      )}

      <main className={`main-shell relative z-10 ${isLanding ? '!overflow-y-auto !h-auto !min-h-[100dvh] bg-white' : isBacktest ? '!overflow-hidden !overscroll-none !h-[100dvh] !max-h-[100dvh] !min-h-0 !p-0 !m-0 bg-white' : ''}`}>
        {!hideChrome && (
          <div className="topbar" aria-label="Application toolbar">
            <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-bold" style={{ fontFamily: 'Outfit, sans-serif' }}>
              {connectionStatus === 'live' && (
                <div
                  className="flex items-center gap-1.5 px-2 py-0.5 sm:py-1 border border-[var(--profit)] text-[10px] sm:text-xs"
                  style={{ background: 'var(--profit-dim)', color: 'var(--profit)' }}
                  role="status"
                  aria-label="Realtime connection active"
                >
                  <Wifi className="w-3 h-3" aria-hidden="true" />
                  <span>REALTIME LIVE</span>
                </div>
              )}
              {connectionStatus === 'api_connected' && (
                <div
                  className="flex items-center gap-1.5 px-2 py-0.5 sm:py-1 border border-[var(--profit)] text-[10px] sm:text-xs"
                  style={{ background: 'var(--profit-dim)', color: 'var(--profit)' }}
                  role="status"
                  aria-label="API connection active"
                >
                  <Wifi className="w-3 h-3" aria-hidden="true" />
                  <span>API CONNECTED</span>
                </div>
              )}
              {connectionStatus === 'connecting' && (
                <div
                  className="flex items-center gap-1.5 px-2 py-0.5 sm:py-1 border border-[var(--warning)] text-[10px] sm:text-xs"
                  style={{ background: 'var(--warning-dim)', color: 'var(--warning)' }}
                  role="status"
                  aria-label="Connecting to server"
                >
                  <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" />
                  <span>CONNECTING</span>
                </div>
              )}
              {connectionStatus === 'offline' && (
                <div
                  className="flex items-center gap-1.5 px-2 py-0.5 sm:py-1 border border-[var(--loss)] text-[10px] sm:text-xs"
                  style={{ background: 'var(--loss-dim)', color: 'var(--loss)' }}
                  role="status"
                  aria-label="Connection offline"
                >
                  <WifiOff className="w-3 h-3" aria-hidden="true" />
                  <span>OFFLINE</span>
                </div>
              )}
            </div>

            <div className="flex-1" />

            <div
              className="flex items-center gap-1.5 sm:gap-2 font-number text-[11px] sm:text-xs"
              style={{ color: 'var(--text-secondary)' }}
              aria-label={`Current time: ${timeStr}`}
            >
              <Clock className="w-3 h-3" aria-hidden="true" />
              <span className="font-bold" style={{ color: 'var(--text-primary)', letterSpacing: '0.05em' }}>
                {timeStr}
              </span>
              <span className="hidden sm:inline" style={{ color: 'var(--text-muted)' }}>·</span>
              <span className="hidden sm:inline" style={{ color: 'var(--text-muted)' }}>{dateStr}</span>
            </div>
          </div>
        )}

        {error && !hideChrome && (
          <div
            className="banner-danger flex items-center justify-between gap-2 px-4 sm:px-6 py-2.5 sm:py-3 text-xs sm:text-sm"
            role="alert"
            aria-live="assertive"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => useJournalStore.setState({ error: null })}
              className="text-xs font-bold underline px-2 py-0.5 rounded hover:bg-black/10"
            >
              Tutup
            </button>
          </div>
        )}

        <AnimatedRoutes isAuthenticated={isAuthenticated} />
      </main>

      {!hideChrome && (
        <MobileBottomNav onToggleMenu={() => setMobileNavOpen(!mobileNavOpen)} isMenuOpen={mobileNavOpen} />
      )}
    </div>
  );
}
