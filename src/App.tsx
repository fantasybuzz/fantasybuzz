import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Trophy, Zap, X, SkipForward, History, LogOut,
  Share2, Search, Download, Shirt, Edit2, Check,
  Monitor, Timer, Flame, Award, PieChart, AlertCircle, TrendingUp, Gavel,
  RotateCcw, Shuffle, UserPlus, Trash2, Sparkles, QrCode, Volume2, VolumeX,
  FileSignature, ArrowLeft, Copy, Bell, Crown, Settings, RefreshCw,
  ChevronRight, Menu, Smartphone, PlusSquare, MessageCircle, Tv, Camera, Newspaper
} from 'lucide-react';
import confetti from 'canvas-confetti';
import rawListone from './data/listone.json';
import { supabase } from './supabase';

type Role = 'P' | 'D' | 'C' | 'A';
type LegalSection = 'TERMS' | 'PRIVACY' | 'REFUND' | 'SUPPORT' | null;

export interface Player {
  id: string;
  name: string;
  role: Role;
  team: string;
  basePrice: number;
  mv?: string;
  fm?: string;
  overall?: number;
}

export interface Coach {
  id: string;
  name: string;
  teamName: string;
  budget: number;
  playersCount: number;
  isPresident?: boolean;
  isOnline?: boolean;
  avatar?: string;
}

export interface PurchasedItem {
  player: Player;
  price: number;
}

interface UndoSnapshot {
  player: Player;
  winnerId: string;
  winnerName: string;
  price: number;
  hadActiveBid: boolean;
  previousBid: number;
  previousHighestBidderId: string | null;
  previousBidHistory: { bidder: string; amount: number; time: string }[];
}

const ROLE_LIMITS: Record<Role, number> = { P: 3, D: 8, C: 8, A: 6 };
const TOTAL_SLOTS = 25;

const generateDynamicRoomCode = () => `BUZZ${Math.floor(1000 + Math.random() * 9000)}`;

export const ensureSinglePresident = (list: Coach[]): Coach[] => {
  if (!Array.isArray(list) || list.length === 0) return [];
  const presIndices = list.map((c, i) => (c.isPresident ? i : -1)).filter(i => i !== -1);
  if (presIndices.length === 1) return list;
  return list.map((c, i) => ({ ...c, isPresident: i === 0 }));
};

const compressImageToAvatar = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const size = 96;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) { reject(new Error('Canvas error')); return; }
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => reject(new Error('Image load error'));
      img.src = String(e.target?.result || '');
    };
    reader.onerror = () => reject(new Error('File read error'));
    reader.readAsDataURL(file);
  });
};

const DEFAULT_DEMO_COACHES: Coach[] = [
  { id: 'c_1', name: 'Mario P.', teamName: 'Sempre Ultimi F.C.', budget: 500, playersCount: 0, isPresident: true, isOnline: true },
  { id: 'c_2', name: 'Pasquale R.', teamName: 'Real Madrink', budget: 500, playersCount: 0, isPresident: false, isOnline: false },
  { id: 'c_3', name: 'Gianni L.', teamName: 'Atletico Ma Non Troppo', budget: 500, playersCount: 0, isPresident: false, isOnline: false },
  { id: 'c_4', name: 'Marco T.', teamName: 'AC Tua', budget: 500, playersCount: 0, isPresident: false, isOnline: false },
  { id: 'c_5', name: 'Davide B.', teamName: 'Dinamo Losca', budget: 500, playersCount: 0, isPresident: false, isOnline: false },
  { id: 'c_6', name: 'Simone V.', teamName: 'Borussia Porkmund', budget: 500, playersCount: 0, isPresident: false, isOnline: false },
  { id: 'c_7', name: 'Luca F.', teamName: 'Paris San Gennaro', budget: 500, playersCount: 0, isPresident: false, isOnline: false },
  { id: 'c_8', name: 'Andrea M.', teamName: 'F.C. Birrareal', budget: 500, playersCount: 0, isPresident: false, isOnline: false },
];

const EMOJI_CHOICES = [
  { emoji: '🤘', name: 'Gufata', msg: 'TI STO GUFANDO! SI ROMPE DOMANI!' },
  { emoji: '💸', name: 'Sceicco', msg: 'MA QUANTI SOLDI HAI?! SCEICCO!' },
  { emoji: '😂', name: 'Risata', msg: 'ACQUISTO RIDICOLO AHAHAH!' },
  { emoji: '🤫', name: 'Zitti', msg: 'TUTTI ZITTI, QUESTO È MIO!' },
  { emoji: '🗑️', name: 'Bidone', msg: 'CHE PACCO CLAMOROSO!' },
  { emoji: '💤', name: 'Sveglia', msg: 'SVEGLIAAA! STATE DORMENDO?!' },
];

const listoneUfficiale: Player[] = (Array.isArray(rawListone) && rawListone.length > 0
  ? rawListone.map((p: any, idx: number): Player => ({
      id: String(p?.Id || `p_${idx}`),
      name: String(p?.Nome || 'Calciatore').trim(),
      role: (['P', 'D', 'C', 'A'].includes(p?.R) ? p.R : 'C') as Role,
      team: String(p?.Squadra || 'Serie A').trim(),
      basePrice: Number(p?.Qt?.A) || 1,
      mv: String(p?.Mv || '6.00'),
      fm: String(p?.Fm || '6.00'),
      overall: (Number(p?.Qt?.A) || 1) > 20 ? 88 : 80,
    }))
  : ([
      { id: '1', name: 'Barella', role: 'C' as Role, team: 'Inter', basePrice: 22, mv: '6.45', fm: '7.10', overall: 87 },
      { id: '2', name: 'Buongiorno', role: 'D' as Role, team: 'Napoli', basePrice: 16, mv: '6.35', fm: '6.80', overall: 85 },
      { id: '3', name: 'Lautaro Martinez', role: 'A' as Role, team: 'Inter', basePrice: 38, mv: '6.65', fm: '8.40', overall: 91 },
      { id: '4', name: 'Maignan', role: 'P' as Role, team: 'Milan', basePrice: 18, mv: '6.25', fm: '5.40', overall: 86 },
      { id: '5', name: 'Pulisic', role: 'C' as Role, team: 'Milan', basePrice: 25, mv: '6.50', fm: '7.65', overall: 88 },
      { id: '6', name: 'Svilar', role: 'P' as Role, team: 'Roma', basePrice: 15, mv: '6.35', fm: '5.60', overall: 84 },
    ] as Player[])
).sort((a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' }));

const TEAM_BADGES = [
  { aliases: ['inter', 'internazionale'], short: 'INT', primary: '#0756a5', secondary: '#101820', ink: '#ffffff' },
  { aliases: ['milan', 'ac milan'], short: 'MIL', primary: '#c81d32', secondary: '#151515', ink: '#ffffff' },
  { aliases: ['juventus', 'juve'], short: 'JUV', primary: '#171717', secondary: '#f4f4f4', ink: '#ffffff' },
  { aliases: ['napoli'], short: 'NAP', primary: '#087fb5', secondary: '#d9f4ff', ink: '#ffffff' },
  { aliases: ['lazio'], short: 'LAZ', primary: '#77b8dd', secondary: '#f6f7f8', ink: '#102743' },
  { aliases: ['roma'], short: 'ROM', primary: '#8d1830', secondary: '#f2a51a', ink: '#ffffff' },
  { aliases: ['atalanta'], short: 'ATA', primary: '#13295d', secondary: '#101010', ink: '#ffffff' },
  { aliases: ['fiorentina'], short: 'FIO', primary: '#563184', secondary: '#f5f2f8', ink: '#ffffff' },
  { aliases: ['bologna'], short: 'BOL', primary: '#153f83', secondary: '#c72439', ink: '#ffffff' },
  { aliases: ['torino'], short: 'TOR', primary: '#7e1c2a', secondary: '#f2e6e4', ink: '#ffffff' },
  { aliases: ['como'], short: 'COM', primary: '#2187ae', secondary: '#f2f7fa', ink: '#ffffff' },
  { aliases: ['udinese'], short: 'UDI', primary: '#171717', secondary: '#f3d52d', ink: '#ffffff' },
  { aliases: ['genoa'], short: 'GEN', primary: '#b21f34', secondary: '#193e69', ink: '#ffffff' },
  { aliases: ['parma'], short: 'PAR', primary: '#19519a', secondary: '#f2d12a', ink: '#ffffff' },
  { aliases: ['cagliari'], short: 'CAG', primary: '#bd2637', secondary: '#16477c', ink: '#ffffff' },
  { aliases: ['lecce'], short: 'LEC', primary: '#c42a35', secondary: '#e4c326', ink: '#ffffff' },
  { aliases: ['verona'], short: 'VER', primary: '#f0c928', secondary: '#1e4e9b', ink: '#17213a' },
] as const;

const getTeamBadgeStyle = (team: unknown) => {
  const norm = String(team || '').toLowerCase().trim();
  const found = TEAM_BADGES.find(e => e.aliases.some(a => norm.includes(a)));
  return found || { short: norm.slice(0, 3).toUpperCase() || 'FC', primary: '#1e293b', secondary: '#fbbf24', ink: '#ffffff' };
};

const getViralStampInfo = (price: number, basePrice: number, initialBudget: number) => {
  if (price === 1) return { label: 'SCOMMESSA LOW COST 💎', color: '#38bdf8', border: 'border-sky-400 text-sky-400' };
  if (basePrice >= 20 || price >= initialBudget * 0.25) return { label: 'TOP PLAYER ASSICURATO 👑', color: '#f59e0b', border: 'border-amber-400 text-amber-400' };
  if (price >= 25 || basePrice >= 12) return { label: 'COLPO DI MERCATO 🔥', color: '#10b981', border: 'border-emerald-400 text-emerald-400' };
  return { label: 'CONTRATTO DEPOSITATO ✅', color: '#10b981', border: 'border-emerald-400 text-emerald-400' };
};

let sharedAudioCtx: AudioContext | null = null;
let isGlobalSoundMuted = false;

const getAudioCtx = (): AudioContext | null => {
  if (isGlobalSoundMuted) return null;
  try {
    if (!sharedAudioCtx) sharedAudioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume();
    return sharedAudioCtx;
  } catch { return null; }
};

const speakTelecronista = (text: string, enabled: boolean) => {
  if (!enabled || isGlobalSoundMuted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    setTimeout(() => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'it-IT'; u.rate = 1.08;
      const voices = window.speechSynthesis.getVoices();
      const itVoice = voices.find(v => v.lang.toLowerCase().includes('it') && (v.name.includes('Google') || v.name.includes('Microsoft') || v.name.includes('Elsa'))) || voices.find(v => v.lang.toLowerCase().includes('it'));
      if (itVoice) u.voice = itVoice;
      window.speechSynthesis.speak(u);
    }, 40);
  } catch { /* ignore */ }
};

const playTone = (freqStart: number, freqEnd: number, dur: number, type: OscillatorType = 'sine', delay = 0) => {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, ctx.currentTime + delay);
  osc.frequency.exponentialRampToValueAtTime(freqEnd, ctx.currentTime + delay + dur);
  gain.gain.setValueAtTime(0.28, ctx.currentTime + delay);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + dur);
  osc.connect(gain); gain.connect(ctx.destination);
  osc.start(ctx.currentTime + delay); osc.stop(ctx.currentTime + delay + dur);
};

const playBuzzSound = () => playTone(880, 1760, 0.22, 'sawtooth');

const playMarketMadnessSound = () => {
  playTone(440, 880, 0.16, 'sawtooth', 0);
  playTone(587.33, 1174.66, 0.16, 'sawtooth', 0.12);
  playTone(880, 1760, 0.35, 'triangle', 0.24);
};

const playCountdownBell = (pitchHigh = false) => {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const baseFreq = pitchHigh ? 2349 : 1760;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(baseFreq, ctx.currentTime);
  gain.gain.setValueAtTime(0.4, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.65);
  osc.connect(gain); gain.connect(ctx.destination);
  osc.start(); osc.stop(ctx.currentTime + 0.65);
};

const playMarketBellSound = () => {
  const ctx = getAudioCtx();
  if (!ctx) return;
  [1760, 2200, 2637].forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.1);
    gain.gain.setValueAtTime(0.35, ctx.currentTime + idx * 0.1);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.1 + 0.5);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(ctx.currentTime + idx * 0.1); osc.stop(ctx.currentTime + idx * 0.1 + 0.5);
  });
};

const playContractShowSound = () => {
  playMarketBellSound();
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => playTone(f, f, 0.35, 'triangle', i * 0.07));
  playTone(130, 38, 0.25, 'sine', 0.55);
};

const BuzzMark = ({ size = 26 }: { size?: number }) => (
  <svg viewBox="0 0 48 48" width={size} height={size} className="shrink-0">
    <path d="M13 2h22l11 11v22L35 46H13L2 35V13Z" fill="#F59E0B" stroke="#FDE68A" strokeWidth="1.5" />
    <path d="M27 7 14 26h9l-3 15 15-21h-9l4-13Z" fill="#0B132B" />
  </svg>
);

const CoachAvatar = ({ coach, size = 28 }: { coach?: Coach | null; size?: number }) => {
  if (!coach) return null;
  if (coach.avatar) {
    return (
      <img
        src={coach.avatar}
        alt={coach.teamName}
        style={{ width: size, height: size }}
        className="rounded-full object-cover border-2 border-amber-400 shrink-0 bg-slate-900 shadow-sm"
      />
    );
  }
  return (
    <div
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.42)) }}
      className="rounded-full bg-gradient-to-br from-emerald-500 to-cyan-600 text-slate-950 font-black flex items-center justify-center border border-amber-300/80 shrink-0 uppercase shadow-sm"
    >
      {(coach.teamName || coach.name || 'F').charAt(0)}
    </div>
  );
};

