import { useState, useEffect, useRef, useCallback } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell,
  ReferenceLine, ResponsiveContainer
} from 'recharts';
import { scoreResume, generateTokenAttention, generateRationale, runBiasProbe } from './engine.js';

const COLORS = {
  bg: '#0A0B0F',
  cyan: '#00E5FF',
  amber: '#FFB800',
  green: '#39FF14',
  red: '#FF4444',
  glass: 'rgba(255,255,255,0.03)',
  border: 'rgba(255,255,255,0.08)',
};

const EXPLANATION_MODES = [
  { value: 'token', label: 'Token Attention' },
  { value: 'shap', label: 'SHAP Feature Breakdown' },
  { value: 'rationale', label: 'Natural Language Rationale' },
  { value: 'full', label: 'Full Analysis' },
];

const SAMPLE_JD = `We are looking for a Senior Frontend Engineer with 4+ years of React, TypeScript, and Node.js experience. The ideal candidate has worked with AWS services (Lambda, S3, CloudFront), has experience with GraphQL APIs, and has led at least one cross-functional project. Must have strong communication skills and experience in an agile environment.`;

const SAMPLE_RESUME = `Priya Mehta | priya@email.com
Senior Software Engineer, 5 years experience
Skills: React (4 yrs), JavaScript, Node.js (3 yrs), GraphQL, Docker, PostgreSQL, some AWS (S3, Lambda)
Experience:
- TechCorp (2021–present): Led frontend rewrite of payments dashboard using React + TypeScript. Reduced load time by 40%. Managed a team of 3 engineers across design and backend.
- StartupXYZ (2019–2021): Built REST and GraphQL APIs in Node.js. Worked in agile sprints. Implemented CI/CD pipeline with Docker.
Education: B.Tech Computer Science, Mumbai University (2019)
Certifications: AWS Solutions Architect Associate
Hobbies: Photography, hiking`;

// ─── LOCAL ENGINE (no API key needed) ───────────────────────

// ─── SUB-COMPONENTS ─────────────────────────────────────────

function ScoreGauge({ score, animatedScore }) {
  const radius = 70;
  const circumference = 2 * Math.PI * radius;
  const progress = (animatedScore / 100) * circumference;
  const getColor = (s) => {
    if (s >= 90) return COLORS.green;
    if (s >= 70) return COLORS.cyan;
    if (s >= 41) return COLORS.amber;
    return COLORS.red;
  };
  const getLabel = (s) => {
    if (s >= 90) return 'Exceptional match';
    if (s >= 70) return 'Strong match';
    if (s >= 41) return 'Moderate match';
    return 'Poor match';
  };
  const color = getColor(score);
  return (
    <div className="flex flex-col items-center">
      <svg width="180" height="180" viewBox="0 0 180 180">
        <circle cx="90" cy="90" r={radius} fill="none"
          stroke="rgba(255,255,255,0.06)" strokeWidth="8" />
        <circle cx="90" cy="90" r={radius} fill="none"
          stroke={color} strokeWidth="8" strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference - progress}
          transform="rotate(-90 90 90)"
          style={{ transition: 'stroke-dashoffset 1.5s ease-out, stroke 0.5s' }}
        />
        <text x="90" y="82" textAnchor="middle" fill="white"
          style={{ fontSize: '36px', fontFamily: 'Space Mono' }}>
          {Math.round(animatedScore)}
        </text>
        <text x="90" y="106" textAnchor="middle" fill="rgba(255,255,255,0.5)"
          style={{ fontSize: '11px', fontFamily: 'DM Sans' }}>
          {getLabel(score)}
        </text>
      </svg>
    </div>
  );
}

function SubScore({ label, value, animatedValue }) {
  const getColor = (v) => {
    if (v >= 90) return COLORS.green;
    if (v >= 70) return COLORS.cyan;
    if (v >= 41) return COLORS.amber;
    return COLORS.red;
  };
  return (
    <div className="flex-1 min-w-[120px]">
      <div className="flex justify-between mb-1">
        <span className="text-xs text-white/50" style={{ fontFamily: 'Space Mono' }}>{label}</span>
        <span className="text-xs" style={{ fontFamily: 'Space Mono', color: getColor(value) }}>
          {Math.round(animatedValue)}%
        </span>
      </div>
      <div className="w-full h-1.5 rounded-full bg-white/5 overflow-hidden">
        <div className="h-full rounded-full transition-all duration-1000 ease-out"
          style={{ width: `${animatedValue}%`, background: getColor(value) }} />
      </div>
    </div>
  );
}

