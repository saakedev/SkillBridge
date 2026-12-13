import React from 'react';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { API_BASE_URL } from '../../config/env';


export const LoginPage: React.FC = () => {
  const handleGitHubLogin = () => {
    // Tell the API where to send us back after GitHub (it only honours allowed origins).
    const returnTo = encodeURIComponent(window.location.origin);
    window.location.href = `${API_BASE_URL}/api/auth/github?return_to=${returnTo}`;
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex items-center justify-center px-4">
      <div className="w-full max-w-md">
        <Card>
          <CardHeader className="text-center">
            <div className="mx-auto mb-4 w-14 h-14 rounded-lg bg-primary flex items-center justify-center">
              <span className="text-xl font-bold text-primary-foreground">SB</span>
            </div>
            <CardTitle className="text-2xl font-semibold mb-2">Sign in to SkillBridge</CardTitle>
            <CardDescription className="text-base">
              Compare your public GitHub work with a target developer role and get a paced plan.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-6">
            <div className="space-y-3">
              <Button onClick={handleGitHubLogin} className="w-full" size="lg">
                <svg className="w-5 h-5 mr-3" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                  <path fillRule="evenodd" d="M10 0C4.477 0 0 4.484 0 10.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0110 4.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.203 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.942.359.31.678.921.678 1.856 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0020 10.017C20 4.484 15.522 0 10 0z" clipRule="evenodd" />
                </svg>
                Continue with GitHub
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                GitHub asks you to share your public profile and email address. SkillBridge does not keep your GitHub token.
              </p>
            </div>

            <div className="rounded-lg border bg-muted/40 p-4">
              <h3 className="text-sm font-semibold mb-3">After you sign in</h3>
              <ul className="text-sm text-muted-foreground space-y-2 list-disc pl-5">
                <li>Choose a target role and how many hours a week you have.</li>
                <li>See which of that role's skills your public repositories already show.</li>
                <li>Get a plan with an official resource and a proof project for each missing skill.</li>
                <li>Paste a plain-text résumé to check it against a published rubric.</li>
              </ul>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
