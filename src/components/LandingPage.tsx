import React from 'react';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';
import { Sparkles, ArrowRight, Target, TrendingUp, FileText } from 'lucide-react';

interface LandingPageProps {
  onGetStarted: () => void;
  onSignIn: () => void;
}

export function LandingPage({ onGetStarted, onSignIn }: LandingPageProps) {
  const features = [
    {
      icon: Target,
      title: "Skill gap from your public GitHub",
      description: "Pick a frontend, backend, full-stack, data science, mobile, DevOps / cloud or machine learning engineer target. SkillBridge checks your public repositories' languages and topics against that role's skill list and links the repositories it counted."
    },
    {
      icon: TrendingUp,
      title: "A plan paced to your week",
      description: "Each missing skill gets an official resource, a practice task and the proof to publish, scheduled from the hours per week you set. Mark steps done as you go."
    },
    {
      icon: FileText,
      title: "Résumé check with a visible rubric",
      description: "Paste a plain-text résumé and see exactly where the points come from: sections, bullets with numbers, action verbs, role skills and contact links."
    }
  ];

  const steps = [
    { title: "Sign in with GitHub", description: "Read-only access to your public profile and email. SkillBridge does not keep your GitHub token." },
    { title: "Choose a target role and weekly hours", description: "A short onboarding sets the role map and the pace of your plan." },
    { title: "Work the plan, publish the proof", description: "As your public repositories show a skill, it moves from missing to evidenced." }
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50">
        <div className="container mx-auto px-6 h-16 flex items-center justify-between max-w-6xl">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight">SkillBridge</h1>
              <p className="text-xs text-muted-foreground">Career plans from your public GitHub</p>
            </div>
          </div>
          
          <div className="flex items-center space-x-4">
            <Button variant="ghost" onClick={onSignIn}>
              Sign In
            </Button>
            <Button onClick={onGetStarted}>
              Get Started
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="py-20 px-6">
        <div className="container mx-auto max-w-6xl text-center">
          <div className="mb-8">
            <div className="inline-flex items-center px-4 py-1.5 rounded-full bg-primary/10 text-primary mb-6 border border-primary/20">
              <Sparkles className="w-4 h-4 mr-2" />
              <span className="text-xs font-medium uppercase tracking-wider">Free and open source</span>
            </div>
            <h1 className="text-5xl md:text-7xl font-bold mb-6 tracking-tight">
              See the gap.<br />
              <span className="text-primary">
                Ship the proof.
              </span>
            </h1>
            <p className="text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto mb-8 leading-relaxed">
              SkillBridge compares your public GitHub work with the skills a developer role asks for,
              then gives you a week-by-week plan with real resources and a project to prove each skill.
            </p>
          </div>
          
          <div className="flex flex-col sm:flex-row gap-4 justify-center mb-16">
            <Button size="lg" onClick={onGetStarted} className="text-base px-8 py-6 font-medium">
              Sign in with GitHub
              <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
            <Button size="lg" variant="outline" asChild className="text-base px-8 py-6 font-medium">
              <a href="https://github.com/saakedev/SkillBridge" target="_blank" rel="noopener noreferrer">
                View the source
              </a>
            </Button>
          </div>

          {/* How it works */}
          <ol className="grid md:grid-cols-3 gap-6 max-w-5xl mx-auto text-left">
            {steps.map((step, index) => (
              <li key={step.title} className="p-5 rounded-lg border bg-card">
                <div className="text-xs font-medium uppercase tracking-wider text-primary mb-2">
                  Step {index + 1}
                </div>
                <div className="font-semibold mb-1">{step.title}</div>
                <p className="text-sm text-muted-foreground leading-relaxed">{step.description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Features Section */}
      <section className="py-20 px-6 bg-muted/40 border-y">
        <div className="container mx-auto max-w-6xl">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4 tracking-tight">
              What you get
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto text-base">
              Every result says where it came from. No invented scores, ratings or user counts.
            </p>
          </div>
          
          <div className="grid md:grid-cols-3 gap-8">
            {features.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <Card key={index} className="border shadow-none bg-card hover:border-primary/50 transition-colors">
                  <CardContent className="p-8 text-left">
                    <div className="w-12 h-12 bg-primary/10 rounded-lg flex items-center justify-center mb-6">
                      <Icon className="w-6 h-6 text-primary" />
                    </div>
                    <h3 className="text-lg font-semibold mb-2">{feature.title}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">{feature.description}</p>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 px-6 bg-card border-t">
        <div className="container mx-auto max-w-4xl text-center">
          <h2 className="text-3xl md:text-5xl font-bold mb-4 tracking-tight">
            Start with what you have already built
          </h2>
          <p className="text-muted-foreground mb-8 max-w-xl mx-auto text-base">
            Sign in with GitHub, pick a role and get a plan in a minute. Free, with the source on GitHub.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Button 
              size="lg" 
              onClick={onGetStarted}
              className="text-base px-8 py-6 font-medium"
            >
              Sign in with GitHub
              <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-12 px-6 border-t bg-background">
        <div className="container mx-auto max-w-6xl">
          <div className="flex flex-col md:flex-row justify-between items-center gap-4">
            <div className="flex items-center space-x-3">
              <div className="w-6 h-6 rounded bg-primary flex items-center justify-center">
                <Sparkles className="w-3 h-3 text-primary-foreground" />
              </div>
              <span className="font-semibold text-sm">SkillBridge</span>
            </div>
            <div className="flex items-center space-x-6 text-xs text-muted-foreground">
              <span>© 2026 SkillBridge</span>
              <a href="https://github.com/saakedev/SkillBridge" target="_blank" rel="noopener noreferrer" className="hover:text-foreground transition-colors">Source Code</a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
