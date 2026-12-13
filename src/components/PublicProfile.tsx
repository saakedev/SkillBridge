import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAnalytics, usePageView } from '../hooks/useAnalytics';
import { User, Github, Share2, Target, TrendingUp, BookOpen, CheckCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { logUserAction, logError } from '../utils/logger';
import { apiUrl } from '../config/env';

/** The fields GET /api/public-profiles/<username> returns (functions/lib/public-profile.js). */
interface PublicProfileData {
  username: string;
  name: string;
  avatarUrl: string | null;
  currentRole: string | null;
  targetRole: string | null;
  experienceLevel: string | null;
  techStack: string[];
  careerGoal: string | null;
  completedRoadmapSteps: number;
}

interface PublicProfileProps {
  username?: string; // If provided, fetch by username; otherwise use URL params
  embedded?: boolean; // For embedding in other pages
  compact?: boolean; // Compact view for previews
}

const formatRole = (role: string): string => role.replace(/-/g, ' ');

const PublicProfile: React.FC<PublicProfileProps> = ({
  username: propUsername,
  embedded = false,
  compact = false
}) => {
  const { username: urlUsername } = useParams<{ username: string }>();
  const navigate = useNavigate();
  const username = propUsername || urlUsername;

  const [profileData, setProfileData] = useState<PublicProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareMessage, setShareMessage] = useState<string | null>(null);

  const { trackProfileShare } = useAnalytics();

  usePageView('public_profile', { profileUsername: username });

  const traceId = React.useMemo(() =>
    `public-profile-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    []
  );

  const fetchPublicProfile = useCallback(async (profileUsername: string) => {
    try {
      setLoading(true);
      setError(null);

      logUserAction('public_profile_view', {
        username: profileUsername,
        traceId,
        embedded,
        compact
      });

      const response = await fetch(apiUrl(`/api/public-profiles/${encodeURIComponent(profileUsername)}`));

      if (!response.ok) {
        if (response.status === 404 || response.status === 400) {
          throw new Error('This profile does not exist or is not public.');
        }
        throw new Error('Could not load this profile. Please try again later.');
      }

      const data: PublicProfileData = await response.json();
      setProfileData(data);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      logError('Failed to fetch public profile', err as Error, {
        username: profileUsername,
        traceId
      }, 'PublicProfile');
    } finally {
      setLoading(false);
    }
  }, [traceId, embedded, compact]);

  useEffect(() => {
    if (username) {
      fetchPublicProfile(username);
    } else {
      setLoading(false);
      setError('No profile was named.');
    }
  }, [username, fetchPublicProfile]);

  const handleShare = async () => {
    if (!profileData) return;

    setSharing(true);
    setShareMessage(null);
    const shareUrl = `${window.location.origin}/u/${profileData.username}`;
    try {
      const shareData = {
        title: `${profileData.name}'s Developer Profile`,
        text: `Check out ${profileData.name}'s developer profile on SkillBridge`,
        url: shareUrl
      };

      if (navigator.share && (!navigator.canShare || navigator.canShare(shareData))) {
        await navigator.share(shareData);
        logUserAction('profile_shared_native', { username: profileData.username, traceId });
        await trackProfileShare(profileData.username, 'native');
      } else {
        await navigator.clipboard.writeText(shareUrl);
        logUserAction('profile_shared_clipboard', { username: profileData.username, traceId });
        await trackProfileShare(profileData.username, 'clipboard');
        setShareMessage('Link copied');
      }
    } catch (err) {
      logError('Failed to share profile', err as Error, {
        username: profileData.username,
        traceId
      }, 'PublicProfile');
    } finally {
      setSharing(false);
    }
  };

  const getExperienceLevelColor = (level?: string | null) => {
    switch (level?.toLowerCase()) {
      case 'beginner': return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400';
      case 'intermediate': return 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400';
      case 'advanced': return 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400';
      case 'expert': return 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400';
      default: return 'bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400';
    }
  };

  if (loading) {
    return (
      <div className={`${compact ? 'p-4' : 'min-h-screen bg-gray-50 dark:bg-gray-900 py-8'}`}>
        <div className={`${compact ? '' : 'max-w-4xl mx-auto px-4'}`}>
          <div className="animate-pulse">
            <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm p-8">
              <div className="flex items-center space-x-4 mb-6">
                <div className="w-20 h-20 bg-gray-300 rounded-full"></div>
                <div className="space-y-2">
                  <div className="h-6 bg-gray-300 rounded w-48"></div>
                  <div className="h-4 bg-gray-300 rounded w-32"></div>
                </div>
              </div>
              <div className="space-y-4">
                <div className="h-4 bg-gray-300 rounded w-full"></div>
                <div className="h-4 bg-gray-300 rounded w-3/4"></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !profileData) {
    return (
      <div className={`${compact ? 'p-4' : 'min-h-screen bg-gray-50 dark:bg-gray-900 py-8'}`}>
        <div className={`${compact ? '' : 'max-w-4xl mx-auto px-4'}`}>
          <Card>
            <CardContent className="p-8 text-center">
              <User className="w-16 h-16 text-gray-400 mx-auto mb-4" />
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
                Profile Not Found
              </h2>
              <p className="text-gray-600 dark:text-gray-400 mb-6">
                {error || 'This profile does not exist or is not public.'}
              </p>
              {!embedded && (
                <Button onClick={() => navigate('/')} variant="outline">
                  Back to Home
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className={`${compact ? 'space-y-4' : 'min-h-screen bg-gray-50 dark:bg-gray-900 py-8'}`}>
      <div className={`${compact ? '' : 'max-w-4xl mx-auto px-4'}`}>
        {/* Profile Header */}
        <Card className="mb-6">
          <CardContent className="p-8">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between">
              <div className="flex items-center space-x-6 mb-4 md:mb-0">
                {profileData.avatarUrl ? (
                  <img
                    src={profileData.avatarUrl}
                    alt={`${profileData.username}'s avatar`}
                    className="w-20 h-20 rounded-full border-4 border-purple-200 dark:border-purple-800"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                    <User className="w-10 h-10 text-gray-400" />
                  </div>
                )}
                <div>
                  <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
                    {profileData.name}
                  </h1>
                  <p className="text-lg text-gray-600 dark:text-gray-400">
                    @{profileData.username}
                  </p>
                  {profileData.currentRole && (
                    <p className="text-purple-600 dark:text-purple-400 font-medium">
                      {profileData.currentRole}
                    </p>
                  )}
                </div>
              </div>

              {!embedded && (
                <div className="flex items-center space-x-2">
                  {shareMessage && (
                    <span className="text-sm text-green-700 dark:text-green-400" role="status">
                      {shareMessage}
                    </span>
                  )}
                  <Button
                    onClick={handleShare}
                    disabled={sharing}
                    variant="outline"
                    size="sm"
                  >
                    <Share2 className="w-4 h-4 mr-2" />
                    {sharing ? 'Sharing...' : 'Share'}
                  </Button>
                  <Button
                    onClick={() => window.open(`https://github.com/${profileData.username}`, '_blank', 'noopener,noreferrer')}
                    variant="outline"
                    size="sm"
                  >
                    <Github className="w-4 h-4 mr-2" />
                    GitHub
                  </Button>
                </div>
              )}
            </div>

            {/* Experience Level and Target Role */}
            {(profileData.experienceLevel || profileData.targetRole) && (
              <div className="flex flex-wrap gap-2 mt-4">
                {profileData.experienceLevel && (
                  <Badge className={`capitalize ${getExperienceLevelColor(profileData.experienceLevel)}`}>
                    {profileData.experienceLevel}
                  </Badge>
                )}
                {profileData.targetRole && (
                  <Badge variant="outline" className="capitalize border-purple-200 text-purple-700 dark:border-purple-800 dark:text-purple-300">
                    <Target className="w-3 h-3 mr-1" />
                    Target: {formatRole(profileData.targetRole)}
                  </Badge>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Career Goal */}
          {profileData.careerGoal && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <BookOpen className="w-5 h-5" />
                  <span>Career Goal</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line">
                  {profileData.careerGoal}
                </p>
              </CardContent>
            </Card>
          )}

          {/* Tech Stack */}
          {profileData.techStack.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <TrendingUp className="w-5 h-5" />
                  <span>Tech Stack</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap gap-2">
                  {profileData.techStack.map((tech) => (
                    <Badge key={tech} variant="outline">
                      {tech}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Roadmap progress */}
          {profileData.completedRoadmapSteps > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <CheckCircle className="w-5 h-5" />
                  <span>Learning Roadmap</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-gray-700 dark:text-gray-300">
                  {profileData.completedRoadmapSteps} roadmap {profileData.completedRoadmapSteps === 1 ? 'step' : 'steps'} completed
                  {profileData.targetRole ? ` toward ${formatRole(profileData.targetRole)}` : ''}
                </p>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Footer */}
        {!embedded && (
          <div className="text-center mt-12 py-8 border-t border-gray-200 dark:border-gray-700">
            <p className="text-gray-600 dark:text-gray-400 mb-4">
              Create your own developer profile
            </p>
            <Button
              onClick={() => navigate('/')}
              className="bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700"
            >
              Get Started with SkillBridge
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};

export default PublicProfile;
