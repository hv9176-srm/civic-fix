import { CATEGORY_MAP, DEPARTMENTS } from '../utils/constants';

const KEYWORD_RULES = [
  { category: 'pothole', words: ['pothole', 'crater', 'pit', 'hole in road', 'sinkhole', 'tyre'] },
  { category: 'garbage', words: ['garbage', 'trash', 'waste', 'dump', 'bin', 'plastic', 'smell', 'litter', 'rubbish'] },
  { category: 'damaged_road', words: ['crack', 'damaged road', 'broken road', 'uneven', 'asphalt', 'pavement', 'footpath', 'tar', 'cave'] },
  { category: 'streetlight', words: ['light', 'lamp', 'dark', 'pole', 'street light', 'streetlight', 'electric', 'wire', 'spark'] },
  { category: 'drainage', words: ['drain', 'sewage', 'waterlog', 'flood', 'gutter', 'manhole', 'overflow', 'stagnant', 'leak', 'pipe'] },
];

const CRITICAL_TERMS = ['accident', 'spark', 'live wire', 'open manhole', 'sinkhole', 'hospital', 'school', 'emergency', 'collapse', 'deep', 'dangerous'];
const HIGH_TERMS = ['swerve', 'flood', 'overflow', 'dark', 'blocking', 'blocked', 'broken', 'major', 'huge', 'bus stop', 'main road', 'highway'];
const MEDIUM_TERMS = ['piling', 'smell', 'damaged', 'uneven', 'cracked', 'leaking', 'foul', 'slippery', 'outage'];

/**
 * Deterministic local dev analyzer matching Member 2's POST /ai/analyze schema.
 * Strictly used when VITE_API_MODE=mock so UI integration is realistic before ML service connection.
 */
export function runLocalAiAnalysis({ title = '', description = '', category_hint = null }) {
  const combined = `${title} ${description}`.toLowerCase();

  let detectedCategory = category_hint || 'other';
  let confidence = category_hint ? 0.88 : 0.62;

  if (!category_hint) {
    let bestHits = 0;
    for (const rule of KEYWORD_RULES) {
      const hits = rule.words.filter((w) => combined.includes(w)).length;
      if (hits > bestHits) {
        bestHits = hits;
        detectedCategory = rule.category;
        confidence = Math.min(0.96, 0.72 + hits * 0.08);
      }
    }
  } else {
    const matchedRule = KEYWORD_RULES.find((r) => r.category === category_hint);
    const hits = matchedRule ? matchedRule.words.filter((w) => combined.includes(w)).length : 0;
    confidence = Math.min(0.95, 0.81 + hits * 0.05);
  }

  let severity = 'low';
  let severityScore = 18;
  let safetyImpactScore = 12;
  let urgencyScore = 11;
  let severityReason = 'Localized issue with low immediate commuter hazard.';

  if (CRITICAL_TERMS.some((t) => combined.includes(t))) {
    severity = 'critical';
    severityScore = 44;
    safetyImpactScore = 30;
    urgencyScore = 20;
    severityReason = 'Potential immediate public-safety hazard detected from complaint description.';
  } else if (HIGH_TERMS.some((t) => combined.includes(t))) {
    severity = 'high';
    severityScore = 36;
    safetyImpactScore = 26;
    urgencyScore = 17;
    severityReason = 'High commuter disruption or pedestrian safety impact identified.';
  } else if (MEDIUM_TERMS.some((t) => combined.includes(t)) || detectedCategory !== 'other') {
    severity = 'medium';
    severityScore = 28;
    safetyImpactScore = 19;
    urgencyScore = 14;
    severityReason = 'Moderate infrastructure issue affecting routine civic access.';
  }

  const priorityScore = Math.min(99, severityScore + safetyImpactScore + urgencyScore);
  const categoryMeta = CATEGORY_MAP[detectedCategory] || CATEGORY_MAP.other;
  const dept = DEPARTMENTS[categoryMeta.departmentId] || DEPARTMENTS.general;

  const trimmedTitle = title.trim() || categoryMeta.label;
  const cleanSnippet = description.trim().replace(/\s+/g, ' ');
  const shortDetail =
    cleanSnippet.length > 110
      ? `${cleanSnippet.slice(0, 107).replace(/[.,;:\s]+$/, '')}...`
      : cleanSnippet;

  const summary = shortDetail
    ? `${categoryMeta.label} (${severity} severity): ${shortDetail}`
    : `${trimmedTitle} — flagged as ${severity} severity and routed to ${dept.name}.`;

  return {
    detected_category: detectedCategory,
    category_confidence: Number(confidence.toFixed(2)),
    severity,
    severity_reason: severityReason,
    priority_score: priorityScore,
    priority_breakdown: {
      severity_score: severityScore,
      safety_impact_score: safetyImpactScore,
      urgency_score: urgencyScore,
    },
    recommended_department_id: dept.id,
    summary,
    model_version: 'local-dev-adapter-v1',
  };
}
