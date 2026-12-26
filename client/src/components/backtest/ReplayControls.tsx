import React from 'react';
import { motion } from 'framer-motion';
import {
  Play,
  Pause,
  RotateCcw,
  Clock,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Dices,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  LocateFixed,
  Navigation,
  Video,
  X,
  MousePointer2,
  LayoutDashboard,
  Sparkles,
  Layers,
} from 'lucide-react';
import { format } from 'date-fns';
import { SymbolPicker, SymbolOption } from './SymbolPicker';
import { MICRO_SPRING } from '../../utils/motionPresets';

export type ReplaySpeed = 1 | 2 | 5 | 10 | 25;
export type ReplayPlaybackStyle = 'tick' | 'bar';
export type ChartTimeframe = 'M1' | 'M5' | 'M15' | 'M30' | 'H1' | 'H4' | 'D1';
export type AppMode = 'analysis' | 'selecting' | 'replay';

interface ReplayControlsProps {
  appMode: AppMode;
  isPlaying: boolean;
  onPlayToggle: () => void;
  onStepForward: () => void;
  onStepBack: () => void;
  onReset: () => void;
  speed: ReplaySpeed;
  onSpeedChange: (speed: ReplaySpeed) => void;
  playbackStyle?: ReplayPlaybackStyle;
  onPlaybackStyleChange?: (style: ReplayPlaybackStyle) => void;
  timeframe?: ChartTimeframe;
  onTimeframeChange?: (tf: ChartTimeframe) => void;
  symbol?: string;
  onSymbolChange?: (symbol: string) => void;
  availableSymbols?: SymbolOption[];
  replayTime: Date | null;
  candleCount: number;
  followReplay?: boolean;
  onToggleFollowReplay?: () => void;
  onJumpToCurrent?: () => void;
  onOpenJumpDialog: () => void;
  onRandomStart: () => void;
  onActivateBarReplay: () => void;
  onExitReplay: () => void;
  onOpenDashboard?: () => void;
  isSyncingDashboard?: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  isOrderPanelOpen: boolean;
  onToggleOrderPanel: () => void;
  isAiCopilotOpen?: boolean;
  onToggleAiCopilot?: () => void;
  isMartingaleOpen?: boolean;
  onToggleMartingale?: () => void;
  loading: boolean;
  selectionTime?: Date | null;
  onBack?: () => void;
}

