/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Square,
  Download,
  Trash2,
  Sparkles,
  History,
  Loader2,
  Volume1,
  Eraser,
  Pencil,
  Check
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// --- Types ---
interface AudioEntry {
  id: string;
  label: string;
  text: string;
  voice: string;
  accent: string;
  style: string;
  speed: number;
  pitch: number;
  emotion: number;
  date: string;
  duration: string;
  audioUrl: string;
  format: string;
}

interface Voice {
  id: string;
  name: string;
  gender: 'male' | 'female';
  geminiVoice: string;
}

const VOICES: Voice[] = [
  { id: 'hombre-1', name: 'Hombre 1 natural',   gender: 'male',   geminiVoice: 'Fenrir' },
  { id: 'hombre-2', name: 'Hombre 2 comercial', gender: 'male',   geminiVoice: 'Charon' },
  { id: 'hombre-3', name: 'Hombre 3 joven',     gender: 'male',   geminiVoice: 'Puck' },
  { id: 'hombre-4', name: 'Hombre 4 grave',     gender: 'male',   geminiVoice: 'Orus' },
  { id: 'hombre-5', name: 'Hombre 5 narrador',  gender: 'male',   geminiVoice: 'Achird' },
  { id: 'mujer-1',  name: 'Mujer 1 natural',    gender: 'female', geminiVoice: 'Kore' },
  { id: 'mujer-2',  name: 'Mujer 2 comercial',  gender: 'female', geminiVoice: 'Zephyr' },
  { id: 'mujer-3',  name: 'Mujer 3 joven',      gender: 'female', geminiVoice: 'Leda' },
  { id: 'mujer-4',  name: 'Mujer 4 cálida',     gender: 'female', geminiVoice: 'Aoede' },
  { id: 'mujer-5',  name: 'Mujer 5 narradora',  gender: 'female', geminiVoice: 'Sulafat' },
];

const ACCENTS = [
  { group: 'COLOMBIA', options: ['Colombiano neutro', 'Colombiano paisa', 'Caleño / Vallecaucano (Marcado)', 'Colombiano rolo', 'Colombiano costeño'] },
  { group: 'LATAM / HISPANO', options: ['España', 'México', 'Argentina', 'Chile', 'Perú', 'Venezuela'] },
  { group: 'INGLÉS', options: ['American English neutral', 'American English warm B2B', 'American English narrator', 'British English RP', 'British English warm', 'Australian English', 'Canadian English'] }
];

const STYLES = [
  'Natural', 'Persuasivo ventas', 'Entusiasta comercial', 'Storytelling emocional', 
  'Urgencia oferta', 'Amigable cercano', 'Energético publicitario', 
  'Suave confiable', 'Susurrado íntimo', 'Narrador profesional'
];

