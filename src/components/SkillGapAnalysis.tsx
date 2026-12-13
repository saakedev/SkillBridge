import React, { useState } from 'react';
import { Target, AlertTriangle, ChevronDown, ChevronUp, Loader2, ExternalLink } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { useAuth } from '../contexts/AuthContext';
import { usePersonalizedSkillGapAnalysis } from '../hooks/usePersonalizedMCP';
import type { SkillGapItem } from '../types/analysis';

const STATUS_STYLE: Record<SkillGapItem['status'], { label: string; className: string }> = {
  evidenced: { label: 'Shown on GitHub', className: 'bg-green-100 text-green-800' },
  declared: { label: 'Listed, not shown yet', className: 'bg-yellow-100 text-yellow-800' },
  missing: { label: 'Not shown yet', className: 'bg-muted text-muted-foreground' },
};

export function SkillGapAnalysis() {
  const [isExpanded, setIsExpanded] = useState(true);
  const { user, profile } = useAuth();

  const {
    data,
    loading,
    error,
    refetch
  } = usePersonalizedSkillGapAnalysis(
    user?.username || '',
    profile?.targetRole || 'fullstack-developer'
  );

  return (
    <Card className="transition-colors duration-300">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Target className="w-5 h-5" aria-hidden="true" />
            <CardTitle className="text-lg">Skill gap</CardTitle>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsExpanded(!isExpanded)}
            aria-expanded={isExpanded}
            aria-label={isExpanded ? 'Collapse skill gap' : 'Expand skill gap'}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </Button>
        </div>
      </CardHeader>

      {isExpanded && (
        <CardContent className="space-y-5">
          {loading && (
            <div className="flex items-center justify-center py-10" role="status">
              <Loader2 className="w-6 h-6 animate-spin mr-3" aria-hidden="true" />
              <p className="text-sm">Reading your public repositories…</p>
            </div>
          )}

          {error && !loading && (
            <div className="p-4 bg-destructive/10 border border-destructive/20 rounded-lg" role="alert">
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle className="w-4 h-4 text-destructive" aria-hidden="true" />
                <h4 className="text-sm font-medium text-destructive">Could not load the skill gap</h4>
              </div>
              <p className="text-sm text-muted-foreground mb-3">{error}</p>
              <Button size="sm" variant="outline" onClick={refetch}>
                Try again
              </Button>
            </div>
          )}

          {data && !loading && (
            <>
              <div>
                <p className="text-sm">
                  <span className="font-medium">{data.role.title}</span>
                  {': '}
                  {data.summary.evidenced} of {data.summary.total} skills shown in your public repositories
                  {data.summary.declared > 0 && `, ${data.summary.declared} listed in your profile only`}.
                </p>
                {data.role.note && (
                  <p className="text-xs text-muted-foreground mt-1">{data.role.note}</p>
                )}
                {data.githubError && (
                  <p className="text-xs text-destructive mt-1">
                    GitHub data is unavailable right now ({data.githubError}). Skills are shown as not evidenced until it loads.
                  </p>
                )}
              </div>

              <ul className="space-y-3">
                {data.skills.map((skill) => {
                  const style = STATUS_STYLE[skill.status];
                  return (
                    <li key={skill.key} className="p-3 rounded-lg border bg-muted/30">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">{skill.name}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${style.className}`}>{style.label}</span>
                      </div>
                      {skill.evidence.length > 0 ? (
                        <p className="text-xs text-muted-foreground mt-2">
                          Evidence:{' '}
                          {skill.evidence.slice(0, 3).map((item, index) => (
                            <React.Fragment key={item.repo}>
                              {index > 0 && ', '}
                              <a href={item.url} target="_blank" rel="noopener noreferrer" className="underline hover:text-foreground">
                                {item.repo}
                              </a>{' '}
                              ({item.source})
                            </React.Fragment>
                          ))}
                          {skill.evidence.length > 3 && ` and ${skill.evidence.length - 3} more`}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground mt-2">
                          Next: {skill.task}{' '}
                          <a href={skill.resource.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline hover:text-foreground">
                            {skill.resource.title}
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>

              <p className="text-xs text-muted-foreground">{data.method}</p>
            </>
          )}
        </CardContent>
      )}
    </Card>
  );
}
