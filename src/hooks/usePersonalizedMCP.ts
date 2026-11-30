import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';

interface MCPCallOptions {
  includeUserContext?: boolean;
  cacheKey?: string;
  cacheDuration?: number; // in milliseconds
}

interface MCPResponse<T = any> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

// Simple cache implementation
const mcpCache = new Map<string, { data: any; timestamp: number; duration: number }>();

// Circuit breaker to prevent infinite retries
const failureTracker = new Map<string, { failures: number; lastFailure: number }>();
const MAX_FAILURES = 3;
const FAILURE_RESET_TIME = 5 * 60 * 1000; // 5 minutes

export function usePersonalizedMCP<T = any>(
  mcpFunction: Function,
  params: any[] = [],
  options: MCPCallOptions = {}
): MCPResponse<T> {
  const { user, profile } = useAuth();
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    includeUserContext = true,
    cacheKey,
    cacheDuration = 5 * 60 * 1000 // 5 minutes default
  } = options;

  const getCacheKey = useCallback(() => {
    if (cacheDuration === 0) return '';
    if (cacheKey) return cacheKey;
    return `${mcpFunction.name}_${JSON.stringify(params)}_${user?.id || 'anonymous'}`;
  }, [mcpFunction.name, params, user?.id, cacheKey, cacheDuration]);

  const getFromCache = useCallback((key: string) => {
    const cached = mcpCache.get(key);
    if (cached && Date.now() - cached.timestamp < cached.duration) {
      return cached.data;
    }
    return null;
  }, []);

  const setCache = useCallback((key: string, data: any) => {
    if (!key) return;
    mcpCache.set(key, {
      data,
      timestamp: Date.now(),
      duration: cacheDuration
    });
  }, [cacheDuration]);

  const callMCP = useCallback(async () => {
    if (!user) return;
    const key = getCacheKey();

    // Check cache first
    const cachedData = getFromCache(key);
    if (cachedData) {
      setData(cachedData);
      return;
    }

    // Circuit breaker: check if we've failed too many times recently
    const failures = failureTracker.get(key);
    if (failures && failures.failures >= MAX_FAILURES) {
      const timeSinceLastFailure = Date.now() - failures.lastFailure;
      if (timeSinceLastFailure < FAILURE_RESET_TIME) {
        const fallbackData = {
          success: false,
          data: null,
          error: 'Service temporarily unavailable. Please try again later.',
          fallback: true,
          circuitBreakerActive: true
        };
        setData(fallbackData as T);
        setError('Service temporarily unavailable');
        return;
      } else {
        // Reset failure count after timeout
        failureTracker.delete(key);
      }
    }

    setLoading(true);
    setError(null);

    try {
      let enhancedParams = [...params];

      // Add user context if requested and user is available
      if (includeUserContext && user) {
        const userContext = {
          userId: user.id,
          username: user.username,
          currentRole: profile?.currentRole,
          targetRole: profile?.targetRole,
          experienceLevel: profile?.experienceLevel,
          careerGoals: profile?.careerGoals ?? []
        };

        // Add user context as the last parameter
        enhancedParams.push(userContext);
      }

      const result = await mcpFunction(...enhancedParams);
      
      // Reset failure count on success
      failureTracker.delete(key);
      
      setData(result);
      setCache(key, result);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'An error occurred';
      
      // Track failures for circuit breaker
      const currentFailures = failureTracker.get(key) || { failures: 0, lastFailure: 0 };
      failureTracker.set(key, {
        failures: currentFailures.failures + 1,
        lastFailure: Date.now()
      });
      
      setError(errorMessage);
      console.error('MCP call error:', err);
      
      // Set fallback data to prevent infinite retries
      const fallbackData = {
        success: false,
        data: null,
        error: errorMessage,
        fallback: true
      };
      setData(fallbackData as T);
      
      // Cache the error to prevent repeated failed requests (shorter duration)
      setCache(key, fallbackData);
    } finally {
      setLoading(false);
    }
  }, [mcpFunction, params, includeUserContext, user, profile, getCacheKey, getFromCache, setCache]);

  const refetch = useCallback(async () => {
    // Clear cache for this key
    const key = getCacheKey();
    mcpCache.delete(key);
    await callMCP();
  }, [callMCP, getCacheKey]);

  useEffect(() => {
    callMCP();
  }, [callMCP]);

  return {
    data,
    loading,
    error,
    refetch
  };
}

// Use the authenticated API for MCP requests so the session client owns bearer credentials and rotation.
export function usePersonalizedGitHubAnalysis(username: string) {
  const { user, request } = useAuth();
  const params = useMemo(() => [username], [username]);
  const run = useCallback(async (username: string, userContext?: unknown) => {
    if (!username) return null;
    return postMCP(request, '/api/mcp/github-analysis', { username, userContext });
  }, [request]);
  return usePersonalizedMCP(run, params, { cacheKey: 'github_analysis_' + username + '_' + user?.id });
}

export function usePersonalizedSkillGapAnalysis(username: string, targetRole: string) {
  const { user, request } = useAuth();
  const params = useMemo(() => [username, targetRole], [username, targetRole]);
  const run = useCallback(async (username: string, targetRole: string, userContext?: unknown) => {
    if (!username || !targetRole) return null;
    return postMCP(request, '/api/mcp/skill-gap-analysis', { username, targetRole, userContext });
  }, [request]);
  return usePersonalizedMCP(run, params, {
    cacheKey: 'skill_gaps_' + username + '_' + targetRole + '_' + user?.id, cacheDuration: 15 * 60 * 1000,
  });
}

export function usePersonalizedLearningRoadmap(targetRole: string, currentSkills: string[] = []) {
  const { user, request } = useAuth();
  // Some callers produce a new array each render. Depend on its contents to avoid duplicate requests.
  const serializedSkills = JSON.stringify(currentSkills);
  const params = useMemo(() => [targetRole, JSON.parse(serializedSkills)], [targetRole, serializedSkills]);
  const run = useCallback(async (targetRole: string, currentSkills: string[], userContext?: unknown) => {
    if (!targetRole) return null;
    return postMCP(request, '/api/mcp/learning-roadmap', { targetRole, currentSkills, userContext });
  }, [request]);
  return usePersonalizedMCP(run, params, {
    cacheKey: 'roadmap_' + targetRole + '_' + serializedSkills + '_' + user?.id, cacheDuration: 30 * 60 * 1000,
  });
}

export function usePersonalizedResumeAnalysis(resumeContent?: string) {
  const { request } = useAuth();
  const params = useMemo(() => [resumeContent || ''], [resumeContent]);
  const run = useCallback(async (resumeContent: string, userContext?: unknown) => {
    if (!resumeContent.trim()) return null;
    return postMCP(request, '/api/mcp/resume-analysis', { resumeContent, userContext });
  }, [request]);
  return usePersonalizedMCP(run, params, { cacheKey: '', cacheDuration: 0 });
}

async function postMCP(
  request: ReturnType<typeof useAuth>['request'],
  path: string,
  body: Record<string, unknown>,
) {
  const response = await request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('The career analysis service is unavailable.');
  return response.json();
}

// Clear all MCP cache (useful for logout or profile changes)
export function clearMCPCache() {
  mcpCache.clear();
  failureTracker.clear();
  console.log('MCP cache and failure tracker cleared');
}

// Export the existing hooks without duplication - they already use real MCP calls