export default function App() {
  // --- State ---
  const [text, setText] = useState("Hola, hoy te traigo una oportunidad que puede cambiar tu negocio [pausa] descubre cómo automatizar tus ventas con inteligencia artificial.");
  const [selectedVoice, setSelectedVoice] = useState('mujer-1');
  const [selectedAccent, setSelectedAccent] = useState('Colombiano neutro');
  const [selectedStyle, setSelectedStyle] = useState('Persuasivo ventas');
  const [speed, setSpeed] = useState(1.0);
  const [pitch, setPitch] = useState(0);
  const [emotion, setEmotion] = useState(50);
  const [format, setFormat] = useState('mp3');
  const [history, setHistory] = useState<AudioEntry[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [currentAudio, setCurrentAudio] = useState<string | null>(null);
  const [showScriptGen, setShowScriptGen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  
  // Script Gen Form
  const [scriptProduct, setScriptProduct] = useState('');
  const [scriptAudience, setScriptAudience] = useState('');
  const [scriptDuration, setScriptDuration] = useState('30 segundos');
  const [scriptStyle, setScriptStyle] = useState('Persuasivo');
  const [scriptDescription, setScriptDescription] = useState('');
  const [scriptMode, setScriptMode] = useState<'mono' | 'dialog'>('mono');

  // Dialog mode
  const [isDialogMode, setIsDialogMode] = useState(false);
  const [selectedVoice2, setSelectedVoice2] = useState('hombre-1');

  const audioRef = useRef<HTMLAudioElement | null>(null);

  // --- Effects ---
  useEffect(() => {
    const savedHistory = localStorage.getItem('marbvoice_history');
    if (savedHistory) {
      setHistory(JSON.parse(savedHistory));
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('marbvoice_history', JSON.stringify(history.slice(0, 20)));
  }, [history]);

  // --- Audio Utils ---
  const pcmToWav = (pcmBase64: string, sampleRate: number = 24000) => {
    const binaryString = atob(pcmBase64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    const wavHeader = new ArrayBuffer(44);
    const view = new DataView(wavHeader);

    // RIFF identifier
    view.setUint32(0, 0x52494646, false); // "RIFF"
    // file length
    view.setUint32(4, 36 + len, true);
    // RIFF type
    view.setUint32(8, 0x57415645, false); // "WAVE"
    // format chunk identifier
    view.setUint32(12, 0x666d7420, false); // "fmt "
    // format chunk length
    view.setUint32(16, 16, true);
    // sample format (raw)
    view.setUint16(20, 1, true); // PCM
    // channel count
    view.setUint16(22, 1, true); // Mono
    // sample rate
    view.setUint32(24, sampleRate, true);
    // byte rate (sample rate * block align)
    view.setUint32(28, sampleRate * 2, true);
    // block align (channel count * bytes per sample)
    view.setUint16(32, 2, true);
    // bits per sample
    view.setUint16(34, 16, true);
    // data chunk identifier
    view.setUint32(36, 0x64617461, false); // "data"
    // data chunk length
    view.setUint32(40, len, true);

    const blob = new Blob([wavHeader, bytes], { type: 'audio/wav' });
    return URL.createObjectURL(blob);
  };

  // --- Handlers ---
  const handleGenerate = async () => {
    if (!text.trim()) return;
    setIsGenerating(true);
    try {
      const voiceObj = VOICES.find(v => v.id === selectedVoice) || VOICES[5];
      const voiceObj2 = VOICES.find(v => v.id === selectedVoice2) || VOICES[0];

      const res = await fetch('/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text, voice: selectedVoice, voice2: selectedVoice2,
          accent: selectedAccent, style: selectedStyle,
          speed, pitch, emotion,
          dialogMode: isDialogMode,
        }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);

      const audioUrl = pcmToWav(data.audio);
      setCurrentAudio(audioUrl);

      const newEntry: AudioEntry = {
        id: Date.now().toString(),
        label: '',
        text: text.substring(0, 50) + (text.length > 50 ? '...' : ''),
        voice: isDialogMode ? `${voiceObj.name} + ${voiceObj2.name}` : voiceObj.name,
        accent: selectedAccent,
        style: selectedStyle,
        speed,
        pitch,
        emotion,
        date: new Date().toLocaleString(),
        duration: '0:00',
        audioUrl,
        format: 'wav',
      };
      setHistory([newEntry, ...history]);
    } catch (error: any) {
      console.error("Error generating audio:", error);
      alert(error.message || "Error al generar la voz.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleStop = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  };

  const handleDownload = (url: string, name: string) => {
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name}.${format}`;
    link.click();
  };

  const handleDeleteHistory = (id: string) => {
    setHistory(history.filter(item => item.id !== id));
  };

  const handleGenerateScript = async () => {
    if (!scriptProduct && !scriptDescription) return;
    setIsGenerating(true);
    try {
      const res = await fetch('/api/generate-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product: scriptProduct,
          audience: scriptAudience,
          duration: scriptDuration,
          style: scriptStyle,
          description: scriptDescription,
          mode: scriptMode,
        }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      if (data.script) {
        setText(data.script);
        setIsDialogMode(scriptMode === 'dialog');
        setShowScriptGen(false);
      }
    } catch (error: any) {
      console.error("Error generating script:", error);
      alert(error.message || "Error al generar el guion.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleClearText = () => setText('');

  // --- Filename Builder ---
  const sanitizeSegment = (s: string) =>
    s.replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑüÜ]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase();

  const getGeminiName = (displayName: string) =>
    VOICES.find(v => v.name === displayName)?.geminiVoice || displayName;

  const buildFilename = (voiceDisplay: string, accent: string, style: string, emotion: number, speed: number, pitch: number) => {
    // Soporta "Voz A + Voz B" (modo diálogo)
    const geminiNames = voiceDisplay.split(' + ').map(getGeminiName).join('+');
    const parts = [
      geminiNames,
      sanitizeSegment(accent),
      sanitizeSegment(style),
      `e${emotion}`,
    ];
    if (speed !== 1.0) parts.push(`s${speed}`);
    if (pitch !== 0) parts.push(`p${pitch > 0 ? `+${pitch}` : pitch}`);
    return parts.join('_');
  };

  // --- Render Helpers ---
  const renderSidebar = () => (
    <div className="w-72 bg-[#0a0a0c] border-r border-white/10 flex flex-col h-full overflow-y-auto custom-scrollbar">
      {/* Header compacto */}
      <div className="px-5 py-4 border-b border-white/10 flex items-center gap-2.5 sticky top-0 bg-[#0a0a0c] z-10">
        <img src="/MRB studio.png" alt="MRB Studio" className="w-8 h-8 object-contain shrink-0" />
        <div className="flex items-baseline gap-1.5 min-w-0">
          <h1 className="text-sm font-bold text-white tracking-tight">MRB Studio</h1>
          <span className="text-[9px] font-semibold text-cyan-400 uppercase tracking-widest">Voice</span>
        </div>
      </div>

      <div className="px-5 py-4 space-y-5 flex-1">

        {/* Voice Selector — compacto, agrupado por género */}
        <section className="space-y-2">
          <label className="text-[10px] font-bold text-white/40 uppercase tracking-widest flex items-center gap-1.5">
            <Volume1 className="w-3 h-3" /> Voz
          </label>

          {/* Hombres */}
          <div className="space-y-1.5">
            <div className="text-[9px] font-semibold text-white/30 uppercase tracking-wider px-1">Hombres</div>
            <div className="grid grid-cols-1 gap-1">
              {VOICES.filter(v => v.gender === 'male').map(voice => (
                <button
                  key={voice.id}
                  onClick={() => setSelectedVoice(voice.id)}
                  className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs transition-all border ${
                    selectedVoice === voice.id
                      ? 'bg-cyan-500/15 border-cyan-500/60 text-white'
                      : 'bg-white/[0.03] border-white/5 text-white/60 hover:bg-white/[0.06] hover:text-white/80'
                  }`}
                >
                  <span className="truncate">{voice.name}</span>
                  {selectedVoice === voice.id && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />}
                </button>
              ))}
            </div>
          </div>

          {/* Mujeres */}
          <div className="space-y-1.5 pt-1">
            <div className="text-[9px] font-semibold text-white/30 uppercase tracking-wider px-1">Mujeres</div>
            <div className="grid grid-cols-1 gap-1">
              {VOICES.filter(v => v.gender === 'female').map(voice => (
                <button
                  key={voice.id}
                  onClick={() => setSelectedVoice(voice.id)}
                  className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs transition-all border ${
                    selectedVoice === voice.id
                      ? 'bg-cyan-500/15 border-cyan-500/60 text-white'
                      : 'bg-white/[0.03] border-white/5 text-white/60 hover:bg-white/[0.06] hover:text-white/80'
                  }`}
                >
                  <span className="truncate">{voice.name}</span>
                  {selectedVoice === voice.id && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Acento + Estilo (lado a lado en grid 2 cols) */}
        <section className="grid grid-cols-1 gap-3 pt-2">
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-white/40 uppercase tracking-widest">Acento</label>
            <select
              value={selectedAccent}
              onChange={(e) => setSelectedAccent(e.target.value)}
              className="w-full bg-white/[0.03] border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/60 transition-colors"
            >
              {ACCENTS.map(group => (
                <optgroup key={group.group} label={group.group} className="bg-[#0f0f11]">
                  {group.options.map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-white/40 uppercase tracking-widest">Estilo</label>
            <select
              value={selectedStyle}
              onChange={(e) => setSelectedStyle(e.target.value)}
              className="w-full bg-white/[0.03] border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500/60 transition-colors"
            >
              {STYLES.map(style => (
                <option key={style} value={style} className="bg-[#0f0f11]">{style}</option>
              ))}
            </select>
          </div>
        </section>

        {/* Sliders compactos */}
        <section className="space-y-3.5 pt-2 border-t border-white/5">
          <div className="space-y-1.5 pt-2">
            <div className="flex justify-between text-[10px] font-bold uppercase tracking-widest">
              <span className="text-white/40">Velocidad</span>
              <span className="text-cyan-400 font-mono">{speed}x</span>
            </div>
            <input
              type="range" min="0.5" max="2.0" step="0.1"
              value={speed} onChange={(e) => setSpeed(parseFloat(e.target.value))}
              className="w-full h-1 bg-white/10 rounded-full appearance-none cursor-pointer accent-cyan-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[10px] font-bold uppercase tracking-widest">
              <span className="text-white/40">Tono</span>
              <span className="text-cyan-400 font-mono">{pitch > 0 ? `+${pitch}` : pitch}</span>
            </div>
            <input
              type="range" min="-50" max="50" step="1"
              value={pitch} onChange={(e) => setPitch(parseInt(e.target.value))}
              className="w-full h-1 bg-white/10 rounded-full appearance-none cursor-pointer accent-cyan-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[10px] font-bold uppercase tracking-widest">
              <span className="text-white/40">Emoción</span>
              <span className="text-cyan-400 font-mono">{emotion}%</span>
            </div>
            <input
              type="range" min="0" max="100" step="1"
              value={emotion} onChange={(e) => setEmotion(parseInt(e.target.value))}
              className="w-full h-1 bg-white/10 rounded-full appearance-none cursor-pointer accent-cyan-500"
            />
          </div>
        </section>

        {/* Export Format compacto */}
        <section className="space-y-1.5 pt-3 border-t border-white/5">
          <label className="text-[10px] font-bold text-white/40 uppercase tracking-widest">Formato</label>
          <div className="flex gap-1">
            {['mp3', 'wav', 'ogg'].map(f => (
              <button
                key={f}
                onClick={() => setFormat(f)}
                className={`flex-1 py-1.5 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all border ${
                  format === f
                    ? 'bg-cyan-500 border-cyan-500 text-white'
                    : 'bg-white/[0.03] border-white/10 text-white/40 hover:bg-white/[0.06]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-[#050505] text-white font-sans overflow-hidden">
      {renderSidebar()}

      {/* Main Content */}
      <main className="flex-1 flex flex-col relative overflow-hidden">
        {/* Header Actions */}
        <header className="h-16 border-b border-white/10 flex items-center justify-between px-8 bg-[#0a0a0c]">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowScriptGen(true)}
              className="flex items-center gap-2 px-4 py-2 bg-cyan-500 hover:bg-cyan-600 text-white rounded-full text-sm font-semibold transition-all shadow-lg shadow-cyan-500/20"
            >
              <Sparkles className="w-4 h-4" /> Generar Guion
            </button>
            <button
              onClick={() => setIsDialogMode(!isDialogMode)}
              className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold transition-all border ${
                isDialogMode
                  ? 'bg-cyan-500/20 border-cyan-500 text-cyan-400'
                  : 'bg-white/5 border-white/10 text-white/60 hover:bg-white/10'
              }`}
            >
              🎙🎙 Diálogo
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={handleClearText} className="p-2 text-white/40 hover:text-white transition-colors" title="Limpiar texto">
              <Eraser className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Editor Area */}
        <div className="flex-1 p-8 flex flex-col space-y-6 overflow-y-auto custom-scrollbar">

          {isDialogMode && (
            <div className="bg-white/5 border border-cyan-500/30 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-semibold text-cyan-400 uppercase tracking-wider">
                  <span className="w-2 h-2 bg-cyan-500 rounded-full animate-pulse" />
                  Modo Diálogo — asigna una voz a cada speaker
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <label className="text-xs text-white/40 uppercase tracking-wider">🎙 Speaker 1</label>
                  <select
                    value={selectedVoice}
                    onChange={(e) => setSelectedVoice(e.target.value)}
                    className="w-full bg-[#0f0f11] border border-white/10 rounded-xl p-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  >
                    {VOICES.map(v => (
                      <option key={v.id} value={v.id} className="bg-[#0f0f11]">{v.name}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-cyan-400/70 uppercase tracking-wider">🎙 Speaker 2</label>
                  <select
                    value={selectedVoice2}
                    onChange={(e) => setSelectedVoice2(e.target.value)}
                    className="w-full bg-[#0f0f11] border border-cyan-500/30 rounded-xl p-2.5 text-sm text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  >
                    {VOICES.map(v => (
                      <option key={v.id} value={v.id} className="bg-[#0f0f11]">{v.name}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          <div className="flex-1 relative group min-h-[300px]">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={isDialogMode
                ? "Speaker 1: Hola, bienvenidos al podcast...\nSpeaker 2: Hoy hablamos de..."
                : "Escribe tu guion aquí o genera uno con IA..."}
              className="w-full h-full bg-white/5 border border-white/10 rounded-2xl p-8 text-lg leading-relaxed focus:outline-none focus:border-cyan-500/50 transition-all resize-none custom-scrollbar"
            />
            <div className="absolute bottom-4 right-4 text-xs text-white/20 font-mono">
              {text.length} caracteres
            </div>
          </div>

          {/* Tags Helper */}
          <div className="flex flex-wrap gap-2">
            {['[pausa]', '[pausa:1]', '[risa]', '[grito]', '[llanto]', '[susurro]', '[ventas]', '[urgente]', '[sonrisa]', '[enfasis]'].map(tag => (
              <button
                key={tag}
                onClick={() => setText(text + ' ' + tag)}
                className="px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-xs text-white/60 transition-all"
              >
                {tag}
              </button>
            ))}
          </div>

          {/* History Section */}
          <section className="space-y-4 pt-4">
            <div className="flex items-center gap-2 text-white/40">
              <History className="w-4 h-4" />
              <h2 className="text-sm font-semibold uppercase tracking-wider">Historial Reciente</h2>
            </div>
            <div className="grid grid-cols-1 gap-3">
              <AnimatePresence>
                {history.map(item => (
                  <motion.div
                    key={item.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="bg-white/5 border border-white/10 rounded-xl p-4 flex items-center justify-between group hover:bg-white/10 transition-all"
                  >
                    <div className="flex items-center gap-4 flex-1 min-w-0">
                      <button
                        onClick={() => setCurrentAudio(item.audioUrl)}
                        className="w-10 h-10 shrink-0 bg-cyan-500 rounded-full flex items-center justify-center text-white shadow-lg shadow-cyan-500/20"
                      >
                        <Play className="w-4 h-4 fill-current" />
                      </button>
                      <div className="min-w-0 flex-1">
                        {editingId === item.id ? (
                          <div className="flex items-center gap-2">
                            <input
                              autoFocus
                              value={editingLabel}
                              onChange={(e) => setEditingLabel(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  setHistory(history.map(h => h.id === item.id ? { ...h, label: editingLabel } : h));
                                  setEditingId(null);
                                }
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                              className="bg-white/10 border border-cyan-500/50 rounded-lg px-2 py-1 text-sm text-white outline-none w-full"
                            />
                            <button onClick={() => {
                              setHistory(history.map(h => h.id === item.id ? { ...h, label: editingLabel } : h));
                              setEditingId(null);
                            }} className="text-cyan-500 hover:text-cyan-400 shrink-0">
                              <Check className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium text-white line-clamp-1">
                              {item.label || item.text}
                            </p>
                            <button
                              onClick={() => { setEditingId(item.id); setEditingLabel(item.label || ''); }}
                              className="opacity-0 group-hover:opacity-100 text-white/30 hover:text-white/70 transition-all shrink-0"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                        <p className="text-[10px] text-white/40 mt-0.5 uppercase tracking-tighter line-clamp-1">
                          {item.voice} • {item.accent} • {item.style}
                        </p>
                        <p className="text-[10px] text-cyan-500/60 mt-0.5 font-mono">
                          {item.speed}x • tono {item.pitch > 0 ? `+${item.pitch}` : item.pitch} • emoción {item.emotion}% • {item.date}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        onClick={() => handleDownload(item.audioUrl, item.label || buildFilename(item.voice, item.accent, item.style, item.emotion, item.speed, item.pitch))}
                        className="p-2 text-white/40 hover:text-white transition-colors"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteHistory(item.id)}
                        className="p-2 text-white/40 hover:text-red-500 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
              {history.length === 0 && (
                <div className="py-12 text-center text-white/20 border-2 border-dashed border-white/5 rounded-2xl">
                  No hay audios generados aún
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Player Bar */}
        <footer className="h-24 bg-[#0a0a0c] border-t border-white/10 px-8 flex items-center justify-between">
          <div className="flex items-center gap-6 flex-1">
            <button
              onClick={handleGenerate}
              disabled={isGenerating}
              className={`flex items-center gap-3 px-8 py-4 rounded-full font-bold text-lg transition-all shadow-xl ${
                isGenerating
                  ? 'bg-white/10 text-white/40 cursor-not-allowed'
                  : 'bg-cyan-500 hover:bg-cyan-600 text-white shadow-cyan-500/20'
              }`}
            >
              {isGenerating ? <Loader2 className="w-6 h-6 animate-spin" /> : <Play className="w-6 h-6 fill-current" />}
              {isGenerating ? 'Generando...' : 'Generar Voz'}
            </button>
            
            {currentAudio && (
              <button 
                onClick={handleStop}
                className="w-14 h-14 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full flex items-center justify-center text-white transition-all"
              >
                <Square className="w-5 h-5 fill-current" />
              </button>
            )}

            {currentAudio && (
              <div className="flex-1 max-w-md">
                <audio 
                  ref={audioRef}
                  src={currentAudio} 
                  controls 
                  autoPlay 
                  className="w-full h-10 accent-cyan-500"
                  onLoadedMetadata={(e) => {
                    // Update duration in history if needed
                  }}
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-4">
            {currentAudio && (
              <button 
                onClick={() => {
                  const voiceObj = VOICES.find(v => v.id === selectedVoice) || VOICES[5];
                  const voiceObj2 = VOICES.find(v => v.id === selectedVoice2) || VOICES[0];
                  const voiceDisplay = isDialogMode ? `${voiceObj.name} + ${voiceObj2.name}` : voiceObj.name;
                  handleDownload(currentAudio!, buildFilename(voiceDisplay, selectedAccent, selectedStyle, emotion, speed, pitch));
                }}
                className="flex items-center gap-2 px-6 py-3 bg-white/5 hover:bg-white/10 border border-white/10 rounded-full text-sm font-bold transition-all"
              >
                <Download className="w-4 h-4" /> Descargar {format.toUpperCase()}
              </button>
            )}
          </div>
        </footer>

        {/* Modals */}
        <AnimatePresence>
          {showScriptGen && (
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-6"
            >
              <motion.div
                initial={{ scale: 0.9, y: 20 }} animate={{ scale: 1, y: 0 }} exit={{ scale: 0.9, y: 20 }}
                className="bg-[#0f0f11] border border-white/10 rounded-3xl p-8 w-full max-w-lg space-y-5 overflow-y-auto max-h-[90vh] custom-scrollbar"
              >
                <div className="flex justify-between items-center">
                  <h2 className="text-2xl font-bold flex items-center gap-2">
                    <Sparkles className="text-cyan-500 w-6 h-6" /> Generador de Guion IA
                  </h2>
                  <button onClick={() => setShowScriptGen(false)} className="text-white/40 hover:text-white">
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>

                {/* Modo: Monólogo / Diálogo */}
                <div className="flex gap-2 p-1 bg-white/5 rounded-xl">
                  {(['mono', 'dialog'] as const).map(m => (
                    <button
                      key={m}
                      onClick={() => setScriptMode(m)}
                      className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all ${
                        scriptMode === m ? 'bg-cyan-500 text-white' : 'text-white/40 hover:text-white'
                      }`}
                    >
                      {m === 'mono' ? '🎙 Monólogo' : '🎙🎙 Diálogo / Podcast'}
                    </button>
                  ))}
                </div>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-white/40 uppercase">Descripción libre <span className="text-white/20 normal-case font-normal">(opcional — describe lo que quieres)</span></label>
                    <textarea
                      value={scriptDescription}
                      onChange={(e) => setScriptDescription(e.target.value)}
                      placeholder={scriptMode === 'dialog'
                        ? "Ej: Un podcast donde dos amigos debaten si vale la pena invertir en criptomonedas. Tono relajado, con humor."
                        : "Ej: Quiero que suene como un spot de radio colombiano de los 90, muy emotivo, para una clínica veterinaria."}
                      rows={3}
                      className="w-full bg-white/5 border border-white/10 rounded-xl p-3 text-sm focus:ring-2 focus:ring-cyan-500 outline-none resize-none"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-white/40 uppercase">Producto / Servicio <span className="text-white/20 normal-case font-normal">(opcional)</span></label>
                    <input
                      type="text" value={scriptProduct} onChange={(e) => setScriptProduct(e.target.value)}
                      placeholder="Ej: Clínica Veterinaria Vetcare"
                      className="w-full bg-white/5 border border-white/10 rounded-xl p-3 text-sm focus:ring-2 focus:ring-cyan-500 outline-none"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-white/40 uppercase">Público Objetivo <span className="text-white/20 normal-case font-normal">(opcional)</span></label>
                    <input
                      type="text" value={scriptAudience} onChange={(e) => setScriptAudience(e.target.value)}
                      placeholder="Ej: Dueños de mascotas en Cali"
                      className="w-full bg-white/5 border border-white/10 rounded-xl p-3 text-sm focus:ring-2 focus:ring-cyan-500 outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-white/40 uppercase">Duración</label>
                      <select
                        value={scriptDuration} onChange={(e) => setScriptDuration(e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-xl p-3 text-sm outline-none"
                      >
                        <option value="15 segundos">15 seg</option>
                        <option value="30 segundos">30 seg</option>
                        <option value="60 segundos">60 seg</option>
                        <option value="2 minutos">2 min</option>
                      </select>
                    </div>
                    <div className="space-y-2">
                      <label className="text-xs font-semibold text-white/40 uppercase">Estilo</label>
                      <select
                        value={scriptStyle} onChange={(e) => setScriptStyle(e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-xl p-3 text-sm outline-none"
                      >
                        <option value="Persuasivo">Persuasivo</option>
                        <option value="Informativo">Informativo</option>
                        <option value="Urgente">Urgente</option>
                        <option value="Emocional">Emocional</option>
                        <option value="Entretenido">Entretenido</option>
                        <option value="Educativo">Educativo</option>
                      </select>
                    </div>
                  </div>
                </div>

                <button
                  onClick={handleGenerateScript}
                  disabled={isGenerating || (!scriptProduct && !scriptDescription)}
                  className="w-full py-4 bg-cyan-500 hover:bg-cyan-600 disabled:bg-white/10 disabled:text-white/20 rounded-xl font-bold text-lg transition-all shadow-xl shadow-cyan-500/20"
                >
                  {isGenerating ? 'Generando...' : scriptMode === 'dialog' ? '🎙🎙 Crear Diálogo' : '🎙 Crear Guion'}
                </button>
              </motion.div>
            </motion.div>
          )}

        </AnimatePresence>
      </main>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.1);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 255, 255, 0.2);
        }
      `}</style>
    </div>
  );
}
