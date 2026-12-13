import React, { useState } from 'react';
import { FileText, CheckCircle, AlertCircle, ChevronDown, ChevronUp, Upload, Loader2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Textarea } from './ui/textarea';
import { usePersonalizedResumeAnalysis } from '../hooks/usePersonalizedMCP';

const MIN_CHARACTERS = 50;
const MAX_CHARACTERS = 50000;

function scoreTone(points: number, max: number) {
  const ratio = max > 0 ? points / max : 0;
  if (ratio >= 0.8) return 'text-green-600';
  if (ratio >= 0.5) return 'text-yellow-600';
  return 'text-red-600';
}

export function ResumeReview() {
  const [isExpanded, setIsExpanded] = useState(true);
  const [draft, setDraft] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const { data, loading, error, refetch } = usePersonalizedResumeAnalysis(submitted);

  const handleFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setFileError(null);
    if (!(file.type === 'text/plain' || file.name.toLowerCase().endsWith('.txt'))) {
      setFileError('Only plain-text (.txt) files can be read here. Copy the text out of a PDF or Word file and paste it below.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDraft(String(reader.result || '').slice(0, MAX_CHARACTERS));
      setFileName(file.name);
    };
    reader.onerror = () => setFileError('That file could not be read.');
    reader.readAsText(file);
  };

  const trimmed = draft.trim();
  const canSubmit = trimmed.length >= MIN_CHARACTERS && trimmed !== submitted;

  return (
    <Card className="transition-colors duration-300">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <FileText className="w-5 h-5" />
            <CardTitle className="text-lg">Resume Review</CardTitle>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setIsExpanded(!isExpanded)} aria-label={isExpanded ? 'Collapse' : 'Expand'}>
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </Button>
        </div>
      </CardHeader>

      {isExpanded && (
        <CardContent className="space-y-5">
          <div className="space-y-3">
            <label htmlFor="resume-text" className="text-sm font-medium">
              Paste your resume as plain text
            </label>
            <Textarea
              id="resume-text"
              value={draft}
              onChange={(e) => setDraft(e.target.value.slice(0, MAX_CHARACTERS))}
              placeholder="Experience, projects, skills, education..."
              rows={8}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" disabled={!canSubmit || loading} onClick={() => setSubmitted(trimmed)}>
                {loading ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Score resume
              </Button>
              <label className="relative inline-flex">
                <input
                  type="file"
                  accept=".txt,text/plain"
                  onChange={handleFile}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  aria-label="Load a .txt file"
                />
                <span className="inline-flex items-center rounded-md border px-3 py-1.5 text-sm">
                  <Upload className="w-4 h-4 mr-2" />
                  Load .txt file
                </span>
              </label>
              {fileName && <span className="text-xs text-muted-foreground">Loaded {fileName}</span>}
            </div>
            {trimmed.length > 0 && trimmed.length < MIN_CHARACTERS && (
              <p className="text-xs text-muted-foreground">Add at least {MIN_CHARACTERS} characters to score it.</p>
            )}
            {fileError && <p className="text-xs text-destructive">{fileError}</p>}
            <p className="text-xs text-muted-foreground">
              The text is sent to the SkillBridge API to be scored and is not stored.
            </p>
          </div>

          {error && (
            <div className="p-4 bg-destructive/10 border border-destructive/20 rounded-lg">
              <div className="flex items-center gap-2 mb-2">
                <AlertCircle className="w-4 h-4 text-destructive" />
                <h4 className="text-sm font-medium text-destructive">Could not score the resume</h4>
              </div>
              <p className="text-sm text-muted-foreground mb-3">{error}</p>
              <Button size="sm" variant="outline" onClick={refetch}>Try again</Button>
            </div>
          )}

          {data && !loading && !error && (
            <div className="space-y-5">
              <div className="p-4 rounded-lg border">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-medium">Score for {data.role.title}</h3>
                    <p className="text-xs text-muted-foreground">{data.words} words checked against a fixed rubric</p>
                  </div>
                  <div className={`text-3xl font-bold ${scoreTone(data.overallScore, data.maxScore)}`}>
                    {data.overallScore}<span className="text-base text-muted-foreground">/{data.maxScore}</span>
                  </div>
                </div>
                {data.role.note && <p className="text-xs text-muted-foreground mt-2">{data.role.note}</p>}
              </div>

              <div>
                <h4 className="text-sm font-medium mb-2">Breakdown</h4>
                <div className="space-y-2">
                  {data.breakdown.map((item) => (
                    <div key={item.criterion} className="p-3 rounded-lg bg-muted/50">
                      <div className="flex items-center justify-between">
                        <span className="text-sm">{item.criterion}</span>
                        <span className={`text-sm font-medium ${scoreTone(item.points, item.max)}`}>
                          {item.points}/{item.max}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">{item.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              {(data.keywords.present.length > 0 || data.keywords.missing.length > 0) && (
                <div className="text-sm space-y-1">
                  {data.keywords.present.length > 0 && (
                    <p><span className="font-medium">Role keywords found:</span> {data.keywords.present.join(', ')}</p>
                  )}
                  {data.keywords.missing.length > 0 && (
                    <p><span className="font-medium">Not mentioned:</span> {data.keywords.missing.join(', ')}</p>
                  )}
                </div>
              )}

              {data.improvements.length > 0 && (
                <div>
                  <h4 className="text-sm font-medium mb-2">What to improve</h4>
                  <ul className="space-y-2">
                    {data.improvements.map((tip) => (
                      <li key={tip} className="flex items-start gap-2 text-sm">
                        <AlertCircle className="w-4 h-4 mt-0.5 text-yellow-600 shrink-0" />
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {data.strengths.length > 0 && (
                <div>
                  <h4 className="text-sm font-medium mb-2">Already working</h4>
                  <ul className="space-y-2">
                    {data.strengths.map((point) => (
                      <li key={point} className="flex items-start gap-2 text-sm">
                        <CheckCircle className="w-4 h-4 mt-0.5 text-green-600 shrink-0" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="text-xs text-muted-foreground">{data.method}</p>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
