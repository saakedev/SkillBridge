import React from 'react';
import { Github } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { useAuth } from '../contexts/AuthContext';

export function GitHubActivity() {
  const { user } = useAuth();
  if (!user) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Github className="w-5 h-5" /> GitHub Activity
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-sm text-muted-foreground">Repository activity is unavailable through this API.</p>
        <a className="text-sm underline" href={'https://github.com/' + encodeURIComponent(user.username)}
          target="_blank" rel="noopener noreferrer">View GitHub profile</a>
      </CardContent>
    </Card>
  );
}
