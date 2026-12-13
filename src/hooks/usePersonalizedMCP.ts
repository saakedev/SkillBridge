import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { apiUrl } from '../config/env';
import type {
  LearningRoadmapResult,
  ResumeAnalysisResult,
  SkillGapResult
} from '../types/analysis';

/**
 * Data hooks for the analysis endpoints (/api/mcp/*). The API computes every
 * result from the user's public GitHub data, their profile and text they
 * send; these hooks only fetch, cache and expose loading and error state.
 */

interface MCPCallOptions {
  cacheKey?: string;
  cacheDuration?: number; // in milliseconds
  /** Skip the request (for example while there is no input yet). */
  enabled?: boolean;
}

interface MCPResponse<T = any> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

const mcpCache = new Map<string, { data: any; timestamp: number; duration: number }>();
const inFlight = new Map<string, Promise<any>>();

/** POST to an analysis endpoint and return its `data`, or throw its error. */
async function postAnalysis<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const token = localStorage.getItem('accessToken');
  const response = await fetch(apiUrl(path), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(body)
  });
  let payload: any = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }
  if (!response.ok || !payload || payload.success === false) {
    if (response.status === 401) {
      throw new Error('Your session has ended. Please sign in again.');
    }
    throw new Error((payload && payload.error) || `Request failed (${response.status})`);
  }
  return payload.data as T;
}

export function usePersonalizedMCP<T = any>(
  fetcher: () => Promise<T>,
  key: string,
  options: MCPCallOptions = {}
): MCPResponse<T> {
  const { cacheDuration = 5 * 60 * 1000, enabled = true } = options;
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Keep the latest fetcher without making it an effect dependency: callers
  // pass a new closure on every render.
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const load = useCallback(async (force = false) => {
    if (!enabled) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }
    const cached = mcpCache.get(key);
    if (!force && cached && Date.now() - cached.timestamp < cached.duration) {
      setData(cached.data);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      let request = inFlight.get(key);
      if (!request || force) {
        request = fetcherRef.current();
        inFlight.set(key, request);
      }
      const result = await request;
      mcpCache.set(key, { data: result, timestamp: Date.now(), duration: cacheDuration });
      setData(result);
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      inFlight.delete(key);
      setLoading(false);
    }
  }, [key, enabled, cacheDuration]);

  useEffect(() => {
    load();
  }, [load]);

  const refetch = useCallback(async () => {
    mcpCache.delete(key);
    await load(true);
  }, [key, load]);

  return { data, loading, error, refetch };
}

/** Public repositories, languages and recent activity for the signed-in user. */
export function usePersonalizedGitHubAnalysis(_username?: string) {
  const { user } = useAuth();
  return usePersonalizedMCP(
    () => postAnalysis('/api/mcp/github-analysis', {}),
    `github_analysis_${user?.id}`,
    { enabled: !!user, cacheDuration: 10 * 60 * 1000 }
  );
}

/** Target-role skills compared with GitHub evidence and declared skills. */
export function usePersonalizedSkillGapAnalysis(_username: string, targetRole: string) {
  const { user } = useAuth();
  return usePersonalizedMCP<SkillGapResult>(
    () => postAnalysis<SkillGapResult>('/api/mcp/skill-gap-analysis', { targetRole }),
    `skill_gaps_${user?.id}_${targetRole}`,
    { enabled: !!user, cacheDuration: 10 * 60 * 1000 }
  );
}

/** Week-by-week plan for the skills that have no GitHub evidence yet. */
export function usePersonalizedLearningRoadmap(targetRole: string, _currentSkills: string[] = []) {
  const { user } = useAuth();
  // Completed steps are merged in by the component, so progress changes do
  // not need a new request.
  return usePersonalizedMCP<LearningRoadmapResult>(
    () => postAnalysis<LearningRoadmapResult>('/api/mcp/learning-roadmap', { targetRole }),
    `roadmap_${user?.id}_${targetRole}`,
    { enabled: !!user, cacheDuration: 10 * 60 * 1000 }
  );
}

/** Rubric score for pasted or uploaded plain-text résumé content. */
export function usePersonalizedResumeAnalysis(resumeContent?: string) {
  const { user, profile } = useAuth();
  const text = resumeContent || '';
  return usePersonalizedMCP<ResumeAnalysisResult>(
    () => postAnalysis<ResumeAnalysisResult>('/api/mcp/resume-analysis', { resumeContent: text, targetRole: profile?.targetRole }),
    `resume_${user?.id}_${text.length}_${hashText(text)}`,
    { enabled: !!user && text.trim().length > 0, cacheDuration: 30 * 60 * 1000 }
  );
}

/** Small, stable string hash so cache keys change when the text changes. */
function hashText(text: string): string {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(36);
}

/** Clear cached analysis results (after sign-out or a profile change). */
export function clearMCPCache() {
  mcpCache.clear();
  inFlight.clear();
}