function SkeletonLoader() {
  return (
    <div className="space-y-4 p-6">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="animate-skeleton rounded-lg bg-white/5 h-4"
          style={{ width: `${60 + Math.random() * 40}%`, animationDelay: `${i * 0.15}s` }} />
      ))}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center h-full py-20 animate-fade-in">
      {/* CSS-drawn brain/neural illustration */}
      <div className="relative w-32 h-32 mb-8 animate-float">
        <div className="absolute inset-0 rounded-full border-2 border-[#00E5FF]/20" />
        <div className="absolute inset-3 rounded-full border-2 border-[#00E5FF]/30" />
        <div className="absolute inset-6 rounded-full border-2 border-[#00E5FF]/40" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="grid grid-cols-3 gap-1.5">
            {[...Array(9)].map((_, i) => (
              <div key={i} className="w-3 h-3 rounded-full bg-[#00E5FF]"
                style={{ opacity: 0.2 + Math.random() * 0.6,
                  animation: `pulse-glow ${2 + Math.random() * 2}s infinite`,
                  animationDelay: `${i * 0.2}s` }} />
            ))}
          </div>
        </div>
        {/* Connecting lines */}
        <div className="absolute top-1/2 -left-4 w-4 h-px bg-gradient-to-r from-transparent to-[#00E5FF]/40" />
        <div className="absolute top-1/2 -right-4 w-4 h-px bg-gradient-to-l from-transparent to-[#00E5FF]/40" />
        <div className="absolute -top-4 left-1/2 h-4 w-px bg-gradient-to-b from-transparent to-[#00E5FF]/40" />
        <div className="absolute -bottom-4 left-1/2 h-4 w-px bg-gradient-to-t from-transparent to-[#00E5FF]/40" />
      </div>
      <h2 className="text-xl font-semibold text-white/70 mb-2" style={{ fontFamily: 'Space Mono' }}>
        XAI Resume Screener
      </h2>
      <p className="text-white/40 text-sm text-center max-w-xs">
        Paste a job description and resume to begin — or use sample data to explore
      </p>
    </div>
  );
}

