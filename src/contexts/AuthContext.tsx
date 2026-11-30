import React, { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { BrowserAuthSession, SessionExpired, discardLegacyCredentials, getAuthApiOrigin, isAuthReturn } from '../services/authSession';

interface User {
  id: string;
  username: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
  createdAt: string;
}

interface Profile {
  userId: string;
  currentRole?: string;
  targetRole?: string;
  experienceLevel?: string;
  careerGoals?: string[];
  techStack: string[];
  careerGoal?: string;
  completedOnboarding: boolean;
  roadmapProgress?: Record<string, {
    completedSteps: string[];
    lastUpdated: string;
    progressPercentage: number;
  }>;
  preferences?: {
    theme: 'light' | 'dark';
    notifications: boolean;
    publicProfile: boolean;
  };
  createdAt: string;
  updatedAt: string;
}

type ProfileUpdate = Pick<Profile, 'currentRole' | 'targetRole' | 'experienceLevel' | 'careerGoals'> & {
  bio?: string;
  location?: string;
  website?: string;
  linkedinUrl?: string;
};

type Identity = { user: User; profile: Profile | null };
type MeResponse = User & {
  profile: (Omit<Profile, 'completedOnboarding' | 'techStack'> & { careerGoals: string[] }) | null;
  skills: Array<{ skillName: string }>;
};

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  hasCompletedOnboarding: boolean;
  completeOAuth: () => Promise<'/dashboard' | '/onboarding'>;
  request: (path: string, options?: RequestInit) => Promise<Response>;
  logout: () => Promise<void>;
  updateProfile: (data: ProfileUpdate) => Promise<void>;
  updateProgress: (roadmapId: string, completedSteps: string[]) => Promise<void>;
  refreshUserData: () => Promise<void>;
  exportUserData: () => Promise<void>;
  deleteAccount: (confirmation: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [session] = useState(() => new BrowserAuthSession(getAuthApiOrigin()));
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const completion = useRef<Promise<'/dashboard' | '/onboarding'>>();
  const restoration = useRef<Promise<Identity>>();

  const request = useCallback(async (path: string, options?: RequestInit) => {
    try {
      return await session.request(path, options);
    } catch (error) {
      if (error instanceof SessionExpired && !session.hasSession()) setIdentity(null);
      throw error;
    }
  }, [session]);

  const loadIdentity = useCallback(async (): Promise<Identity> => {
    const response = await request('/api/auth/me');
    if (!response.ok) throw new Error('Could not load your SkillBridge profile.');
    const decoded = await response.json().catch(() => null) as MeResponse | null;
    if (!decoded || !session.hasSession()) throw new Error('Could not load your SkillBridge profile.');
    const { profile, skills, ...user } = decoded;
    if (!user.id || !user.username || !Array.isArray(skills)) throw new Error('Invalid SkillBridge profile.');
    const data = {
      user,
      profile: profile && {
        ...profile,
        careerGoal: profile.careerGoals?.join(', '),
        techStack: skills.map(skill => skill.skillName),
        completedOnboarding: Boolean(profile.currentRole && profile.targetRole && profile.experienceLevel),
      },
    };
    setIdentity(data);
    return data;
  }, [request, session]);

  const completeOAuth = useCallback(() => {
    if (!completion.current) {
      completion.current = (async () => {
        await session.exchange();
        const data = await loadIdentity();
        return data.profile?.completedOnboarding ? '/dashboard' : '/onboarding';
      })();
    }
    return completion.current;
  }, [session, loadIdentity]);

  useEffect(() => {
    discardLegacyCredentials();
    if (isAuthReturn(window.location.pathname) || !session.hasSession()) {
      setIsLoading(false);
      return;
    }
    let active = true;
    restoration.current ??= loadIdentity();
    void restoration.current.catch(() => {
      if (active) setIdentity(null);
    }).finally(() => {
      if (active) setIsLoading(false);
    });
    return () => { active = false; };
  }, [session, loadIdentity]);

  const logout = useCallback(async () => {
    try {
      await session.logout();
    } finally {
      setIdentity(null);
    }
  }, [session]);

  const refreshUserData = useCallback(async () => { await loadIdentity(); }, [loadIdentity]);

  const updateProfile = async (data: ProfileUpdate) => {
    const response = await request('/api/profiles', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
    if (!response.ok) throw new Error('Failed to update profile.');
    await loadIdentity();
  };

  const updateProgress = async () => {
    throw new Error('Saving roadmap progress is unavailable on this server.');
  };

  const exportUserData = async () => {
    throw new Error('Full account export is unavailable on this server.');
  };

  const deleteAccount = async (confirmation: string) => {
    if (confirmation !== 'DELETE_MY_ACCOUNT') throw new Error('Account deletion requires confirmation.');
    const response = await request('/api/users/account', { method: 'DELETE' });
    if (!response.ok) throw new Error('Failed to delete account.');
    session.reset();
    setIdentity(null);
    window.location.assign('/');
  };

  const user = identity?.user ?? null;
  const profile = identity?.profile ?? null;

  return <AuthContext.Provider value={{
    user, profile, isAuthenticated: !!user, isLoading,
    hasCompletedOnboarding: !!profile?.completedOnboarding,
    completeOAuth, request, logout, updateProfile, updateProgress, refreshUserData, exportUserData, deleteAccount,
  }}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
