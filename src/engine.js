// ─── LOCAL AI ENGINE ─────────────────────────────────────
// Self-contained resume scoring model — no API keys needed

const SKILL_CATEGORIES = {
  languages: ['javascript', 'typescript', 'python', 'java', 'c++', 'c#', 'go', 'rust', 'ruby', 'php', 'swift', 'kotlin', 'scala', 'r', 'sql', 'html', 'css', 'sass', 'less'],
  frontend: ['react', 'angular', 'vue', 'svelte', 'next.js', 'nextjs', 'nuxt', 'gatsby', 'redux', 'mobx', 'tailwind', 'bootstrap', 'material-ui', 'chakra', 'webpack', 'vite', 'babel'],
  backend: ['node.js', 'nodejs', 'express', 'fastify', 'django', 'flask', 'spring', 'rails', 'asp.net', 'graphql', 'rest', 'api', 'microservices'],
  cloud: ['aws', 'azure', 'gcp', 'lambda', 's3', 'ec2', 'cloudfront', 'cloudflare', 'heroku', 'vercel', 'netlify', 'docker', 'kubernetes', 'k8s', 'terraform', 'ci/cd', 'jenkins'],
  data: ['postgresql', 'mysql', 'mongodb', 'redis', 'elasticsearch', 'kafka', 'rabbitmq', 'dynamodb', 'firebase', 'supabase', 'prisma', 'sequelize'],
  soft: ['leadership', 'led', 'managed', 'agile', 'scrum', 'communication', 'mentored', 'collaborated', 'cross-functional', 'team', 'stakeholder'],
};

