import React, { useEffect, useLayoutEffect, useState, useRef } from 'react';
import { WidgetDefinition, WidgetComponentProps } from '../../sdk/types';
import { Volume2, VolumeX, Play, Pause, Settings, Clock, Check } from 'lucide-react';
import { IconButton } from '../../ui';
import { MenuItem, MenuPopover } from '../../ui/MenuPopover';
import { NoiseIcon, RadialVisualizer, TimerRing, type NoiseType, type VisualizerStyle } from './visuals';

const PRESET_MINUTES = [15, 30, 60];
const NOISE_TYPES: NoiseType[] = ['white', 'pink', 'brown'];

const NOISE_LABELS: Record<NoiseType, string> = { white: 'Branco', pink: 'Rosa', brown: 'Marrom' };
const NOISE_HINTS: Record<NoiseType, string> = {
  white: 'Branco: agudo, chiado uniforme',
  pink: 'Rosa: equilibrado, lembra chuva',
  brown: 'Marrom: grave, lembra cachoeira',
};
const VISUALIZER_LABELS: Record<VisualizerStyle, string> = { dots: 'Pontilhado', lines: 'Linhas', none: 'Nenhum' };

const NoiseWidget: React.FC<WidgetComponentProps> = ({ context }) => {
  const [noiseType, setNoiseType] = useState<NoiseType>('white');
  const [volume, setVolume] = useState<number>(50); // 0 to 100
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [visualizer, setVisualizer] = useState<VisualizerStyle>('dots');
  const [showMenu, setShowMenu] = useState<boolean>(false);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // Timer states
  const [isTimerEnabled, setIsTimerEnabled] = useState<boolean>(false);
  const [selectedMinutes, setSelectedMinutes] = useState<number>(15);
  const [customMinutesInput, setCustomMinutesInput] = useState<string>('10');
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const totalSecondsRef = useRef<number>(0);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const isStartingRef = useRef<boolean>(false);
  const timerIntervalRef = useRef<number | null>(null);

  // Palco central: quadrado que cabe no espaço livre (medido).
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState<number>(0);

  // Load saved state
  useEffect(() => {
    async function loadData() {
      const savedType = await context.storage.get<NoiseType>('noiseType', 'white');
      const savedVol = await context.storage.get<number>('volume', 50);
      const savedTimerEnabled = await context.storage.get<boolean>('isTimerEnabled', false);
      const savedMinutes = await context.storage.get<number>('selectedMinutes', 15);
      const savedVisualizer = await context.storage.get<VisualizerStyle>('visualizer', 'dots');

      setNoiseType(savedType && NOISE_TYPES.includes(savedType) ? savedType : 'white');
      setVolume(savedVol !== undefined ? savedVol : 50);
      setIsTimerEnabled(!!savedTimerEnabled);
      setSelectedMinutes(savedMinutes || 15);
      setVisualizer(savedVisualizer && savedVisualizer in VISUALIZER_LABELS ? savedVisualizer : 'dots');
      // O campo personalizado volta com o último valor digitado (ou com o tempo salvo, se não for um dos atalhos).
      const savedCustom = await context.storage.get<number>('customMinutes');
      const custom = savedCustom ?? (savedMinutes && !PRESET_MINUTES.includes(savedMinutes) ? savedMinutes : undefined);
      if (custom) setCustomMinutesInput(String(custom));
    }
    loadData();
  }, [context.storage]);

  useLayoutEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const measure = () => setStageSize(Math.floor(Math.min(element.clientWidth, element.clientHeight)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      clearTimerInterval();
      cleanupAudio();
    };
  }, []);

  const clearTimerInterval = () => {
    if (timerIntervalRef.current !== null) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  };

  const createNoiseBuffer = (ctx: AudioContext, type: NoiseType): AudioBuffer => {
    const bufferSize = 30 * ctx.sampleRate;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (type === 'white') {
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    } else if (type === 'brown') {
      let lastOut = 0.0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = data[i];
        data[i] *= 3.5;
      }
    } else if (type === 'pink') {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
        data[i] *= 0.11;
        b6 = white * 0.115926;
      }
    }

    return buffer;
  };

  const cleanupAudio = () => {
    try {
      sourceNodeRef.current?.stop();
      sourceNodeRef.current?.disconnect();
    } catch { /* already stopped */ }
    try {
      gainNodeRef.current?.disconnect();
      audioCtxRef.current?.close();
    } catch { /* already closed */ }
    sourceNodeRef.current = null;
    gainNodeRef.current = null;
    audioCtxRef.current = null;
    setAnalyser(null);
  };

  const startTimer = (durationMinutes: number) => {
    clearTimerInterval();
    const totalSecs = Math.max(1, Math.round(durationMinutes * 60));
    totalSecondsRef.current = totalSecs;
    setRemainingSeconds(totalSecs);

    let secs = totalSecs;
    timerIntervalRef.current = window.setInterval(() => {
      secs -= 1;
      if (secs <= 0) {
        setRemainingSeconds(0);
        clearTimerInterval();
        stopAudio();
      } else {
        setRemainingSeconds(secs);
      }
    }, 1000);
  };

  const startAudio = async (type: NoiseType, vol: number, timerOn = isTimerEnabled, minutes = selectedMinutes) => {
    if (isStartingRef.current) return;
    isStartingRef.current = true;

    cleanupAudio();

    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtxClass();
      audioCtxRef.current = ctx;

      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const gainNode = ctx.createGain();
      const targetGain = Math.max(0.0001, (vol / 100) * 0.6);
      gainNode.gain.setValueAtTime(0.0001, ctx.currentTime);
      gainNode.gain.linearRampToValueAtTime(targetGain, ctx.currentTime + 0.3);
      gainNodeRef.current = gainNode;

      const buffer = createNoiseBuffer(ctx, type);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gainNode);
      gainNode.connect(ctx.destination);
      // A animação lê o som antes do volume: o desenho não some com o volume baixo.
      if (typeof ctx.createAnalyser === 'function') {
        const node = ctx.createAnalyser();
        node.fftSize = 2048;
        source.connect(node);
        setAnalyser(node);
      }
      source.start(0);
      sourceNodeRef.current = source;

      setIsPlaying(true);

      if (timerOn) {
        startTimer(minutes);
      } else {
        clearTimerInterval();
        setRemainingSeconds(null);
      }
    } catch (err) {
      console.error('[NoiseWidget] Error starting audio:', err);
      cleanupAudio();
      clearTimerInterval();
      setIsPlaying(false);
      setRemainingSeconds(null);
    } finally {
      isStartingRef.current = false;
    }
  };

  const stopAudio = () => {
    clearTimerInterval();
    setRemainingSeconds(null);

    if (!gainNodeRef.current || !audioCtxRef.current) {
      setIsPlaying(false);
      return;
    }

    try {
      const ctx = audioCtxRef.current;
      const gain = gainNodeRef.current;
      const currentVal = Math.max(0.0001, gain.gain.value);
      gain.gain.setValueAtTime(currentVal, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.2);
    } catch { /* ignore */ }

    setIsPlaying(false);
    setTimeout(() => {
      cleanupAudio();
    }, 220);
  };

  const togglePlay = async () => {
    if (isPlaying) {
      stopAudio();
    } else {
      await startAudio(noiseType, volume);
    }
  };

  const handleTypeChange = async (type: NoiseType) => {
    if (type === noiseType) return;
    setNoiseType(type);
    await context.storage.set('noiseType', type);
    if (isPlaying) {
      stopAudio();
      setTimeout(() => startAudio(type, volume), 300);
    }
  };

  const handleVolumeChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseInt(e.target.value);
    setVolume(val);
    await context.storage.set('volume', val);

    if (gainNodeRef.current && audioCtxRef.current) {
      const targetGain = Math.max(0.0001, (val / 100) * 0.6);
      gainNodeRef.current.gain.setValueAtTime(targetGain, audioCtxRef.current.currentTime);
    }
  };

  /** `null` = sem temporizador (contínuo); número = minutos. */
  const chooseTimer = async (minutes: number | null) => {
    const enabled = minutes !== null;
    setIsTimerEnabled(enabled);
    await context.storage.set('isTimerEnabled', enabled);
    if (minutes !== null) {
      setSelectedMinutes(minutes);
      await context.storage.set('selectedMinutes', minutes);
    }
    if (!isPlaying) return;
    if (minutes !== null) {
      startTimer(minutes);
    } else {
      clearTimerInterval();
      setRemainingSeconds(null);
    }
  };

  const handleCustomMinutesChange = (val: string) => {
    setCustomMinutesInput(val);
    const parsed = parseInt(val, 10);
    if (!isNaN(parsed) && parsed > 0 && parsed <= 600) {
      void chooseTimer(parsed);
      void context.storage.set('customMinutes', parsed);
    }
  };

  const chooseVisualizer = async (style: VisualizerStyle) => {
    setVisualizer(style);
    setShowMenu(false);
    await context.storage.set('visualizer', style);
  };

  const formatTimerDisplay = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Compacto: só ícones nos tipos de ruído; expandido: ícone + nome.
  const isExpanded = context.dimensions.width >= 300;
  const playSize = stageSize > 0 && stageSize < 130 ? 42 : 52;
  const ringRadius = playSize / 2 + 5;
  const timerRunning = isPlaying && isTimerEnabled && remainingSeconds !== null;
  const isCustomSelected = isTimerEnabled && !PRESET_MINUTES.includes(selectedMinutes);

  const chipStyle = (on: boolean): React.CSSProperties => ({
    background: on ? 'var(--widget-accent-soft)' : 'transparent',
    color: on ? 'var(--widget-accent)' : 'var(--app-muted)',
    border: `1px solid ${on ? 'var(--widget-accent-border)' : 'var(--app-border)'}`,
    borderRadius: '999px',
    padding: '1px 8px',
    fontSize: '10px',
    fontWeight: 600,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    lineHeight: '16px',
  });

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        color: 'var(--app-text)',
        gap: '6px',
        fontSize: '12px',
        overflow: 'hidden',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: '6px' }}>
        {/* Tipos de ruído */}
        <div role="radiogroup" aria-label="Tipo de ruído" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '4px', flexShrink: 0 }}>
          {NOISE_TYPES.map((type) => {
            const on = noiseType === type;
            return (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={NOISE_LABELS[type]}
                title={NOISE_HINTS[type]}
                onClick={() => void handleTypeChange(type)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: isExpanded ? '5px 8px' : '6px',
                  borderRadius: 'var(--radius-md)',
                  border: `1px solid ${on ? 'var(--widget-accent-border)' : 'var(--app-border)'}`,
                  background: on ? 'var(--widget-accent-soft)' : 'transparent',
                  color: on ? 'var(--widget-accent)' : 'var(--app-muted)',
                  cursor: 'pointer',
                  fontSize: '11px',
                  fontWeight: 600,
                  fontFamily: 'inherit',
                }}
              >
                <NoiseIcon type={type} size={14} />
                {isExpanded && <span>{NOISE_LABELS[type]}</span>}
              </button>
            );
          })}
        </div>

        {/* Palco: animação + temporizador + Play */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
          <div ref={stageRef} style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ position: 'relative', width: stageSize || 'auto', height: stageSize || 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <RadialVisualizer analyser={analyser} playing={isPlaying} style={visualizer} size={stageSize} innerRadius={ringRadius + 3} />
              {timerRunning && stageSize > 0 && (
                <TimerRing size={stageSize} radius={ringRadius} fraction={remainingSeconds! / (totalSecondsRef.current || 1)} />
              )}
              <button
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pausar ruído' : 'Tocar ruído'}
                title={isPlaying ? 'Pausar ruído' : 'Tocar ruído'}
                style={{
                  position: 'relative',
                  width: `${playSize}px`,
                  height: `${playSize}px`,
                  borderRadius: '50%',
                  background: isPlaying ? 'var(--widget-accent-strong)' : 'var(--widget-accent-soft)',
                  border: isPlaying ? 'none' : '1px solid var(--widget-accent-border)',
                  color: isPlaying ? 'var(--app-on-accent)' : 'var(--widget-accent)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'background 0.3s ease',
                  flexShrink: 0,
                }}
              >
                {isPlaying ? <Pause size={playSize * 0.42} /> : <Play size={playSize * 0.42} style={{ marginLeft: '3px' }} />}
              </button>
            </div>
          </div>
          <div style={{ fontSize: '10px', color: 'var(--app-muted)', whiteSpace: 'nowrap', minHeight: '14px' }}>
            {NOISE_LABELS[noiseType]}
            {timerRunning && (
              <span style={{ color: 'var(--widget-accent)', fontWeight: 700 }}> · {formatTimerDisplay(remainingSeconds!)}</span>
            )}
          </div>
        </div>

        {/* Volume vertical */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px', flexShrink: 0, minHeight: 0 }}>
          {volume === 0 ? <VolumeX size={14} color="var(--app-muted)" /> : <Volume2 size={14} color="var(--widget-accent)" />}
          <input
            type="range"
            aria-label="Volume"
            aria-orientation="vertical"
            min="0"
            max="100"
            value={volume}
            onChange={handleVolumeChange}
            {...({ orient: 'vertical' } as Record<string, string>)}
            style={{
              writingMode: 'vertical-lr',
              direction: 'rtl',
              width: '18px',
              flex: 1,
              maxHeight: '140px',
              minHeight: '40px',
              accentColor: 'var(--widget-accent)',
              cursor: 'pointer',
              margin: 0,
            }}
          />
          <span style={{ fontSize: '10px', color: 'var(--app-muted)' }}>{volume}%</span>
        </div>
      </div>

      {/* Rodapé: temporizador + personalização */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', justifyContent: 'center', flexShrink: 0 }}>
        <Clock size={12} color="var(--app-muted)" aria-hidden />
        <button type="button" aria-pressed={!isTimerEnabled} title="Contínuo, sem temporizador" aria-label="Sem temporizador" onClick={() => void chooseTimer(null)} style={chipStyle(!isTimerEnabled)}>
          ∞
        </button>
        {PRESET_MINUTES.map((mins) => (
          <button
            key={mins}
            type="button"
            aria-pressed={isTimerEnabled && selectedMinutes === mins}
            aria-label={`${mins} min`}
            title={`Desligar após ${mins} minutos`}
            onClick={() => void chooseTimer(mins)}
            style={chipStyle(isTimerEnabled && selectedMinutes === mins)}
          >
            {mins}
          </button>
        ))}
        <input
          type="number"
          aria-label="Minutos personalizados"
          title="Minutos personalizados"
          min="1"
          max="600"
          value={customMinutesInput}
          onChange={(e) => handleCustomMinutesChange(e.target.value)}
          onFocus={() => {
            const parsed = parseInt(customMinutesInput, 10);
            if (!isCustomSelected && parsed > 0) void chooseTimer(parsed);
          }}
          style={{
            ...chipStyle(isCustomSelected),
            width: '44px',
            padding: '1px 4px',
            textAlign: 'center',
            fontFamily: 'inherit',
            cursor: 'text',
          }}
        />
        <IconButton
          ref={menuButtonRef}
          label="Personalizar animação"
          icon={<Settings size={12} />}
          active={showMenu}
          onClick={() => setShowMenu((open) => !open)}
          style={{ marginLeft: '2px' }}
        />
        <MenuPopover anchorRef={menuButtonRef} open={showMenu} onClose={() => setShowMenu(false)} label="Animação" width={170}>
          {(Object.keys(VISUALIZER_LABELS) as VisualizerStyle[]).map((style) => (
            <MenuItem key={style} onSelect={() => void chooseVisualizer(style)}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ width: '12px', display: 'inline-flex' }}>{visualizer === style && <Check size={12} />}</span>
                {VISUALIZER_LABELS[style]}
              </span>
            </MenuItem>
          ))}
        </MenuPopover>
      </div>
    </div>
  );
};

export const noiseWidget: WidgetDefinition = {
  manifest: {
    id: 'noise',
    name: 'Gerador de Ruído',
    version: '1.4.0',
    description: 'Ruído branco, rosa e marrom com animação radial do som, volume vertical e temporizador.',
    icon: 'Radio',
    author: 'Dashboard Core',
    status: 'stable',
    defaultSize: { w: 3, h: 3 },
    minSize: { w: 2, h: 3 },
    maxSize: { w: 6, h: 5 },
    requiresAgent: false,
  },
  component: NoiseWidget,
};
