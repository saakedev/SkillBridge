import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Copy,
  ExternalLink,
  Save,
  RefreshCw,
  Globe,
  Lock,
  User
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Switch } from './ui/switch';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { useAuth } from '../contexts/AuthContext';
import { logUserAction, logError } from '../utils/logger';
import { apiUrl } from '../config/env';

/** The profile fields PUT /profilesMe accepts (see updateProfile in functions/index.js). */
interface ProfileForm {
  currentRole: string;
  targetRole: string;
  experienceLevel: string;
  techStack: string; // comma-separated in the form, an array on the server
  careerGoal: string;
  learningStyle: string;
  timeCommitment: string;
  publicProfile: boolean;
}

type Option = { value: string; label: string };

// Same values as the onboarding quiz (src/components/OnboardingQuiz.tsx).
const EXPERIENCE_LEVELS: Option[] = [
  { value: 'beginner', label: 'Beginner (0-1 years)' },
  { value: 'intermediate', label: 'Intermediate (1-3 years)' },
  { value: 'advanced', label: 'Advanced (3-5 years)' },
  { value: 'expert', label: 'Expert (5+ years)' }
];
const TARGET_ROLES: Option[] = [
  { value: 'frontend-developer', label: 'Frontend Developer' },
  { value: 'backend-developer', label: 'Backend Developer' },
  { value: 'fullstack-developer', label: 'Full Stack Developer' },
  { value: 'data-scientist', label: 'Data Scientist' },
  { value: 'devops-engineer', label: 'DevOps Engineer' },
  { value: 'mobile-developer', label: 'Mobile Developer' },
  { value: 'tech-lead', label: 'Tech Lead' },
  { value: 'engineering-manager', label: 'Engineering Manager' }
];
const LEARNING_STYLES: Option[] = [
  { value: 'hands-on', label: 'Hands-on Projects' },
  { value: 'structured', label: 'Structured Courses' },
  { value: 'reading', label: 'Documentation & Articles' },
  { value: 'videos', label: 'Video Tutorials' },
  { value: 'community', label: 'Community Learning' }
];
const TIME_COMMITMENTS: Option[] = [
  { value: '1-2-hours', label: '1-2 hours per week' },
  { value: '3-5-hours', label: '3-5 hours per week' },
  { value: '6-10-hours', label: '6-10 hours per week' },
  { value: '10-plus-hours', label: '10+ hours per week' }
];

const EMPTY_FORM: ProfileForm = {
  currentRole: '',
  targetRole: '',
  experienceLevel: '',
  techStack: '',
  careerGoal: '',
  learningStyle: '',
  timeCommitment: '',
  publicProfile: false
};

const str = (value: unknown): string => (typeof value === 'string' ? value : '');

const toForm = (profile: any): ProfileForm => ({
  currentRole: str(profile?.currentRole),
  targetRole: str(profile?.targetRole),
  experienceLevel: str(profile?.experienceLevel),
  techStack: Array.isArray(profile?.techStack) ? profile.techStack.join(', ') : '',
  careerGoal: str(profile?.careerGoal),
  learningStyle: str(profile?.learningStyle),
  timeCommitment: str(profile?.timeCommitment),
  publicProfile: profile?.preferences?.publicProfile === true
});

const orNull = (value: string): string | null => (value.trim() ? value.trim() : null);

const toPayload = (form: ProfileForm) => ({
  currentRole: orNull(form.currentRole),
  targetRole: orNull(form.targetRole),
  experienceLevel: orNull(form.experienceLevel),
  techStack: form.techStack.split(',').map((tech) => tech.trim()).filter(Boolean),
  careerGoal: orNull(form.careerGoal),
  learningStyle: orNull(form.learningStyle),
  timeCommitment: orNull(form.timeCommitment),
  preferences: { publicProfile: form.publicProfile }
});

/** Options plus the stored value, so a value set elsewhere is not silently dropped. */
const withCurrent = (options: Option[], current: string): Option[] =>
  current && !options.some((option) => option.value === current)
    ? [...options, { value: current, label: current }]
    : options;

