import { useState } from 'react';
import {
  BarChart3,
  Captions,
  Megaphone,
  Mic,
  MicOff,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Target,
  Timer,
  Trash2,
  Trophy,
} from 'lucide-react';
import {
  CaptionStyleId,
  LiveCaptionsConfig,
  StreamTickerNetwork,
  StreamWidgetsConfig,
} from '../types/studio';
import { computeGoalProgress, computeKdRatio, computePollBreakdown } from '../utils/studioProFeatures';
import { formatCountdownTimer } from '../utils/studioV26Features';

interface WidgetsCaptionsDockProps {
  captions: LiveCaptionsConfig;
  liveCaptionText: string;
  speechListening: boolean;
  speechSupported: boolean;
  recordedCuesCount: number;
  widgets: StreamWidgetsConfig;
  onUpdateCaptions: (patch: Partial<LiveCaptionsConfig>) => void;
  onSendManualCaption: (text: string) => void;
  onClearCaption: () => void;
  onUpdateWidgets: (next: StreamWidgetsConfig) => void;
}

export function WidgetsCaptionsDock({
  captions,
  liveCaptionText,
  speechListening,
  speechSupported,
  recordedCuesCount,
  widgets,
  onUpdateCaptions,
  onSendManualCaption,
  onClearCaption,
  onUpdateWidgets,
}: WidgetsCaptionsDockProps) {
  const [manualLine, setManualLine] = useState('');

  const goalInfo = computeGoalProgress(widgets.goal.current, widgets.goal.target);
  const pollBreakdown = computePollBreakdown(widgets.poll.options);
  const kdRatio = computeKdRatio(widgets.counter.kills, widgets.counter.deaths);

  return (
    <div className="p-4 space-y-5 overflow-y-auto h-full">
      {/* 1. Real-Time Live Captions + .SRT Export */}
      <section className="space-y-3" data-testid="live-captions-panel">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Captions className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#FAFAFA]">Live Captions &amp; .SRT</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={captions.enabled}
            data-testid="toggle-live-captions-btn"
            onClick={() => onUpdateCaptions({ enabled: !captions.enabled })}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              captions.enabled ? 'bg-[#38BDF8]' : 'bg-[#27272A]'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                captions.enabled ? 'translate-x-4' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#A1A1AA]">
          <span className="inline-flex items-center gap-1.5">
            {speechListening ? (
              <>
                <Mic className="w-3 h-3 text-[#34D399]" aria-hidden="true" />
                <span className="text-[#34D399]">Listening live via mic</span>
              </>
            ) : (
              <>
                <MicOff className="w-3 h-3 text-[#71717A]" aria-hidden="true" />
                <span>
                  {speechSupported
                    ? 'Enable to transcribe speech live'
                    : 'Manual caption line ready'}
                </span>
              </>
            )}
          </span>
          {recordedCuesCount > 0 && (
            <span className="font-mono text-[10px] text-[#38BDF8]">
              {recordedCuesCount} .SRT cues
            </span>
          )}
        </div>

        {/* Caption Style Selector */}
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'cinematic', label: 'Cinematic' },
              { id: 'shorts-pop', label: 'Shorts Pop' },
              { id: 'minimal-pill', label: 'Minimal' },
            ] as { id: CaptionStyleId; label: string }[]
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => onUpdateCaptions({ style: st.id })}
              className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                captions.style === st.id
                  ? 'bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#FAFAFA]'
                  : 'bg-[#111115] border-white/[0.07] text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        {/* Quick Live Test / Manual Subtitle Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!manualLine.trim()) return;
            if (!captions.enabled) onUpdateCaptions({ enabled: true });
            onSendManualCaption(manualLine.trim());
            setManualLine('');
          }}
          className="flex gap-1.5"
        >
          <input
            type="text"
            value={manualLine}
            onChange={(e) => setManualLine(e.target.value)}
            placeholder="Test or push live caption line..."
            data-testid="manual-caption-input"
            maxLength={120}
            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.09] text-xs text-[#FAFAFA] placeholder:text-[#52525B] focus:outline-none focus:border-white/25"
          />
          <button
            type="submit"
            data-testid="push-caption-btn"
            className="px-2.5 py-1.5 rounded-lg bg-[#18181D] hover:bg-[#222229] border border-white/[0.1] text-xs font-medium text-[#FAFAFA] shrink-0"
          >
            Show
          </button>
        </form>

        {liveCaptionText && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0D0D10] border border-white/[0.06] px-2.5 py-1.5 text-[11px]">
            <span className="text-[#D4D4D8] truncate">&ldquo;{liveCaptionText}&rdquo;</span>
            <button
              type="button"
              onClick={onClearCaption}
              className="text-[10px] text-[#71717A] hover:text-[#FAFAFA] shrink-0"
            >
              Clear
            </button>
          </div>
        )}
      </section>

      <div className="border-t border-white/[0.06]" />

      {/* 2. Goal Progress Bar Widget */}
      <section className="space-y-2.5" data-testid="widget-goal-panel">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5 text-[#FB7185]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#FAFAFA]">Goal Progress Bar</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={widgets.goal.enabled}
            data-testid="toggle-widget-goal-btn"
            onClick={() =>
              onUpdateWidgets({
                ...widgets,
                goal: { ...widgets.goal, enabled: !widgets.goal.enabled },
              })
            }
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              widgets.goal.enabled ? 'bg-[#E11D48]' : 'bg-[#27272A]'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                widgets.goal.enabled ? 'translate-x-4' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <input
          type="text"
          value={widgets.goal.label}
          onChange={(e) =>
            onUpdateWidgets({
              ...widgets,
              goal: { ...widgets.goal, label: e.target.value },
            })
          }
          maxLength={36}
          aria-label="Goal widget title"
          className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.08] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/25"
        />

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                onUpdateWidgets({
                  ...widgets,
                  goal: { ...widgets.goal, current: Math.max(0, widgets.goal.current - 1) },
                })
              }
              aria-label="Decrement goal progress"
              className="p-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.08] text-[#FAFAFA]"
            >
              <Minus className="w-3 h-3" />
            </button>
            <span className="px-2 font-mono text-xs text-[#FAFAFA]">{goalInfo.label}</span>
            <button
              type="button"
              onClick={() =>
                onUpdateWidgets({
                  ...widgets,
                  goal: { ...widgets.goal, current: widgets.goal.current + 1 },
                })
              }
              aria-label="Increment goal progress"
              className="p-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.08] text-[#FAFAFA]"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          <input
            type="number"
            min={1}
            max={100000}
            value={widgets.goal.target}
            onChange={(e) =>
              onUpdateWidgets({
                ...widgets,
                goal: {
                  ...widgets.goal,
                  target: Math.max(1, Number.parseInt(e.target.value, 10) || 100),
                },
              })
            }
            aria-label="Goal target count"
            className="w-16 px-2 py-1 rounded-lg bg-[#0D0D10] border border-white/[0.08] font-mono text-xs text-[#FAFAFA] text-right focus:outline-none"
          />
        </div>
      </section>

      <div className="border-t border-white/[0.06]" />

      {/* 3. Session Win / Kill / Death Counter */}
      <section className="space-y-2.5" data-testid="widget-counter-panel">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#FAFAFA]">Win &amp; K/D Counter</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateWidgets({
                  ...widgets,
                  counter: { ...widgets.counter, wins: 0, kills: 0, deaths: 0 },
                })
              }
              title="Reset session counter"
              aria-label="Reset session counter"
              className="p-1 rounded text-[#71717A] hover:text-[#FAFAFA]"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={widgets.counter.enabled}
              data-testid="toggle-widget-counter-btn"
              onClick={() =>
                onUpdateWidgets({
                  ...widgets,
                  counter: { ...widgets.counter, enabled: !widgets.counter.enabled },
                })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                widgets.counter.enabled ? 'bg-[#10B981]' : 'bg-[#27272A]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                  widgets.counter.enabled ? 'translate-x-4' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { key: 'wins', label: 'Wins', val: widgets.counter.wins, color: 'text-[#34D399]' },
              { key: 'kills', label: 'Kills', val: widgets.counter.kills, color: 'text-[#FAFAFA]' },
              { key: 'deaths', label: 'Deaths', val: widgets.counter.deaths, color: 'text-[#FB7185]' },
            ] as const
          ).map((stat) => (
            <button
              key={stat.key}
              type="button"
              onClick={() =>
                onUpdateWidgets({
                  ...widgets,
                  counter: { ...widgets.counter, [stat.key]: stat.val + 1 },
                })
              }
              className="rounded-xl bg-[#111115] hover:bg-[#1A1A20] border border-white/[0.08] p-2 text-center transition-colors"
            >
              <div className={`font-mono text-sm font-bold ${stat.color}`}>{stat.val}</div>
              <div className="text-[10px] text-[#71717A]">+1 {stat.label}</div>
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono text-[#71717A]">
          <span>Hotkeys: Alt+W / Alt+K / Alt+D</span>
          <span className="text-[#FDE047]">K/D {kdRatio}</span>
        </div>
      </section>

      <div className="border-t border-white/[0.06]" />

      {/* 4. Live Audience Poll Widget */}
      <section className="space-y-2.5" data-testid="widget-poll-panel">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-[#60A5FA]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#FAFAFA]">Live Audience Poll</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateWidgets({
                  ...widgets,
                  poll: {
                    ...widgets.poll,
                    options: widgets.poll.options.map((o) => ({ ...o, votes: 0 })),
                  },
                })
              }
              aria-label="Reset poll votes"
              className="p-1 rounded text-[#71717A] hover:text-[#FAFAFA]"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={widgets.poll.enabled}
              data-testid="toggle-widget-poll-btn"
              onClick={() =>
                onUpdateWidgets({
                  ...widgets,
                  poll: { ...widgets.poll, enabled: !widgets.poll.enabled },
                })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                widgets.poll.enabled ? 'bg-[#3B82F6]' : 'bg-[#27272A]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                  widgets.poll.enabled ? 'translate-x-4' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        <input
          type="text"
          value={widgets.poll.question}
          onChange={(e) =>
            onUpdateWidgets({
              ...widgets,
              poll: { ...widgets.poll, question: e.target.value },
            })
          }
          maxLength={44}
          aria-label="Poll question"
          className="w-full px-2.5 py-1.5 rounded-lg bg-[#0D0D10] border border-white/[0.08] text-xs text-[#FAFAFA] focus:outline-none focus:border-white/25"
        />

        <div className="space-y-1.5">
          {pollBreakdown.map((opt) => (
            <div key={opt.id} className="flex items-center gap-1.5">
              <input
                type="text"
                value={opt.label}
                onChange={(e) =>
                  onUpdateWidgets({
                    ...widgets,
                    poll: {
                      ...widgets.poll,
                      options: widgets.poll.options.map((o) =>
                        o.id === opt.id ? { ...o, label: e.target.value } : o
                      ),
                    },
                  })
                }
                maxLength={24}
                aria-label={`Poll option ${opt.label}`}
                className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-[#0D0D10] border border-white/[0.07] text-xs text-[#FAFAFA] focus:outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  onUpdateWidgets({
                    ...widgets,
                    poll: {
                      ...widgets.poll,
                      options: widgets.poll.options.map((o) =>
                        o.id === opt.id ? { ...o, votes: o.votes + 1 } : o
                      ),
                    },
                  })
                }
                className="px-2 py-1 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.08] font-mono text-[11px] text-[#E4E4E7] shrink-0"
              >
                +1 ({opt.pct}%)
              </button>
            </div>
          ))}
        </div>
      </section>

      <div className="border-t border-white/[0.06]" />

      {/* 5. Interactive Countdown / Break Timer Widget */}
      <section className="space-y-2.5" data-testid="widget-timer-panel">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Timer className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#FAFAFA]">Countdown / Break Timer</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={widgets.timer.enabled}
            data-testid="toggle-widget-timer-btn"
            onClick={() =>
              onUpdateWidgets({
                ...widgets,
                timer: { ...widgets.timer, enabled: !widgets.timer.enabled },
              })
            }
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              widgets.timer.enabled ? 'bg-[#38BDF8]' : 'bg-[#27272A]'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                widgets.timer.enabled ? 'translate-x-4' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0D0D10] border border-white/[0.08] px-3 py-2">
          <span
            data-testid="widget-timer-readout"
            className="font-mono text-base font-bold text-[#FAFAFA]"
          >
            {formatCountdownTimer(widgets.timer.remainingSec)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="widget-timer-start-pause"
              onClick={() =>
                onUpdateWidgets({
                  ...widgets,
                  timer: {
                    ...widgets.timer,
                    enabled: true,
                    running: !widgets.timer.running,
                    remainingSec:
                      widgets.timer.remainingSec <= 0
                        ? widgets.timer.durationSec
                        : widgets.timer.remainingSec,
                  },
                })
              }
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                widgets.timer.running
                  ? 'bg-amber-500/20 border border-amber-400/40 text-amber-200'
                  : 'bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[#7DD3FC]'
              }`}
            >
              {widgets.timer.running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{widgets.timer.running ? 'Pause' : 'Start'}</span>
            </button>
            <button
              type="button"
              aria-label="Reset countdown timer"
              onClick={() =>
                onUpdateWidgets({
                  ...widgets,
                  timer: {
                    ...widgets.timer,
                    running: false,
                    remainingSec: widgets.timer.durationSec,
                  },
                })
              }
              className="p-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA]"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-1">
          {[
            { sec: 120, label: '2:00' },
            { sec: 300, label: '5:00' },
            { sec: 600, label: '10:00' },
            { sec: 900, label: '15:00' },
          ].map((preset) => (
            <button
              key={preset.sec}
              type="button"
              onClick={() =>
                onUpdateWidgets({
                  ...widgets,
                  timer: {
                    ...widgets.timer,
                    durationSec: preset.sec,
                    remainingSec: preset.sec,
                    running: false,
                  },
                })
              }
              className={`py-1 rounded-lg font-mono text-[11px] border transition-colors ${
                widgets.timer.durationSec === preset.sec
                  ? 'bg-white/[0.1] border-white/25 text-[#FAFAFA]'
                  : 'bg-[#0D0D10] border-white/[0.07] text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="text"
            value={widgets.timer.label}
            onChange={(e) =>
              onUpdateWidgets({
                ...widgets,
                timer: { ...widgets.timer, label: e.target.value },
              })
            }
            maxLength={24}
            placeholder="STARTING SOON"
            aria-label="Countdown timer label"
            className="px-2 py-1 rounded-lg bg-[#0D0D10] border border-white/[0.08] text-[11px] text-[#FAFAFA] focus:outline-none"
          />
          <input
            type="text"
            value={widgets.timer.endMessage}
            onChange={(e) =>
              onUpdateWidgets({
                ...widgets,
                timer: { ...widgets.timer, endMessage: e.target.value },
              })
            }
            maxLength={22}
            placeholder="WE ARE LIVE!"
            aria-label="Countdown timer end message"
            className="px-2 py-1 rounded-lg bg-[#0D0D10] border border-white/[0.08] text-[11px] text-[#FAFAFA] focus:outline-none"
          />
        </div>
      </section>

      <div className="border-t border-white/[0.06]" />

      {/* 6. Socials & Sponsor Scrolling Ticker */}
      <section className="space-y-2.5 pb-4" data-testid="widget-ticker-panel">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Megaphone className="w-3.5 h-3.5 text-[#F59E0B]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#FAFAFA]">Socials &amp; Sponsor Ticker</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={widgets.ticker.enabled}
            data-testid="toggle-widget-ticker-btn"
            onClick={() =>
              onUpdateWidgets({
                ...widgets,
                ticker: { ...widgets.ticker, enabled: !widgets.ticker.enabled },
              })
            }
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              widgets.ticker.enabled ? 'bg-[#F59E0B]' : 'bg-[#27272A]'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                widgets.ticker.enabled ? 'translate-x-4' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {(['bottom', 'top'] as const).map((pos) => (
            <button
              key={pos}
              type="button"
              onClick={() =>
                onUpdateWidgets({
                  ...widgets,
                  ticker: { ...widgets.ticker, position: pos },
                })
              }
              className={`py-1 rounded-lg text-[11px] font-medium capitalize border transition-colors ${
                widgets.ticker.position === pos
                  ? 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#FAFAFA]'
                  : 'bg-[#0D0D10] border-white/[0.07] text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              {pos} Bar
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          {widgets.ticker.items.map((item) => (
            <div key={item.id} className="flex items-center gap-1">
              <select
                value={item.network}
                aria-label="Ticker network"
                onChange={(e) =>
                  onUpdateWidgets({
                    ...widgets,
                    ticker: {
                      ...widgets.ticker,
                      items: widgets.ticker.items.map((it) =>
                        it.id === item.id
                          ? { ...it, network: e.target.value as StreamTickerNetwork }
                          : it
                      ),
                    },
                  })
                }
                className="w-20 px-1.5 py-1 rounded-lg bg-[#0D0D10] border border-white/[0.08] text-[10px] font-mono text-[#D4D4D8] focus:outline-none shrink-0"
              >
                <option value="youtube">YT</option>
                <option value="twitch">Twitch</option>
                <option value="discord">Discord</option>
                <option value="x">X</option>
                <option value="sponsor">Sponsor</option>
              </select>
              <input
                type="text"
                value={item.handle}
                onChange={(e) =>
                  onUpdateWidgets({
                    ...widgets,
                    ticker: {
                      ...widgets.ticker,
                      items: widgets.ticker.items.map((it) =>
                        it.id === item.id ? { ...it, handle: e.target.value } : it
                      ),
                    },
                  })
                }
                maxLength={48}
                aria-label="Ticker handle or sponsor message"
                className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-[#0D0D10] border border-white/[0.08] text-[11px] text-[#FAFAFA] focus:outline-none"
              />
              {widgets.ticker.items.length > 1 && (
                <button
                  type="button"
                  aria-label="Remove ticker item"
                  onClick={() =>
                    onUpdateWidgets({
                      ...widgets,
                      ticker: {
                        ...widgets.ticker,
                        items: widgets.ticker.items.filter((it) => it.id !== item.id),
                      },
                    })
                  }
                  className="p-1 rounded text-[#71717A] hover:text-[#FB7185] shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() =>
            onUpdateWidgets({
              ...widgets,
              ticker: {
                ...widgets.ticker,
                items: [
                  ...widgets.ticker.items,
                  {
                    id: `tick-${Date.now().toString(36)}`,
                    network: 'sponsor',
                    handle: 'New Social or Sponsor Callout',
                  },
                ],
              },
            })
          }
          className="w-full py-1.5 rounded-lg bg-[#16161B] hover:bg-[#222229] border border-white/[0.08] text-[11px] font-medium text-[#D4D4D8]"
        >
          + Add Ticker Item
        </button>
      </section>
    </div>
  );
}