const FantaBotAvatar = ({ size = 32 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" className="shrink-0 drop-shadow-[0_0_10px_rgba(56,189,248,0.7)]">
    <defs>
      <radialGradient id="fbBallGrad" cx="40%" cy="40%" r="60%">
        <stop offset="0%" stopColor="#ffffff" />
        <stop offset="70%" stopColor="#cbd5e1" />
        <stop offset="100%" stopColor="#64748b" />
      </radialGradient>
    </defs>
    <circle cx="32" cy="32" r="30" fill="url(#fbBallGrad)" stroke="#0f172a" strokeWidth="2.5" />
    <path d="M20 8 L32 16 L44 8" stroke="#1e293b" strokeWidth="2.5" fill="none" />
    <path d="M10 24 L20 32 L14 44" stroke="#1e293b" strokeWidth="2.5" fill="none" />
    <path d="M54 24 L44 32 L50 44" stroke="#1e293b" strokeWidth="2.5" fill="none" />
    <path d="M24 56 L32 48 L40 56" stroke="#1e293b" strokeWidth="2.5" fill="none" />
    <rect x="14" y="24" width="36" height="15" rx="7.5" fill="#030712" stroke="#38bdf8" strokeWidth="2" />
    <circle cx="25" cy="31.5" r="3.2" fill="#38bdf8" className="animate-pulse" />
    <circle cx="39" cy="31.5" r="3.2" fill="#38bdf8" className="animate-pulse" />
    <line x1="32" y1="2" x2="32" y2="7" stroke="#38bdf8" strokeWidth="3" />
    <circle cx="32" cy="3" r="2.5" fill="#f59e0b" />
  </svg>
);

const TeamBadge = ({ team, size = 18 }: { team: string; size?: number }) => {
  const b = getTeamBadgeStyle(team);
  return (
    <svg width={size} height={size * 1.15} viewBox="0 0 48 56" className="inline-block shrink-0">
      <path d="M24 2 L44 9 L42 29 C41 40 34 48 24 54 C14 48 7 40 6 29 L4 9 Z" fill={b.primary} stroke="#F59E0B" strokeWidth="2.5" />
      <text x="24" y="34" textAnchor="middle" fontWeight="900" fontSize="12" fill={b.ink}>{b.short}</text>
    </svg>
  );
};

const drawTeamBadgeOnCanvas = (ctx: CanvasRenderingContext2D, team: unknown, x: number, y: number, width: number) => {
  const badge = getTeamBadgeStyle(team);
  const height = width * 1.16;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + width * 0.5, y + height * 0.035);
  ctx.lineTo(x + width * 0.92, y + height * 0.16);
  ctx.lineTo(x + width * 0.88, y + height * 0.54);
  ctx.quadraticCurveTo(x + width * 0.84, y + height * 0.82, x + width * 0.5, y + height * 0.97);
  ctx.quadraticCurveTo(x + width * 0.16, y + height * 0.82, x + width * 0.12, y + height * 0.54);
  ctx.lineTo(x + width * 0.08, y + height * 0.16);
  ctx.closePath();
  ctx.fillStyle = badge.primary;
  ctx.fill();
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round(width * 0.24)}px system-ui, sans-serif`;
  ctx.fillStyle = badge.ink;
  ctx.fillText(badge.short, x + width * 0.5, y + height * 0.55);
  ctx.restore();
};

const getRoleBadge = (r: string) => r === 'P' ? 'bg-amber-500 text-slate-950 font-black' : r === 'D' ? 'bg-emerald-500 text-slate-950 font-black' : r === 'C' ? 'bg-sky-500 text-slate-950 font-black' : 'bg-rose-600 text-white font-black';

export default function App() {
  const [currentPlayer, setCurrentPlayer] = useState<Player | null>(null);
  const [currentBid, setCurrentBid] = useState<number>(0);
  const [highestBidderId, setHighestBidderId] = useState<string | null>(null);
  const [isSendingBid, setIsSendingBid] = useState<boolean>(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRole, setSelectedRole] = useState<'ALL' | Role>('ALL');
  const [hidePurchased, setHidePurchased] = useState(true);
  const [startFromOne, setStartFromOne] = useState<boolean>(() => localStorage.getItem('fb_startFromOne') !== 'false');
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(() => localStorage.getItem('fb_voiceEnabled') !== 'false');
  const [activeLegalSection, setActiveLegalSection] = useState<LegalSection>(null);

  const [activeLeagueTab, setActiveLeagueTab] = useState<'REGULAR' | 'REPAIR'>('REPAIR');

  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showPwaModal, setShowPwaModal] = useState<boolean>(false);
  const [isIosDevice, setIsIosDevice] = useState<boolean>(false);
  const [isMobilePresidentDrawerOpen, setIsMobilePresidentDrawerOpen] = useState(false);

  const [savedRoomsHistory, setSavedRoomsHistory] = useState<{ code: string; name: string; date: string }[]>(() => {
    try {
      const raw = localStorage.getItem('fb_saved_rooms_history');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Assistente FantaBot
  const [isFantaBotOpen, setIsFantaBotOpen] = useState(false);
  const [fantaBotSpeech, setFantaBotSpeech] = useState<string>('Ciao! Sono FantaBot ⚽🤖. Come posso aiutarti a gestire al meglio la tua asta?');
  const [spotlightTarget, setSpotlightTarget] = useState<'HERO_START' | 'HERO_CONNECT' | 'HERO_SIM' | 'HERO_PWA' | 'QR' | 'UNDO' | 'SETTINGS' | 'LISTONE' | 'BELL' | 'BUZZER_BIG' | 'BUZZER_EXACT' | 'MY_ROSTER_TAB' | 'REACTIONS' | 'ROSTERS_TAB' | null>(null);

  const triggerSpotlight = (target: typeof spotlightTarget) => {
    setSpotlightTarget(target);
    if (target) {
      setTimeout(() => {
        setSpotlightTarget(prev => (prev === target ? null : prev));
      }, 6000);
    }
  };

  // Mini-Simulatore Hero
  const [heroBid, setHeroBid] = useState<number>(85);
  const [heroBidder, setHeroBidder] = useState<string>('Sempre Ultimi F.C.');
  const [heroBuzzerPressed, setHeroBuzzerPressed] = useState<boolean>(false);
  const [heroFlash, setHeroFlash] = useState<boolean>(false);
  const [heroIdleWarning, setHeroIdleWarning] = useState<boolean>(false);

  const [showWelcomeGuide, setShowWelcomeGuide] = useState(false);
  const [showRoomCodeArrow, setShowRoomCodeArrow] = useState(true);
  const [codeCopied, setCodeCopied] = useState(false);
  const [isBlinking, setIsBlinking] = useState(false);
  const [bidHistory, setBidHistory] = useState<{ bidder: string; amount: number; time: string }[]>([]);
  const [latestBidAlert, setLatestBidAlert] = useState<{ bidder: string; bidderId?: string; amount: number; isMadness?: boolean; isBlitz?: boolean } | null>(null);
  const [marketMadnessActive, setMarketMadnessActive] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isPureTvDisplay, setIsPureTvDisplay] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('fb_session_pureTv') === 'true';
    } catch {
      return false;
    }
  });
  const [showQrModal, setShowQrModal] = useState(false);
  const [customAlertMessage, setCustomAlertMessage] = useState<string | null>(null);
  const [liveReaction, setLiveReaction] = useState<{ sender: string; emoji: string; label: string } | null>(null);

  const [selectedWinnerManualId, setSelectedWinnerManualId] = useState<string>('');
  const [customBidInput, setCustomBidInput] = useState<string>('');

  const [showCustomLeagueModal, setShowCustomLeagueModal] = useState(false);
  const [showLeagueSettingsModal, setShowLeagueSettingsModal] = useState(false);
  const [customLeagueInput, setCustomLeagueInput] = useState('');
  const [newCoachInput, setNewCoachInput] = useState('');
  const [newTeamNameInput, setNewTeamNameInput] = useState('');
  const [editingCoachIdx, setEditingCoachIdx] = useState<number | null>(null);
  const [editCoachName, setEditCoachName] = useState('');
  const [editTeamName, setEditTeamName] = useState('');
  const [editBudgetVal, setEditBudgetVal] = useState<number>(500);
  const [editAvatarVal, setEditAvatarVal] = useState<string>('');

  const [manageAddCoachName, setManageAddCoachName] = useState('');
  const [manageAddTeamName, setManageAddTeamName] = useState('');
  const [manageAddBudget, setManageAddBudget] = useState<number>(500);

  const [selectedStep, setSelectedStep] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<'AUCTION' | 'ROSTERS' | 'HIGHLIGHTS'>('AUCTION');
  const [rosterViewMode, setRosterViewMode] = useState<'GRID' | 'FIELD'>('GRID');
  const [mobilePlayerTab, setMobilePlayerTab] = useState<'BUZZER' | 'MY_ROSTER'>('BUZZER');

  // Persistenza sessione in sessionStorage
  const [userRole, setUserRole] = useState<'PRESIDENT' | 'PLAYER' | null>(() => {
    try {
      const saved = sessionStorage.getItem('fb_session_role');
      return saved === 'PRESIDENT' || saved === 'PLAYER' ? saved : null;
    } catch {
      return null;
    }
  });
  const [playerCoachId, setPlayerCoachId] = useState<string>(() => {
    try {
      return sessionStorage.getItem('fb_session_coachId') || '';
    } catch {
      return '';
    }
  });
  const [inputLeagueName, setInputLeagueName] = useState('');
  
  const [roomCode, setRoomCode] = useState(() => {
    try {
      return sessionStorage.getItem('fb_session_room') || localStorage.getItem('fb_current_roomCode') || generateDynamicRoomCode();
    } catch {
      return localStorage.getItem('fb_current_roomCode') || generateDynamicRoomCode();
    }
  });

  const [isSearchingRoom, setIsSearchingRoom] = useState(false);
  const [isRoomCodeConfirmed, setIsRoomCodeConfirmed] = useState(false);
  const [availableRemoteCoaches, setAvailableRemoteCoaches] = useState<Coach[]>([]);
  const [initialBudget, setInitialBudget] = useState<number>(() => Number(localStorage.getItem('fb_initialBudget')) || 500);
  const [leagueName, setLeagueName] = useState(() => localStorage.getItem('fb_leagueName') || 'FantaLega 2026');

  // Squadre isolate per stanza
  const [coaches, setCoaches] = useState<Coach[]>(() => {
    const saved = localStorage.getItem(`fb_coaches_${roomCode}`);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const raw = parsed.map((c: any, idx: number) => ({
            id: c.id || `c_${idx + 1}`,
            name: c.name,
            teamName: c.teamName,
            budget: c.budget,
            playersCount: c.playersCount ?? 0,
            isPresident: Boolean(c.isPresident),
            isOnline: Boolean(c.isOnline),
            avatar: c.avatar || undefined
          }));
          return ensureSinglePresident(raw);
        }
      } catch { /* ignore */ }
    }
    return ensureSinglePresident(DEFAULT_DEMO_COACHES);
  });

  // Rose isolate per stanza
  const [purchasedPlayers, setPurchasedPlayers] = useState<Record<string, PurchasedItem[]>>(() => {
    const saved = localStorage.getItem(`fb_purchasedPlayers_${roomCode}`);
    if (saved) {
      try {
        const raw = JSON.parse(saved);
        const res: Record<string, PurchasedItem[]> = {};
        Object.entries(raw).forEach(([key, items]) => {
          res[key] = Array.isArray(items) ? items : [];
        });
        return res;
      } catch { /* ignore */ }
    }
    return {};
  });

  const [selectedRosterCoachId, setSelectedRosterCoachId] = useState<string>(coaches[0]?.id || 'c_1');
  const [awardModal, setAwardModal] = useState<{ show: boolean; player: Player; winnerId: string; winnerName: string; price: number } | null>(null);
  const [lastAwardSnapshot, setLastAwardSnapshot] = useState<UndoSnapshot | null>(null);
  
  const [activeChannel, setActiveChannel] = useState<any>(null);
  const activeChannelRef = useRef<any>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);

  const presidentCoach = useMemo(() => coaches.find(c => c.isPresident) || coaches[0], [coaches]);
  const highestBidderCoach = useMemo(() => coaches.find(c => c.id === highestBidderId) || null, [coaches, highestBidderId]);
  const currentPlayerCoach = useMemo(() => coaches.find(c => c.id === playerCoachId) || null, [coaches, playerCoachId]);

  useEffect(() => {
    try {
      if (userRole) {
        sessionStorage.setItem('fb_session_role', userRole);
        sessionStorage.setItem('fb_session_room', roomCode);
        sessionStorage.setItem('fb_session_coachId', playerCoachId);
        sessionStorage.setItem('fb_session_pureTv', String(isPureTvDisplay));
      } else {
        sessionStorage.removeItem('fb_session_role');
        sessionStorage.removeItem('fb_session_room');
        sessionStorage.removeItem('fb_session_coachId');
        sessionStorage.removeItem('fb_session_pureTv');
      }
    } catch { /* ignore */ }
  }, [userRole, roomCode, playerCoachId, isPureTvDisplay]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIosDevice(/iphone|ipad|ipod/.test(userAgent));
    const handleBeforeInstall = (e: any) => { e.preventDefault(); setDeferredPrompt(e); };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
  }, []);

  const handleTriggerInstall = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') { setDeferredPrompt(null); setShowPwaModal(false); }
    } else {
      setShowPwaModal(true);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const paramRoom = params.get('room');
    if (paramRoom) {
      const clean = paramRoom.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (clean) {
        setInputLeagueName(clean);
        if (!userRole) setRoomCode(clean);
      }
    }
  }, [userRole]);

  useEffect(() => {
    if (userRole) return;
    const t = setInterval(() => setHeroIdleWarning(prev => !prev), 3200);
    return () => clearInterval(t);
  }, [userRole]);

  const handleHeroBuzzerClick = () => {
    playBuzzSound();
    setHeroBuzzerPressed(true);
    setHeroFlash(true);
    setHeroBid(prev => prev + 2);
    setHeroBidder('La Tua Fanta-Squadra');
    try { confetti({ particleCount: 45, spread: 65, origin: { y: 0.62 } }); } catch { /* ignore */ }
    setTimeout(() => setHeroBuzzerPressed(false), 200);
    setTimeout(() => setHeroFlash(false), 350);
  };

  useEffect(() => {
    isGlobalSoundMuted = !voiceEnabled;
    if (!voiceEnabled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, [voiceEnabled]);

  useEffect(() => {
    if (!selectedWinnerManualId && coaches.length > 0) setSelectedWinnerManualId(coaches[0].id);
  }, [coaches, selectedWinnerManualId]);

  useEffect(() => {
    if (!roomCode) return;
    try {
      localStorage.setItem(`fb_coaches_${roomCode}`, JSON.stringify(coaches));
      localStorage.setItem(`fb_purchasedPlayers_${roomCode}`, JSON.stringify(purchasedPlayers));
      localStorage.setItem('fb_current_roomCode', roomCode);
      localStorage.setItem('fb_leagueName', leagueName);
      localStorage.setItem('fb_initialBudget', String(initialBudget));
      localStorage.setItem('fb_startFromOne', String(startFromOne));
      localStorage.setItem('fb_voiceEnabled', String(voiceEnabled));
    } catch { /* ignore quota */ }
  }, [coaches, purchasedPlayers, leagueName, roomCode, initialBudget, startFromOne, voiceEnabled]);

  const getCoachDisplayById = useCallback((coachId: string | null) => {
    if (!coachId) return '';
    const c = coaches.find(x => x.id === coachId);
    return c ? `${c.teamName} (${c.name})` : coachId;
  }, [coaches]);

  const purchasedPlayerIds = useMemo(() => {
    const ids = new Set<string>();
    Object.values(purchasedPlayers).forEach(l => l.forEach(i => ids.add(i.player.id)));
    return ids;
  }, [purchasedPlayers]);

  const allPurchasesFeed = useMemo(() => {
    const feed: { coachId: string; coachName: string; teamName: string; player: Player; price: number }[] = [];
    Object.entries(purchasedPlayers).forEach(([cId, l]) => {
      const cObj = coaches.find(x => x.id === cId);
      l.forEach(i => feed.push({ coachId: cId, coachName: cObj?.name || 'Mister', teamName: cObj?.teamName || 'F.C.', player: i.player, price: i.price }));
    });
    return feed.reverse();
  }, [purchasedPlayers, coaches]);

  const totalPurchasesCount = purchasedPlayerIds.size;

  const getCoachMaxBidById = useCallback((id: string) => {
    const c = coaches.find(x => x.id === id);
    return c ? Math.max(0, c.budget - Math.max(0, TOTAL_SLOTS - c.playersCount - 1)) : 0;
  }, [coaches]);

  const getCoachRoleCountById = useCallback((id: string, role: Role) => (purchasedPlayers[id] || []).filter(i => i.player.role === role).length, [purchasedPlayers]);

  const filteredList = useMemo(() => listoneUfficiale.filter(p => {
    if (activeLeagueTab === 'REPAIR') {
      if (purchasedPlayerIds.has(p.id)) return false;
    } else {
      if (hidePurchased && purchasedPlayerIds.has(p.id)) return false;
    }
    if (selectedRole !== 'ALL' && p.role !== selectedRole) return false;
    return p.name.toLowerCase().includes(searchTerm.toLowerCase()) || p.team.toLowerCase().includes(searchTerm.toLowerCase());
  }).sort((a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' })), [selectedRole, searchTerm, hidePurchased, purchasedPlayerIds, activeLeagueTab]);

  const activePlayer: Player = currentPlayer || filteredList[0] || listoneUfficiale[0];
  const startingPrice = startFromOne ? 1 : activePlayer.basePrice;
  const activeDuel = useMemo(() => {
    if (bidHistory.length < 4) return null;
    const u = Array.from(new Set(bidHistory.slice(0, 4).map(b => b.bidder)));
    return u.length === 2 ? `${u[0]} ⚔️ ${u[1]}` : null;
  }, [bidHistory]);

  // Ref sincrono di tutto lo stato per la Regia Arbitro Unico
  const stateRef = useRef({
    coaches,
    purchasedPlayers,
    activePlayer,
    currentBid,
    highestBidderId,
    userRole,
    leagueName,
    startFromOne,
    bidHistory,
    initialBudget,
    voiceEnabled,
    isPureTvDisplay,
    playerCoachId
  });

  useEffect(() => {
    stateRef.current = {
      coaches,
      purchasedPlayers,
      activePlayer,
      currentBid,
      highestBidderId,
      userRole,
      leagueName,
      startFromOne,
      bidHistory,
      initialBudget,
      voiceEnabled,
      isPureTvDisplay,
      playerCoachId
    };
  }, [coaches, purchasedPlayers, activePlayer, currentBid, highestBidderId, userRole, leagueName, startFromOne, bidHistory, initialBudget, voiceEnabled, isPureTvDisplay, playerCoachId]);

  const applyConfirmedBidUI = useCallback((
    bidderCoachId: string,
    amount: number,
    newHistory: { bidder: string; amount: number; time: string }[],
    isMadness: boolean,
    isBlitz: boolean,
    bidderLabel: string
  ) => {
    setIsSendingBid(false);
    setLastAwardSnapshot(null);

    if (isMadness) {
      playMarketMadnessSound();
      setMarketMadnessActive(true);
      setTimeout(() => setMarketMadnessActive(false), 3200);
    } else {
      playBuzzSound();
    }

    setIsBlinking(true);
    setCountdown(null);
    setAwardModal(null);
    setTimeout(() => setIsBlinking(false), 300);

    setHighestBidderId(bidderCoachId);
    setCurrentBid(amount);
    setBidHistory(newHistory);
    setCoaches(prev => prev.map(c => c.id === bidderCoachId ? { ...c, isOnline: true } : c));

    setLatestBidAlert({ bidder: bidderLabel, bidderId: bidderCoachId, amount, isMadness, isBlitz });
    setTimeout(() => setLatestBidAlert(null), 2600);
  }, []);

  // ARBITRO UNICO (eseguito dalla Regia / Presidente per ogni offerta locale o remota)
  const processBidOnAuthority = useCallback((
    bidderId: string,
    mode: 'STEP' | 'EXACT',
    value: number,
    isBlitz = false,
    fromRemote = false
  ) => {
    const s = stateRef.current;
    const ch = activeChannelRef.current;

    const alreadyBought = Object.values(s.purchasedPlayers).some(list => list.some(item => item.player.id === s.activePlayer.id));
    if (alreadyBought) {
      if (fromRemote && ch) {
        ch.send({ type: 'broadcast', event: 'bid_rejected', payload: { bidderCoachId: bidderId, reason: 'Calciatore già assegnato!' } });
      }
      return;
    }

    const coach = s.coaches.find(c => c.id === bidderId);
    if (!coach) return;

    if (s.highestBidderId === bidderId) {
      const msg = 'Questa squadra è già in testa!';
      if (fromRemote && ch) {
        ch.send({ type: 'broadcast', event: 'bid_rejected', payload: { bidderCoachId: bidderId, reason: msg } });
      } else {
        setCustomAlertMessage(msg);
      }
      return;
    }

    const nextBid = mode === 'EXACT'
      ? value
      : (s.highestBidderId ? s.currentBid + value : (s.startFromOne ? value : Math.max(s.activePlayer.basePrice, value)));

    if (mode === 'EXACT' && nextBid <= (s.currentBid || 0)) {
      const msg = `Offerta troppo bassa! Attualmente siamo a ${s.currentBid} FM.`;
      if (fromRemote && ch) {
        ch.send({ type: 'broadcast', event: 'bid_rejected', payload: { bidderCoachId: bidderId, reason: msg } });
      } else {
        setCustomAlertMessage(msg);
      }
      return;
    }

    const maxBid = Math.max(0, coach.budget - Math.max(0, TOTAL_SLOTS - coach.playersCount - 1));
    if (nextBid > maxBid) {
      const msg = `Puntata max superata per ${coach.teamName} (Max: ${maxBid} FM)!`;
      if (fromRemote && ch) {
        ch.send({ type: 'broadcast', event: 'bid_rejected', payload: { bidderCoachId: bidderId, reason: msg } });
      } else {
        setCustomAlertMessage(msg);
      }
      return;
    }

    const roleCount = (s.purchasedPlayers[bidderId] || []).filter(i => i.player.role === s.activePlayer.role).length;
    if (roleCount >= ROLE_LIMITS[s.activePlayer.role]) {
      const msg = `Ruolo ${s.activePlayer.role} pieno per ${coach.teamName}!`;
      if (fromRemote && ch) {
        ch.send({ type: 'broadcast', event: 'bid_rejected', payload: { bidderCoachId: bidderId, reason: msg } });
      } else {
        setCustomAlertMessage(msg);
      }
      return;
    }

    const bidderLabel = `${coach.teamName} (${coach.name})`;
    const madnessThreshold = Math.max(80, Math.round(s.initialBudget * 0.2));
    const isMadness = nextBid >= madnessThreshold || (s.activePlayer.basePrice >= 10 && nextBid >= s.activePlayer.basePrice * 3);
    const newEntry = { bidder: bidderLabel, amount: nextBid, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) };
    const updatedHistory = [newEntry, ...s.bidHistory];

    stateRef.current = {
      ...s,
      currentBid: nextBid,
      highestBidderId: bidderId,
      bidHistory: updatedHistory
    };

    if (mode === 'STEP' && value >= 10 && s.userRole === 'PRESIDENT') {
      speakTelecronista(`Rilancio di ${coach.teamName}: ${nextBid}!`, s.voiceEnabled);
    }

    applyConfirmedBidUI(bidderId, nextBid, updatedHistory, isMadness, isBlitz, bidderLabel);

    if (ch) {
      ch.send({
        type: 'broadcast',
        event: 'bid_state_update',
        payload: {
          bidderCoachId: bidderId,
          amount: nextBid,
          bidHistory: updatedHistory,
          isMadness,
          isBlitz,
          bidderLabel
        }
      });
    }
  }, [applyConfirmedBidUI]);

  const applyAwardState = useCallback((player: Player, winnerCoachId: string, price: number, speak = false) => {
    playContractShowSound();
    try { confetti({ particleCount: 110, spread: 75, origin: { y: 0.6 } }); } catch { /* ignore */ }
    const s = stateRef.current;
    const winnerObj = s.coaches.find(x => x.id === winnerCoachId);
    const clubLabel = winnerObj?.teamName || winnerCoachId;
    const coachLabel = winnerObj?.name || 'Mister';
    
    if (speak) {
      speakTelecronista(`Colpo di mercato! ${player.name} firma con ${clubLabel} per ${price} fantamilioni!`, s.voiceEnabled);
    }
    
    setLastAwardSnapshot({
      player,
      winnerId: winnerCoachId,
      winnerName: coachLabel,
      price,
      hadActiveBid: s.currentBid > 0 && s.highestBidderId !== null,
      previousBid: s.currentBid,
      previousHighestBidderId: s.highestBidderId,
      previousBidHistory: [...s.bidHistory]
    });

    setCoaches(prev => prev.map(c => c.id === winnerCoachId ? { ...c, budget: c.budget - price, playersCount: c.playersCount + 1 } : c));
    setPurchasedPlayers(prev => ({ ...prev, [winnerCoachId]: [...(prev[winnerCoachId] || []), { player, price }] }));
    setAwardModal({ show: true, player, winnerId: winnerCoachId, winnerName: coachLabel, price });
    setCurrentBid(0); setHighestBidderId(null); setCountdown(null); setMarketMadnessActive(false); setIsSendingBid(false);
  }, []);

  const processBidRef = useRef(processBidOnAuthority);
  const applyConfirmedRef = useRef(applyConfirmedBidUI);
  const applyAwardRef = useRef(applyAwardState);
  useEffect(() => {
    processBidRef.current = processBidOnAuthority;
    applyConfirmedRef.current = applyConfirmedBidUI;
    applyAwardRef.current = applyAwardState;
  }, [processBidOnAuthority, applyConfirmedBidUI, applyAwardState]);

  // Canale Supabase principale
  useEffect(() => {
    if (!roomCode || !userRole) return;
    let isMounted = true;
    const ch = supabase.channel(`room_${roomCode}`)
      .on('broadcast', { event: 'bid_request' }, ({ payload }: any) => {
        if (!isMounted || !payload?.bidderCoachId) return;
        if (stateRef.current.userRole === 'PRESIDENT' && !stateRef.current.isPureTvDisplay) {
          processBidRef.current(
            payload.bidderCoachId,
            payload.mode === 'EXACT' ? 'EXACT' : 'STEP',
            Number(payload.value) || 1,
            Boolean(payload.isBlitz),
            true
          );
        }
      })
      .on('broadcast', { event: 'bid_state_update' }, ({ payload }: any) => {
        if (!isMounted || !payload?.bidderCoachId) return;
        applyConfirmedRef.current(
          payload.bidderCoachId,
          payload.amount,
          Array.isArray(payload.bidHistory) ? payload.bidHistory : [],
          Boolean(payload.isMadness),
          Boolean(payload.isBlitz),
          payload.bidderLabel || payload.bidderCoachId
        );
      })
      .on('broadcast', { event: 'bid_rejected' }, ({ payload }: any) => {
        if (!isMounted) return;
        if (stateRef.current.userRole === 'PLAYER' && payload?.bidderCoachId === stateRef.current.playerCoachId) {
          setIsSendingBid(false);
          if (payload?.reason) setCustomAlertMessage(payload.reason);
        }
      })
      .on('broadcast', { event: 'update_coach_avatar' }, ({ payload }: any) => {
        if (!isMounted || !payload?.coachId) return;
        setCoaches(prev => prev.map(c => c.id === payload.coachId ? { ...c, avatar: payload.avatar } : c));
      })
      .on('broadcast', { event: 'player_online' }, ({ payload }: any) => {
        if (payload?.coachId && isMounted) setCoaches(prev => prev.map(c => c.id === payload.coachId ? { ...c, isOnline: true } : c));
      })
      .on('broadcast', { event: 'start_countdown' }, ({ payload }: any) => isMounted && setCountdown(payload?.seconds || 3))
      .on('broadcast', { event: 'change_player' }, ({ payload }: any) => {
        if (payload?.player && isMounted) { 
          setCurrentPlayer(payload.player); 
          setCurrentBid(0); 
          setHighestBidderId(null); 
          setBidHistory([]); 
          setCountdown(null); 
          setAwardModal(null);
          setMarketMadnessActive(false);
          setIsSendingBid(false);
        }
      })
      .on('broadcast', { event: 'close_award_modal' }, () => { if (isMounted) { setAwardModal(null); setCurrentBid(0); setHighestBidderId(null); setIsSendingBid(false); } })
      .on('broadcast', { event: 'player_awarded' }, ({ payload }: any) => {
        payload?.player && applyAwardRef.current(payload.player, payload.winnerId, payload.price, false);
      })
      .on('broadcast', { event: 'bell_alert' }, () => {
        if (isMounted) {
          playMarketBellSound();
          if (navigator.vibrate) navigator.vibrate([100, 50, 100, 50, 150]);
        }
      })
      .on('broadcast', { event: 'sync_league_state' }, ({ payload }: any) => {
        if (!isMounted) return;
        if (payload?.coaches && Array.isArray(payload.coaches)) {
          const syncedCoaches = ensureSinglePresident(payload.coaches);
          setCoaches(syncedCoaches);
          setAvailableRemoteCoaches(syncedCoaches);
        }
        if (payload?.purchasedPlayers) setPurchasedPlayers(payload.purchasedPlayers);
        if (payload?.leagueName) setLeagueName(payload.leagueName);
        if (payload?.activePlayer) setCurrentPlayer(payload.activePlayer);
        if (typeof payload?.currentBid === 'number') setCurrentBid(payload.currentBid);
        if (payload?.highestBidderId !== undefined) setHighestBidderId(payload.highestBidderId);
        if (payload?.bidHistory && Array.isArray(payload.bidHistory)) setBidHistory(payload.bidHistory);
        if (payload?.invalidateUndo) setLastAwardSnapshot(null);
        setIsSendingBid(false);
      })
      .on('broadcast', { event: 'live_reaction' }, ({ payload }: any) => {
        if (payload?.sender && isMounted) { playCountdownBell(false); setLiveReaction(payload); setTimeout(() => setLiveReaction(null), 3800); }
      })
      .on('broadcast', { event: 'request_sync' }, () => {
        if (stateRef.current.userRole === 'PRESIDENT' && !stateRef.current.isPureTvDisplay) {
          ch.send({ type: 'broadcast', event: 'sync_league_state', payload: stateRef.current });
        }
      })
      .subscribe(s => {
        if (!isMounted) return;
        if (s === 'SUBSCRIBED') {
          setIsConnected(true);
          setActiveChannel(ch);
          activeChannelRef.current = ch;
          ch.send({ type: 'broadcast', event: 'request_sync', payload: {} });
          if (userRole === 'PLAYER' && playerCoachId) {
            ch.send({ type: 'broadcast', event: 'player_online', payload: { coachId: playerCoachId } });
          }
        } else if (s === 'CLOSED' || s === 'CHANNEL_ERROR') {
          setTimeout(() => { if (isMounted) setIsConnected(false); }, 3000);
        }
      });
    return () => {
      isMounted = false;
      supabase.removeChannel(ch);
      setActiveChannel(null);
      activeChannelRef.current = null;
      setIsConnected(false);
    };
  }, [roomCode, userRole, playerCoachId]);

  const handleConnectToRoom = () => {
    const clean = inputLeagueName.trim().toUpperCase().replace(/\s+/g, '');
    if (!clean) {
      setCustomAlertMessage('Inserisci il Codice Stanza fornito dal Presidente!');
      return;
    }
    
    if (clean === roomCode && localStorage.getItem(`fb_coaches_${clean}`)) {
      setAvailableRemoteCoaches(coaches);
      setIsRoomCodeConfirmed(true);
      return;
    }

    setIsSearchingRoom(true);
    setIsRoomCodeConfirmed(false);
    setRoomCode(clean);

    const testCh = supabase.channel(`room_${clean}`);
    let resolved = false;

    testCh.on('broadcast', { event: 'sync_league_state' }, ({ payload }: any) => {
      if (payload?.coaches && Array.isArray(payload.coaches) && payload.coaches.length > 0) {
        resolved = true;
        const normalized = ensureSinglePresident(payload.coaches);
        setCoaches(normalized);
        setAvailableRemoteCoaches(normalized);
        if (payload?.purchasedPlayers) setPurchasedPlayers(payload.purchasedPlayers);
        if (payload?.leagueName) setLeagueName(payload.leagueName);
        if (payload?.activePlayer) setCurrentPlayer(payload.activePlayer);
        if (typeof payload?.currentBid === 'number') setCurrentBid(payload.currentBid);
        if (payload?.highestBidderId !== undefined) setHighestBidderId(payload.highestBidderId);
        setIsRoomCodeConfirmed(true);
        setIsSearchingRoom(false);
        supabase.removeChannel(testCh);
      }
    }).subscribe(status => {
      if (status === 'SUBSCRIBED') {
        testCh.send({ type: 'broadcast', event: 'request_sync', payload: {} });
      }
    });

    setTimeout(() => {
      if (!resolved) {
        setIsSearchingRoom(false);
        setIsRoomCodeConfirmed(false);
        supabase.removeChannel(testCh);
        setCustomAlertMessage(`❌ Nessuna sala d'asta attiva con il codice "${clean}". Verifica che il Presidente abbia avviato la stanza!`);
      }
    }, 3000);
  };

  const handleSelectPlayer = useCallback(async (player: Player) => {
    setCurrentPlayer(player); 
    setCurrentBid(0); 
    setHighestBidderId(null); 
    setBidHistory([]); 
    setCustomBidInput(''); 
    setCountdown(null); 
    setAwardModal(null);
    setMarketMadnessActive(false);
    setIsSendingBid(false);
    if (presidentCoach) setSelectedWinnerManualId(presidentCoach.id);
    if (userRole === 'PRESIDENT') speakTelecronista(`In campo ${player.name}, ${player.team}.`, voiceEnabled);
    if (activeChannel) await activeChannel.send({ type: 'broadcast', event: 'change_player', payload: { player } });
  }, [activeChannel, userRole, voiceEnabled, presidentCoach]);

  const handleRoleFilterChange = useCallback((newRole: 'ALL' | Role) => {
    setSelectedRole(newRole);
    const matching = listoneUfficiale
      .filter(p => {
        if (activeLeagueTab === 'REPAIR') {
          if (purchasedPlayerIds.has(p.id)) return false;
        } else {
          if (hidePurchased && purchasedPlayerIds.has(p.id)) return false;
        }
        if (newRole !== 'ALL' && p.role !== newRole) return false;
        return p.name.toLowerCase().includes(searchTerm.toLowerCase()) || p.team.toLowerCase().includes(searchTerm.toLowerCase());
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' }));

    if (matching.length > 0) handleSelectPlayer(matching[0]);
  }, [hidePurchased, purchasedPlayerIds, searchTerm, handleSelectPlayer, activeLeagueTab]);

  const handleRandomPlayer = useCallback(() => {
    if (filteredList.length > 0) handleSelectPlayer(filteredList[Math.floor(Math.random() * filteredList.length)]);
  }, [filteredList, handleSelectPlayer]);

  const handleNextPlayer = useCallback(() => {
    if (filteredList.length === 0) return;
    const currentIndex = filteredList.findIndex(p => p.id === activePlayer.id);
    if (currentIndex !== -1) {
      handleSelectPlayer(filteredList[(currentIndex + 1) % filteredList.length]);
    } else {
      const nextAlpha = filteredList.find(p => p.name.localeCompare(activePlayer.name, 'it', { sensitivity: 'base' }) > 0);
      handleSelectPlayer(nextAlpha || filteredList[0]);
    }
  }, [filteredList, activePlayer.id, activePlayer.name, handleSelectPlayer]);

  const handleCloseAwardAndNext = useCallback(async () => {
    setAwardModal(null);
    if (activeChannel) await activeChannel.send({ type: 'broadcast', event: 'close_award_modal', payload: {} });
    if (userRole === 'PRESIDENT') handleNextPlayer();
  }, [activeChannel, userRole, handleNextPlayer]);

  const handleRaise = useCallback(async (step: number, customBidderId?: string, isBlitz = false) => {
    if (userRole === 'PRESIDENT') {
      const bidderId = customBidderId || selectedWinnerManualId || coaches[0]?.id;
      if (!bidderId) return;
      processBidOnAuthority(bidderId, 'STEP', step, isBlitz, false);
      return;
    }

    if (!playerCoachId || isSendingBid) return;
    if (highestBidderId === playerCoachId) {
      setCustomAlertMessage('La tua squadra è già in testa!');
      return;
    }
    if (!activeChannel) {
      setCustomAlertMessage('Connessione in corso... riprova tra un attimo.');
      return;
    }
    if (navigator.vibrate) navigator.vibrate(isBlitz ? [60, 30, 80] : [30, 20, 30]);
    setIsSendingBid(true);
    setTimeout(() => setIsSendingBid(false), 1200);
    await activeChannel.send({
      type: 'broadcast',
      event: 'bid_request',
      payload: { bidderCoachId: playerCoachId, mode: 'STEP', value: step, isBlitz }
    });
  }, [userRole, selectedWinnerManualId, coaches, processBidOnAuthority, playerCoachId, isSendingBid, highestBidderId, activeChannel]);

  const handleCustomExactBid = useCallback(async () => {
    const val = Number(customBidInput);
    if (isNaN(val) || val <= (currentBid || 0)) {
      setCustomAlertMessage(`Inserisci un importo superiore all'offerta corrente (${currentBid || startingPrice} FM)!`);
      return;
    }

    if (userRole === 'PRESIDENT') {
      const bidderId = selectedWinnerManualId || coaches[0]?.id;
      if (!bidderId) return;
      processBidOnAuthority(bidderId, 'EXACT', val, false, false);
      setCustomBidInput('');
      return;
    }

    if (!playerCoachId || isSendingBid || !activeChannel) return;
    if (highestBidderId === playerCoachId) {
      setCustomAlertMessage('La tua squadra è già in testa!');
      return;
    }
    setIsSendingBid(true);
    setTimeout(() => setIsSendingBid(false), 1200);
    await activeChannel.send({
      type: 'broadcast',
      event: 'bid_request',
      payload: { bidderCoachId: playerCoachId, mode: 'EXACT', value: val, isBlitz: false }
    });
    setCustomBidInput('');
  }, [customBidInput, currentBid, startingPrice, userRole, selectedWinnerManualId, coaches, processBidOnAuthority, playerCoachId, isSendingBid, activeChannel, highestBidderId]);

  const handlePlayerAvatarUpload = async (file: File | null, targetCoachId: string) => {
    if (!file) return;
    try {
      const compressed = await compressImageToAvatar(file);
      setCoaches(prev => prev.map(c => c.id === targetCoachId ? { ...c, avatar: compressed } : c));
      if (activeChannel) {
        await activeChannel.send({
          type: 'broadcast',
          event: 'update_coach_avatar',
          payload: { coachId: targetCoachId, avatar: compressed }
        });
      }
    } catch {
      setCustomAlertMessage('Impossibile caricare questa immagine. Prova un’altra foto.');
    }
  };

  const handleStartGong = () => {
    if (!highestBidderId) {
      setCustomAlertMessage('⚠️ Nessun offerente attivo! Attendi almeno un rilancio prima di far partire il Gong.');
      return;
    }
    setCountdown(3);
    if (activeChannel) activeChannel.send({ type: 'broadcast', event: 'start_countdown', payload: { seconds: 3 } });
  };

  const handleRingBroadcastBell = async () => {
    playMarketBellSound();
    if (activeChannel) {
      await activeChannel.send({ type: 'broadcast', event: 'bell_alert', payload: {} });
    }
  };

  const handleForceSyncAll = async () => {
    if (activeChannel) {
      await activeChannel.send({
        type: 'broadcast',
        event: 'sync_league_state',
        payload: stateRef.current
      });
      setCustomAlertMessage('📡 Sincronizzazione inviata a tutti i telefoni e alla TV!');
    } else {
      setCustomAlertMessage('⚠️ Canale non connesso. Verifica la connessione internet.');
    }
  };

  const handleAward = useCallback(async () => {
    if (purchasedPlayerIds.has(activePlayer.id)) { handleNextPlayer(); return; }

    const price = currentBid > 0 ? currentBid : startingPrice;
    const winnerId = highestBidderId || selectedWinnerManualId || coaches[0]?.id;
    
    if (getCoachRoleCountById(winnerId, activePlayer.role) >= ROLE_LIMITS[activePlayer.role]) { 
      setCustomAlertMessage(`Ruolo ${activePlayer.role} già completato per ${getCoachDisplayById(winnerId)}!`); 
      return; 
    }
    if (price > getCoachMaxBidById(winnerId)) { 
      setCustomAlertMessage(`Budget insufficiente per ${getCoachDisplayById(winnerId)}!`); 
      return; 
    }

    applyAwardState(activePlayer, winnerId, price, userRole === 'PRESIDENT');
    if (activeChannel) await activeChannel.send({ type: 'broadcast', event: 'player_awarded', payload: { player: activePlayer, winnerId, price } });
  }, [purchasedPlayerIds, activePlayer, handleNextPlayer, currentBid, startingPrice, highestBidderId, selectedWinnerManualId, coaches, getCoachRoleCountById, getCoachMaxBidById, getCoachDisplayById, applyAwardState, userRole, activeChannel]);

  const handleUndoLastAward = async () => {
    if (!lastAwardSnapshot) return;
    const { player, winnerId, price, hadActiveBid, previousBid, previousHighestBidderId, previousBidHistory } = lastAwardSnapshot;
    
    const uCoaches = coaches.map(c => c.id === winnerId ? { ...c, budget: c.budget + price, playersCount: Math.max(0, c.playersCount - 1) } : c);
    const uPurchased = { ...purchasedPlayers, [winnerId]: (purchasedPlayers[winnerId] || []).filter(i => i.player.id !== player.id) };
    
    const restoredBid = hadActiveBid ? previousBid : 0;
    const restoredBidderId = hadActiveBid ? previousHighestBidderId : null;
    const restoredHistory = hadActiveBid ? previousBidHistory : [];

    setCoaches(uCoaches);
    setPurchasedPlayers(uPurchased);
    setLastAwardSnapshot(null);
    setAwardModal(null);
    setCurrentPlayer(player);
    setCurrentBid(restoredBid);
    setHighestBidderId(restoredBidderId);
    setBidHistory(restoredHistory);

    if (activeChannel) {
      await activeChannel.send({
        type: 'broadcast',
        event: 'sync_league_state',
        payload: {
          coaches: uCoaches,
          purchasedPlayers: uPurchased,
          leagueName,
          activePlayer: player,
          currentBid: restoredBid,
          highestBidderId: restoredBidderId,
          bidHistory: restoredHistory,
          invalidateUndo: true
        }
      });
    }
  };

  const handleResetRostersForRealAuction = async () => {
    const updatedCoaches = coaches.map(c => ({ ...c, playersCount: 0 }));
    setPurchasedPlayers({});
    setCoaches(updatedCoaches);
    setLastAwardSnapshot(null);
    setAwardModal(null);
    setBidHistory([]);
    setCurrentBid(0);
    setHighestBidderId(null);
    setShowLeagueSettingsModal(false);
    setCustomAlertMessage('🧹 Rose azzerate con successo! I crediti e le squadre sono pronti per l’asta ufficiale.');
    
    if (activeChannel) {
      await activeChannel.send({
        type: 'broadcast',
        event: 'sync_league_state',
        payload: { coaches: updatedCoaches, purchasedPlayers: {}, leagueName, activePlayer, currentBid: 0, highestBidderId: null, bidHistory: [] }
      });
    }
  };

  const handleLoadDemo8Teams = () => {
    const normalized = ensureSinglePresident(DEFAULT_DEMO_COACHES);
    setCoaches(normalized);
    setSelectedWinnerManualId(normalized[0].id);
  };

  const sendLiveReaction = async (emoji: string, label: string) => {
    const senderObj = coaches.find(x => x.id === playerCoachId);
    const senderLabel = userRole === 'PRESIDENT' ? 'Il Presidente' : (senderObj ? `${senderObj.teamName} (${senderObj.name})` : 'Partecipante');
    const payload = { sender: senderLabel, emoji, label };
    playCountdownBell(true); setLiveReaction(payload); setTimeout(() => setLiveReaction(null), 3800);
    if (activeChannel) await activeChannel.send({ type: 'broadcast', event: 'live_reaction', payload });
  };

  useEffect(() => {
    if (countdown === null) return;
    if (countdown > 0) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
      playCountdownBell(countdown === 1);
      const t = setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => clearTimeout(t);
    } else {
      setCountdown(null);
      if (userRole === 'PRESIDENT' && !isPureTvDisplay) handleAward();
    }
  }, [countdown, userRole, isPureTvDisplay, handleAward]);

  const inviteUrl = `https://fantasybuzz.it${window.location.pathname}?room=${roomCode}`;
  const handleShareWhatsAppInvite = () => window.open(`https://wa.me/?text=${encodeURIComponent(`\u{26BD} Entra nello studio TV dell'asta di Fantacalcio *${leagueName}*!\n\u{1F4F2} Clicca qui per aprire il tuo Buzzer: ${inviteUrl}\n\u{1F511} Codice Stanza: *${roomCode}*`)}`, '_blank');
  const handleCopyRoomCode = () => { navigator.clipboard?.writeText(roomCode); setCodeCopied(true); setTimeout(() => setCodeCopied(false), 2000); };

  const handleShareViralDealWhatsApp = () => {
    if (!awardModal) return;
    const winnerObj = coaches.find(x => x.id === awardModal.winnerId);
    const club = winnerObj?.teamName || awardModal.winnerName;
    const stamp = getViralStampInfo(awardModal.price, awardModal.player.basePrice, initialBudget);
    const viralText = `\u{1F525} *${stamp.label}* \u{1F525}\n\u{270D}\u{FE0F} *${awardModal.player.name}* (${awardModal.player.team}) firma con *${club.toUpperCase()}* (${awardModal.winnerName}) per *${awardModal.price} FM*!\n\n\u{1F4FA} Asta del Fantacalcio trasformata in uno Show TV con *FantasyBuzz*!\n\u{1F449} Provalo gratis con la tua lega su https://fantasybuzz.it`;
    window.open(`https://wa.me/?text=${encodeURIComponent(viralText)}`, '_blank');
  };

  const handleShareRosterWhatsApp = (coachId: string) => {
    const coachObj = coaches.find(x => x.id === coachId);
    if (!coachObj) return;
    const items = purchasedPlayers[coachId] || [];
    let text = `\u{1F4CB} *ROSA UFFICIALE: ${coachObj.teamName.toUpperCase()}* (Mister: ${coachObj.name})\n`;
    text += `\u{1F4B0} Crediti Residui: *${coachObj.budget} FM* • Calciatori: *${items.length}/25*\n\n`;
    (['P', 'D', 'C', 'A'] as const).forEach(role => {
      const roleName = role === 'P' ? 'PORTIERI' : role === 'D' ? 'DIFENSORI' : role === 'C' ? 'CENTROCAMPISTI' : 'ATTACCANTI';
      const roleItems = items.filter(i => i.player.role === role);
      text += `*${roleName} (${roleItems.length}):*\n`;
      if (roleItems.length === 0) text += `_Nessun acquisto_\n`;
      roleItems.forEach(i => { text += `• ${i.player.name} (${i.player.team}) - ${i.price} FM\n`; });
      text += `\n`;
    });
    text += `\u{26A1} Generato con FantasyBuzz - https://fantasybuzz.it`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  const richestCoach = useMemo(() => [...coaches].sort((a, b) => b.budget - a.budget)[0], [coaches]);
  const poorestCoach = useMemo(() => [...coaches].sort((a, b) => a.budget - b.budget)[0], [coaches]);
  const fullestCoach = useMemo(() => [...coaches].sort((a, b) => b.playersCount - a.playersCount)[0], [coaches]);
  const topPurchase = useMemo(() => [...allPurchasesFeed].sort((a, b) => b.price - a.price)[0] || null, [allPurchasesFeed]);
  const lowCostKing = useMemo<{ teamName: string; count: number } | null>(() => {
    let best: { teamName: string; count: number } | null = null;
    for (const c of coaches) {
      const cnt = (purchasedPlayers[c.id] || []).filter(i => i.price === 1).length;
      if (!best || cnt > best.count) {
        best = { teamName: c.teamName, count: cnt };
      }
    }
    return best;
  }, [coaches, purchasedPlayers]);

  // GENERATORE PRIMA PAGINA "LA GAZZETTA DELLA LEGA" (PNG 1080x1350)
  const handleDownloadGazzettaFrontPage = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FDE7EF';
    ctx.fillRect(0, 0, 1080, 1350);

    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 8;
    ctx.strokeRect(28, 28, 1024, 1294);

    ctx.fillStyle = '#111827';
    ctx.fillRect(48, 48, 984, 46);
    ctx.fillStyle = '#FDE7EF';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`EDIZIONE SPECIALE ASTA • ${new Date().toLocaleDateString('it-IT')}`, 68, 79);
    ctx.textAlign = 'right';
    ctx.fillText('FANTASYBUZZ.IT', 1012, 79);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#BE123C';
    ctx.font = '900 76px Georgia, serif';
    ctx.fillText('LA GAZZETTA DELLA LEGA', 540, 180);

    ctx.fillStyle = '#111827';
    ctx.font = '900 32px system-ui, sans-serif';
    ctx.fillText(`« ${leagueName.toUpperCase()} » — PAGELLE & RECORD DEL MERCATO`, 540, 232);

    ctx.fillStyle = '#111827';
    ctx.fillRect(48, 255, 984, 5);

    ctx.fillStyle = '#111827';
    ctx.fillRect(48, 285, 984, 330);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 5;
    ctx.strokeRect(48, 285, 984, 330);

    ctx.fillStyle = '#F59E0B';
    ctx.font = '900 28px system-ui, sans-serif';
    ctx.fillText('🔥 COLPO COPERTINA DELLA SERATA 🔥', 540, 342);

    if (topPurchase) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 78px system-ui, sans-serif';
      ctx.fillText(topPurchase.player.name.toUpperCase(), 540, 445);
      ctx.fillStyle = '#10B981';
      ctx.font = '900 44px system-ui, sans-serif';
      ctx.fillText(`A ${topPurchase.teamName.toUpperCase()} PER ${topPurchase.price} FM!`, 540, 520);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '700 26px system-ui, sans-serif';
      ctx.fillText(`Mister ${topPurchase.coachName} fa saltare il banco in sala d'asta`, 540, 575);
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 62px system-ui, sans-serif';
      ctx.fillText('MERCATO APERTO!', 540, 460);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '700 28px system-ui, sans-serif';
      ctx.fillText('In attesa dei primi grandi colpi di mercato', 540, 530);
    }

    const boxes = [
      { title: '👑 IL PAPERONE', sub: 'Più crediti rimasti', val: richestCoach ? `${richestCoach.teamName}` : '-', extra: richestCoach ? `${richestCoach.budget} FM` : '' },
      { title: '💸 MANI BUCATE', sub: 'Ha speso di più', val: poorestCoach ? `${poorestCoach.teamName}` : '-', extra: poorestCoach ? `Rimasti ${poorestCoach.budget} FM` : '' },
      { title: '💎 RE DEL LOW COST', sub: 'Più colpi a 1 FM', val: lowCostKing && lowCostKing.count > 0 ? lowCostKing.teamName : 'Nessuno', extra: lowCostKing && lowCostKing.count > 0 ? `${lowCostKing.count} acquisti a 1 FM` : 'Tutti top player' },
      { title: '📊 GIRO D\'AFFARI', sub: 'Totale speso in sala', val: `${coaches.reduce((a, c) => a + Math.max(0, initialBudget - c.budget), 0)} FM`, extra: `${totalPurchasesCount} calciatori battuti` }
    ];

    boxes.forEach((b, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const bx = 48 + col * 504;
      const by = 648 + row * 265;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(bx, by, 480, 240);
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 4;
      ctx.strokeRect(bx, by, 480, 240);

      ctx.fillStyle = '#BE123C';
      ctx.font = '900 28px system-ui, sans-serif';
      ctx.fillText(b.title, bx + 240, by + 55);

      ctx.fillStyle = '#64748B';
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.fillText(b.sub, bx + 240, by + 95);

      ctx.fillStyle = '#111827';
      ctx.font = '900 36px system-ui, sans-serif';
      ctx.fillText(b.val.slice(0, 22), bx + 240, by + 155);

      ctx.fillStyle = '#059669';
      ctx.font = '800 26px system-ui, sans-serif';
      ctx.fillText(b.extra, bx + 240, by + 205);
    });

    ctx.fillStyle = '#111827';
    ctx.font = '900 26px system-ui, sans-serif';
    ctx.fillText('⚡ CREATO GRATIS LIVE SU FANTASYBUZZ.IT • L\'ASTA DIVENTA UNO SHOW TV', 540, 1265);

    const fileName = `Gazzetta_${leagueName.replace(/\s+/g, '_')}.png`;
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/png'));
    if (!blob) return;
    const file = new File([blob], fileName, { type: 'image/png' });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `La Gazzetta di ${leagueName}`,
          text: `📰 Ecco la Prima Pagina ufficiale della nostra asta di Fantacalcio su FantasyBuzz.it!`
        });
        return;
      } catch { /* fallback download */ }
    }
    const a = document.createElement('a');
    a.download = fileName;
    a.href = URL.createObjectURL(blob);
    a.click();
  };

  const handleDownloadSocialCard = async () => {
    if (!awardModal) return;
    const winnerObj = coaches.find(x => x.id === awardModal.winnerId);
    const club = winnerObj?.teamName || `FC ${awardModal.winnerName}`;
    const stamp = getViralStampInfo(awardModal.price, awardModal.player.basePrice, initialBudget);
    const roleColors: Record<string, string> = { P: '#f59e0b', D: '#10b981', C: '#38bdf8', A: '#f43f5e' };

    const canvas = document.createElement('canvas');
    canvas.width = 1080; 
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bg = ctx.createLinearGradient(0, 0, 1080, 1920);
    bg.addColorStop(0, '#021B12'); 
    bg.addColorStop(0.55, '#062E1E'); 
    bg.addColorStop(1, '#021B12');
    ctx.fillStyle = bg; 
    ctx.fillRect(0, 0, 1080, 1920);

    const glow = ctx.createRadialGradient(540, 720, 30, 540, 720, 780);
    glow.addColorStop(0, 'rgba(16,185,129,0.28)'); 
    glow.addColorStop(1, 'rgba(16,185,129,0)');
    ctx.fillStyle = glow; 
    ctx.fillRect(0, 0, 1080, 1920);

    ctx.strokeStyle = '#F59E0B'; 
    ctx.lineWidth = 6;
    ctx.strokeRect(36, 36, 1008, 1848);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff'; 
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.fillText('FANTASYBUZZ • ASTA FANTACALCIO', 540, 165);
    ctx.fillStyle = '#F59E0B'; 
    ctx.font = '800 32px system-ui, sans-serif';
    ctx.fillText(leagueName.toUpperCase(), 540, 225);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(170, 280, 740, 80);
    ctx.strokeStyle = stamp.color; 
    ctx.lineWidth = 4;
    ctx.strokeRect(170, 280, 740, 80);
    ctx.fillStyle = stamp.color; 
    ctx.font = '900 38px system-ui, sans-serif';
    ctx.fillText(stamp.label, 540, 332);

    ctx.fillStyle = '#0B132B';
    ctx.fillRect(100, 420, 880, 580);
    ctx.strokeStyle = '#F59E0B'; 
    ctx.lineWidth = 3;
    ctx.strokeRect(100, 420, 880, 580);

    ctx.fillStyle = roleColors[awardModal.player.role] || '#10b981';
    ctx.fillRect(150, 465, 110, 64);
    ctx.fillStyle = '#0B132B'; 
    ctx.font = '900 36px system-ui, sans-serif';
    ctx.fillText(awardModal.player.role, 205, 510);

    drawTeamBadgeOnCanvas(ctx, awardModal.player.team, 640, 460, 62);
    ctx.fillStyle = '#e2e8f0'; 
    ctx.font = '800 28px system-ui, sans-serif';
    ctx.fillText(awardModal.player.team.toUpperCase(), 810, 505);

    ctx.beginPath(); 
    ctx.arc(540, 675, 105, 0, Math.PI * 2);
    ctx.fillStyle = '#060D1E'; 
    ctx.fill();
    ctx.strokeStyle = '#F59E0B'; 
    ctx.lineWidth = 4; 
    ctx.stroke();
    ctx.fillStyle = '#F59E0B'; 
    ctx.font = '900 95px system-ui, sans-serif';
    ctx.fillText(awardModal.player.name.charAt(0).toUpperCase(), 540, 708);

    ctx.fillStyle = '#ffffff'; 
    ctx.font = '900 66px system-ui, sans-serif';
    ctx.fillText(awardModal.player.name.toUpperCase(), 540, 880);
    ctx.fillStyle = '#94A3B8'; 
    ctx.font = '700 28px system-ui, sans-serif';
    ctx.fillText(`QUOTAZIONE BASE: ${awardModal.player.basePrice} FM  •  MV: ${awardModal.player.mv || '6.00'}`, 540, 945);

    ctx.fillStyle = '#F59E0B'; 
    ctx.font = '900 150px system-ui, sans-serif';
    ctx.fillText(`${awardModal.price} FM`, 540, 1210);

    ctx.fillStyle = '#0B132B';
    ctx.fillRect(120, 1330, 840, 220);
    ctx.strokeStyle = '#10b981'; 
    ctx.lineWidth = 3;
    ctx.strokeRect(120, 1330, 840, 220);
    ctx.fillStyle = '#94A3B8'; 
    ctx.font = '800 26px system-ui, sans-serif';
    ctx.fillText('TESSERATO DALLA FANTA-SOCIETÀ', 540, 1390);
    ctx.fillStyle = '#10b981'; 
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.fillText(club.toUpperCase(), 540, 1460);
    ctx.fillStyle = '#cbd5e1'; 
    ctx.font = '700 30px system-ui, sans-serif';
    ctx.fillText(`Fantallenatore: ${awardModal.winnerName}`, 540, 1515);

    ctx.fillStyle = '#ffffff'; 
    ctx.font = '28px system-ui, sans-serif';
    ctx.fillText('L’ASTA DEL FANTACALCIO DIVENTA UNO SHOW LIVE • FANTASYBUZZ.IT', 540, 1720);

    const fileName = `FantasyBuzz_${awardModal.player.name.replace(/\s+/g, '_')}.png`;
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/png'));
    if (!blob) return;
    const file = new File([blob], fileName, { type: 'image/png' });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `${stamp.label}: ${awardModal.player.name}`,
          text: `🔥 ${awardModal.player.name} firma con ${club} per ${awardModal.price} FM!`
        });
        return;
      } catch { /* fallback download */ }
    }
    const a = document.createElement('a'); 
    a.download = fileName; 
    a.href = URL.createObjectURL(blob); 
    a.click();
  };

  const handleExportCSV = () => {
    let csv = 'data:text/csv;charset=utf-8,Squadra Fantacalcio,Allenatore,Calciatore,Ruolo,Club Serie A,Prezzo\n';
    coaches.forEach(c => (purchasedPlayers[c.id] || []).forEach(i => { csv += `"${c.teamName}","${c.name}","${i.player.name}","${i.player.role}","${i.player.team}",${i.price}\n`; }));
    const a = document.createElement('a'); a.href = encodeURI(csv); a.download = `Rose_${leagueName}.csv`; a.click();
  };

  const tickerItems = useMemo(() => {
    const items = allPurchasesFeed.slice(0, 8).map(p => `✅ UFFICIALE: ${p.player.name.toUpperCase()} AI "${p.teamName.toUpperCase()}" (${p.coachName}) PER ${p.price} FM`);
    if (items.length === 0) items.push(`⚽ STUDIO FANTACALCIO APERTO PER "${leagueName.toUpperCase()}" • CODICE STANZA AMICI: ${roomCode}`);
    if (richestCoach) items.push(`💰 PAPERONE: ${richestCoach.teamName.toUpperCase()} (${richestCoach.budget} FM)`);
    return items;
  }, [allPurchasesFeed, leagueName, roomCode, richestCoach]);

  const tickerDurationSeconds = useMemo(() => Math.max(24, tickerItems.length * 7.5), [tickerItems.length]);

  return (
    <>
      <style>{`
        @keyframes paparazziFlash { 0% { opacity: 0.95; } 25% { opacity: 0.1; } 45% { opacity: 0.85; } 100% { opacity: 0; } }
        @keyframes signContractReveal { 0% { clip-path: inset(0 100% 0 0); } 100% { clip-path: inset(0 0 0 0); } }
        @keyframes stampSlamEffect { 0% { transform: scale(3.5) rotate(-25deg); opacity: 0; } 100% { transform: scale(1) rotate(-8deg); opacity: 1; } }
        @keyframes tickerMarquee { 0% { transform: translateX(0%); } 100% { transform: translateX(-50%); } }
        @keyframes stadiumSpotlight {
          0%, 100% { transform: rotate(-12deg) scale(1); opacity: 0.35; }
          50% { transform: rotate(12deg) scale(1.15); opacity: 0.6; }
        }
        @keyframes pitchLightGlow {
          0%, 100% { opacity: 0.55; transform: scale(1); }
          50% { opacity: 0.85; transform: scale(1.05); }
        }
        @keyframes floatBotAvatar {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-7px); }
        }
      `}</style>

      {/* ======================================================== */}
      {/* 1. SCHERMATA INIZIALE: HERO / CONFIGURAZIONE LEGA        */}
      {/* ======================================================== */}
      {!userRole ? (
        <div
          className="min-h-screen w-full text-white flex flex-col items-center justify-between p-2 md:p-4 select-none overflow-y-auto relative z-10"
          style={{ background: `radial-gradient(circle at 50% 18%, rgba(16, 185, 129, 0.28) 0%, rgba(4, 28, 18, 0.96) 55%, rgba(2, 10, 18, 1) 100%)` }}
        >
          <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
            <div className="absolute -top-32 left-1/4 w-96 h-[550px] bg-gradient-to-b from-emerald-400/20 via-cyan-400/5 to-transparent blur-3xl" style={{ animation: 'stadiumSpotlight 7s ease-in-out infinite' }} />
            <div className="absolute -top-32 right-1/4 w-96 h-[550px] bg-gradient-to-b from-amber-400/20 via-emerald-400/5 to-transparent blur-3xl" style={{ animation: 'stadiumSpotlight 9s ease-in-out infinite reverse' }} />
          </div>

          <div className="max-w-2xl w-full text-center space-y-1 pt-0.5 relative z-10">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <div className="inline-flex items-center gap-1.5 bg-[#060D1E]/95 border border-amber-400/70 px-3 py-0.5 rounded-full shadow-lg">
                <BuzzMark size={15} />
                <span className="text-[11px] font-black uppercase tracking-widest text-amber-400">
                  🔥 PROMO RIPARAZIONE 2027: <span className="line-through text-slate-400 mx-1">9,99€</span> GRATIS (0€) • ZERO REGISTRAZIONI
                </span>
              </div>
              <button
                type="button"
                onClick={handleTriggerInstall}
                className={`border font-black px-2.5 py-0.5 rounded-full text-[10px] uppercase cursor-pointer flex items-center gap-1 shadow-sm transition-all ${
                  spotlightTarget === 'HERO_PWA'
                    ? 'bg-cyan-400 text-slate-950 border-white ring-4 ring-amber-400 shadow-[0_0_30px_rgba(245,158,11,1)] scale-105 animate-pulse'
                    : 'bg-cyan-500/20 border-cyan-400/60 text-cyan-300 hover:bg-cyan-500/30'
                }`}
              >
                <Smartphone size={11} /> 📲 Salva App su Telefono
              </button>
            </div>
            
            <h1 className="text-2xl md:text-4xl font-black uppercase tracking-tight leading-tight drop-shadow-xl">
              L'Asta del Fantacalcio<br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-emerald-300 to-cyan-400">diventa uno Show TV.</span>
            </h1>
            <p className="text-xs md:text-sm text-slate-200 font-semibold max-w-xl mx-auto leading-tight">
              Addio Excel: Regia sulla TV, Buzzer live sullo smartphone.<br className="hidden sm:inline" /> In salotto sul divano o a distanza da qualsiasi parte del mondo.
            </p>
          </div>

          {/* SIMULATORE HERO */}
          <div className="max-w-2xl w-full my-1.5 bg-gradient-to-b from-[#0B1528] to-[#040C1A] border-2 border-amber-400/80 rounded-2xl p-3 md:p-3.5 shadow-[0_0_40px_rgba(245,158,11,0.22)] relative z-10">
            <div className="text-center mb-1.5 flex items-center justify-center gap-2">
              <span className="bg-amber-400/20 text-amber-300 border border-amber-400/50 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-widest inline-flex items-center gap-1.5 shadow-sm">
                <Sparkles size={12} className="text-amber-400" /> PROVA IL SIMULATORE LIVE QUI SOTTO
              </span>
            </div>

            <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 items-center bg-[#060D1E]/95 p-3 rounded-xl border transition-all ${
              spotlightTarget === 'HERO_SIM' 
                ? 'border-amber-400 ring-4 ring-amber-400 shadow-[0_0_40px_rgba(245,158,11,1)] scale-[1.02] animate-pulse' 
                : 'border-slate-700'
            }`}>
              <div className={`bg-gradient-to-b from-[#0B162C] to-[#030914] border-2 rounded-xl p-2.5 text-center shadow-2xl relative overflow-hidden transition-all duration-300 ${heroFlash ? 'border-amber-300 shadow-[0_0_35px_rgba(245,158,11,0.85)] scale-[1.02]' : 'border-emerald-500/70'}`}>
                <div className="flex justify-between items-center text-[11px] font-black text-slate-300 mb-1 border-b border-slate-800 pb-1">
                  <div className="flex items-center gap-1">
                    <span className="bg-rose-600 text-white px-1.5 py-0.2 rounded font-black text-[9px]">A</span>
                    <TeamBadge team="inter" size={15} />
                    <span className="font-extrabold text-white tracking-wider">INTER</span>
                  </div>
                  <span className="text-emerald-400 font-extrabold uppercase flex items-center gap-1 bg-emerald-950/70 px-1.5 py-0.2 rounded border border-emerald-500/40 text-[9px]">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" /> 🖥️ REGIA TV
                  </span>
                </div>

                <h3 className="text-xl md:text-2xl font-black text-white uppercase tracking-tight drop-shadow-md">
                  LAUTARO MARTINEZ
                </h3>

                <div className="flex justify-center items-center gap-2 text-[11px] font-bold text-slate-300 mt-0.5">
                  <span className="bg-[#020712] px-2 py-0.5 rounded border border-slate-700">Base: <strong className="text-amber-400">38 FM</strong></span>
                  <span className="bg-[#020712] px-2 py-0.5 rounded border border-slate-700">FantaMedia: <strong className="text-cyan-400">8.40</strong></span>
                </div>

                <div className={`my-1 bg-gradient-to-r from-amber-500/25 via-amber-400/40 to-amber-500/25 py-1.5 rounded-lg border-2 border-amber-400/80 transition-transform ${heroFlash ? 'scale-105 bg-amber-400/40' : 'scale-100'}`}>
                  <span className="text-[9px] text-amber-300 font-extrabold block uppercase tracking-wider">Offerta Corrente</span>
                  <span className="text-2xl md:text-3xl font-black text-amber-400 tracking-tight">{heroBid} <span className="text-sm font-bold">FM</span></span>
                </div>

                <div>
                  <span className={`text-[11px] font-black px-2.5 py-0.5 rounded-full inline-block transition-all shadow-md ${heroBidder === 'La Tua Fanta-Squadra' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-200'}`}>
                    {heroBidder === 'La Tua Fanta-Squadra' ? '🔥 SEI IN TESTA TU!' : `In testa: ${heroBidder}`}
                  </span>
                </div>

                <div className="mt-1 text-[10px] font-black text-amber-300/90 tracking-tight">
                  {heroIdleWarning ? '⏳ E uno... E due... Premi il Buzzer!' : '⚡ Battuta live: rilancia con 1 click'}
                </div>
              </div>

              <div className="flex flex-col items-center justify-center gap-1.5 py-0.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300 flex items-center gap-1 bg-[#020712] px-2.5 py-0.5 rounded-full border border-cyan-500/40 shadow-sm">
                  📱 IL TUO TELEFONO (BUZZER)
                </span>
                
                <button
                  type="button"
                  onClick={handleHeroBuzzerClick}
                  className={`w-32 h-32 md:w-36 md:h-36 rounded-full flex flex-col items-center justify-center gap-0.5 text-slate-950 font-black cursor-pointer select-none transition-transform active:scale-90 ${
                    heroBuzzerPressed
                      ? 'scale-90 bg-emerald-400 shadow-[0_0_35px_rgba(16,185,129,0.95)]'
                      : 'bg-gradient-to-b from-amber-200 via-amber-400 to-amber-600 border-4 border-amber-100 shadow-2xl hover:brightness-105'
                  }`}
                  style={{ animation: heroBuzzerPressed ? 'none' : 'pitchLightGlow 2.4s infinite' }}
                >
                  <Zap size={28} className="fill-slate-950 drop-shadow" />
                  <span className="text-lg md:text-xl font-black uppercase tracking-wider leading-none">BUZZ!</span>
                  <span className="text-[10px] font-black bg-slate-950/20 px-2 py-0.2 rounded-full mt-0.5">+2 FM</span>
                </button>

                <span className="text-[11px] text-slate-300 font-bold text-center">
                  👆 Tocca per rilanciare con l'audio!
                </span>
              </div>
            </div>

            <div className="mt-2.5">
              <button
                type="button"
                onClick={() => {
                  setCustomLeagueInput('');
                  setInitialBudget(500);
                  setCoaches(ensureSinglePresident(DEFAULT_DEMO_COACHES));
                  setShowCustomLeagueModal(true);
                }}
                className={`w-full py-2.5 px-4 rounded-xl text-xs md:text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer font-black transition-all ${
                  spotlightTarget === 'HERO_START'
                    ? 'bg-emerald-400 text-slate-950 ring-4 ring-amber-400 shadow-[0_0_35px_rgba(245,158,11,1)] scale-105 animate-pulse'
                    : 'bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-500 hover:from-emerald-400 text-slate-950 shadow-lg active:scale-98'
                }`}
              >
                <Zap size={16} className="fill-slate-950" /> 🚀 CONFIGURA & AVVIA LEGA (<span className="line-through opacity-75 mx-0.5">9,99€</span> 0€)
              </button>
            </div>

            <div className={`mt-2 bg-[#020712] p-2 rounded-xl border flex flex-col sm:flex-row items-center gap-2 transition-all ${
              spotlightTarget === 'HERO_CONNECT'
                ? 'border-amber-400 ring-4 ring-amber-400 shadow-[0_0_35px_rgba(245,158,11,1)] scale-[1.02] animate-pulse'
                : 'border-cyan-500/30'
            }`}>
              <span className="text-[11px] font-black uppercase text-cyan-300 shrink-0 flex items-center gap-1">
                🔑 CODICE STANZA:
              </span>
              <input
                type="text"
                placeholder="Es. BUZZ4921..."
                value={inputLeagueName}
                onChange={e => { 
                  setInputLeagueName(e.target.value); 
                  setIsRoomCodeConfirmed(false); 
                }}
                className="w-full flex-1 bg-[#0B1528] border border-slate-700 rounded-lg p-1.5 text-xs text-amber-400 font-black tracking-widest text-center uppercase focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <button
                type="button"
                disabled={isSearchingRoom}
                onClick={handleConnectToRoom}
                className="w-full sm:w-auto px-5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 rounded-lg font-black text-xs uppercase cursor-pointer shrink-0 shadow-md flex items-center justify-center gap-1.5 focus:outline-none focus:ring-4 focus:ring-amber-400"
              >
                {isSearchingRoom ? (
                  <>
                    <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    <span>VERIFICA...</span>
                  </>
                ) : (
                  'ENTRA NELLA STANZA'
                )}
              </button>
            </div>

            {savedRoomsHistory.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                <span className="text-[10px] font-bold text-slate-400">📌 Le tue leghe salvate:</span>
                {savedRoomsHistory.map(r => (
                  <button
                    key={r.code}
                    type="button"
                    onClick={() => {
                      setInputLeagueName(r.code);
                      setRoomCode(r.code);
                    }}
                    className="px-2 py-0.5 bg-[#0B1528] hover:bg-cyan-950 border border-cyan-500/40 rounded-lg text-[10px] font-black text-amber-300 cursor-pointer transition-colors"
                    title={`Carica la stanza ${r.name} creata il ${r.date}`}
                  >
                    {r.name} ({r.code})
                  </button>
                ))}
              </div>
            )}

            {isRoomCodeConfirmed && availableRemoteCoaches.length > 0 && (
              <div className="space-y-2 pt-2.5 mt-2 border-t border-slate-800 text-left">
                <label className="text-xs font-bold text-emerald-400 block uppercase text-center">
                  ✅ Stanza "{roomCode}" Trovata! Scegli come entrare:
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setUserRole('PRESIDENT');
                      setIsPureTvDisplay(true);
                    }}
                    className="w-full py-2.5 px-3 bg-gradient-to-r from-amber-500 to-amber-400 hover:brightness-110 text-slate-950 font-black rounded-xl text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer shadow-md focus:outline-none focus:ring-4 focus:ring-white"
                  >
                    <Tv size={15} /> 📺 Proietta su TV
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUserRole('PRESIDENT');
                      setIsPureTvDisplay(false);
                    }}
                    className="w-full py-2.5 px-3 bg-purple-600 hover:bg-purple-500 text-white font-black rounded-xl text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer shadow-md"
                  >
                    <Crown size={15} /> 🎛️ Apri Regia Comandi
                  </button>
                </div>

                <span className="text-[10px] font-bold text-slate-400 block text-center uppercase pt-1">Oppure apri il Buzzer sul tuo smartphone come Mister:</span>
                <div className="grid grid-cols-2 gap-1.5 min-h-[110px] max-h-40 overflow-y-auto">
                  {availableRemoteCoaches.map(c => (
                    <button
                      key={c.id}
                      onClick={() => {
                        setPlayerCoachId(c.id);
                        setSelectedRosterCoachId(c.id);
                        setCoaches(prev => prev.map(x => x.id === c.id ? { ...x, isOnline: true } : x));
                        setUserRole('PLAYER');
                        setIsPureTvDisplay(false);
                      }}
                      className={`p-2 border rounded-lg text-left cursor-pointer transition-all flex items-center gap-2 ${
                        c.isPresident 
                          ? 'bg-amber-500/20 border-amber-400 hover:bg-amber-500/30' 
                          : 'bg-[#0B132B] border-slate-800 hover:border-cyan-400'
                      }`}
                    >
                      <CoachAvatar coach={c} size={28} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-extrabold text-amber-400 text-xs block truncate">{c.teamName}</span>
                          {c.isPresident && <span className="text-[8px] bg-amber-400 text-slate-950 font-black px-1 rounded uppercase shrink-0">Buzzer</span>}
                        </div>
                        <span className="text-[10px] text-slate-300 block truncate">Mister: {c.name}</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <footer className="max-w-2xl w-full text-center space-y-0.5 py-1.5 border-t border-slate-800 text-[10px] text-slate-400 relative z-10">
            <div className="flex flex-wrap justify-center gap-3 font-bold text-slate-300">
              <button onClick={() => setActiveLegalSection('TERMS')} className="hover:text-amber-400 cursor-pointer">Termini del Servizio</button>
              <span>•</span>
              <button onClick={() => setActiveLegalSection('PRIVACY')} className="hover:text-amber-400 cursor-pointer">Privacy Policy</button>
              <span>•</span>
              <button onClick={() => setActiveLegalSection('SUPPORT')} className="hover:text-amber-400 cursor-pointer">Supporto Tecnico</button>
            </div>
            <p>FantasyBuzz Live Arena © 2026/2027 • Gestione Asta Fantacalcio per TV e Smartphone • Mercato di Riparazione.</p>
          </footer>
        </div>
      ) : (
        <div className="h-screen w-screen font-sans flex flex-col justify-between p-1.5 sm:p-2 select-none overflow-hidden relative z-10 bg-[#020D08] text-slate-200">
          
          {/* ======================================================== */}
          {/* 2. REGIA TV (Ruolo: PRESIDENTE)                          */}
          {/* ======================================================== */}
          {userRole === 'PRESIDENT' && !isPureTvDisplay && (
            <div className="bg-[#051C12]/90 border border-emerald-500/40 rounded-xl px-2.5 py-1 mb-1 flex items-center justify-between text-xs shrink-0 backdrop-blur-md">
              <div className="flex items-center gap-2">
                <span className="text-slate-200 truncate max-w-[170px] sm:max-w-none">🎁 <strong className="text-emerald-400">Asta:</strong> {roomCode}</span>
                
                {showRoomCodeArrow && (
                  <button
                    onClick={() => {
                      setShowQrModal(true);
                      setShowRoomCodeArrow(false);
                    }}
                    className="hidden md:inline-flex items-center gap-1 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[10px] uppercase px-2 py-0.5 rounded-full shadow-md cursor-pointer transition-transform active:scale-95 animate-pulse"
                    title="Clicca per aprire il QR Code per i tuoi amici"
                  >
                    <ArrowLeft size={11} className="text-slate-950 shrink-0" />
                    <span>📱 QR Code</span>
                    <span 
                      className="text-slate-700 hover:text-black ml-1 text-xs" 
                      onClick={(e) => { e.stopPropagation(); setShowRoomCodeArrow(false); }}
                      title="Nascondi suggerimento"
                    >
                      ✕
                    </span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setIsMobilePresidentDrawerOpen(!isMobilePresidentDrawerOpen)}
                  className="lg:hidden bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-black px-2 py-1 rounded-lg text-[10px] uppercase cursor-pointer flex items-center gap-1 shadow-sm"
                >
                  <Menu size={12} /> Squadre & Comandi
                </button>

                <button
                  onClick={() => setShowLeagueSettingsModal(true)}
                  className={`border font-black px-2 py-1 rounded-lg text-[10px] uppercase cursor-pointer flex items-center gap-1 shadow-sm transition-all ${
                    spotlightTarget === 'SETTINGS'
                      ? 'bg-purple-600 text-white border-white ring-4 ring-amber-400 shadow-[0_0_35px_rgba(245,158,11,1)] scale-105 animate-pulse'
                      : 'bg-purple-600/30 border-purple-400/50 text-purple-200 hover:bg-purple-600/40'
                  }`}
                >
                  <Settings size={11} /> <span className="hidden sm:inline">⚙️ Gestisci Lega</span>
                </button>

                <button 
                  onClick={handleTriggerInstall} 
                  className="bg-cyan-500/20 border border-cyan-400/60 text-cyan-300 font-black px-2 py-1 rounded-lg text-[10px] uppercase cursor-pointer flex items-center gap-1 shadow-sm"
                  title="Salva l'app sul telefono"
                >
                  <Smartphone size={11} /> <span className="hidden sm:inline">Salva App</span>
                </button>
              </div>
            </div>
          )}

          {liveReaction && (
            <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-[#0B132B]/95 border-2 border-amber-400 px-6 py-3.5 rounded-3xl shadow-2xl flex items-center gap-4 animate-bounce max-w-md w-[92%] backdrop-blur-xl">
              <span className="text-5xl shrink-0">{liveReaction.emoji}</span>
              <div>
                <span className="text-[10px] font-black uppercase text-amber-400 block tracking-widest">📣 SFOTTÒ DA {liveReaction.sender.toUpperCase()}:</span>
                <span className="text-base font-black uppercase text-white">"{liveReaction.label}"</span>
              </div>
            </div>
          )}

          <header className="flex flex-wrap justify-between items-center p-1.5 px-3 rounded-2xl bg-[#04160E]/95 border border-emerald-500/30 shrink-0 gap-2 relative shadow-lg backdrop-blur-md">
            <div className="flex items-center gap-2 sm:gap-3">
              <BuzzMark size={24} />
              <div className="flex items-center gap-1.5">
                {userRole === 'PLAYER' && currentPlayerCoach && <CoachAvatar coach={currentPlayerCoach} size={24} />}
                <h1 className="text-xs font-black text-white uppercase flex items-center gap-1.5 tracking-wider">
                  FantasyBuzz
                  <span className="bg-amber-500 text-slate-950 px-2 py-0.5 rounded text-[9px] font-black">
                    {isPureTvDisplay ? 'SCHERMO TV' : userRole === 'PRESIDENT' ? 'REGIA TV' : getCoachDisplayById(playerCoachId)}
                  </span>
                </h1>
              </div>

              {userRole === 'PRESIDENT' && (
                <button
                  onClick={() => {
                    setShowQrModal(true);
                    setShowRoomCodeArrow(false);
                  }}
                  className={`border-2 px-2.5 py-1 rounded-xl flex items-center gap-1.5 cursor-pointer transition-all shadow-md ${
                    spotlightTarget === 'QR' 
                      ? 'bg-amber-400 text-slate-950 border-white ring-4 ring-amber-300 shadow-[0_0_35px_rgba(245,158,11,1)] scale-105 animate-pulse' 
                      : 'bg-amber-500/20 border-amber-400 text-white hover:bg-amber-500/30'
                  }`}
                >
                  <QrCode size={14} className={spotlightTarget === 'QR' ? 'text-slate-950' : 'text-amber-400'} />
                  <span className="text-[10px] sm:text-xs font-black">QR ({roomCode})</span>
                </button>
              )}

              {userRole === 'PRESIDENT' && (
                <div className="hidden sm:flex gap-1 bg-[#020A06] p-1 rounded-xl border border-emerald-900/50">
                  <button onClick={() => setActiveTab('AUCTION')} className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-all ${activeTab === 'AUCTION' ? 'bg-amber-500 text-slate-950 font-black shadow-md' : 'text-slate-400 hover:text-white'}`}><Zap size={12} /> Campo Asta</button>
                  <button onClick={() => setActiveTab('ROSTERS')} className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-all ${activeTab === 'ROSTERS' || spotlightTarget === 'ROSTERS_TAB' ? 'bg-amber-500 text-slate-950 font-black shadow-md ring-2 ring-amber-300' : 'text-slate-400 hover:text-white'}`}><Shirt size={12} /> Rose ({totalPurchasesCount})</button>
                  <button onClick={() => setActiveTab('HIGHLIGHTS')} className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-all ${activeTab === 'HIGHLIGHTS' ? 'bg-emerald-500 text-slate-950 font-black shadow-md' : 'text-slate-400 hover:text-white'}`}><Award size={12} /> Classifiche</button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-1.5 bg-[#020A06] px-2 py-1 rounded-xl border border-emerald-900/50 text-[10px] font-bold">
                <span className="flex items-center gap-1 text-slate-200">
                  <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)]' : 'bg-rose-500'}`} />
                  <strong className={isConnected ? 'text-emerald-400' : 'text-rose-400'}>{isConnected ? 'Live' : 'Off'}</strong>
                </span>
                {userRole === 'PRESIDENT' && (
                  <>
                    <span className="text-slate-600">|</span>
                    <span className="text-amber-300">Sala: <strong>{coaches.filter(c => c.isOnline).length}/{coaches.length}</strong></span>
                  </>
                )}
              </div>

              {userRole === 'PRESIDENT' && (
                <>
                  {!isPureTvDisplay && (
                    <>
                      <button
                        onClick={handleRingBroadcastBell}
                        className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-black flex items-center gap-1 cursor-pointer shadow-md transition-all active:scale-95 ${
                          spotlightTarget === 'BELL'
                            ? 'bg-amber-400 text-slate-950 ring-4 ring-amber-300 shadow-[0_0_35px_rgba(245,158,11,1)] scale-105 animate-pulse'
                            : 'bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-110 text-slate-950'
                        }`}
                        title="Suona la Campanella in diretta su tutti gli smartphone"
                      >
                        <Bell size={13} /> <span className="hidden sm:inline">Campanella</span>
                      </button>

                      <button
                        onClick={() => setVoiceEnabled(prev => !prev)}
                        className={`hidden sm:flex px-2 py-1.5 rounded-xl text-xs font-bold border cursor-pointer items-center gap-1 transition-colors ${voiceEnabled ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' : 'bg-rose-500/20 text-rose-300 border-rose-500/40'}`}
                        title="Attiva/disattiva telecronista vocale"
                      >
                        {voiceEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
                        <span>{voiceEnabled ? 'ON' : 'Muto'}</span>
                      </button>

                      <button 
                        disabled={!lastAwardSnapshot}
                        onClick={handleUndoLastAward} 
                        className={`px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-xl text-[10px] sm:text-xs font-black flex items-center gap-1 transition-all ${
                          lastAwardSnapshot
                            ? spotlightTarget === 'UNDO'
                              ? 'bg-rose-500 text-white border-2 border-white ring-4 ring-amber-300 shadow-[0_0_35px_rgba(245,158,11,1)] scale-105 animate-pulse cursor-pointer'
                              : 'bg-rose-600 hover:bg-rose-500 text-white shadow-md cursor-pointer animate-pulse'
                            : 'bg-slate-800/60 text-slate-500 border border-slate-700/50 cursor-not-allowed opacity-50'
                        }`}
                        title={lastAwardSnapshot ? `Annulla l'acquisto di ${lastAwardSnapshot.player.name}` : 'Nessuna operazione recente da annullare'}
                      >
                        <RotateCcw size={11} /> 
                        <span>Annulla {lastAwardSnapshot ? `(${lastAwardSnapshot.price} FM)` : ''}</span>
                      </button>
                    </>
                  )}
                  
                  <button 
                    onClick={() => setIsPureTvDisplay(prev => !prev)} 
                    className={`flex px-2 py-1.5 rounded-xl text-xs font-black cursor-pointer items-center gap-1 transition-all border ${
                      isPureTvDisplay 
                        ? 'bg-amber-500 text-slate-950 border-white shadow-[0_0_15px_rgba(245,158,11,0.8)]' 
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                    }`}
                    title={isPureTvDisplay ? 'Torna alla Regia con i comandi' : 'Attiva Schermo TV Pulito (nasconde i comandi)'}
                  >
                    <Monitor size={13} />
                    {isPureTvDisplay && <span className="text-[10px]">TV</span>}
                  </button>
                </>
              )}
              <button 
                onClick={() => { 
                  setUserRole(null); 
                  setPlayerCoachId(''); 
                  setActiveTab('AUCTION'); 
                  setBidHistory([]);
                  setCurrentBid(0);
                  setHighestBidderId(null);
                  setLastAwardSnapshot(null);
                  setIsPureTvDisplay(false);
                }} 
                className="text-xs bg-slate-800 text-slate-400 font-bold p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl cursor-pointer"
                title="Esci dalla stanza"
              >
                <LogOut size={12} />
              </button>
            </div>
          </header>

          {/* ======================================================== */}
          {/* 3. SCHERMATA SMARTPHONE (Ruolo: PLAYER / BUZZER)         */}
          {/* ======================================================== */}
          {userRole === 'PLAYER' ? (
            <main
              className="flex-1 flex flex-col gap-2 max-w-sm mx-auto w-full my-auto overflow-y-auto items-center justify-between py-2 px-3 rounded-3xl border-2 border-emerald-400/60 relative overflow-x-hidden"
              style={{
                background: `
                  radial-gradient(circle at 50% 30%, rgba(34, 197, 94, 0.36) 0%, rgba(5, 42, 24, 0.96) 72%, rgba(2, 18, 10, 1) 100%),
                  repeating-linear-gradient(0deg, rgba(16, 130, 72, 0.42) 0px, rgba(16, 130, 72, 0.42) 32px, rgba(8, 86, 46, 0.42) 32px, rgba(8, 86, 46, 0.42) 64px)
                `
              }}
            >
              {/* LINEE CAMPO DA CALCIO NITIDE ANCHE SU SMARTPHONE */}
              <div className="absolute inset-0 pointer-events-none opacity-35 z-0">
                <div className="absolute inset-2.5 border-2 border-emerald-100/80 rounded-2xl" />
                <div className="absolute top-1/2 left-2.5 right-2.5 h-0.5 bg-emerald-100/80 -translate-y-1/2" />
                <div className="absolute top-1/2 left-1/2 w-36 h-36 border-2 border-emerald-100/80 rounded-full -translate-x-1/2 -translate-y-1/2" />
                <div className="absolute top-2.5 left-1/2 -translate-x-1/2 w-32 h-12 border-b-2 border-x-2 border-emerald-100/70 rounded-b-lg" />
                <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 w-32 h-12 border-t-2 border-x-2 border-emerald-100/70 rounded-t-lg" />
              </div>

              <div className="w-full flex items-center justify-between gap-1.5 relative z-10">
                <div className="grid grid-cols-2 gap-1.5 flex-1 bg-[#060D1E]/95 p-1 rounded-2xl border border-slate-700">
                  <button
                    onClick={() => setMobilePlayerTab('BUZZER')}
                    className={`py-2 rounded-xl font-black text-xs uppercase cursor-pointer flex items-center justify-center gap-1 ${mobilePlayerTab === 'BUZZER' ? 'bg-amber-500 text-slate-950 shadow-md' : 'text-slate-300'}`}
                  >
                    <Zap size={13} /> Buzzer Live
                  </button>
                  <button
                    onClick={() => setMobilePlayerTab('MY_ROSTER')}
                    className={`py-2 rounded-xl font-black text-xs uppercase cursor-pointer flex items-center justify-center gap-1 transition-all ${
                      spotlightTarget === 'MY_ROSTER_TAB'
                        ? 'bg-amber-400 text-slate-950 ring-4 ring-amber-300 shadow-[0_0_35px_rgba(245,158,11,1)] scale-105 animate-pulse'
                        : mobilePlayerTab === 'MY_ROSTER' ? 'bg-emerald-500 text-slate-950 shadow-md' : 'text-slate-300'
                    }`}
                  >
                    <Shirt size={13} /> La Mia Rosa ({(purchasedPlayers[playerCoachId] || []).length}/25)
                  </button>
                </div>
                <label
                  className="bg-[#0B132B] border border-amber-400/60 p-2 rounded-xl text-amber-300 cursor-pointer shadow-sm shrink-0 hover:bg-slate-800"
                  title="Carica la tua foto / avatar squadra"
                >
                  <Camera size={16} />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => handlePlayerAvatarUpload(e.target.files?.[0] || null, playerCoachId)}
                  />
                </label>
              </div>

              {mobilePlayerTab === 'BUZZER' ? (
                <>
                  <div className="text-center w-full bg-[#060D1E]/90 p-3 rounded-2xl border border-emerald-400/50 relative z-10 backdrop-blur-sm">
                    <div className="flex justify-between text-xs font-black mb-1">
                      <span className={`px-2 py-0.5 rounded-full ${getRoleBadge(activePlayer.role)}`}>{activePlayer.role} • {activePlayer.team}</span>
                      <span className="text-amber-400">Budget: {coaches.find(c => c.id === playerCoachId)?.budget || 0} FM (Max: {getCoachMaxBidById(playerCoachId)})</span>
                    </div>
                    <h2 className="text-2xl font-black text-white uppercase truncate drop-shadow">{activePlayer.name}</h2>
                    <p className="text-xs text-slate-300 mt-0.5">Quotazione Base: <strong className="text-amber-400">{activePlayer.basePrice} FM</strong></p>
                  </div>

                  <div className="w-full bg-[#060D1E]/90 border border-amber-500/50 p-2.5 rounded-2xl text-center relative z-10 backdrop-blur-sm">
                    <span className="text-[10px] font-bold uppercase text-amber-400 block">Stato Offerta Corrente</span>
                    <div className="flex items-center justify-center gap-2 mt-0.5">
                      {highestBidderCoach && <CoachAvatar coach={highestBidderCoach} size={24} />}
                      <span className="text-sm font-black text-white uppercase truncate">
                        {highestBidderId ? `${getCoachDisplayById(highestBidderId)} → ${currentBid} FM` : `Nessuna offerta (Si parte da ${startingPrice} FM)`}
                      </span>
                    </div>
                  </div>

                  <div className="w-full bg-[#060D1E]/92 border border-slate-700 rounded-3xl p-3 flex flex-col items-center gap-2 relative z-10 backdrop-blur-sm">
                    <div className="flex items-center justify-center gap-3 w-full">
                      <button 
                        disabled={highestBidderId === playerCoachId || isSendingBid} 
                        onClick={() => handleRaise(selectedStep)} 
                        className={`w-32 h-32 rounded-full flex flex-col items-center justify-center gap-1 select-none transition-all shrink-0 ${
                          spotlightTarget === 'BUZZER_BIG'
                            ? 'bg-amber-300 text-slate-950 border-4 border-white ring-8 ring-amber-400 shadow-[0_0_50px_rgba(245,158,11,1)] scale-110 animate-bounce'
                            : highestBidderId === playerCoachId 
                              ? 'bg-emerald-900/60 border-4 border-emerald-400 text-emerald-300 cursor-not-allowed' 
                              : isSendingBid
                                ? 'bg-amber-600/80 border-4 border-amber-300 text-slate-950 scale-95 cursor-wait'
                                : 'bg-gradient-to-b from-amber-300 via-amber-500 to-amber-700 text-slate-950 font-black border-4 border-amber-200 shadow-xl active:translate-y-2 cursor-pointer'
                        }`}
                      >
                        <Zap size={24} />
                        <span className="text-sm font-black uppercase">
                          {highestBidderId === playerCoachId ? 'SEI IN TESTA' : isSendingBid ? 'INVIO...' : `BUZZ +${selectedStep}`}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={highestBidderId === playerCoachId || isSendingBid}
                        onClick={() => handleRaise(1, undefined, true)}
                        className={`h-24 px-3 rounded-2xl flex flex-col items-center justify-center gap-1 border-2 font-black uppercase transition-all ${
                          highestBidderId === playerCoachId || isSendingBid
                            ? 'bg-slate-900/50 border-slate-800 text-slate-600 cursor-not-allowed'
                            : countdown !== null
                              ? 'bg-rose-600 border-amber-300 text-white shadow-[0_0_25px_rgba(225,29,72,0.9)] animate-pulse cursor-pointer active:scale-95'
                              : 'bg-[#0B132B] hover:bg-rose-950/60 border-rose-500/60 text-rose-300 cursor-pointer active:scale-95'
                        }`}
                        title="Rilancio fulmineo di +1 FM per fermare il Gong all'ultimo secondo"
                      >
                        <Flame size={18} className="text-amber-400" />
                        <span className="text-[11px] leading-tight">BLITZ<br />+1 FM</span>
                        <span className="text-[8px] text-amber-300 tracking-wider">ANTI-GONG</span>
                      </button>
                    </div>

                    <div className="w-full grid grid-cols-4 gap-1">
                      {[1, 5, 10, 20].map(s => (
                        <button key={s} onClick={() => setSelectedStep(s)} className={`py-1.5 text-xs font-black rounded-lg border cursor-pointer ${selectedStep === s ? 'bg-amber-500 border-amber-400 text-slate-950' : 'bg-[#0B132B] border-slate-700 text-white'}`}>+{s}</button>
                      ))}
                    </div>

                    <div className={`w-full flex gap-1.5 pt-1 border-t border-slate-800 transition-all ${
                      spotlightTarget === 'BUZZER_EXACT'
                        ? 'bg-[#060D1E] p-1.5 rounded-xl border border-emerald-400 ring-4 ring-emerald-300 shadow-[0_0_35px_rgba(16,185,129,1)] scale-[1.02] animate-pulse'
                        : ''
                    }`}>
                      <input
                        type="number"
                        placeholder="Offerta esatta (es. 45)..."
                        value={customBidInput}
                        onChange={e => setCustomBidInput(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') handleCustomExactBid(); }}
                        className="flex-1 bg-[#0B132B] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-emerald-400 font-black text-center"
                      />
                      <button
                        type="button"
                        disabled={isSendingBid}
                        onClick={handleCustomExactBid}
                        className="px-3.5 bg-emerald-500 text-slate-950 font-black rounded-lg text-xs uppercase cursor-pointer"
                      >
                        Rilancia
                      </button>
                    </div>

                    <div className={`w-full pt-1 border-t border-slate-800 space-y-1 transition-all ${
                      spotlightTarget === 'REACTIONS'
                        ? 'bg-[#060D1E] p-1.5 rounded-xl border border-cyan-400 ring-4 ring-cyan-300 shadow-[0_0_35px_rgba(6,182,212,1)] scale-[1.02] animate-pulse'
                        : ''
                    }`}>
                      <span className="text-[10px] font-black uppercase text-amber-400 block text-center">📣 Sfottò in tempo reale:</span>
                      <div className="grid grid-cols-3 gap-1">
                        {EMOJI_CHOICES.map(item => (
                          <button key={item.name} onClick={() => sendLiveReaction(item.emoji, item.msg)} className="py-1.5 rounded-lg border bg-[#0B132B] hover:bg-slate-800 border-slate-700 flex items-center justify-center gap-1 cursor-pointer active:scale-95">
                            <span className="text-sm leading-none">{item.emoji}</span>
                            <span className="text-[10px] font-bold text-slate-200">{item.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <div className="w-full flex-1 bg-[#060D1E]/95 border border-slate-700 rounded-3xl p-3 flex flex-col gap-2.5 overflow-y-auto text-left relative z-10">
                  <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                    <div className="flex items-center gap-2">
                      <CoachAvatar coach={currentPlayerCoach} size={34} />
                      <div>
                        <span className="text-xs font-black text-amber-400 uppercase block">{currentPlayerCoach?.teamName}</span>
                        <span className="text-xs text-slate-300">Crediti: <strong>{currentPlayerCoach?.budget} FM</strong> (Max: {getCoachMaxBidById(playerCoachId)})</span>
                      </div>
                    </div>
                    <button
                      onClick={() => handleShareRosterWhatsApp(playerCoachId)}
                      className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black px-2 py-1 rounded-lg text-[10px] uppercase flex items-center gap-1 cursor-pointer shadow-md"
                    >
                      <MessageCircle size={12} /> WhatsApp
                    </button>
                  </div>
                  {(['P', 'D', 'C', 'A'] as const).map(role => {
                    const items = (purchasedPlayers[playerCoachId] || []).filter(i => i.player.role === role);
                    const max = ROLE_LIMITS[role];
                    return (
                      <div key={role} className="space-y-1">
                        <span className={`text-xs font-black px-2 py-0.5 rounded-full ${getRoleBadge(role)}`}>{role} ({items.length}/{max})</span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {Array.from({ length: max }).map((_, idx) => items[idx] ? (
                            <div key={idx} className="bg-[#0B132B] border border-slate-800 p-1.5 rounded-lg text-xs flex justify-between items-center">
                              <span className="font-bold truncate max-w-[95px]">{items[idx].player.name}</span>
                              <span className="text-amber-400 font-black">{items[idx].price} FM</span>
                            </div>
                          ) : <div key={idx} className="bg-[#0B132B]/30 border border-dashed border-slate-800 p-1.5 rounded-lg text-xs text-slate-500 text-center">Slot Libero</div>)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </main>
          ) : (
            <>
              {activeTab === 'AUCTION' && (
                <main className="flex-1 flex flex-col lg:flex-row gap-2 items-stretch my-0.5 overflow-y-auto lg:overflow-hidden w-full relative min-h-0">
                  {latestBidAlert && (
                    <div className={`absolute top-3 left-1/2 -translate-x-1/2 z-50 font-black px-5 py-2.5 rounded-2xl shadow-2xl border-2 border-white animate-bounce flex items-center gap-2.5 max-w-[92%] ${
                      latestBidAlert.isMadness
                        ? 'bg-gradient-to-r from-rose-600 via-red-600 to-amber-500 text-white shadow-[0_0_45px_rgba(225,29,72,0.95)]'
                        : latestBidAlert.isBlitz
                          ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 text-slate-950'
                          : 'bg-amber-500 text-slate-950'
                    }`}>
                      {latestBidAlert.bidderId && <CoachAvatar coach={coaches.find(c => c.id === latestBidAlert.bidderId)} size={28} />}
                      {latestBidAlert.isMadness ? (
                        <span className="text-xs sm:text-sm uppercase tracking-wider">🚨 FOLLIA DI MERCATO! {latestBidAlert.bidder}: {latestBidAlert.amount} FM!</span>
                      ) : latestBidAlert.isBlitz ? (
                        <span className="text-xs uppercase">⚡ BLITZ ALL'ULTIMO SECONDO: {latestBidAlert.bidder} ({latestBidAlert.amount} FM)!</span>
                      ) : (
                        <span className="text-xs uppercase">{latestBidAlert.bidder}: {latestBidAlert.amount} FM!</span>
                      )}
                    </div>
                  )}

                  {/* ASIDE SQUADRE SU DESKTOP */}
                  <aside className="hidden lg:flex w-[275px] shrink-0 bg-[#04160E]/95 rounded-2xl p-3 flex-col gap-2 overflow-hidden border border-emerald-500/30 shadow-xl backdrop-blur-md">
                    <div className="flex justify-between pb-1.5 border-b border-emerald-500/20 text-xs font-black text-emerald-400">
                      <span className="flex items-center gap-1"><Trophy size={13} className="text-amber-400" /> Club in Sala</span>
                      {!isPureTvDisplay && <span className="text-[10px] text-amber-300">👆 Clicca = +1 FM</span>}
                    </div>

                    <div className="space-y-1.5 overflow-y-auto flex-1">
                      {coaches.map(c => {
                        const isHighest = highestBidderId === c.id;
                        return (
                          <div
                            key={c.id}
                            onClick={() => {
                              if (isPureTvDisplay) return;
                              setSelectedWinnerManualId(c.id);
                              handleRaise(1, c.id);
                            }}
                            className={`p-2.5 rounded-xl transition-all ${!isPureTvDisplay ? 'cursor-pointer' : ''} ${isHighest ? 'bg-emerald-500/30 border-2 border-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.5)]' : selectedWinnerManualId === c.id && !isPureTvDisplay ? 'bg-amber-500/15 border border-amber-400/60' : 'bg-[#020A06] border border-emerald-950'}`}
                          >
                            <div className="flex justify-between items-start gap-1.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <CoachAvatar coach={c} size={28} />
                                <div className="truncate">
                                  <div className="flex items-center gap-1">
                                    <span className={`w-2 h-2 rounded-full shrink-0 ${c.isOnline ? 'bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.9)]' : 'bg-slate-600 opacity-60'}`} />
                                    <span className="font-black text-xs text-white uppercase truncate flex items-center gap-1">
                                      {c.isPresident && <Crown size={11} className="text-amber-400 shrink-0" />} {c.teamName}
                                    </span>
                                  </div>
                                  <span className="text-[11px] text-slate-400 font-semibold block truncate">Mister: {c.name}</span>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="font-black text-amber-400 text-xs block">{c.budget} FM</span>
                                <span className="text-[11px] text-emerald-400 font-bold">Max {getCoachMaxBidById(c.id)}</span>
                              </div>
                            </div>
                            <div className="grid grid-cols-4 gap-1 mt-1.5 pt-1 border-t border-emerald-950 text-xs font-bold text-center text-slate-300">
                              <span>P:{getCoachRoleCountById(c.id, 'P')}/3</span>
                              <span>D:{getCoachRoleCountById(c.id, 'D')}/8</span>
                              <span>C:{getCoachRoleCountById(c.id, 'C')}/8</span>
                              <span>A:{getCoachRoleCountById(c.id, 'A')}/6</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </aside>

                  {/* PALCO CENTRALE CAMPO DA CALCIO */}
                  <section
                    className={`w-full lg:flex-1 shrink-0 min-h-[420px] lg:min-h-0 rounded-2xl p-2 sm:p-3 flex flex-col items-center justify-between relative overflow-y-auto border-2 shadow-2xl transition-all duration-300 ${
                      marketMadnessActive
                        ? 'border-rose-500 shadow-[0_0_55px_rgba(225,29,72,0.85)]'
                        : isBlinking
                          ? 'border-amber-400 shadow-[0_0_40px_rgba(245,158,11,0.6)]'
                          : 'border-emerald-500/50'
                    }`}
                    style={{
                      background: marketMadnessActive
                        ? `radial-gradient(ellipse at 50% 40%, rgba(225, 29, 72, 0.35) 0%, rgba(35, 10, 20, 0.96) 65%, rgba(10, 4, 8, 1) 100%)`
                        : `
                        radial-gradient(ellipse at 50% 40%, rgba(34, 197, 94, 0.28) 0%, rgba(6, 44, 26, 0.96) 65%, rgba(2, 18, 10, 1) 100%),
                        repeating-linear-gradient(0deg, rgba(16, 120, 68, 0.35) 0px, rgba(16, 120, 68, 0.35) 36px, rgba(8, 80, 42, 0.35) 36px, rgba(8, 80, 42, 0.35) 72px)
                      `
                    }}
                  >
                    <div className="absolute -top-16 left-1/4 w-80 h-96 bg-gradient-to-b from-emerald-300/25 via-emerald-400/5 to-transparent blur-3xl pointer-events-none" style={{ animation: 'pitchLightGlow 5s ease-in-out infinite' }} />
                    <div className="absolute -top-16 right-1/4 w-80 h-96 bg-gradient-to-b from-amber-300/20 via-emerald-400/5 to-transparent blur-3xl pointer-events-none" style={{ animation: 'pitchLightGlow 5s ease-in-out infinite reverse' }} />

                    <div className="absolute inset-0 pointer-events-none opacity-35">
                      <div className="absolute inset-3 border-2 border-emerald-100/75 rounded-xl drop-shadow-[0_0_8px_rgba(209,250,229,0.3)]" />
                      <div className="absolute top-1/2 left-3 right-3 h-0.5 bg-emerald-100/75 -translate-y-1/2 drop-shadow-[0_0_6px_rgba(209,250,229,0.3)]" />
                      <div className="absolute top-1/2 left-1/2 w-48 h-48 border-2 border-emerald-100/75 rounded-full -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_0_8px_rgba(209,250,229,0.3)]" />
                      <div className="absolute top-1/2 left-1/2 w-3 h-3 bg-emerald-100/90 rounded-full -translate-x-1/2 -translate-y-1/2" />
                    </div>

                    {countdown !== null && (
                      <div className="absolute inset-0 bg-slate-950/92 z-30 flex flex-col items-center justify-center animate-pulse backdrop-blur-md">
                        <span className="font-black text-lg md:text-2xl uppercase text-red-400 tracking-widest mb-2 flex items-center gap-2">🚨 ULTIMA CHIAMATA 🚨</span>
                        <div className="text-9xl md:text-[180px] font-black text-red-500 drop-shadow-[0_0_45px_rgba(239,68,68,0.9)] scale-110">
                          {countdown}
                        </div>
                      </div>
                    )}

                    {!isPureTvDisplay && (
                      <div className={`w-full bg-[#04160E]/95 rounded-xl p-2 flex flex-col gap-2 z-10 border shadow-md backdrop-blur-md transition-all shrink-0 ${
                        spotlightTarget === 'LISTONE' 
                          ? 'border-amber-400 ring-4 ring-amber-300 shadow-[0_0_35px_rgba(245,158,11,1)] scale-[1.01] animate-pulse' 
                          : 'border-emerald-500/30'
                      }`}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <div className="relative flex-1 min-w-[130px]">
                            <Search size={13} className="absolute left-2.5 top-2 text-slate-400" />
                            <input type="text" placeholder="Cerca nel Listone Ufficiale..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="w-full bg-[#020A06] border border-emerald-950 rounded-lg py-1 pl-7 pr-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-emerald-400" />
                          </div>
                          {[
                            { code: 'ALL', label: 'Tutti' },
                            { code: 'P', label: 'Por' },
                            { code: 'D', label: 'Dif' },
                            { code: 'C', label: 'Cen' },
                            { code: 'A', label: 'Att' },
                          ].map(r => (
                            <button
                              key={r.code}
                              onClick={() => handleRoleFilterChange(r.code as 'ALL' | Role)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-black cursor-pointer transition-colors ${selectedRole === r.code ? 'bg-amber-500 text-slate-950 shadow' : 'bg-[#020A06] text-slate-400 hover:text-white'}`}
                            >
                              {r.label}
                            </button>
                          ))}
                          <button onClick={handleRandomPlayer} className="px-2.5 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-black flex items-center gap-1 cursor-pointer shadow"><Shuffle size={12} /> 🎲 Pesca a Sorte</button>
                          <button
                            onClick={() => setActiveLeagueTab(activeLeagueTab === 'REGULAR' ? 'REPAIR' : 'REGULAR')}
                            className={`px-2.5 py-1 rounded-lg text-xs font-black cursor-pointer border transition-colors ${activeLeagueTab === 'REPAIR' ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow' : 'bg-[#020A06] text-emerald-400 border-emerald-800'}`}
                          >
                            {activeLeagueTab === 'REPAIR' ? '🔄 Solo Svincolati' : '📋 Listone'}
                          </button>
                          <button onClick={() => setStartFromOne(!startFromOne)} className="px-2 py-1 bg-[#020A06] border border-emerald-950 rounded-lg text-xs font-bold text-amber-400 cursor-pointer">Base: {startFromOne ? '1 FM' : 'Quotazione'}</button>
                          <label className="flex items-center gap-1 text-xs text-slate-300 cursor-pointer font-bold"><input type="checkbox" checked={hidePurchased} onChange={e => setHidePurchased(e.target.checked)} /> Solo Liberi</label>
                        </div>
                        <div className="flex gap-1.5 overflow-x-auto py-1.5 border-t border-emerald-950 items-center">
                          {filteredList.slice(0, 80).map(p => (
                            <button key={p.id} onClick={() => handleSelectPlayer(p)} className={`px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 cursor-pointer transition-all ${activePlayer.id === p.id ? 'bg-amber-500 text-slate-950 font-black shadow-md' : 'bg-[#020A06] text-slate-300 hover:text-white'}`}>[{p.role}] {p.name} ({p.basePrice})</button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* CARD CALCIATORE CENTRALIZZATA */}
                    <div className="flex flex-col items-center justify-center my-auto z-10 text-center relative w-full py-2 shrink-0">
                      <div className={`bg-[#051C12]/95 border-2 rounded-3xl shadow-[0_12px_45px_rgba(0,0,0,0.85)] w-full relative backdrop-blur-md transition-all ${marketMadnessActive ? 'border-rose-500 scale-[1.02]' : 'border-amber-400/90'} ${isPureTvDisplay ? 'max-w-xl p-6 sm:p-8' : 'max-w-md p-3 sm:p-4'}`}>
                        
                        {activeDuel && (
                          <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 z-20 bg-gradient-to-r from-rose-600 via-red-600 to-rose-600 border border-amber-300 px-3 py-0.5 rounded-full text-[10px] sm:text-xs font-black uppercase text-white shadow-[0_0_20px_rgba(225,29,72,0.85)] animate-pulse tracking-wider whitespace-nowrap">
                            🔥 SFIDA: {activeDuel} 🔥
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-emerald-900/60">
                          <span className={`text-xs px-2.5 py-0.5 rounded-full ${getRoleBadge(activePlayer.role)} shadow-sm`}>{activePlayer.role}</span>
                          <div className="flex items-center gap-1.5 text-xs font-bold text-white bg-[#020A06] px-3 py-0.5 rounded-full border border-emerald-900/80">
                            <TeamBadge team={activePlayer.team} size={16} /> 
                            <span className="tracking-wider uppercase">{activePlayer.team}</span>
                          </div>
                          {activePlayer.basePrice >= 15 ? (
                            <span className="text-xs font-black text-amber-300 bg-amber-500/20 px-2 py-0.5 rounded-full border border-amber-400/50 flex items-center gap-1"><Flame size={11} className="fill-amber-400" /> TOP</span>
                          ) : <span className="text-[10px] text-slate-400 font-bold uppercase">SERIE A</span>}
                        </div>

                        <div className="my-1.5 flex justify-center">
                          <div className={`rounded-full bg-[#020A06] border-2 border-amber-400 flex items-center justify-center shadow-[0_0_20px_rgba(245,158,11,0.35)] ${isPureTvDisplay ? 'w-24 h-24 sm:w-28 sm:h-28' : 'w-14 h-14 xl:w-20 xl:h-20'}`}>
                            <span className={`font-black text-amber-400 uppercase ${isPureTvDisplay ? 'text-4xl sm:text-5xl' : 'text-2xl xl:text-4xl'}`}>{activePlayer.name.charAt(0)}</span>
                          </div>
                        </div>

                        <h2 className={`font-black text-white uppercase tracking-tight drop-shadow-[0_4px_16px_rgba(0,0,0,0.95)] truncate max-w-md mx-auto leading-tight ${isPureTvDisplay ? 'text-3xl sm:text-5xl my-2' : 'text-2xl sm:text-3xl xl:text-4xl'}`}>
                          {activePlayer.name}
                        </h2>

                        <div className="flex justify-center items-center gap-2 sm:gap-3 text-xs font-bold text-slate-200 bg-[#020A06] px-3 py-1.5 rounded-2xl border border-emerald-900/80 mt-2">
                          <span>Base: <strong className="text-amber-400 font-black">{activePlayer.basePrice} FM</strong></span>
                          <span className="text-slate-600">•</span>
                          <span>MV: <strong className="text-emerald-400 font-black">{activePlayer.mv || '6.00'}</strong></span>
                          <span className="text-slate-600">•</span>
                          <span>FM: <strong className="text-cyan-400 font-black">{activePlayer.fm || '6.00'}</strong></span>
                        </div>
                      </div>
                    </div>

                    {/* PANNELLO BATTUTA CON AVATAR SOCIETÀ IN TESTA */}
                    <div className="w-full max-w-3xl bg-[#04160E]/95 p-2.5 sm:p-3 rounded-2xl flex flex-col gap-1.5 z-10 border border-emerald-500/30 shadow-2xl backdrop-blur-md shrink-0">
                      <div className={`flex flex-wrap items-center gap-2 ${isPureTvDisplay ? 'justify-around py-2' : 'justify-between'}`}>
                        <div className="flex items-center gap-2.5">
                          {highestBidderCoach && <CoachAvatar coach={highestBidderCoach} size={isPureTvDisplay ? 48 : 34} />}
                          <div>
                            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">SOCIETÀ IN TESTA</span>
                            <p className={`text-emerald-400 font-black uppercase flex items-center gap-1.5 ${isPureTvDisplay ? 'text-lg sm:text-2xl' : 'text-xs sm:text-sm xl:text-base'}`}>
                              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                              {highestBidderId ? getCoachDisplayById(highestBidderId) : `Si parte da ${startingPrice} FM`}
                            </p>
                          </div>
                        </div>

                        <div className={`font-black text-amber-400 drop-shadow-md ${isPureTvDisplay ? 'text-5xl sm:text-7xl' : 'text-3xl sm:text-4xl xl:text-5xl'}`}>
                          {currentBid || startingPrice} <span className="text-base sm:text-2xl font-bold">FM</span>
                        </div>

                        {!isPureTvDisplay && (
                          <div className="flex flex-wrap gap-1.5">
                            {presidentCoach && (
                              <button
                                type="button"
                                disabled={highestBidderId === presidentCoach.id}
                                onClick={() => {
                                  setSelectedWinnerManualId(presidentCoach.id);
                                  handleRaise(1, presidentCoach.id);
                                }}
                                className={`px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-xs font-black uppercase flex items-center gap-1 shadow-md transition-all ${
                                  highestBidderId === presidentCoach.id
                                    ? 'bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 cursor-not-allowed'
                                    : 'bg-gradient-to-r from-amber-300 to-amber-500 hover:brightness-110 text-slate-950 cursor-pointer active:scale-95'
                                }`}
                                title={`Rilancia subito +1 FM per la tua squadra (${presidentCoach.teamName})`}
                              >
                                <Zap size={14} className="fill-slate-950" />
                                <span>{highestBidderId === presidentCoach.id ? 'In Testa Tu' : 'Buzz +1'}</span>
                              </button>
                            )}
                            <button onClick={handleStartGong} className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl text-xs uppercase flex items-center gap-1 cursor-pointer shadow-md transition-all active:scale-95"><Timer size={14} /> 3s Gong</button>
                            <button onClick={handleNextPlayer} className="px-2.5 py-1.5 sm:px-3 sm:py-2 bg-[#020A06] hover:bg-slate-900 text-slate-200 font-bold rounded-xl text-xs uppercase flex items-center gap-1 cursor-pointer border border-emerald-950"><SkipForward size={14} /> Salta</button>
                            <button onClick={handleAward} className="px-3 py-1.5 sm:px-4 sm:py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-xl text-xs uppercase flex items-center gap-1.5 cursor-pointer shadow-lg transition-all active:scale-95"><Gavel size={15} /> Aggiudica</button>
                          </div>
                        )}
                      </div>

                      {!isPureTvDisplay && (
                        <div className="pt-1.5 border-t border-emerald-950 flex flex-wrap items-center justify-between gap-2">
                          <select 
                            value={selectedWinnerManualId} 
                            onChange={e => setSelectedWinnerManualId(e.target.value)} 
                            className="bg-[#020A06] border border-emerald-900 rounded-lg px-2 py-1 text-xs font-bold text-amber-400 focus:outline-none max-w-[140px] sm:max-w-none truncate"
                          >
                            {coaches.map(c => <option key={c.id} value={c.id}>{c.teamName} - {c.name} ({c.budget} FM)</option>)}
                          </select>
                          
                          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 flex-1 justify-end">
                            {[1, 5, 10, 20].map(s => (
                              <button key={s} onClick={() => { setSelectedStep(s); handleRaise(s); }} className="px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-xl text-xs font-black bg-[#020A06] text-white border border-emerald-900 hover:border-amber-400 hover:text-amber-300 transition-colors cursor-pointer">+{s}</button>
                            ))}
                            
                            <div className="flex items-center gap-1 bg-[#020A06] border border-emerald-900 rounded-xl px-1.5 py-1">
                              <input 
                                type="number" 
                                placeholder="FM..." 
                                value={customBidInput} 
                                onChange={e => setCustomBidInput(e.target.value)} 
                                onKeyDown={e => { if (e.key === 'Enter') handleCustomExactBid(); }}
                                className="w-14 sm:w-20 bg-transparent text-xs font-bold text-emerald-400 text-center focus:outline-none placeholder-slate-500" 
                              />
                              <button
                                type="button"
                                onClick={handleCustomExactBid}
                                className="px-2 py-0.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-lg text-[10px] uppercase cursor-pointer"
                              >
                                Rilancia
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </section>

                  <aside className="hidden lg:flex w-[205px] shrink-0 bg-[#04160E]/95 rounded-2xl p-3 flex-col gap-2 overflow-hidden border border-emerald-500/30 shadow-xl backdrop-blur-md">
                    <h3 className="text-xs font-bold text-cyan-400 uppercase flex items-center gap-1 pb-1.5 border-b border-emerald-500/20 tracking-wider"><History size={13} /> Offerte Live</h3>
                    <div className="space-y-1.5 overflow-y-auto flex-1">
                      {bidHistory.map((item, idx) => (
                        <div key={idx} className="bg-[#020A06] p-2 rounded-xl flex justify-between text-xs border border-emerald-950 shadow-sm">
                          <span className="font-bold truncate max-w-[105px] text-slate-200">{item.bidder}</span>
                          <span className="font-black text-emerald-400">{item.amount} FM</span>
                        </div>
                      ))}
                    </div>
                  </aside>
                </main>
              )}

              {/* VISTA ROSE */}
              {activeTab === 'ROSTERS' && (
                <main className="flex-1 flex flex-col lg:flex-row gap-3 my-1 overflow-y-auto w-full min-h-0">
                  <aside className="hidden lg:flex w-[260px] bg-[#04160E]/95 border border-emerald-500/30 rounded-2xl p-3 flex-col gap-2 backdrop-blur-md">
                    <div className="flex justify-between items-center pb-2 border-b border-emerald-950">
                      <span className="text-xs font-bold text-cyan-400 uppercase tracking-wider">Squadre di Lega</span>
                      <button onClick={handleExportCSV} className="text-xs bg-emerald-500 text-slate-950 font-black px-2 py-1 rounded-lg flex items-center gap-1 cursor-pointer"><Download size={11} /> Excel</button>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-1 bg-[#020A06] p-1 rounded-xl border border-emerald-950 text-center text-xs font-bold">
                      <button onClick={() => setRosterViewMode('GRID')} className={`py-1 rounded-lg cursor-pointer ${rosterViewMode === 'GRID' ? 'bg-amber-500 text-slate-950 font-black' : 'text-slate-400'}`}>Tabellone</button>
                      <button onClick={() => setRosterViewMode('FIELD')} className={`py-1 rounded-lg cursor-pointer ${rosterViewMode === 'FIELD' ? 'bg-emerald-500 text-slate-950 font-black' : 'text-slate-400'}`}>⚽ Campo 11</button>
                    </div>

                    <div className="space-y-1.5 overflow-y-auto flex-1">
                      {coaches.map(c => (
                        <button key={c.id} onClick={() => setSelectedRosterCoachId(c.id)} className={`w-full flex justify-between items-center p-2 rounded-xl border text-left cursor-pointer transition-all ${selectedRosterCoachId === c.id ? 'bg-amber-500/15 border-amber-400 text-amber-300 shadow-md' : 'bg-[#020A06] border-emerald-950 text-white hover:border-emerald-700'}`}>
                          <div className="flex items-center gap-2 truncate pr-1">
                            <CoachAvatar coach={c} size={24} />
                            <div className="truncate">
                              <span className="font-black text-xs block truncate uppercase">{c.teamName}</span>
                              <span className="text-xs text-slate-400 block truncate">{c.name}</span>
                            </div>
                          </div>
                          <span className="font-black text-amber-400 text-xs shrink-0">{c.budget} FM</span>
                        </button>
                      ))}
                    </div>
                  </aside>

                  <section className="flex-1 bg-[#04160E]/95 border border-emerald-500/30 rounded-2xl p-3 sm:p-4 overflow-y-auto backdrop-blur-md flex flex-col gap-3">
                    <div className="flex flex-wrap justify-between items-center bg-[#020A06] p-2.5 sm:p-3 rounded-2xl border border-emerald-900 gap-2">
                      <div className="flex-1 min-w-[200px]">
                        <div className="flex items-center gap-2 mb-1">
                          <label className="text-[10px] uppercase font-black text-slate-400">Squadra:</label>
                          <select 
                            value={selectedRosterCoachId} 
                            onChange={e => setSelectedRosterCoachId(e.target.value)} 
                            className="bg-[#061A12] border border-emerald-500/50 rounded-lg px-2.5 py-1 text-xs font-black text-amber-400 focus:outline-none"
                          >
                            {coaches.map(c => (
                              <option key={c.id} value={c.id}>{c.teamName} ({c.name})</option>
                            ))}
                          </select>
                        </div>
                        <p className="text-[11px] sm:text-xs text-slate-300">
                          Residui: <strong className="text-amber-400">{coaches.find(x => x.id === selectedRosterCoachId)?.budget} FM</strong> • Max: <strong className="text-emerald-400">{getCoachMaxBidById(selectedRosterCoachId)} FM</strong>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <div className="grid grid-cols-2 gap-1 bg-[#061A12] p-0.5 rounded-lg border border-emerald-950 text-xs font-bold">
                          <button onClick={() => setRosterViewMode('GRID')} className={`px-2 py-1 rounded text-[10px] sm:text-xs cursor-pointer ${rosterViewMode === 'GRID' ? 'bg-amber-500 text-slate-950 font-black' : 'text-slate-400'}`}>Lista</button>
                          <button onClick={() => setRosterViewMode('FIELD')} className={`px-2 py-1 rounded text-[10px] sm:text-xs cursor-pointer ${rosterViewMode === 'FIELD' ? 'bg-emerald-500 text-slate-950 font-black' : 'text-slate-400'}`}>11 Campo</button>
                        </div>

                        <button
                          onClick={() => handleShareRosterWhatsApp(selectedRosterCoachId)}
                          className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black px-2.5 py-1.5 rounded-xl text-[10px] sm:text-xs uppercase flex items-center gap-1 shadow-md cursor-pointer"
                        >
                          <MessageCircle size={13} /> <span className="hidden sm:inline">Invia WhatsApp</span>
                        </button>

                        <button 
                          onClick={handleExportCSV} 
                          className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold px-2.5 py-1.5 rounded-xl text-[10px] sm:text-xs uppercase flex items-center gap-1 cursor-pointer border border-slate-700"
                        >
                          <Download size={12} /> <span className="hidden sm:inline">Excel</span>
                        </button>
                      </div>
                    </div>

                    {rosterViewMode === 'GRID' ? (
                      <div className="space-y-3">
                        {(['P', 'D', 'C', 'A'] as const).map(role => {
                          const items = (purchasedPlayers[selectedRosterCoachId] || []).filter(i => i.player.role === role);
                          const max = ROLE_LIMITS[role];
                          const roleLabel = role === 'P' ? 'Portieri' : role === 'D' ? 'Difensori' : role === 'C' ? 'Centrocampisti' : 'Attaccanti';
                          return (
                            <div key={role} className="space-y-1.5">
                              <div className="flex items-center gap-2">
                                <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${getRoleBadge(role)}`}>{role}</span>
                                <span className="text-xs font-bold text-slate-300 uppercase">{roleLabel} ({items.length}/{max})</span>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-8 gap-1.5">
                                {Array.from({ length: max }).map((_, idx) => {
                                  const item = items[idx];
                                  return item ? (
                                    <div key={idx} className="bg-gradient-to-b from-[#0F1E36] to-[#0A1424] border border-amber-400/80 rounded-xl p-1.5 flex flex-col justify-between shadow-md relative min-h-[58px]">
                                      <div className="flex items-center justify-between text-[9px] text-slate-400 font-bold">
                                        <span>#{idx + 1}</span>
                                        <span className="text-slate-300 uppercase truncate max-w-[55px]">{item.player.team}</span>
                                      </div>
                                      <span className="font-black text-xs text-white uppercase truncate my-0.5" title={item.player.name}>
                                        {item.player.name}
                                      </span>
                                      <div className="flex justify-between items-center text-[9px] pt-1 border-t border-slate-700/60 font-black">
                                        <span className="text-emerald-400">{item.price} FM</span>
                                        <span className="text-slate-400 text-[8px]">{item.player.mv || '6.0'}</span>
                                      </div>
                                    </div>
                                  ) : (
                                    <div key={idx} className="bg-[#020A06] border border-dashed border-emerald-950 rounded-xl p-1.5 flex flex-col items-center justify-center min-h-[58px] text-center">
                                      <span className="text-[9px] font-black text-slate-500 uppercase">Slot #{idx + 1}</span>
                                      <span className="text-[10px] font-bold text-slate-400">Libero</span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div
                        className="w-full h-full min-h-[460px] rounded-2xl p-3 flex flex-col items-center justify-around relative overflow-hidden border-2 border-emerald-400/50 shadow-inner"
                        style={{ background: `radial-gradient(circle at 50% 50%, rgba(16, 185, 129, 0.35) 0%, rgba(4, 38, 22, 0.96) 80%, rgba(2, 18, 11, 1) 100%), repeating-linear-gradient(0deg, rgba(16, 120, 68, 0.3) 0px, rgba(16, 120, 68, 0.3) 40px, rgba(8, 80, 42, 0.3) 40px, rgba(8, 80, 42, 0.3) 80px)` }}
                      >
                        <div className="absolute inset-0 pointer-events-none opacity-25">
                          <div className="absolute inset-4 border-2 border-emerald-100 rounded-xl" />
                          <div className="absolute top-1/2 left-4 right-4 h-0.5 bg-emerald-100 -translate-y-1/2" />
                          <div className="absolute top-1/2 left-1/2 w-48 h-48 border-2 border-emerald-100 rounded-full -translate-x-1/2 -translate-y-1/2" />
                        </div>

                        <div className="text-center z-10 bg-slate-950/80 px-3 py-1 rounded-full border border-emerald-500/40">
                          <h3 className="text-xs font-black text-white uppercase tracking-wider">{coaches.find(x => x.id === selectedRosterCoachId)?.teamName} • Top 11 (4-3-3)</h3>
                        </div>

                        <div className="z-10 flex gap-1.5">
                          {((purchasedPlayers[selectedRosterCoachId] || []).filter(i => i.player.role === 'P').slice(0, 1)).map((item, i) => (
                            <div key={i} className="bg-amber-500 text-slate-950 px-2.5 py-1 rounded-lg font-black text-xs shadow border border-white text-center">
                              🧤 {item.player.name} <span className="opacity-75">({item.price} FM)</span>
                            </div>
                          ))}
                        </div>

                        <div className="z-10 flex flex-wrap justify-center gap-1.5">
                          {((purchasedPlayers[selectedRosterCoachId] || []).filter(i => i.player.role === 'D').slice(0, 4)).map((item, i) => (
                            <div key={i} className="bg-emerald-500 text-slate-950 px-2 py-1 rounded-lg font-black text-xs shadow border border-white text-center">
                              🛡️ {item.player.name} <span className="opacity-75">({item.price} FM)</span>
                            </div>
                          ))}
                        </div>

                        <div className="z-10 flex flex-wrap justify-center gap-1.5">
                          {((purchasedPlayers[selectedRosterCoachId] || []).filter(i => i.player.role === 'C').slice(0, 3)).map((item, i) => (
                            <div key={i} className="bg-sky-500 text-slate-950 px-2 py-1 rounded-lg font-black text-xs shadow border border-white text-center">
                              ⚡ {item.player.name} <span className="opacity-75">({item.price} FM)</span>
                            </div>
                          ))}
                        </div>

                        <div className="z-10 flex flex-wrap justify-center gap-1.5">
                          {((purchasedPlayers[selectedRosterCoachId] || []).filter(i => i.player.role === 'A').slice(0, 3)).map((item, i) => (
                            <div key={i} className="bg-rose-600 text-white px-2 py-1 rounded-lg font-black text-xs shadow border border-white text-center">
                              ⚽ {item.player.name} <span className="opacity-75">({item.price} FM)</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                </main>
              )}

              {/* VISTA CLASSIFICHE & PRIMA PAGINA GAZZETTA */}
              {activeTab === 'HIGHLIGHTS' && (
                <main className="flex-1 flex flex-col gap-4 items-center justify-center p-4 bg-[#04160E]/95 border border-emerald-500/30 rounded-3xl my-1 backdrop-blur-md overflow-y-auto">
                  <h2 className="text-xl font-black text-white uppercase tracking-wider">🏆 CLASSIFICHE & RECORD LEGA 🏆</h2>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 w-full max-w-4xl text-center">
                    <div className="bg-[#020A06] p-3 rounded-xl border border-emerald-950 shadow"><Award size={22} className="text-amber-400 mx-auto" /><span className="text-[10px] text-slate-400 block mt-1">Più Crediti</span><strong className="text-xs text-white">{richestCoach?.teamName} ({richestCoach?.budget} FM)</strong></div>
                    <div className="bg-[#020A06] p-3 rounded-xl border border-emerald-950 shadow"><Flame size={22} className="text-emerald-400 mx-auto" /><span className="text-[10px] text-slate-400 block mt-1">Più Acquisti</span><strong className="text-xs text-white">{fullestCoach?.teamName} ({fullestCoach?.playersCount})</strong></div>
                    <div className="bg-[#020A06] p-3 rounded-xl border border-emerald-950 shadow"><PieChart size={22} className="text-sky-400 mx-auto" /><span className="text-[10px] text-slate-400 block mt-1">Totale Speso</span><strong className="text-xs text-white">{coaches.reduce((a, c) => a + Math.max(0, initialBudget - c.budget), 0)} FM</strong></div>
                    <div className="bg-[#020A06] p-3 rounded-xl border border-emerald-950 shadow"><TrendingUp size={22} className="text-purple-400 mx-auto" /><span className="text-[10px] text-slate-400 block mt-1">Media Prezzo</span><strong className="text-xs text-white">{Math.round(coaches.reduce((a, c) => a + Math.max(0, initialBudget - c.budget), 0) / Math.max(1, totalPurchasesCount))} FM</strong></div>
                  </div>

                  <div className="bg-gradient-to-r from-rose-950/80 via-pink-950/70 to-amber-950/70 border-2 border-rose-400/70 rounded-2xl p-4 max-w-xl w-full text-center space-y-2 shadow-xl">
                    <span className="text-xs font-black text-rose-300 uppercase tracking-widest block">📰 EDIZIONE SPECIALE FINE ASTA</span>
                    <p className="text-xs text-slate-200">
                      Genera la <strong>Prima Pagina stile Gazzetta</strong> con il colpo copertina della serata, il Paperone, Mani Bucate e il Re del Low Cost pronta per WhatsApp!
                    </p>
                    <button
                      type="button"
                      onClick={handleDownloadGazzettaFrontPage}
                      className="px-5 py-2.5 bg-gradient-to-r from-rose-500 to-amber-500 hover:brightness-110 text-slate-950 font-black rounded-xl text-xs uppercase inline-flex items-center gap-2 cursor-pointer shadow-lg"
                    >
                      <Newspaper size={16} /> 📰 Genera Prima Pagina Gazzetta
                    </button>
                  </div>
                </main>
              )}
            </>
          )}

          {/* TICKER IN FONDO ALLO SCHERMO */}
          <div className="w-full bg-[#04160E] border border-emerald-500/30 rounded-xl h-8 flex items-center overflow-hidden shrink-0 shadow-lg mt-0.5">
            <div className="bg-amber-500 text-slate-950 font-black text-[10px] uppercase px-3 h-full flex items-center gap-1 shrink-0 z-10"><Zap size={12} className="fill-slate-950" /> ULTIM'ORA FANTAMERCATO</div>
            <div className="flex-1 overflow-hidden relative h-full flex items-center">
              <div 
                className="flex whitespace-nowrap gap-10 text-xs font-bold text-slate-200" 
                style={{ animation: `tickerMarquee ${tickerDurationSeconds}s linear infinite` }}
              >
                {[...tickerItems, ...tickerItems].map((item, i) => <span key={i} className="inline-flex items-center gap-2">{item} <span className="text-amber-400">•</span></span>)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DRAWER SQUADRE E NAVIGAZIONE SU MOBILE PER IL PRESIDENTE */}
      {isMobilePresidentDrawerOpen && userRole === 'PRESIDENT' && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex justify-end">
          <div className="w-[85vw] max-w-sm h-full bg-[#061A12] border-l border-emerald-500/40 p-4 flex flex-col gap-3 overflow-y-auto">
            <div className="flex justify-between items-center border-b border-emerald-500/30 pb-2">
              <span className="text-sm font-black text-amber-400 uppercase flex items-center gap-1.5"><Trophy size={16} /> Club in Sala ({coaches.filter(c => c.isOnline).length}/{coaches.length})</span>
              <button onClick={() => setIsMobilePresidentDrawerOpen(false)} className="text-slate-400 hover:text-white p-1"><X size={18} /></button>
            </div>

            <div className="grid grid-cols-3 gap-1 bg-[#020A06] p-1 rounded-xl border border-emerald-900/60">
              <button onClick={() => { setActiveTab('AUCTION'); setIsMobilePresidentDrawerOpen(false); }} className={`py-1.5 rounded-lg text-xs font-black cursor-pointer ${activeTab === 'AUCTION' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-300'}`}>Campo</button>
              <button onClick={() => { setActiveTab('ROSTERS'); setIsMobilePresidentDrawerOpen(false); }} className={`py-1.5 rounded-lg text-xs font-black cursor-pointer ${activeTab === 'ROSTERS' ? 'bg-amber-500 text-slate-950 shadow' : 'text-slate-300'}`}>Rose</button>
              <button onClick={() => { setActiveTab('HIGHLIGHTS'); setIsMobilePresidentDrawerOpen(false); }} className={`py-1.5 rounded-lg text-xs font-black cursor-pointer ${activeTab === 'HIGHLIGHTS' ? 'bg-emerald-500 text-slate-950 shadow' : 'text-slate-300'}`}>Record</button>
            </div>

            <div className="space-y-2 flex-1 overflow-y-auto">
              {coaches.map(c => (
                <div
                  key={c.id}
                  onClick={() => { setSelectedWinnerManualId(c.id); handleRaise(1, c.id); setIsMobilePresidentDrawerOpen(false); }}
                  className={`p-2.5 rounded-xl border text-xs cursor-pointer ${highestBidderId === c.id ? 'bg-emerald-500/30 border-emerald-400' : 'bg-[#020A06] border-emerald-950'}`}
                >
                  <div className="flex justify-between items-center">
                    <div className="flex items-center gap-2">
                      <CoachAvatar coach={c} size={26} />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className={`w-2 h-2 rounded-full ${c.isOnline ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                          <strong className="text-white block uppercase">{c.teamName}</strong>
                        </div>
                        <span className="text-slate-400 text-[10px]">{c.name}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-amber-400 font-black">{c.budget} FM</span>
                      <span className="text-[10px] text-emerald-400 block">Max: {getCoachMaxBidById(c.id)}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-emerald-900/60 flex flex-col gap-2">
              <button onClick={() => { setShowQrModal(true); setIsMobilePresidentDrawerOpen(false); }} className="w-full py-2 bg-amber-500 text-slate-950 font-black rounded-xl text-xs uppercase flex items-center justify-center gap-1"><QrCode size={14} /> Mostra QR Code</button>
              <button onClick={() => { handleRingBroadcastBell(); setIsMobilePresidentDrawerOpen(false); }} className="w-full py-2 bg-amber-400 text-slate-950 font-black rounded-xl text-xs uppercase flex items-center justify-center gap-1"><Bell size={14} /> Campanella</button>
              <button onClick={() => { handleShareWhatsAppInvite(); setIsMobilePresidentDrawerOpen(false); }} className="w-full py-2 bg-emerald-500 text-slate-950 font-black rounded-xl text-xs uppercase flex items-center justify-center gap-1"><Share2 size={14} /> Invita WhatsApp</button>
              <button onClick={() => { handleTriggerInstall(); setIsMobilePresidentDrawerOpen(false); }} className="w-full py-2 bg-cyan-500 text-slate-950 font-black rounded-xl text-xs uppercase flex items-center justify-center gap-1"><Smartphone size={14} /> Salva App sul Telefono</button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 4. FANTABOT A LINGUETTA LATERALE SU MOBILE (z-50)        */}
      {/* ======================================================== */}
      <div className="fixed right-0 top-1/2 -translate-y-1/2 sm:top-auto sm:translate-y-0 sm:bottom-10 sm:right-4 z-50 flex flex-col items-end">
        {isFantaBotOpen && (
          <div className="mb-2 mr-2 sm:mr-0 w-80 max-w-[90vw] bg-[#091526]/95 border-2 border-cyan-400/80 rounded-2xl p-3.5 shadow-[0_0_35px_rgba(56,189,248,0.45)] backdrop-blur-xl text-left text-xs z-50">
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-2 mb-2">
              <div className="flex items-center gap-2">
                <FantaBotAvatar size={24} />
                <div>
                  <span className="font-black text-cyan-300 block text-xs">FANTABOT LIVE</span>
                  <span className="text-[9px] text-slate-400">
                    {!userRole ? 'Assistente Pre-Asta' : userRole === 'PRESIDENT' ? 'Guida Regia TV' : 'Guida Buzzer Mobile'}
                  </span>
                </div>
              </div>
              <button 
                onClick={() => { setIsFantaBotOpen(false); setSpotlightTarget(null); }}
                className="text-slate-400 hover:text-white p-1 cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="bg-[#030A14] border border-cyan-500/30 p-2.5 rounded-xl text-slate-200 text-xs leading-relaxed mb-3 whitespace-pre-line">
              {fantaBotSpeech}
            </div>

            <span className="text-[10px] font-black uppercase text-amber-400 block mb-1.5">💡 Domande frequenti:</span>
            <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
              <button
                onClick={() => {
                  setFantaBotSpeech('🔓 Nessuna registrazione richiesta! Non servono email né password: basta creare la stanza o inserire il Codice Stanza / QR Code. Le tue leghe restano salvate sul dispositivo.');
                  triggerSpotlight(null);
                }}
                className="w-full text-left p-1.5 rounded-lg bg-[#0E1F38] hover:bg-cyan-950/70 border border-slate-700 hover:border-cyan-400 text-[11px] font-semibold text-slate-200 flex items-center justify-between transition-colors"
              >
                <span>🔓 Devo registrarmi con email e password?</span>
                <ChevronRight size={12} className="text-cyan-400" />
              </button>

              <button
                onClick={() => {
                  setFantaBotSpeech('📸 Ogni mister può caricare la propria foto o stemma! Tocca l\'icona fotocamera in alto sul Buzzer (o modifica la squadra in Gestisci Lega): la foto viene compressa automaticamente a pochi KB così l\'asta resta velocissima!');
                  triggerSpotlight(null);
                }}
                className="w-full text-left p-1.5 rounded-lg bg-[#0E1F38] hover:bg-cyan-950/70 border border-slate-700 hover:border-cyan-400 text-[11px] font-semibold text-slate-200 flex items-center justify-between transition-colors"
              >
                <span>📸 Come imposto la mia foto / avatar?</span>
                <ChevronRight size={12} className="text-cyan-400" />
              </button>

              {!userRole && (
                <>
                  <button
                    onClick={() => {
                      setFantaBotSpeech('🚀 Clicca sul pulsante verde evidenziato: imposti il nome della lega, i crediti iniziali (es. 500 FM) e carichi le squadre!');
                      triggerSpotlight('HERO_START');
                    }}
                    className="w-full text-left p-1.5 rounded-lg bg-[#0E1F38] hover:bg-cyan-950/70 border border-slate-700 hover:border-cyan-400 text-[11px] font-semibold text-slate-200 flex items-center justify-between transition-colors"
                  >
                    <span>🚀 Come creo e avvio la mia lega?</span>
                    <ChevronRight size={12} className="text-cyan-400" />
                  </button>

                  <button
                    onClick={() => {
                      setFantaBotSpeech('📺 Apri https://fantasybuzz.it sul browser della Smart TV, inserisci il Codice Stanza e premi "📺 Proietta su TV"!');
                      triggerSpotlight('HERO_CONNECT');
                    }}
                    className="w-full text-left p-1.5 rounded-lg bg-[#0E1F38] hover:bg-cyan-950/70 border border-slate-700 hover:border-cyan-400 text-[11px] font-semibold text-slate-200 flex items-center justify-between transition-colors"
                  >
                    <span>📺 Come collego l'app alla TV?</span>
                    <ChevronRight size={12} className="text-cyan-400" />
                  </button>
                </>
              )}

              {userRole === 'PRESIDENT' && (
                <>
                  <button
                    onClick={() => {
                      setFantaBotSpeech('📱 Clicca sul pulsante dorato "QR" in alto per far entrare tutti gli amici in 5 secondi!');
                      triggerSpotlight('QR');
                    }}
                    className="w-full text-left p-1.5 rounded-lg bg-[#0E1F38] hover:bg-cyan-950/70 border border-slate-700 hover:border-cyan-400 text-[11px] font-semibold text-slate-200 flex items-center justify-between transition-colors"
                  >
                    <span>📱 Come collego gli smartphone col QR?</span>
                    <ChevronRight size={12} className="text-cyan-400" />
                  </button>

                  <button
                    onClick={() => {
                      setFantaBotSpeech('⚙️ In "Gestisci Lega" puoi modificare crediti, aggiungere avatar, azzerare le rose di prova o premere "Sincronizza Tutti".');
                      triggerSpotlight('SETTINGS');
                    }}
                    className="w-full text-left p-1.5 rounded-lg bg-[#0E1F38] hover:bg-cyan-950/70 border border-slate-700 hover:border-cyan-400 text-[11px] font-semibold text-slate-200 flex items-center justify-between transition-colors"
                  >
                    <span>⚙️ Come modifico crediti o sincronizzo tutti?</span>
                    <ChevronRight size={12} className="text-cyan-400" />
                  </button>
                </>
              )}

              {userRole === 'PLAYER' && (
                <>
                  <button
                    onClick={() => {
                      setFantaBotSpeech('⚡ Il pulsante BUZZ invia la tua offerta alla Regia. Accanto trovi "BLITZ +1 FM" per fermare il Gong all\'ultimo secondo!');
                      triggerSpotlight('BUZZER_BIG');
                    }}
                    className="w-full text-left p-1.5 rounded-lg bg-[#0E1F38] hover:bg-cyan-950/70 border border-slate-700 hover:border-cyan-400 text-[11px] font-semibold text-slate-200 flex items-center justify-between transition-colors"
                  >
                    <span>⚡ Come funzionano BUZZ e BLITZ +1?</span>
                    <ChevronRight size={12} className="text-cyan-400" />
                  </button>

                  <button
                    onClick={() => {
                      setFantaBotSpeech('🛡️ Il Max Bid ti riserva sempre 1 FM per ogni slot libero fino a 25 giocatori, così non resti mai senza crediti!');
                      triggerSpotlight(null);
                    }}
                    className="w-full text-left p-1.5 rounded-lg bg-[#0E1F38] hover:bg-cyan-950/70 border border-slate-700 hover:border-cyan-400 text-[11px] font-semibold text-slate-200 flex items-center justify-between transition-colors"
                  >
                    <span>🛡️ Cos'è il Max Bid?</span>
                    <ChevronRight size={12} className="text-cyan-400" />
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        <button
          onClick={() => {
            setIsFantaBotOpen(!isFantaBotOpen);
            if (!isFantaBotOpen) {
              setFantaBotSpeech(
                !userRole 
                  ? 'Benvenuto su FantasyBuzz! Come posso aiutarti a preparare la tua asta?' 
                  : userRole === 'PRESIDENT' 
                    ? 'Regia TV attiva! Scegli una domanda qui sotto.' 
                    : 'Buzzer attivo! Hai dubbi su foto avatar, rilanci o Max Bid?'
              );
            } else {
              setSpotlightTarget(null);
            }
          }}
          className="flex items-center gap-1.5 bg-[#091526]/95 hover:bg-[#0c1d36] border-2 border-r-0 sm:border-r-2 border-cyan-400 pl-2 pr-1.5 py-1.5 sm:px-3 rounded-l-2xl sm:rounded-full shadow-[0_0_20px_rgba(56,189,248,0.5)] cursor-pointer transition-transform active:scale-95 z-50"
          title="Apri l'Assistente FantaBot"
        >
          <FantaBotAvatar size={26} />
          <span className="text-xs font-black text-cyan-300 uppercase tracking-wider hidden sm:inline">FantaBot</span>
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping hidden sm:inline-block" />
        </button>
      </div>

      {showWelcomeGuide && userRole === 'PRESIDENT' && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 z-50">
          <div className="bg-[#0B132B] border-2 border-amber-400 rounded-3xl p-6 max-w-md w-full flex flex-col gap-4 text-center relative shadow-2xl">
            <button onClick={() => setShowWelcomeGuide(false)} className="absolute top-4 right-4 text-slate-400 cursor-pointer"><X size={18} /></button>
            <h3 className="text-xl font-black text-white uppercase">Fai entrare i tuoi amici col Telefono 📱</h3>
            <p className="text-xs text-slate-300">Sul divano o a distanza: dagli questo Codice Stanza o inviagli il link WhatsApp:</p>
            <div className="bg-[#060D1E] border-2 border-dashed border-amber-400 rounded-2xl p-4 space-y-3">
              <div className="text-3xl font-black text-white tracking-widest bg-[#0B132B] py-2 rounded-xl">{roomCode}</div>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={handleCopyRoomCode} className="py-2.5 bg-slate-800 text-white font-bold rounded-xl text-xs uppercase flex items-center justify-center gap-1 cursor-pointer"><Copy size={13} /> {codeCopied ? 'Copiato! ✅' : 'Copia Codice'}</button>
                <button onClick={handleShareWhatsAppInvite} className="py-2.5 bg-emerald-500 text-slate-950 font-black rounded-xl text-xs uppercase flex items-center justify-center gap-1 cursor-pointer"><Share2 size={13} /> Invia WhatsApp</button>
              </div>
            </div>
            <button onClick={() => setShowWelcomeGuide(false)} className="w-full py-3 bg-amber-500 text-slate-950 font-black rounded-xl text-xs uppercase cursor-pointer">Inizia l'Asta ⚽</button>
          </div>
        </div>
      )}

      {/* MODALE GUIDA PWA */}
      {showPwaModal && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 z-50">
          <div className="bg-[#0B132B] border-2 border-cyan-400 rounded-3xl p-6 max-w-sm w-full flex flex-col gap-4 text-center relative shadow-2xl">
            <button onClick={() => setShowPwaModal(false)} className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer"><X size={18} /></button>
            <div className="w-14 h-14 mx-auto bg-cyan-500/20 rounded-2xl border border-cyan-400 flex items-center justify-center text-cyan-300 shadow-md">
              <Smartphone size={28} />
            </div>
            <h3 className="text-base font-black text-white uppercase">Salva l'App sul tuo Smartphone</h3>
            {isIosDevice ? (
              <div className="bg-[#060D1E] border border-slate-700 rounded-2xl p-3 text-left space-y-2 text-xs text-slate-300">
                <p className="font-bold text-amber-400">📱 Su iPhone / iPad (Safari):</p>
                <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                  <li>Tocca il pulsante <strong className="text-white">Condividi</strong> in basso al centro su Safari.</li>
                  <li>Tocca <strong className="text-cyan-400 inline-flex items-center gap-1"><PlusSquare size={14} /> Aggiungi a schermata Home</strong>.</li>
                  <li>Conferma premendo <strong className="text-white">Aggiungi</strong>.</li>
                </ol>
              </div>
            ) : (
              <div className="bg-[#060D1E] border border-slate-700 rounded-2xl p-3 text-left space-y-2 text-xs text-slate-300">
                <p className="font-bold text-emerald-400">📱 Su Android / Chrome:</p>
                <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                  <li>Tocca i <strong>3 puntini in alto a destra</strong> su Chrome.</li>
                  <li>Seleziona <strong className="text-cyan-400">"Installa app"</strong> o <strong className="text-cyan-400">"Aggiungi a schermata Home"</strong>.</li>
                </ol>
              </div>
            )}
            <button onClick={() => setShowPwaModal(false)} className="w-full py-2.5 bg-cyan-500 text-slate-950 font-black rounded-xl text-xs uppercase cursor-pointer shadow-md">
              Ho Capito 👍
            </button>
          </div>
        </div>
      )}

      {/* MODALE GESTIONE LEGA */}
      {showLeagueSettingsModal && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 z-50">
          <div className="bg-[#0B132B] border-2 border-purple-400 rounded-3xl p-5 max-w-lg w-full flex flex-col gap-3 text-left relative max-h-[92vh] overflow-y-auto shadow-2xl">
            <button onClick={() => setShowLeagueSettingsModal(false)} className="absolute top-4 right-4 text-slate-400 cursor-pointer"><X size={18} /></button>
            
            <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
              <Settings className="text-purple-400 shrink-0" size={20} />
              <div className="flex-1">
                <h3 className="text-base font-black text-white uppercase">Gestione Stanza & Asta Ufficiale</h3>
                <span className="text-[10px] text-slate-400 block">Codice Stanza: <strong className="text-amber-400">{roomCode}</strong> • Squadre attuali: {coaches.length}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleForceSyncAll}
              className="w-full py-2.5 bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 text-cyan-200 font-black rounded-xl text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer shadow"
            >
              <RefreshCw size={13} /> 📡 Sincronizza Tutti i Telefoni & la TV
            </button>

            <div className="bg-[#060D1E] p-2.5 rounded-xl border border-slate-800 space-y-1">
              <label className="text-[11px] font-black uppercase text-amber-400 block">Nome della Lega:</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={leagueName}
                  onChange={e => setLeagueName(e.target.value)}
                  className="flex-1 bg-[#0B132B] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-bold"
                  placeholder="Nome Lega..."
                />
                <button
                  type="button"
                  onClick={() => {
                    setCustomAlertMessage(`Nome lega aggiornato in "${leagueName}"!`);
                    if (activeChannel) activeChannel.send({ type: 'broadcast', event: 'sync_league_state', payload: stateRef.current });
                  }}
                  className="px-3 bg-amber-500 text-slate-950 font-black rounded-lg text-xs uppercase cursor-pointer"
                >
                  Salva
                </button>
              </div>
            </div>

            <div className="bg-[#060D1E] p-2.5 rounded-xl border border-slate-800 space-y-1">
              <div className="flex justify-between items-center">
                <span className="text-[11px] font-black text-rose-400 uppercase">Terminato il test?</span>
                <span className="text-[10px] text-slate-400">Contratti battuti: {totalPurchasesCount}</span>
              </div>
              <button
                type="button"
                onClick={handleResetRostersForRealAuction}
                className="w-full py-2 bg-rose-600/30 border border-rose-500/50 hover:bg-rose-600 text-rose-200 hover:text-white font-black rounded-xl text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer shadow"
              >
                <RefreshCw size={12} /> 🧹 Azzera Contratti di Prova (Inizia Asta Vera)
              </button>
            </div>

            <div className="bg-[#060D1E] p-2.5 rounded-xl border border-slate-800 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-[11px] font-black text-cyan-300 uppercase">Squadre, Foto & Crediti:</span>
                <span className="text-[10px] text-slate-400">Tocca la matita per foto/nome</span>
              </div>

              <div className="space-y-1.5 min-h-[140px] max-h-48 overflow-y-auto">
                {coaches.map((c, i) => {
                  const isEditing = editingCoachIdx === i;

                  if (isEditing) {
                    return (
                      <div key={c.id} className="p-2 bg-[#0B132B] border border-cyan-400 rounded-xl space-y-1.5">
                        <div className="grid grid-cols-2 gap-1.5">
                          <input type="text" value={editTeamName} onChange={e => setEditTeamName(e.target.value)} placeholder="Squadra" className="bg-[#060D1E] border border-slate-700 rounded p-1 text-xs text-amber-300" />
                          <input type="text" value={editCoachName} onChange={e => setEditCoachName(e.target.value)} placeholder="Mister" className="bg-[#060D1E] border border-slate-700 rounded p-1 text-xs text-white" />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <label className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0">
                            <Camera size={12} /> Foto
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={async e => {
                                const f = e.target.files?.[0];
                                if (f) {
                                  try { setEditAvatarVal(await compressImageToAvatar(f)); } catch { /* ignore */ }
                                }
                              }}
                            />
                          </label>
                          <input
                            type="text"
                            value={editAvatarVal}
                            onChange={e => setEditAvatarVal(e.target.value)}
                            placeholder="Oppure incolla URL immagine..."
                            className="flex-1 bg-[#060D1E] border border-slate-700 rounded p-1 text-[10px] text-slate-300"
                          />
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-400 text-[11px]">Crediti Residui:</span>
                          <input type="number" value={editBudgetVal} onChange={e => setEditBudgetVal(Number(e.target.value))} className="w-20 bg-[#060D1E] border border-slate-700 rounded p-1 text-xs text-amber-400 font-bold text-center" />
                          <button
                            type="button"
                            onClick={() => {
                              const newName = editCoachName.trim() || c.name;
                              const newTeam = editTeamName.trim() || c.teamName;
                              const updated = coaches.map((item, idx) => idx === i ? { ...item, name: newName, teamName: newTeam, budget: editBudgetVal, avatar: editAvatarVal.trim() || undefined } : item);
                              setCoaches(updated);
                              setEditingCoachIdx(null);
                              if (activeChannel) {
                                activeChannel.send({
                                  type: 'broadcast',
                                  event: 'sync_league_state',
                                  payload: { ...stateRef.current, coaches: updated }
                                });
                              }
                            }}
                            className="px-2.5 py-1 bg-emerald-500 text-slate-950 font-bold rounded text-xs flex items-center gap-1 cursor-pointer"
                          >
                            <Check size={12} /> Salva
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={c.id} className="flex items-center justify-between p-2 bg-[#0B132B] rounded-xl border border-slate-800 text-xs">
                      <div className="flex items-center gap-2 truncate pr-1 flex-1">
                        <CoachAvatar coach={c} size={24} />
                        <div className="truncate">
                          <span className="font-extrabold text-white">{i + 1}. {c.teamName}</span>
                          <span className="text-slate-400 text-[10px] ml-1">({c.name})</span>
                          {c.isPresident && <span className="ml-1 text-[9px] bg-amber-400 text-slate-950 px-1 py-0.2 rounded font-black uppercase">👑</span>}
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="flex items-center gap-1 bg-[#060D1E] px-1.5 py-0.5 rounded border border-slate-700">
                          <input
                            type="number"
                            value={c.budget}
                            onChange={e => {
                              const val = Number(e.target.value) || 0;
                              const updated = coaches.map((item, idx) => idx === i ? { ...item, budget: val } : item);
                              setCoaches(updated);
                              if (activeChannel) {
                                activeChannel.send({ type: 'broadcast', event: 'sync_league_state', payload: { ...stateRef.current, coaches: updated } });
                              }
                            }}
                            className="w-14 bg-transparent text-amber-400 font-black text-right text-xs focus:outline-none"
                          />
                          <span className="text-[10px] text-slate-400 font-bold">FM</span>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setEditingCoachIdx(i);
                            setEditCoachName(c.name);
                            setEditTeamName(c.teamName);
                            setEditBudgetVal(c.budget);
                            setEditAvatarVal(c.avatar || '');
                          }}
                          className="text-amber-400 hover:text-amber-300 p-1 cursor-pointer"
                          title="Modifica Squadra, Mister e Foto"
                        >
                          <Edit2 size={13} />
                        </button>

                        {!c.isPresident && coaches.length > 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              const coachToRemove = coaches[i];
                              if (!window.confirm(`Rimuovere "${coachToRemove.teamName}" dalla lega?`)) return;
                              const updated = coaches.filter((_, idx) => idx !== i);
                              const updatedPurchased = { ...purchasedPlayers };
                              delete updatedPurchased[coachToRemove.id];
                              setCoaches(updated);
                              setPurchasedPlayers(updatedPurchased);
                              if (activeChannel) {
                                activeChannel.send({ type: 'broadcast', event: 'sync_league_state', payload: { ...stateRef.current, coaches: updated, purchasedPlayers: updatedPurchased } });
                              }
                            }}
                            className="text-rose-400 hover:text-rose-300 p-1 cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-1">
                <span className="text-[10px] font-black uppercase text-emerald-400 block">Aggiungi Fanta-Squadra extra:</span>
                <div className="grid grid-cols-3 gap-1">
                  <input type="text" placeholder="Squadra..." value={manageAddTeamName} onChange={e => setManageAddTeamName(e.target.value)} className="bg-[#0B132B] border border-slate-700 rounded px-2 py-1 text-xs text-amber-300 font-bold" />
                  <input type="text" placeholder="Mister..." value={manageAddCoachName} onChange={e => setManageAddCoachName(e.target.value)} className="bg-[#0B132B] border border-slate-700 rounded px-2 py-1 text-xs text-white" />
                  <div className="flex gap-1">
                    <input type="number" placeholder="FM" value={manageAddBudget} onChange={e => setManageAddBudget(Number(e.target.value) || 0)} className="w-14 bg-[#0B132B] border border-slate-700 rounded px-1.5 py-1 text-xs text-amber-400 font-bold text-center" />
                    <button
                      type="button"
                      onClick={() => {
                        if (!manageAddCoachName.trim()) return;
                        const cName = manageAddCoachName.trim();
                        const tName = manageAddTeamName.trim() || `FC ${cName}`;
                        const newCoach: Coach = { id: `c_${Date.now()}`, name: cName, teamName: tName, budget: manageAddBudget, playersCount: 0, isPresident: false, isOnline: false };
                        const updated = [...coaches, newCoach];
                        setCoaches(updated);
                        setManageAddCoachName('');
                        setManageAddTeamName('');
                        if (activeChannel) activeChannel.send({ type: 'broadcast', event: 'sync_league_state', payload: { ...stateRef.current, coaches: updated } });
                      }}
                      className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded text-xs flex items-center justify-center cursor-pointer"
                    >
                      <UserPlus size={13} />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <button onClick={() => setShowLeagueSettingsModal(false)} className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-xs uppercase cursor-pointer">
              Chiudi e Torna alla Regia TV
            </button>
          </div>
        </div>
      )}

      {/* MODALE CREAZIONE STANZA */}
      {showCustomLeagueModal && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 z-50">
          <div className="bg-[#0B132B] border border-amber-500/40 rounded-3xl p-5 max-w-md w-full flex flex-col gap-3 text-center relative max-h-[92vh] overflow-y-auto shadow-2xl">
            <button onClick={() => setShowCustomLeagueModal(false)} className="absolute top-4 right-4 text-slate-400 cursor-pointer"><X size={16} /></button>
            
            <div>
              <h3 className="text-base font-black text-white uppercase">Crea la tua Lega di Fantacalcio</h3>
              <div className="grid grid-cols-3 gap-1.5 mt-2 p-2 bg-[#060D1E] rounded-xl border border-slate-800 text-[10px] text-slate-300 font-bold">
                <div className="flex flex-col items-center gap-0.5"><span className="text-amber-400 text-xs">1. Squadre</span><span>Configura o Prova</span></div>
                <div className="flex flex-col items-center gap-0.5"><span className="text-cyan-400 text-xs">2. Salotto</span><span>Proietta su TV</span></div>
                <div className="flex flex-col items-center gap-0.5"><span className="text-emerald-400 text-xs">3. Amici</span><span>Link WhatsApp</span></div>
              </div>
            </div>

            <input type="text" placeholder="Nome della Lega (es. FantaLega 2026)..." value={customLeagueInput} onChange={e => setCustomLeagueInput(e.target.value)} className="w-full bg-[#060D1E] border border-slate-700 rounded-xl p-2.5 text-xs text-amber-400 font-bold text-center" />
            
            <div className="flex items-center justify-between bg-[#060D1E] p-2 rounded-xl text-xs border border-slate-800">
              <span className="font-bold text-slate-300 text-[11px]">Fantamilioni Iniziali Standard:</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min="50"
                  max="2000"
                  step="10"
                  value={initialBudget}
                  onChange={e => {
                    const val = Number(e.target.value) || 500;
                    setInitialBudget(val);
                    setCoaches(prev => prev.map(c => ({ ...c, budget: val })));
                  }}
                  className="w-20 bg-[#0B132B] border border-amber-400/60 rounded-lg p-1 text-xs font-black text-amber-400 text-center"
                />
                <span className="text-[10px] text-slate-400 font-bold">FM</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLoadDemo8Teams}
              className="w-full py-1.5 bg-[#060D1E] hover:bg-slate-800 border border-amber-400/50 text-amber-300 font-bold rounded-xl text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Zap size={12} className="text-amber-400" /> ⚡ Carica 8 Squadre d'Esempio per il Test
            </button>

            <div className="space-y-1.5 bg-[#060D1E] p-2.5 rounded-xl border border-slate-800">
              <span className="text-[10px] font-black uppercase text-cyan-400 block text-left">Aggiungi o Modifica Fanta-Squadre ({coaches.length}):</span>
              <div className="grid grid-cols-2 gap-1.5">
                <input type="text" placeholder="Squadra (es. Real Madrink)" value={newTeamNameInput} onChange={e => setNewTeamNameInput(e.target.value)} className="bg-[#0B132B] border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-amber-300" />
                <input type="text" placeholder="Mister (es. Pasquale R.)" value={newCoachInput} onChange={e => setNewCoachInput(e.target.value)} className="bg-[#0B132B] border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-white" />
              </div>
              <button
                onClick={() => {
                  if (!newCoachInput.trim()) return;
                  const cName = newCoachInput.trim();
                  const tName = newTeamNameInput.trim() || `FC ${cName}`;
                  setCoaches(prev => [...prev, { id: `c_${Date.now()}`, name: cName, teamName: tName, budget: initialBudget, playersCount: 0, isPresident: false, isOnline: false }]);
                  setNewCoachInput(''); setNewTeamNameInput('');
                }}
                className="w-full py-1.5 bg-emerald-500 text-slate-950 font-black rounded-lg text-xs flex items-center justify-center gap-1 cursor-pointer"
              >
                <UserPlus size={13} /> Aggiungi alla Lega
              </button>
            </div>

            <div className="min-h-[140px] max-h-48 overflow-y-auto space-y-1.5 text-left">
              {coaches.map((c, i) => {
                const isEditing = editingCoachIdx === i;

                if (isEditing) {
                  return (
                    <div key={c.id} className="p-2 bg-[#060D1E] border border-cyan-400/70 rounded-xl space-y-1.5">
                      <div className="grid grid-cols-2 gap-1">
                        <input type="text" value={editTeamName} onChange={e => setEditTeamName(e.target.value)} placeholder="Nome Squadra" className="bg-[#0B132B] border border-slate-700 rounded p-1 text-xs text-amber-300" />
                        <input type="text" value={editCoachName} onChange={e => setEditCoachName(e.target.value)} placeholder="Nome Mister" className="bg-[#0B132B] border border-slate-700 rounded p-1 text-xs text-white" />
                      </div>
                      <div className="flex items-center gap-1">
                        <label className="px-2 py-1 bg-slate-800 text-amber-300 rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0">
                          <Camera size={11} /> Foto
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async e => {
                              const f = e.target.files?.[0];
                              if (f) {
                                try { setEditAvatarVal(await compressImageToAvatar(f)); } catch { /* ignore */ }
                              }
                            }}
                          />
                        </label>
                        <input type="text" value={editAvatarVal} onChange={e => setEditAvatarVal(e.target.value)} placeholder="URL foto (opzionale)" className="flex-1 bg-[#0B132B] border border-slate-700 rounded p-1 text-[10px] text-slate-300" />
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">Crediti:</span>
                        <input type="number" value={editBudgetVal} onChange={e => setEditBudgetVal(Number(e.target.value))} className="w-16 bg-[#0B132B] border border-slate-700 rounded p-1 text-xs text-amber-400 font-bold text-center" />
                        <button
                          type="button"
                          onClick={() => {
                            setCoaches(prev => prev.map((item, idx) => idx === i ? { ...item, name: editCoachName.trim() || item.name, teamName: editTeamName.trim() || item.teamName, budget: editBudgetVal, avatar: editAvatarVal.trim() || undefined } : item));
                            setEditingCoachIdx(null);
                          }}
                          className="px-2 py-1 bg-emerald-500 text-slate-950 font-bold rounded text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <Check size={12} /> Salva
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={c.id} className={`flex justify-between items-center px-2.5 py-1.5 rounded-xl text-xs border ${c.isPresident ? 'bg-amber-500/15 border-amber-400/50' : 'bg-[#060D1E] border-slate-800'}`}>
                    <div className="flex items-center gap-2 truncate pr-1">
                      <CoachAvatar coach={c} size={22} />
                      <div className="truncate">
                        <strong>{i + 1}. {c.teamName}</strong> <span className="text-slate-400">({c.name})</span>
                        {c.isPresident && <span className="ml-1 text-[9px] bg-amber-400 text-slate-950 px-1 py-0.2 rounded font-black uppercase">👑</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {!c.isPresident && (
                        <button
                          type="button"
                          onClick={() => {
                            setCoaches(prev => prev.map((item, idx) => ({ ...item, isPresident: idx === i })));
                            setSelectedWinnerManualId(c.id);
                          }}
                          className="text-amber-400 hover:text-amber-300 px-1 text-[10px] font-bold border border-amber-400/40 rounded cursor-pointer"
                        >
                          👑 Scegli
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCoachIdx(i);
                          setEditCoachName(c.name);
                          setEditTeamName(c.teamName);
                          setEditBudgetVal(c.budget);
                          setEditAvatarVal(c.avatar || '');
                        }}
                        className="text-amber-400 hover:text-amber-300 p-1 cursor-pointer"
                      >
                        <Edit2 size={12} />
                      </button>
                      {!c.isPresident && (
                        <button
                          type="button"
                          onClick={() => {
                            const coachToRemove = coaches[i];
                            const updatedPurchased = { ...purchasedPlayers };
                            delete updatedPurchased[coachToRemove.id];
                            setPurchasedPlayers(updatedPurchased);
                            setCoaches(prev => prev.filter((_, idx) => idx !== i));
                          }}
                          className="text-rose-400 hover:text-rose-300 p-1 cursor-pointer"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              onClick={() => {
                if (coaches.length === 0) {
                  setCustomAlertMessage('Aggiungi almeno una squadra alla lega!');
                  return;
                }
                const n = customLeagueInput.trim() || `FantaLega ${Math.floor(100 + Math.random() * 900)}`;
                const newCode = customLeagueInput.trim() 
                  ? customLeagueInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') 
                  : generateDynamicRoomCode();
                
                const finalCoaches = ensureSinglePresident(coaches).map((c, idx) => ({
                  ...c,
                  budget: initialBudget,
                  playersCount: 0,
                  isOnline: idx === 0
                }));

                const newHistoryEntry = {
                  code: newCode,
                  name: n,
                  date: new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' })
                };
                const updatedHistory = [newHistoryEntry, ...savedRoomsHistory.filter(r => r.code !== newCode)].slice(0, 3);
                setSavedRoomsHistory(updatedHistory);
                localStorage.setItem('fb_saved_rooms_history', JSON.stringify(updatedHistory));

                setPurchasedPlayers({});
                setCoaches(finalCoaches);
                setSelectedWinnerManualId(finalCoaches[0].id);
                setBidHistory([]);
                setCurrentBid(0);
                setHighestBidderId(null);
                setLastAwardSnapshot(null);
                setLeagueName(n); 
                setRoomCode(newCode);
                setShowCustomLeagueModal(false); 
                setUserRole('PRESIDENT'); 
                setIsPureTvDisplay(false);
                setShowWelcomeGuide(true); 
                setShowRoomCodeArrow(true);
                setSelectedRole('ALL'); 
                setCurrentPlayer(listoneUfficiale[0]);
              }}
              className="w-full py-3 bg-emerald-500 text-slate-950 font-black rounded-xl text-xs md:text-sm uppercase cursor-pointer shadow-lg"
            >
              Avvia Lega Ufficiale 🚀
            </button>
          </div>
        </div>
      )}

      {/* MODALE QR CODE IN PRIMISSIMO PIANO */}
      {showQrModal && (
        <div
          onClick={() => setShowQrModal(false)}
          className="fixed inset-0 bg-slate-950/95 backdrop-blur-xl flex items-center justify-center p-3 z-[9999] overflow-y-auto"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-[#04160E] border-2 border-emerald-400 rounded-3xl p-4 sm:p-5 max-w-sm w-full max-h-[92vh] overflow-y-auto flex flex-col items-center gap-2.5 text-center relative shadow-[0_0_60px_rgba(16,185,129,0.35)] my-auto"
          >
            <button onClick={() => setShowQrModal(false)} className="absolute top-3 right-3 bg-slate-800/80 hover:bg-slate-700 p-1.5 rounded-full text-slate-300 hover:text-white cursor-pointer"><X size={18} /></button>
            <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase">Collegamento Rapido Smartphone</span>
            <h3 className="text-lg sm:text-xl font-black text-white uppercase leading-tight">Inquadra la TV col Telefono 📱</h3>
            <div className="bg-white p-2.5 rounded-2xl shadow-xl">
              <img src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(inviteUrl)}`} alt="QR Code" className="w-40 h-40 sm:w-44 sm:h-44" />
            </div>
            
            <div className="bg-[#020A06] border border-amber-400/50 p-2.5 rounded-2xl w-full flex flex-col gap-1.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase block">Codice Stanza:</span>
              <strong className="text-2xl font-black text-amber-400 tracking-widest">{roomCode}</strong>
              <button 
                onClick={handleCopyRoomCode} 
                className="py-1 bg-[#0B132B] hover:bg-slate-800 text-slate-200 border border-slate-700 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 cursor-pointer mx-auto px-4"
              >
                <Copy size={13} /> {codeCopied ? 'Copiato! ✅' : 'Copia Codice'}
              </button>
            </div>

            <button onClick={handleShareWhatsAppInvite} className="w-full py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-xl text-xs uppercase flex items-center justify-center gap-2 cursor-pointer shadow-lg">
              <Share2 size={15} /> Invia Link nel Gruppo WhatsApp
            </button>
          </div>
        </div>
      )}

      {/* MODALE CONTRATTO / CARD VIRALE */}
      {awardModal && awardModal.show && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 z-50">
          <div className="fixed inset-0 bg-white pointer-events-none z-50" style={{ animation: 'paparazziFlash 0.65s ease-out forwards' }} />
          <div className="bg-[#0B132B] border-2 border-amber-400 rounded-3xl p-6 max-w-md w-full flex flex-col gap-3.5 text-center relative shadow-2xl overflow-hidden">
            <button onClick={handleCloseAwardAndNext} className="absolute top-4 right-4 text-slate-400 cursor-pointer"><X size={18} /></button>
            <div className="flex items-center justify-center gap-2 text-amber-400 text-[10px] font-black uppercase"><FileSignature size={15} /> Lega Fantacalcio • Deposito Contratto</div>
            <div className="bg-[#060D1E] border border-slate-700 rounded-2xl p-4 space-y-2">
              <h2 className="text-3xl font-black text-white uppercase">{awardModal.player.name}</h2>
              <p className="text-xs text-slate-400">Tesserato ufficialmente dalla fanta-società</p>
              <div className="flex items-center justify-center gap-2">
                <CoachAvatar coach={coaches.find(x => x.id === awardModal.winnerId)} size={32} />
                <p className="text-xl font-black text-emerald-400 uppercase">{coaches.find(x => x.id === awardModal.winnerId)?.teamName || awardModal.winnerName}</p>
              </div>
              <p className="text-xs text-slate-300">Mister: <strong>{awardModal.winnerName}</strong> • Prezzo: <strong className="text-amber-400">{awardModal.price} FM</strong></p>
              <div className="pt-2 border-t border-slate-800">
                <span className="text-[9px] uppercase text-slate-500 font-bold block">Firma del Calciatore</span>
                <div className="text-2xl text-amber-300 italic font-serif py-1" style={{ animation: 'signContractReveal 0.85s ease-out forwards' }}>{awardModal.player.name}</div>
              </div>
              {(() => {
                const s = getViralStampInfo(awardModal.price, awardModal.player.basePrice, initialBudget);
                return (
                  <div className={`inline-block border-2 ${s.border} px-3 py-1 rounded-lg font-black text-xs uppercase`} style={{ animation: 'stampSlamEffect 0.35s ease-out 0.55s backwards' }}>
                    {s.label}
                  </div>
                );
              })()}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={handleShareViralDealWhatsApp} className="py-3 bg-emerald-500 text-slate-950 font-black rounded-xl text-[11px] uppercase flex items-center justify-center gap-1.5 cursor-pointer">
                <Share2 size={14} /> WhatsApp
              </button>
              <button onClick={handleDownloadSocialCard} className="py-3 bg-amber-500 text-slate-950 font-black rounded-xl text-[11px] uppercase flex items-center justify-center gap-1.5 cursor-pointer">
                <Sparkles size={14} /> Card IG / Social
              </button>
            </div>
            <button onClick={handleCloseAwardAndNext} className="w-full py-2.5 bg-[#060D1E] border border-slate-700 text-slate-200 font-black rounded-2xl text-xs uppercase cursor-pointer">Prossimo Calciatore ⏭️</button>
          </div>
        </div>
      )}

      {/* MODALI LEGALI & SUPPORTO */}
      {activeLegalSection && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4 z-50">
          <div className="bg-[#0B132B] border-2 border-slate-700 rounded-3xl p-6 max-w-lg w-full flex flex-col gap-4 text-left relative max-h-[88vh] overflow-y-auto shadow-2xl">
            <button onClick={() => setActiveLegalSection(null)} className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer"><X size={18} /></button>

            {activeLegalSection === 'TERMS' && (
              <>
                <h3 className="text-lg font-black text-amber-400 uppercase">Termini del Servizio</h3>
                <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
                  <p><strong>1. Scopo:</strong> FantasyBuzz è una web-app studiata per la gestione live delle aste del Fantacalcio con regia su schermo e buzzer su dispositivi mobili.</p>
                  <p><strong>2. Accesso:</strong> L'utilizzo del software per le stanze d'asta private è attualmente gratuito per tutta la stagione 2026/2027.</p>
                </div>
              </>
            )}

            {activeLegalSection === 'PRIVACY' && (
              <>
                <h3 className="text-lg font-black text-emerald-400 uppercase">Privacy Policy</h3>
                <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
                  <p>Non vengono richieste email personali né password di registrazione per gli invitati. I dati dell'asta sono memorizzati sul dispositivo locale del creatore della stanza e sincronizzati via canali WebSocket crittografati.</p>
                  <button
                    onClick={() => {
                      localStorage.clear();
                      sessionStorage.clear();
                      setCustomAlertMessage('Dati locali cancellati con successo.');
                      setActiveLegalSection(null);
                    }}
                    className="mt-2 px-4 py-2 bg-rose-500/20 border border-rose-500/40 text-rose-300 font-bold rounded-xl text-xs cursor-pointer"
                  >
                    🗑️ Cancella dati memorizzati sul dispositivo
                  </button>
                </div>
              </>
            )}

            {activeLegalSection === 'SUPPORT' && (
              <>
                <h3 className="text-lg font-black text-amber-400 uppercase">Supporto Tecnico</h3>
                <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
                  <p>
                    Email:{' '}
                    <a href="mailto:supporto@fantasybuzz.it" className="font-bold text-amber-400 underline hover:text-amber-300">
                      supporto@fantasybuzz.it
                    </a>
                  </p>
                  {userRole && <p>Codice Stanza Corrente: <strong className="text-amber-400">{roomCode}</strong></p>}
                </div>
              </>
            )}

            <button onClick={() => setActiveLegalSection(null)} className="w-full py-2.5 bg-amber-500 text-slate-950 font-black rounded-xl text-xs uppercase cursor-pointer">
              Chiudi
            </button>
          </div>
        </div>
      )}

      {/* MODALE AVVISI GENERALI */}
      {customAlertMessage && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 z-50">
          <div className="bg-[#0B132B] border border-slate-800 rounded-3xl p-5 max-w-sm w-full flex flex-col gap-3 text-center">
            <AlertCircle size={24} className="text-amber-400 mx-auto" />
            <p className="text-xs text-white font-semibold">{customAlertMessage}</p>
            <button onClick={() => setCustomAlertMessage(null)} className="w-full py-2 bg-amber-500 text-slate-950 font-black rounded-xl text-xs uppercase cursor-pointer">Capito</button>
          </div>
        </div>
      )}
    </>
  );
}