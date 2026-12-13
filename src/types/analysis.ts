/** Response shapes of the /api/mcp/* analysis endpoints (functions/lib/analysis.js). */

export interface RoleInfo {
  key: string;
  title: string;
  project: string;
  skills: string[];
  /** Set when the stored target role has no skill map of its own. */
  note: string | null;
}

export interface SkillEvidence {
  repo: string;
  url: string;
  source: string;
}

export interface SkillGapItem {
  key: string;
  name: string;
  status: 'evidenced' | 'declared' | 'missing';
  priority: 'high' | 'medium' | 'low';
  evidence: SkillEvidence[];
  estimatedHours: number;
  resource: { title: string; url: string };
  task: string;
  proof: string;
}

export interface SkillGapResult {
  role: RoleInfo;
  skills: SkillGapItem[];
  summary: { evidenced: number; declared: number; missing: number; total: number };
  method: string;
  github: { username: string; fetchedAt: string; repositories: number } | null;
  githubError: string | null;
  analysisDate: string;
}

export interface RoadmapItem {
  id: string;
  title: string;
  type: 'article' | 'project';
  provider: string;
  duration: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  status: 'not-started' | 'in-progress' | 'completed';
  progress: number;
  skill: string;
  priority: 'high' | 'medium' | 'low';
  url?: string;
  proof?: string;
}

export interface RoadmapWeek {
  week: number;
  theme: string;
  weeksNeeded: number;
  items: RoadmapItem[];
}

export interface LearningRoadmapResult {
  title: string;
  role: RoleInfo;
  hoursPerWeek: number;
  totalHours: number;
  totalWeeks: number;
  weeks: RoadmapWeek[];
  evidencedSkills: { name: string; evidence: SkillEvidence[] }[];
  capstone: string;
  roadmapId: string;
  githubError: string | null;
}

export interface ResumeCriterion {
  criterion: string;
  points: number;
  max: number;
  detail: string;
}

export interface ResumeAnalysisResult {
  overallScore: number;
  maxScore: number;
  words: number;
  role: { key: string; title: string; note: string | null };
  breakdown: ResumeCriterion[];
  keywords: { present: string[]; missing: string[] };
  strengths: string[];
  improvements: string[];
  method: string;
}