export const ReplayControls: React.FC<ReplayControlsProps> = ({
  appMode,
  isPlaying,
  onPlayToggle,
  onStepForward,
  onStepBack,
  onReset,
  speed,
  onSpeedChange,
  playbackStyle = 'tick',
  onPlaybackStyleChange,
  timeframe = 'M1',
  onTimeframeChange,
  symbol = 'XAUUSD',
  onSymbolChange,
  availableSymbols,
  replayTime,
  candleCount,
  followReplay = true,
  onToggleFollowReplay,
  onJumpToCurrent,
  onOpenJumpDialog,
  onRandomStart,
  onActivateBarReplay,
  onExitReplay,
  onOpenDashboard,
  isSyncingDashboard = false,
  isFullscreen,
  onToggleFullscreen,
  isOrderPanelOpen,
  onToggleOrderPanel,
  isAiCopilotOpen = true,
  onToggleAiCopilot,
  isMartingaleOpen = false,
  onToggleMartingale,
  loading,
  selectionTime,
  onBack,
}) => {
  const TFS: ChartTimeframe[] = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1'];

  return (
    <div className="replay-controls-bar bg-white border-2 border-[#121212] px-2.5 py-1.5 select-none w-full min-w-0 max-w-full text-[#121212] shadow-[3px_3px_0px_0px_#121212]">
      <div className="flex flex-wrap items-center justify-between gap-1.5">

        {/* Left: Asset + Timeframe */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onBack && (
            <button
              onClick={onBack}
              title="Kembali"
              className="flex items-center justify-center p-1.5 bg-white border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] hover:bg-[#FFFDEB] text-[#121212] transition-colors mr-1 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            </button>
          )}
          <SymbolPicker
            value={symbol}
            onChange={(s) => onSymbolChange?.(s)}
            symbols={availableSymbols}
            disabled={loading}
          />

          <div className="flex items-center gap-0.5 bg-[#F0F0F0] p-0.5 border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212]">
            {TFS.map((tf) => {
              const active = timeframe === tf;
              return (
                <button
                  key={tf}
                  type="button"
                  disabled={loading}
                  onClick={() => onTimeframeChange?.(tf)}
                  className={`relative px-2 py-0.5 text-xs font-mono font-bold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    active ? 'text-white' : 'text-[#121212] hover:bg-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="bt-tf-active-bg"
                      transition={MICRO_SPRING}
                      className="absolute inset-0 bg-[#121212] shadow-[1px_1px_0px_0px_#121212]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{tf}</span>
                </button>
              );
            })}
          </div>

          {appMode === 'analysis' && (
            <span className="hidden 2xl:inline-flex text-[11px] font-black font-mono uppercase px-2 py-0.5 bg-[#E7F9F0] text-[#059669] border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212]">
              Analysis Mode
            </span>
          )}
          {appMode === 'selecting' && (
            <span className="text-[11px] font-black font-mono uppercase px-2 py-0.5 bg-[#FEF3C7] text-[#D97706] border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] animate-pulse">
              Pilih Titik Awal
            </span>
          )}
          {appMode === 'replay' && (
            <span className="hidden 2xl:inline-flex text-[11px] font-black font-mono uppercase px-2 py-0.5 bg-[#EBF2FF] text-[#1040C0] border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212]">
              Chart Replay
            </span>
          )}

        </div>

        {/* Center: Mode Controls */}
        {appMode === 'analysis' && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={onOpenJumpDialog}
              title="Jump ke Tanggal"
              className="flex items-center gap-1 px-2.5 h-8 bg-white hover:bg-[#FFFDEB] text-[#121212] border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap"
            >
              <Calendar className="w-3.5 h-3.5 text-[#1040C0]" />
              <span className="hidden sm:inline">Jump</span>
            </button>
            <button
              onClick={onRandomStart}
              title="Random Start"
              className="flex items-center gap-1 px-2.5 h-8 bg-white hover:bg-[#FFFDEB] text-[#121212] border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap"
            >
              <Dices className="w-3.5 h-3.5 text-[#D97706]" />
              <span className="hidden sm:inline">Random</span>
            </button>
            <button
              onClick={onActivateBarReplay}
              title="Aktifkan Chart Replay"
              className="flex items-center gap-1 px-2.5 h-8 bg-[#1040C0] hover:bg-[#0D3399] text-white border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap"
            >
              <Video className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Chart Replay</span>
            </button>
          </div>
        )}

        {appMode === 'selecting' && (
          <div className="flex items-center gap-2">
            {selectionTime && (
              <div className="flex items-center gap-1.5 text-[#D97706] text-xs font-mono font-bold bg-[#FEF3C7] px-2.5 py-1 border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212]">
                <MousePointer2 className="w-3.5 h-3.5" />
                <span>{format(selectionTime, 'yyyy-MM-dd HH:mm')}</span>
              </div>
            )}
            <button
              onClick={onExitReplay}
              title="Batal"
              className="flex items-center gap-1.5 px-3 h-8 bg-[#FDECEC] hover:bg-[#DC2626] text-[#DC2626] hover:text-white border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-xs font-black uppercase transition-all cursor-pointer"
            >
              <X className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Batal</span>
            </button>
          </div>
        )}

        {appMode === 'replay' && (
          <div className="flex items-center justify-center gap-1 shrink-0">
            <div className="flex items-center gap-1 text-[#121212] text-[11px] font-mono bg-[#F0F0F0] px-2 py-1 border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212]">
              <Clock className="w-3 h-3 text-[#1040C0] shrink-0" />
              <span className="font-bold whitespace-nowrap">{replayTime ? format(replayTime, 'yyyy-MM-dd HH:mm') : '--:--'}</span>
              <span className="text-[#717182] text-[10px] font-bold hidden 2xl:inline">#{candleCount}</span>
            </div>

            <button
              onClick={onStepBack}
              disabled={loading || candleCount <= 1}
              title="Mundur 1 Candle (Left)"
              className="flex items-center justify-center w-7 h-8 bg-white hover:bg-[#FFFDEB] text-[#121212] disabled:opacity-30 border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            </button>

            <button
              onClick={onPlayToggle}
              disabled={loading}
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              className={`flex items-center justify-center gap-1 px-2.5 h-8 font-black text-[11px] uppercase tracking-wider border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer ${
                isPlaying
                  ? 'bg-[#F59E0B] hover:bg-[#D97706] text-[#121212]'
                  : 'bg-[#059669] hover:bg-[#047857] text-white'
              }`}
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5 fill-current stroke-[2.5]" />
                  <span className="hidden 2xl:inline">Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current stroke-[2.5]" />
                  <span className="hidden 2xl:inline">Play</span>
                </>
              )}
            </button>

            <button
              onClick={onStepForward}
              disabled={loading}
              title="Maju 1 Candle (Right)"
              className="flex items-center justify-center w-7 h-8 bg-[#1040C0] hover:bg-[#0D3399] text-white disabled:opacity-30 border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
            >
              <ChevronRight className="w-4 h-4 stroke-[2.5]" />
            </button>

            <button
              onClick={onReset}
              disabled={loading}
              title="Reset ke Titik Awal"
              className="flex items-center justify-center w-7 h-8 bg-white hover:bg-[#FFFDEB] text-[#121212] border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>

            {onPlaybackStyleChange && (
              <div className="flex items-center gap-0.5 bg-[#F0F0F0] p-0.5 border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212]" title="Mode gerak candle: TICK halus seperti live MT5 atau BAR cepat seperti TradingView">
                {(['tick', 'bar'] as ReplayPlaybackStyle[]).map((st) => {
                  const active = playbackStyle === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onPlaybackStyleChange(st)}
                      className={`relative px-1.5 py-0.5 text-[10px] font-mono font-black uppercase transition-colors cursor-pointer ${
                        active ? 'text-white' : 'text-[#121212] hover:bg-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="bt-style-active-bg"
                          transition={MICRO_SPRING}
                          className={`absolute inset-0 ${st === 'tick' ? 'bg-[#059669]' : 'bg-[#1040C0]'}`}
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{st}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-0.5 bg-[#F0F0F0] p-0.5 border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212]">
              {([1, 2, 5, 10, 25] as ReplaySpeed[]).map((s) => {
                const active = speed === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onSpeedChange(s)}
                    className={`relative px-1.5 py-0.5 text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                      active ? 'text-white' : 'text-[#121212] hover:bg-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="bt-speed-active-bg"
                        transition={MICRO_SPRING}
                        className="absolute inset-0 bg-[#121212]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{s}x</span>
                  </button>
                );
              })}
            </div>

            {onToggleFollowReplay && (
              <button
                onClick={onToggleFollowReplay}
                title={followReplay ? 'Follow Replay: ON' : 'Follow Replay: OFF'}
                className={`flex items-center gap-1 px-2 h-8 border-2 border-[#121212] shadow-[1px_1px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-xs font-black uppercase transition-all cursor-pointer ${
                  followReplay
                    ? 'bg-[#EBF2FF] text-[#1040C0]'
                    : 'bg-white text-[#717182] hover:text-[#121212] hover:bg-[#FFFDEB]'
                }`}
              >
                <LocateFixed className="w-3.5 h-3.5 stroke-[2.5]" />
                <span className="hidden 2xl:inline">Follow</span>
              </button>
            )}

            {!followReplay && onJumpToCurrent && (
              <button
                onClick={onJumpToCurrent}
                title="Jump to Current Candle (J)"
                className="flex items-center gap-1 px-2 h-8 bg-[#FEF3C7] text-[#D97706] border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-xs font-black uppercase transition-all animate-pulse cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5 stroke-[2.5]" />
                <span className="hidden 2xl:inline">Live</span>
              </button>
            )}
          </div>
        )}

        {/* Right: Utility buttons */}
        <div className="flex items-center gap-1 justify-end shrink-0">
          {onToggleMartingale && (
            <button
              onClick={onToggleMartingale}
              title={isMartingaleOpen ? 'Tutup Martingale Simulator' : 'Buka Martingale Simulator (MT5 IDC)'}
              className={`flex items-center gap-1.5 px-2 h-8 border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-xs font-black uppercase transition-all cursor-pointer ${
                isMartingaleOpen
                  ? 'bg-[#089981] text-white'
                  : 'bg-white text-[#121212] hover:bg-[#E7F9F0]'
              }`}
            >
              <Layers className="w-3.5 h-3.5 stroke-[2.5]" />
              <span className="hidden 2xl:inline">Martingale</span>
            </button>
          )}
          {onToggleAiCopilot && (
            <button
              onClick={onToggleAiCopilot}
              title={isAiCopilotOpen ? 'Sembunyikan AI Copilot' : 'Tampilkan AI Copilot'}
              className={`flex items-center gap-1 px-2 h-8 border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-xs font-black uppercase transition-all cursor-pointer ${
                isAiCopilotOpen
                  ? 'bg-[#FFD000] text-[#121212]'
                  : 'bg-white text-[#121212] hover:bg-[#FFFDEB]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 stroke-[2.5] text-[#1040C0]" />
              <span className="hidden 2xl:inline">AI Copilot</span>
              <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
            </button>
          )}

          {appMode === 'replay' && onOpenDashboard && (
            <button
              onClick={onOpenDashboard}
              disabled={isSyncingDashboard}
              title="Sinkronkan & Buka di Dashboard"
              className="flex items-center gap-1 px-2 h-8 bg-[#EBF2FF] hover:bg-[#D6E4FF] text-[#1040C0] border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-xs font-black uppercase transition-all disabled:opacity-50 cursor-pointer"
            >
              <LayoutDashboard className="w-3.5 h-3.5 stroke-[2.5]" />
              <span className="hidden 2xl:inline">{isSyncingDashboard ? 'Syncing...' : 'Dashboard'}</span>
            </button>
          )}
          {appMode === 'replay' && (
            <button
              onClick={onExitReplay}
              title="Keluar dari Chart Replay"
              className="flex items-center gap-1 px-2 h-8 bg-[#FDECEC] hover:bg-[#DC2626] text-[#DC2626] hover:text-white border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none text-xs font-black uppercase transition-all cursor-pointer"
            >
              <X className="w-3.5 h-3.5 stroke-[2.5]" />
              <span className="hidden 2xl:inline">Exit</span>
            </button>
          )}
          <button
            onClick={onToggleOrderPanel}
            title={isOrderPanelOpen ? 'Sembunyikan Order Panel' : 'Tampilkan Order Panel'}
            className={`w-8 h-8 flex items-center justify-center border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer ${
              isOrderPanelOpen
                ? 'bg-[#1040C0] text-white'
                : 'bg-white text-[#121212] hover:bg-[#FFFDEB]'
            }`}
          >
            {isOrderPanelOpen ? <PanelRightClose className="w-4 h-4 stroke-[2.5]" /> : <PanelRightOpen className="w-4 h-4 stroke-[2.5]" />}
          </button>
          <button
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen (F)'}
            className={`w-8 h-8 flex items-center justify-center border-2 border-[#121212] shadow-[2px_2px_0px_0px_#121212] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer ${
              isFullscreen
                ? 'bg-[#F59E0B] text-[#121212]'
                : 'bg-white text-[#121212] hover:bg-[#FFFDEB]'
            }`}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4 stroke-[2.5]" /> : <Maximize2 className="w-4 h-4 stroke-[2.5]" />}
          </button>
        </div>
      </div>
    </div>
  );
};