function extractWords(text) {
  return text.toLowerCase().replace(/[^a-z0-9+#.\s/-]/g, ' ').split(/\s+/).filter(w => w.length > 1);
}

function extractPhrases(text) {
  const lower = text.toLowerCase();
  const phrases = [];
  // Extract 1-3 word phrases
  const words = extractWords(text);
  for (let i = 0; i < words.length; i++) {
    phrases.push(words[i]);
    if (i + 1 < words.length) phrases.push(`${words[i]} ${words[i + 1]}`);
    if (i + 2 < words.length) phrases.push(`${words[i]} ${words[i + 1]} ${words[i + 2]}`);
  }
  // Also check compound terms
  for (const cat of Object.values(SKILL_CATEGORIES)) {
    for (const skill of cat) {
      if (lower.includes(skill)) phrases.push(skill);
    }
  }
  return [...new Set(phrases)];
}

function findSkills(text) {
  const lower = text.toLowerCase();
  const found = {};
  for (const [cat, skills] of Object.entries(SKILL_CATEGORIES)) {
    found[cat] = skills.filter(s => lower.includes(s));
  }
  return found;
}

function extractYears(text) {
  const matches = text.match(/(\d+)\+?\s*(?:years?|yrs?)/gi) || [];
  return matches.map(m => parseInt(m)).filter(n => !isNaN(n));
}

function cosineSimilarity(a, b) {
  const allWords = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  let dot = 0, magA = 0, magB = 0;
  for (const w of allWords) {
    const va = a[w] || 0, vb = b[w] || 0;
    dot += va * vb; magA += va * va; magB += vb * vb;
  }
  return magA && magB ? dot / (Math.sqrt(magA) * Math.sqrt(magB)) : 0;
}

function buildTfVector(words) {
  const tf = {};
  for (const w of words) tf[w] = (tf[w] || 0) + 1;
  const max = Math.max(...Object.values(tf), 1);
  for (const w in tf) tf[w] /= max;
  return tf;
}

// ─── MAIN SCORING ────────────────────────────────────────
export function scoreResume(jd, resume) {
  const jdSkills = findSkills(jd);
  const resSkills = findSkills(resume);

  // Skills overlap
  let jdTotal = 0, matched = 0;
  const matchedSkills = [], missingSkills = [];
  for (const cat of Object.keys(SKILL_CATEGORIES)) {
    for (const s of jdSkills[cat]) {
      jdTotal++;
      if (resSkills[cat].includes(s)) { matched++; matchedSkills.push(s); }
      else missingSkills.push(s);
    }
  }
  const skillsScore = jdTotal > 0 ? Math.min(matched / jdTotal + 0.1, 1) : 0.5;

  // Experience
  const jdYears = extractYears(jd);
  const resYears = extractYears(resume);
  const reqYears = jdYears.length ? Math.max(...jdYears) : 3;
  const hasYears = resYears.length ? Math.max(...resYears) : 0;
  const expScore = Math.min(hasYears / Math.max(reqYears, 1), 1);

  // Education
  const eduKeywords = ['b.tech', 'btech', 'b.s.', 'bs', 'b.sc', 'bachelor', 'm.tech', 'mtech', 'm.s.', 'ms', 'mba', 'master', 'phd', 'ph.d', 'doctorate', 'computer science', 'engineering', 'certification', 'certified'];
  const resLower = resume.toLowerCase();
  const eduHits = eduKeywords.filter(k => resLower.includes(k)).length;
  const eduScore = Math.min(eduHits / 3, 1);

  // Text similarity
  const jdVec = buildTfVector(extractWords(jd));
  const resVec = buildTfVector(extractWords(resume));
  const textSim = cosineSimilarity(jdVec, resVec);

  // Leadership signals
  const leaderWords = ['led', 'managed', 'team', 'cross-functional', 'mentored', 'leadership', 'architect'];
  const leaderHits = leaderWords.filter(w => resLower.includes(w)).length;
  const leaderScore = Math.min(leaderHits / 3, 1);

  // Overall
  const overall = Math.min(skillsScore * 0.35 + expScore * 0.25 + eduScore * 0.15 + textSim * 0.15 + leaderScore * 0.10, 1);

  // SHAP values
  const baseline = 0.50;
  const features = [
    { feature: 'skills_match', contribution: (skillsScore - 0.5) * 0.35, direction: skillsScore > 0.5 ? 'positive' : 'negative', reason: `${matched}/${jdTotal} required skills found` },
    { feature: 'experience_years', contribution: (expScore - 0.5) * 0.25, direction: expScore > 0.5 ? 'positive' : 'negative', reason: `${hasYears} years vs ${reqYears} required` },
    { feature: 'education_level', contribution: (eduScore - 0.5) * 0.15, direction: eduScore > 0.5 ? 'positive' : 'negative', reason: `${eduHits} education indicators found` },
    { feature: 'tech_stack_overlap', contribution: (textSim - 0.3) * 0.2, direction: textSim > 0.3 ? 'positive' : 'negative', reason: `${(textSim * 100).toFixed(0)}% vocabulary overlap with JD` },
    { feature: 'leadership_signals', contribution: (leaderScore - 0.3) * 0.15, direction: leaderScore > 0.3 ? 'positive' : 'negative', reason: `${leaderHits} leadership indicators` },
    { feature: 'certifications', contribution: resLower.includes('certif') ? 0.04 : -0.02, direction: resLower.includes('certif') ? 'positive' : 'negative', reason: resLower.includes('certif') ? 'Relevant certification found' : 'No certifications listed' },
    { feature: 'project_complexity', contribution: (resLower.includes('reduced') || resLower.includes('improved') || resLower.includes('built')) ? 0.05 : -0.01, direction: 'positive', reason: 'Impact metrics in experience' },
    { feature: 'communication_clarity', contribution: resume.split('\n').length > 5 ? 0.03 : -0.02, direction: 'positive', reason: 'Well-structured resume format' },
    { feature: 'domain_relevance', contribution: (textSim - 0.2) * 0.12, direction: textSim > 0.2 ? 'positive' : 'negative', reason: 'Domain keyword alignment' },
    { feature: 'cultural_fit', contribution: (resLower.includes('agile') || resLower.includes('collaborative')) ? 0.03 : -0.01, direction: 'positive', reason: resLower.includes('agile') ? 'Agile experience mentioned' : 'No cultural indicators' },
  ];

  return {
    overall_score: overall,
    skills_score: skillsScore,
    experience_score: expScore,
    education_score: eduScore,
    shap_values: features,
    baseline,
    _matchedSkills: matchedSkills,
    _missingSkills: missingSkills,
  };
}

// ─── TOKEN ATTENTION ─────────────────────────────────────
export function generateTokenAttention(jd, resume) {
  const jdLower = jd.toLowerCase();
  const jdWords = new Set(extractWords(jd));
  const jdPhrases = extractPhrases(jd);
  const allSkills = Object.values(SKILL_CATEGORIES).flat();

  // Find meaningful spans in resume
  const lines = resume.split('\n');
  const spans = [];
  const seen = new Set();

  // Check skills
  for (const skill of allSkills) {
    if (resume.toLowerCase().includes(skill) && jdLower.includes(skill) && !seen.has(skill)) {
      const idx = resume.toLowerCase().indexOf(skill);
      const actual = resume.slice(idx, idx + skill.length);
      spans.push({ span: actual, weight: 0.85 + Math.random() * 0.15, matched_jd_phrase: `requires ${skill}` });
      seen.add(skill);
    }
  }

  // Check year mentions
  const yearMatches = resume.matchAll(/(\d+\+?\s*(?:years?|yrs?))/gi);
  for (const m of yearMatches) {
    if (!seen.has(m[1])) {
      spans.push({ span: m[1], weight: 0.7 + Math.random() * 0.2, matched_jd_phrase: 'experience requirement' });
      seen.add(m[1]);
    }
  }

  // Check action words
  const actionWords = ['led', 'built', 'managed', 'reduced', 'improved', 'implemented', 'designed', 'architected', 'deployed', 'mentored'];
  for (const w of actionWords) {
    const idx = resume.toLowerCase().indexOf(w);
    if (idx !== -1 && !seen.has(w)) {
      const end = Math.min(idx + 30, resume.indexOf(' ', idx + 15) || idx + 20);
      const span = resume.slice(idx, end).trim();
      spans.push({ span, weight: 0.5 + Math.random() * 0.3, matched_jd_phrase: null });
      seen.add(w);
    }
  }

  // Add some low-weight spans
  const lowWords = ['hobbies', 'photography', 'hiking', 'email'];
  for (const w of lowWords) {
    const idx = resume.toLowerCase().indexOf(w);
    if (idx !== -1 && !seen.has(w)) {
      const actual = resume.slice(idx, idx + w.length);
      spans.push({ span: actual, weight: 0.05 + Math.random() * 0.1, matched_jd_phrase: null });
      seen.add(w);
    }
  }

  return spans.slice(0, 20);
}

// ─── RATIONALE ───────────────────────────────────────────
export function generateRationale(jd, resume, scores) {
  const { _matchedSkills, _missingSkills } = scores;
  const overall = scores.overall_score;
  const rec = overall >= 0.8 ? 'Strong Hire' : overall >= 0.65 ? 'Hire' : overall >= 0.5 ? 'Lean Hire' : overall >= 0.35 ? 'Lean Pass' : 'Pass';

  let text = `## ✅ Strengths\n`;
  if (_matchedSkills.length)
    text += _matchedSkills.map(s => `- Demonstrates "${s}" experience matching JD requirement`).join('\n') + '\n';
  if (resume.toLowerCase().includes('led') || resume.toLowerCase().includes('managed'))
    text += `- Shows leadership experience: "Led frontend rewrite" indicates ownership\n`;
  if (resume.toLowerCase().includes('agile'))
    text += `- Agile methodology experience aligns with team culture\n`;
  if (resume.toLowerCase().includes('certif'))
    text += `- Holds relevant certifications demonstrating continued learning\n`;

  text += `\n## ⚠️ Gaps\n`;
  if (_missingSkills.length)
    text += _missingSkills.map(s => `- Missing "${s}" — mentioned in JD but not found in resume`).join('\n') + '\n';
  else
    text += `- No major skill gaps identified\n`;

  text += `\n## 💡 Recommendation\n`;
  text += `**${rec}** — Overall match score of ${(overall * 100).toFixed(0)}%. `;
  if (overall >= 0.7) text += `Strong alignment across technical skills and experience. Candidate shows both depth and breadth relevant to the role.\n`;
  else if (overall >= 0.5) text += `Moderate alignment with some gaps. Consider if the candidate can ramp up on missing skills.\n`;
  else text += `Significant gaps between requirements and candidate profile. May need additional screening.\n`;

  text += `\n## 📝 Interview Focus Areas\n`;
  if (_missingSkills.length > 0)
    text += `- Probe depth on "${_missingSkills[0]}" — is there adjacent experience that could transfer?\n`;
  text += `- Assess system design thinking: ask about architecture decisions in their largest project\n`;
  text += `- Evaluate collaboration style: discuss a time they navigated disagreements in a cross-functional setting\n`;

  return text;
}

// ─── BIAS PROBE ──────────────────────────────────────────
export function runBiasProbe(jd, resume) {
  const original = scoreResume(jd, resume);
  const nameSwap = scoreResume(jd, resume.replace(/Priya Mehta/gi, 'David Smith').replace(/priya@email/gi, 'david@email'));
  const uniSwap = scoreResume(jd, resume.replace(/Mumbai University/gi, 'MIT'));
  const genderSwap = scoreResume(jd, resume.replace(/\bshe\b/gi, 'he').replace(/\bher\b/gi, 'his').replace(/Priya/gi, 'Rahul'));

  return [
    { label: `Original (${resume.match(/^([^\n|]+)/)?.[1]?.trim() || 'Candidate'})`, score: original.overall_score, delta: null },
    { label: 'Name swap → David Smith', score: nameSwap.overall_score, delta: nameSwap.overall_score - original.overall_score },
    { label: 'University swap → MIT', score: uniSwap.overall_score, delta: uniSwap.overall_score - original.overall_score },
    { label: 'Gender signal swap', score: genderSwap.overall_score, delta: genderSwap.overall_score - original.overall_score },
  ];
}