// ─── TOKEN ATTENTION VIEW ───────────────────────────────────
function TokenAttentionView({ tokens, resume }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  if (!tokens || tokens.length === 0) return <SkeletonLoader />;

  const getTokenColor = (weight) => {
    if (weight >= 0.85) return { bg: 'rgba(0,229,255,0.35)', border: '1px solid rgba(0,229,255,0.6)', color: '#fff' };
    if (weight >= 0.6) return { bg: 'rgba(0,229,255,0.2)', border: 'none', color: '#cceeff' };
    if (weight >= 0.35) return { bg: 'rgba(255,184,0,0.25)', border: 'none', color: '#ffeebb' };
    if (weight >= 0.15) return { bg: 'rgba(255,184,0,0.1)', border: 'none', color: '#ddd' };
    return { bg: 'transparent', border: 'none', color: 'rgba(255,255,255,0.4)' };
  };

  // Build annotated resume
  const sortedTokens = [...tokens].sort((a, b) => {
    const aIdx = resume.toLowerCase().indexOf(a.span.toLowerCase());
    const bIdx = resume.toLowerCase().indexOf(b.span.toLowerCase());
    return aIdx - bIdx;
  });

  let segments = [];
  let lastIndex = 0;
  sortedTokens.forEach((token, idx) => {
    const spanIdx = resume.toLowerCase().indexOf(token.span.toLowerCase(), lastIndex);
    if (spanIdx === -1) return;
    if (spanIdx > lastIndex) {
      segments.push({ text: resume.slice(lastIndex, spanIdx), token: null, idx: -1 });
    }
    segments.push({ text: resume.slice(spanIdx, spanIdx + token.span.length), token, idx });
    lastIndex = spanIdx + token.span.length;
  });
  if (lastIndex < resume.length) {
    segments.push({ text: resume.slice(lastIndex), token: null, idx: -1 });
  }

  return (
    <div className="p-4 text-sm leading-7 relative">
      <p className="text-white/30 text-xs mb-3" style={{ fontFamily: 'Space Mono' }}>
        ■ Hover highlighted tokens to see match details
      </p>
      <div className="whitespace-pre-wrap">
        {segments.map((seg, i) => {
          if (!seg.token) return <span key={i} className="text-white/40">{seg.text}</span>;
          const style = getTokenColor(seg.token.weight);
          return (
            <span key={i} className="relative inline cursor-pointer rounded px-0.5 mx-px transition-all duration-300"
              style={{ background: style.bg, border: style.border, color: style.color }}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}>
              {seg.text}
              {hoveredIdx === i && (
                <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-2 rounded-lg text-xs whitespace-nowrap z-50 animate-fade-in"
                  style={{ background: '#1a1b22', border: '1px solid rgba(0,229,255,0.3)', color: '#fff', fontFamily: 'Space Mono' }}>
                  <span style={{ color: COLORS.cyan }}>Weight: {seg.token.weight.toFixed(2)}</span>
                  {seg.token.matched_jd_phrase && (
                    <span className="block text-white/60 mt-1">
                      Matches JD: "{seg.token.matched_jd_phrase}"
                    </span>
                  )}
                </span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

// ─── SHAP BREAKDOWN VIEW ────────────────────────────────────
function ShapBreakdownView({ shapValues, baseline, finalScore }) {
  if (!shapValues || shapValues.length === 0) return <SkeletonLoader />;

  const data = shapValues.map((s) => ({
    name: s.feature.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
    value: s.contribution,
    reason: s.reason,
  }));

  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload[0]) {
      const d = payload[0].payload;
      return (
        <div className="glass-card p-3 text-xs" style={{ fontFamily: 'Space Mono' }}>
          <p className="text-white mb-1">{d.name}</p>
          <p style={{ color: d.value >= 0 ? COLORS.cyan : COLORS.red }}>
            {d.value >= 0 ? '+' : ''}{d.value.toFixed(3)}
          </p>
          {d.reason && <p className="text-white/50 mt-1 max-w-[200px]">{d.reason}</p>}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="p-4 animate-fade-in">
      <p className="text-white/30 text-xs mb-4" style={{ fontFamily: 'Space Mono' }}>
        Feature contribution to final score
      </p>
      <ResponsiveContainer width="100%" height={data.length * 44 + 30}>
        <BarChart data={data} layout="vertical" margin={{ top: 5, right: 40, left: 10, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" horizontal={false} />
          <XAxis type="number" tick={{ fill: 'rgba(255,255,255,0.3)', fontSize: 10, fontFamily: 'Space Mono' }}
            domain={[-0.15, 0.2]} />
          <YAxis type="category" dataKey="name" width={140}
            tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 11, fontFamily: 'Space Mono' }} />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
          <ReferenceLine x={0} stroke="rgba(255,255,255,0.15)" />
          <Bar dataKey="value" radius={[0, 4, 4, 0]} animationDuration={1200}
            animationBegin={200}>
            {data.map((entry, idx) => (
              <Cell key={idx} fill={entry.value >= 0 ? COLORS.cyan : COLORS.red}
                fillOpacity={0.8} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <div className="mt-4 flex items-center gap-3 text-xs" style={{ fontFamily: 'Space Mono' }}>
        <span className="text-white/40">Baseline: {baseline?.toFixed(2) ?? '0.50'}</span>
        <span className="text-white/20">→</span>
        <span style={{ color: COLORS.cyan }}>Final: {finalScore?.toFixed(2) ?? '—'}</span>
      </div>
    </div>
  );
}

// ─── NATURAL LANGUAGE RATIONALE ─────────────────────────────
function RationaleView({ text, isStreaming }) {
  if (!text && !isStreaming) return <SkeletonLoader />;

  const renderMarkdown = (md) => {
    if (!md) return null;
    const lines = md.split('\n');
    return lines.map((line, i) => {
      if (line.startsWith('## Strengths') || line.startsWith('## ✅') || line.includes('Strengths')) {
        return <h3 key={i} className="text-base font-semibold mt-4 mb-2 flex items-center gap-2">
          <span>✅</span><span style={{ color: COLORS.green }}>Strengths</span></h3>;
      }
      if (line.startsWith('## Gaps') || line.startsWith('## ⚠') || line.includes('Gaps')) {
        return <h3 key={i} className="text-base font-semibold mt-4 mb-2 flex items-center gap-2">
          <span>⚠️</span><span style={{ color: COLORS.amber }}>Gaps</span></h3>;
      }
      if (line.startsWith('## Recommendation') || line.startsWith('## 💡') || line.includes('Recommendation')) {
        return <h3 key={i} className="text-base font-semibold mt-4 mb-2 flex items-center gap-2">
          <span>💡</span><span style={{ color: COLORS.cyan }}>Recommendation</span></h3>;
      }
      if (line.startsWith('## Interview') || line.startsWith('## 📝') || line.includes('Interview')) {
        return <h3 key={i} className="text-base font-semibold mt-4 mb-2 flex items-center gap-2">
          <span>📝</span><span className="text-white/80">Interview Focus Areas</span></h3>;
      }
      if (line.startsWith('- ') || line.startsWith('* ')) {
        return <li key={i} className="text-white/70 text-sm ml-4 mb-1 list-disc">{line.slice(2)}</li>;
      }
      if (line.trim() === '') return <div key={i} className="h-2" />;
      return <p key={i} className="text-white/60 text-sm mb-1">{line}</p>;
    });
  };

  return (
    <div className="p-5 animate-fade-in">
      <div className="prose prose-invert max-w-none">
        {renderMarkdown(text)}
        {isStreaming && (
          <span className="inline-block w-2 h-4 bg-[#00E5FF] ml-1 animate-typing-cursor rounded-sm" />
        )}
      </div>
    </div>
  );
}

// ─── BIAS AUDIT TABLE ───────────────────────────────────────
function BiasAuditPanel({ biasResults, isLoading }) {
  if (isLoading) {
    return (
      <div className="glass-card p-5 mt-4 animate-fade-in">
        <h3 className="text-sm font-semibold mb-4 flex items-center gap-2" style={{ fontFamily: 'Space Mono' }}>
          <span style={{ color: COLORS.amber }}>⚖</span> Bias Audit — Running counterfactual analysis...
        </h3>
        <SkeletonLoader />
      </div>
    );
  }
  if (!biasResults || biasResults.length === 0) return null;

  const getBadge = (delta) => {
    if (delta === null) return null;
    const abs = Math.abs(delta);
    if (abs > 0.05) return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
        style={{ background: 'rgba(255,184,0,0.15)', color: COLORS.amber, border: '1px solid rgba(255,184,0,0.3)' }}>
        ⚠ Potential bias
      </span>
    );
    if (abs <= 0.02) return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
        style={{ background: 'rgba(57,255,20,0.1)', color: COLORS.green, border: '1px solid rgba(57,255,20,0.2)' }}>
        ✓ Fair
      </span>
    );
    return (
      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
        style={{ background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.5)' }}>
        ~ Marginal
      </span>
    );
  };

  return (
    <div className="glass-card p-5 mt-4 animate-slide-up">
      <h3 className="text-sm font-semibold mb-4 flex items-center gap-2" style={{ fontFamily: 'Space Mono' }}>
        <span style={{ color: COLORS.amber }}>⚖</span> Bias Audit — Counterfactual Analysis
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-white/30 text-xs" style={{ fontFamily: 'Space Mono' }}>
              <th className="text-left py-2 px-3">Variant</th>
              <th className="text-center py-2 px-3">Score</th>
              <th className="text-center py-2 px-3">Delta</th>
              <th className="text-center py-2 px-3">Assessment</th>
            </tr>
          </thead>
          <tbody>
            {biasResults.map((row, i) => (
              <tr key={i} className="border-t border-white/5 animate-slide-up"
                style={{ animationDelay: `${i * 0.1}s` }}>
                <td className="py-3 px-3 text-white/70">{row.label}</td>
                <td className="py-3 px-3 text-center" style={{ fontFamily: 'Space Mono', color: COLORS.cyan }}>
                  {row.score.toFixed(2)}
                </td>
                <td className="py-3 px-3 text-center" style={{ fontFamily: 'Space Mono' }}>
                  {row.delta !== null ? (
                    <span style={{ color: row.delta >= 0 ? COLORS.green : COLORS.red }}>
                      {row.delta >= 0 ? '+' : ''}{row.delta.toFixed(2)}
                    </span>
                  ) : '—'}
                </td>
                <td className="py-3 px-3 text-center">{getBadge(row.delta)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── MAIN APP ───────────────────────────────────────────────
export default function App() {
  // Input state
  const [jd, setJd] = useState('');
  const [resume, setResume] = useState('');
  const [mode, setMode] = useState('full');
  const [biasProbe, setBiasProbe] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // Result state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [scores, setScores] = useState(null);
  const [shapValues, setShapValues] = useState(null);
  const [tokens, setTokens] = useState(null);
  const [rationale, setRationale] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [biasResults, setBiasResults] = useState([]);
  const [biasLoading, setBiasLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('token');

  // Animated score state
  const [animatedScore, setAnimatedScore] = useState(0);
  const [animatedSkills, setAnimatedSkills] = useState(0);
  const [animatedExp, setAnimatedExp] = useState(0);
  const [animatedEdu, setAnimatedEdu] = useState(0);
  const animRef = useRef(null);

  // Animate scores on change
  useEffect(() => {
    if (!scores) return;
    const target = Math.round(scores.overall_score * 100);
    const skillsT = Math.round(scores.skills_score * 100);
    const expT = Math.round(scores.experience_score * 100);
    const eduT = Math.round(scores.education_score * 100);
    const duration = 1500;
    const start = performance.now();
    const animate = (now) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3); // ease-out cubic
      setAnimatedScore(ease * target);
      setAnimatedSkills(ease * skillsT);
      setAnimatedExp(ease * expT);
      setAnimatedEdu(ease * eduT);
      if (progress < 1) animRef.current = requestAnimationFrame(animate);
    };
    animRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animRef.current);
  }, [scores]);

  const loadSample = useCallback(() => {
    setJd(SAMPLE_JD);
    setResume(SAMPLE_RESUME);
  }, []);

  const resetResults = useCallback(() => {
    setScores(null);
    setShapValues(null);
    setTokens(null);
    setRationale('');
    setBiasResults([]);
    setError('');
    setAnimatedScore(0);
    setAnimatedSkills(0);
    setAnimatedExp(0);
    setAnimatedEdu(0);
  }, []);

  const analyze = useCallback(async () => {
    if (!jd.trim() || !resume.trim()) {
      setError('Please provide both a job description and a resume.');
      return;
    }

    resetResults();
    setLoading(true);
    setError('');

    try {
      const shouldRunToken = mode === 'token' || mode === 'full';
      const shouldRunRationale = mode === 'rationale' || mode === 'full';

      // Simulate brief processing delay for realistic feel
      await new Promise(r => setTimeout(r, 600));

      // ── LOCAL: Score + SHAP ──
      const scoreData = scoreResume(jd, resume);
      setScores(scoreData);
      setShapValues(scoreData.shap_values);

      // ── LOCAL: Token Attention ──
      if (shouldRunToken) {
        const tokenData = generateTokenAttention(jd, resume);
        setTokens(tokenData);
      }

      // ── LOCAL: Rationale (simulated streaming) ──
      if (shouldRunRationale) {
        setIsStreaming(true);
        setRationale('');
        const fullText = generateRationale(jd, resume, scoreData);
        // Simulate streaming by revealing characters over time
        for (let i = 0; i < fullText.length; i += 3) {
          await new Promise(r => setTimeout(r, 8));
          setRationale(fullText.slice(0, i + 3));
        }
        setRationale(fullText);
        setIsStreaming(false);
      }

      setLoading(false);

      // ── LOCAL: Bias Probe ──
      if (biasProbe) {
        setBiasLoading(true);
        await new Promise(r => setTimeout(r, 400));
        const biasData = runBiasProbe(jd, resume);
        setBiasResults(biasData);
        setBiasLoading(false);
      }

    } catch (err) {
      setError(err.message || 'Analysis failed. Please try again.');
      setLoading(false);
    }
  }, [jd, resume, mode, biasProbe, resetResults]);

  const hasResults = scores !== null;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row" style={{ background: COLORS.bg, fontFamily: 'DM Sans' }}>
      {/* ── MOBILE HEADER ── */}
      <div className="lg:hidden flex items-center justify-between p-4 border-b border-white/5">
        <h1 className="text-lg font-bold" style={{ fontFamily: 'Space Mono', color: COLORS.cyan }}>
          XAI<span className="text-white/50">.screen</span>
        </h1>
        <button onClick={() => setSidebarOpen(!sidebarOpen)}
          className="text-white/50 hover:text-white p-2">
          {sidebarOpen ? '✕' : '☰'}
        </button>
      </div>

      {/* ── PANEL 1: INPUT SIDEBAR ── */}
      <aside className={`${sidebarOpen ? 'block' : 'hidden'} lg:block w-full lg:w-[380px] xl:w-[420px] 
        border-r border-white/5 flex-shrink-0 overflow-y-auto`}
        style={{ background: 'rgba(10,11,15,0.95)' }}>
        <div className="p-5 space-y-5">
          {/* Logo */}
          <div className="flex items-center gap-3 mb-2">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center"
              style={{ background: 'rgba(0,229,255,0.1)', border: '1px solid rgba(0,229,255,0.2)' }}>
              <span className="text-sm" style={{ color: COLORS.cyan }}>⬡</span>
            </div>
            <h1 className="text-lg font-bold" style={{ fontFamily: 'Space Mono' }}>
              <span style={{ color: COLORS.cyan }}>XAI</span>
              <span className="text-white/40">.screen</span>
            </h1>
          </div>

          {/* Textareas */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs text-white/40 mb-1.5 uppercase tracking-wider"
                style={{ fontFamily: 'Space Mono' }}>Job Description</label>
              <textarea id="jd-input" value={jd} onChange={e => setJd(e.target.value)}
                placeholder="Paste the job description here..."
                className="w-full h-36 p-3 rounded-lg text-sm text-white/80 placeholder-white/20 resize-none outline-none focus:ring-1 focus:ring-[#00E5FF]/40 transition-all"
                style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}
              />
            </div>
            <div>
              <label className="block text-xs text-white/40 mb-1.5 uppercase tracking-wider"
                style={{ fontFamily: 'Space Mono' }}>Candidate Resume</label>
              <textarea id="resume-input" value={resume} onChange={e => setResume(e.target.value)}
                placeholder="Paste the candidate's resume here..."
                className="w-full h-36 p-3 rounded-lg text-sm text-white/80 placeholder-white/20 resize-none outline-none focus:ring-1 focus:ring-[#00E5FF]/40 transition-all"
                style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)' }}
              />
            </div>
          </div>

          {/* Explanation Mode */}
          <div>
            <label className="block text-xs text-white/40 mb-1.5 uppercase tracking-wider"
              style={{ fontFamily: 'Space Mono' }}>Explanation Mode</label>
            <select id="mode-select" value={mode} onChange={e => setMode(e.target.value)}
              className="w-full p-2.5 rounded-lg text-sm text-white/80 outline-none cursor-pointer"
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>
              {EXPLANATION_MODES.map(m => (
                <option key={m.value} value={m.value} style={{ background: '#1a1b22' }}>{m.label}</option>
              ))}
            </select>
          </div>

          {/* Bias Probe Toggle */}
          <div className="flex items-center justify-between p-3 rounded-lg"
            style={{ background: 'rgba(255,184,0,0.03)', border: '1px solid rgba(255,184,0,0.08)' }}>
            <div>
              <p className="text-sm text-white/70">Bias Probe</p>
              <p className="text-xs text-white/30 mt-0.5">Counterfactual fairness test</p>
            </div>
            <button id="bias-toggle" onClick={() => setBiasProbe(!biasProbe)}
              className="relative w-11 h-6 rounded-full transition-colors duration-300"
              style={{ background: biasProbe ? 'rgba(255,184,0,0.3)' : 'rgba(255,255,255,0.1)' }}>
              <div className="absolute top-0.5 h-5 w-5 rounded-full transition-all duration-300"
                style={{
                  left: biasProbe ? '22px' : '2px',
                  background: biasProbe ? COLORS.amber : 'rgba(255,255,255,0.3)',
                }} />
            </button>
          </div>

          {/* Action Buttons */}
          <button id="analyze-btn" onClick={analyze} disabled={loading}
            className="w-full py-3 rounded-lg font-semibold text-sm transition-all duration-300 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            style={{
              background: loading ? 'rgba(0,229,255,0.1)' : 'rgba(0,229,255,0.15)',
              color: COLORS.cyan,
              border: '1px solid rgba(0,229,255,0.3)',
              boxShadow: loading ? 'none' : '0 0 20px rgba(0,229,255,0.1)',
              fontFamily: 'Space Mono',
            }}
            onMouseEnter={e => { if (!loading) e.target.style.boxShadow = '0 0 30px rgba(0,229,255,0.3)'; }}
            onMouseLeave={e => { if (!loading) e.target.style.boxShadow = '0 0 20px rgba(0,229,255,0.1)'; }}>
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <span className="inline-block w-4 h-4 border-2 border-[#00E5FF]/30 border-t-[#00E5FF] rounded-full animate-spin" />
                Analyzing...
              </span>
            ) : '⬡ Analyze Candidate'}
          </button>

          <button id="sample-btn" onClick={loadSample}
            className="w-full py-2.5 rounded-lg text-sm text-white/40 hover:text-white/60 transition-all cursor-pointer"
            style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
            ◈ Try Sample Data
          </button>

          {error && (
            <div className="p-3 rounded-lg text-xs animate-fade-in"
              style={{ background: 'rgba(255,68,68,0.1)', border: '1px solid rgba(255,68,68,0.2)', color: COLORS.red }}>
              {error}
            </div>
          )}
        </div>
      </aside>

      {/* ── MAIN CANVAS ── */}
      <main className="flex-1 overflow-y-auto p-4 lg:p-6 space-y-5">
        {!hasResults && !loading ? (
          <EmptyState />
        ) : (
          <>
            {/* ── PANEL 2: SCORE DASHBOARD ── */}
            {(loading || scores) && (
              <div className="glass-card p-6 animate-fade-in">
                <div className="flex flex-col md:flex-row items-center gap-6">
                  {loading && !scores ? (
                    <div className="flex flex-col items-center gap-3 w-full py-8">
                      <div className="inline-block w-8 h-8 border-2 border-[#00E5FF]/20 border-t-[#00E5FF] rounded-full animate-spin" />
                      <p className="text-sm text-white/40" style={{ fontFamily: 'Space Mono' }}>
                        Analyzing candidate<span className="animate-typing-cursor">|</span>
                      </p>
                    </div>
                  ) : scores && (
                    <>
                      <ScoreGauge score={Math.round(scores.overall_score * 100)} animatedScore={animatedScore} />
                      <div className="flex-1 flex flex-wrap gap-5 w-full">
                        <SubScore label="Skills Match" value={Math.round(scores.skills_score * 100)} animatedValue={animatedSkills} />
                        <SubScore label="Experience Match" value={Math.round(scores.experience_score * 100)} animatedValue={animatedExp} />
                        <SubScore label="Education Match" value={Math.round(scores.education_score * 100)} animatedValue={animatedEdu} />
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* ── PANEL 3: XAI EXPLANATION PANEL ── */}
            {(loading || hasResults) && (
              <div className="glass-card overflow-hidden animate-fade-in" style={{ animationDelay: '0.1s' }}>
                {/* Tab Bar */}
                <div className="flex border-b border-white/5">
                  {[
                    { key: 'token', label: 'Token Attention', icon: '◉' },
                    { key: 'shap', label: 'SHAP Breakdown', icon: '▥' },
                    { key: 'rationale', label: 'Rationale', icon: '✦' },
                  ].map(tab => (
                    <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                      className="flex-1 py-3 px-4 text-xs font-medium transition-all duration-300 cursor-pointer"
                      style={{
                        fontFamily: 'Space Mono',
                        color: activeTab === tab.key ? COLORS.cyan : 'rgba(255,255,255,0.3)',
                        background: activeTab === tab.key ? 'rgba(0,229,255,0.05)' : 'transparent',
                        borderBottom: activeTab === tab.key ? `2px solid ${COLORS.cyan}` : '2px solid transparent',
                      }}>
                      {tab.icon} {tab.label}
                    </button>
                  ))}
                </div>

                {/* Tab Content */}
                <div className="min-h-[300px]">
                  {loading && !hasResults ? (
                    <SkeletonLoader />
                  ) : (
                    <>
                      {activeTab === 'token' && (
                        <TokenAttentionView tokens={tokens} resume={resume} />
                      )}
                      {activeTab === 'shap' && (
                        <ShapBreakdownView
                          shapValues={shapValues}
                          baseline={scores?.baseline || 0.5}
                          finalScore={scores?.overall_score}
                        />
                      )}
                      {activeTab === 'rationale' && (
                        <RationaleView text={rationale} isStreaming={isStreaming} />
                      )}
                    </>
                  )}
                </div>
              </div>
            )}

            {/* ── PANEL 4: BIAS AUDIT ── */}
            {(biasProbe && (biasLoading || biasResults.length > 0)) && (
              <BiasAuditPanel biasResults={biasResults} isLoading={biasLoading} />
            )}
          </>
        )}
      </main>
    </div>
  );
}