const authHeaders = (): Record<string, string> => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${localStorage.getItem('accessToken')}`
});

const readError = async (response: Response, fallback: string): Promise<string> => {
  try {
    const body = await response.json();
    return typeof body?.error === 'string' ? body.error : fallback;
  } catch {
    return fallback;
  }
};

const selectClass =
  'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

const ProfileSettings: React.FC = () => {
  const { user, refreshUserData } = useAuth();
  const [form, setForm] = useState<ProfileForm>(EMPTY_FORM);
  const [savedPublic, setSavedPublic] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const traceId = React.useMemo(() =>
    `profile-settings-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    []
  );

  const loadProfile = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(null);
      const response = await fetch(apiUrl('/profilesMe'), { headers: authHeaders() });
      if (!response.ok) {
        throw new Error(await readError(response, 'Could not load your profile.'));
      }
      const profile = await response.json();
      const loaded = toForm(profile);
      setForm(loaded);
      setSavedPublic(loaded.publicProfile);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load your profile.');
      logError('Failed to load profile settings', error as Error, { traceId }, 'ProfileSettings');
    } finally {
      setLoading(false);
    }
  }, [traceId]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const update = <K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setStatus(null);
  };

  const saveSettings = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (saving) return;
    try {
      setSaving(true);
      setStatus(null);
      const response = await fetch(apiUrl('/profilesMe'), {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify(toPayload(form))
      });
      if (!response.ok) {
        throw new Error(await readError(response, 'Could not save your settings.'));
      }
      setSavedPublic(form.publicProfile);
      setStatus({ kind: 'success', message: 'Settings saved.' });
      logUserAction('profile_settings_saved', { isPublic: form.publicProfile, traceId });
      // Keep the dashboard in step with the saved profile.
      refreshUserData().catch(() => undefined);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save your settings.';
      setStatus({ kind: 'error', message: `Not saved: ${message}` });
      logError('Failed to save profile settings', error as Error, { traceId }, 'ProfileSettings');
    } finally {
      setSaving(false);
    }
  };

  const profileUrl = user?.username
    ? `${window.location.origin}/u/${encodeURIComponent(user.username)}`
    : '';

  const copyProfileUrl = async () => {
    if (!profileUrl) return;
    try {
      await navigator.clipboard.writeText(profileUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      logUserAction('profile_url_copied', { traceId });
    } catch (error) {
      logError('Failed to copy profile URL', error as Error, { traceId }, 'ProfileSettings');
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="animate-pulse space-y-6">
          <div className="h-8 bg-gray-300 rounded w-1/3"></div>
          <div className="h-32 bg-gray-300 rounded"></div>
          <div className="h-64 bg-gray-300 rounded"></div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-3xl mx-auto p-6 space-y-4">
        <Link to="/dashboard" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="w-4 h-4 mr-1" /> Back to dashboard
        </Link>
        <Card>
          <CardContent className="p-6">
            <p className="text-red-700 dark:text-red-400 mb-4" role="alert">{loadError}</p>
            <Button onClick={loadProfile} variant="outline">
              <RefreshCw className="w-4 h-4 mr-2" /> Try again
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <form onSubmit={saveSettings} className="max-w-3xl mx-auto p-6 space-y-6">
      <Link to="/dashboard" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="w-4 h-4 mr-1" /> Back to dashboard
      </Link>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Profile Settings</h1>
          <p className="text-gray-600 dark:text-gray-400 mt-1">
            Edit your career profile and choose whether others can see it
          </p>
        </div>
        <Button
          type="submit"
          disabled={saving}
          className="bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700"
        >
          {saving ? <RefreshCw className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
          {saving ? 'Saving...' : 'Save Changes'}
        </Button>
      </div>

      {status && (
        <div
          role={status.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border p-3 text-sm ${
            status.kind === 'success'
              ? 'bg-green-50 border-green-200 text-green-800 dark:bg-green-900/20 dark:border-green-800 dark:text-green-200'
              : 'bg-red-50 border-red-200 text-red-800 dark:bg-red-900/20 dark:border-red-800 dark:text-red-200'
          }`}
        >
          {status.message}
        </div>
      )}

      {/* Public Profile Toggle */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Globe className="w-5 h-5" />
            <span>Public Profile</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 id="public-profile-label" className="font-semibold text-gray-900 dark:text-white">
                Make profile public
              </h3>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Anyone with the link can see your name, GitHub username and avatar, roles,
                experience level, tech stack, career goal and how many roadmap steps you have completed.
                Your email is never shown.
              </p>
            </div>
            <Switch
              aria-labelledby="public-profile-label"
              checked={form.publicProfile}
              onCheckedChange={(checked) => update('publicProfile', checked)}
            />
          </div>

          {form.publicProfile !== savedPublic && (
            <p className="text-sm text-amber-700 dark:text-amber-400">
              Save your changes to make your profile {form.publicProfile ? 'public' : 'private'}.
            </p>
          )}

          {savedPublic && profileUrl ? (
            <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg p-4">
              <p className="font-medium text-green-800 dark:text-green-200 mb-1">Your profile is public</p>
              <p className="text-sm text-green-700 dark:text-green-400 font-mono break-all mb-3">{profileUrl}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={copyProfileUrl} variant="outline" size="sm">
                  <Copy className="w-4 h-4 mr-2" />
                  {copied ? 'Copied!' : 'Copy link'}
                </Button>
                <Button
                  type="button"
                  onClick={() => window.open(profileUrl, '_blank', 'noopener,noreferrer')}
                  variant="outline"
                  size="sm"
                >
                  <ExternalLink className="w-4 h-4 mr-2" />
                  View
                </Button>
              </div>
            </div>
          ) : (
            <div className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-4">
              <div className="flex items-center space-x-2 text-gray-600 dark:text-gray-400">
                <Lock className="w-4 h-4" />
                <span className="text-sm">Your profile is private</span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Career profile */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <User className="w-5 h-5" />
            <span>Career Profile</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <label htmlFor="currentRole" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Current role
            </label>
            <Input
              id="currentRole"
              maxLength={500}
              placeholder="e.g. Junior Developer, Student"
              value={form.currentRole}
              onChange={(e) => update('currentRole', e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="targetRole" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Target role
              </label>
              <select
                id="targetRole"
                className={selectClass}
                value={form.targetRole}
                onChange={(e) => update('targetRole', e.target.value)}
              >
                <option value="">Not specified</option>
                {withCurrent(TARGET_ROLES, form.targetRole).map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="experienceLevel" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Experience level
              </label>
              <select
                id="experienceLevel"
                className={selectClass}
                value={form.experienceLevel}
                onChange={(e) => update('experienceLevel', e.target.value)}
              >
                <option value="">Not specified</option>
                {EXPERIENCE_LEVELS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="techStack" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Tech stack
            </label>
            <Input
              id="techStack"
              placeholder="e.g. React, TypeScript, Node.js"
              value={form.techStack}
              onChange={(e) => update('techStack', e.target.value)}
            />
            <p className="text-xs text-gray-500 mt-1">Separate items with commas (up to 50).</p>
          </div>

          <div>
            <label htmlFor="careerGoal" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Career goal
            </label>
            <Textarea
              id="careerGoal"
              maxLength={500}
              rows={3}
              placeholder="What do you want to achieve next?"
              value={form.careerGoal}
              onChange={(e) => update('careerGoal', e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="learningStyle" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Learning style
              </label>
              <select
                id="learningStyle"
                className={selectClass}
                value={form.learningStyle}
                onChange={(e) => update('learningStyle', e.target.value)}
              >
                <option value="">Not specified</option>
                {withCurrent(LEARNING_STYLES, form.learningStyle).map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="timeCommitment" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                Time commitment
              </label>
              <select
                id="timeCommitment"
                className={selectClass}
                value={form.timeCommitment}
                onChange={(e) => update('timeCommitment', e.target.value)}
              >
                <option value="">Not specified</option>
                {withCurrent(TIME_COMMITMENTS, form.timeCommitment).map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
          </div>
          <p className="text-xs text-gray-500">
            Learning style and time commitment shape your roadmap and are never shown on your public profile.
          </p>
        </CardContent>
      </Card>
    </form>
  );
};

export default ProfileSettings;
