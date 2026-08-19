import React from 'react';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';
import { Sparkles, ArrowRight, Star, Target, TrendingUp, Compass, Shield, Users, BookOpen } from 'lucide-react';

interface LandingPageProps {
  onGetStarted: () => void;
  onSignIn: () => void;
}

export function LandingPage({ onGetStarted, onSignIn }: LandingPageProps) {
  const features = [
    {
      icon: Target,
      title: "Skill Gap Diagnostic",
      description: "Map your current technical stack against target engineering roles to isolate high-leverage growth areas."
    },
    {
      icon: Users,
      title: "1-on-1 Peer Mentorship",
      description: "Connect directly with active practitioners for structured codebase reviews, architectural breakdowns, and pairing."
    },
    {
      icon: TrendingUp,
      title: "Milestone Roadmaps",
      description: "Actionable engineering sprint tracks with verifiable GitHub artifact submissions and progress tracking."
    }
  ];

  const testimonials = [
    {
      name: "Priya M.",
      role: "Frontend Engineer",
      content: "SkillBridge cut out the noise of endless courses. Pairing with an experienced dev on real architecture helped me bridge my system design gaps.",
      rating: 5
    },
    {
      name: "Marcus K.",
      role: "Full-Stack Developer", 
      content: "The milestone roadmap gave me structure. Instead of tutorial hell, I focused on shipping verifiable portfolio features that actually demonstrated depth.",
      rating: 5
    },
    {
      name: "Elena R.",
      role: "Backend Architect",
      content: "Mentoring here is seamless. Structured session tracking and clear milestone deliverables make the 1-on-1 time genuinely productive.",
      rating: 5
    }
  ];

  const stats = [
    { value: "200+", label: "Active Early Users" },
    { value: "100%", label: "Open-Source & Verifiable" },
    { value: "4.9/5", label: "Community Rating" },
    { value: "Direct", label: "Peer-to-Peer Pairing" }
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
              <p className="text-xs text-muted-foreground">Peer Mentorship & Skill Acceleration</p>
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
              <span className="text-xs font-medium uppercase tracking-wider">Early Access Platform</span>
            </div>
            <h1 className="text-5xl md:text-7xl font-bold mb-6 tracking-tight">
              Learn in Conversation.<br />
              <span className="text-primary">
                Ship Real Software.
              </span>
            </h1>
            <p className="text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto mb-8 leading-relaxed">
              SkillBridge pairs developers with active mentors for structured technical sessions, 
              verifiable milestone roadmaps, and authentic portfolio acceleration.
            </p>
          </div>
          
          <div className="flex flex-col sm:flex-row gap-4 justify-center mb-16">
            <Button size="lg" onClick={onGetStarted} className="text-base px-8 py-6 font-medium">
              Start Free Today
              <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
            <Button size="lg" variant="outline" onClick={onSignIn} className="text-base px-8 py-6 font-medium">
              Explore Roadmaps
            </Button>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-16 max-w-4xl mx-auto">
            {stats.map((stat, index) => (
              <div key={index} className="p-4 rounded-lg border bg-card text-center">
                <div className="text-2xl md:text-3xl font-bold text-primary mb-1">
                  {stat.value}
                </div>
                <div className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="py-20 px-6 bg-muted/40 border-y">
        <div className="container mx-auto max-w-6xl">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4 tracking-tight">
              Built Around Practical Mastery
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto text-base">
              Moving beyond passive video courses. A deliberate system designed for real engineering depth.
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

      {/* Testimonials Section */}
      <section className="py-20 px-6">
        <div className="container mx-auto max-w-6xl">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold mb-4 tracking-tight">
              Feedback from Early Builders
            </h2>
            <p className="text-muted-foreground text-base">
              Real reflections from engineers using SkillBridge to level up.
            </p>
          </div>
          
          <div className="grid md:grid-cols-3 gap-8">
            {testimonials.map((testimonial, index) => (
              <Card key={index} className="border shadow-none bg-card">
                <CardContent className="p-6 flex flex-col justify-between h-full">
                  <div>
                    <div className="flex mb-4">
                      {[...Array(testimonial.rating)].map((_, i) => (
                        <Star key={i} className="w-4 h-4 fill-yellow-400 text-yellow-400" />
                      ))}
                    </div>
                    <p className="text-sm text-muted-foreground mb-6 leading-relaxed italic">
                      "{testimonial.content}"
                    </p>
                  </div>
                  <div className="pt-4 border-t">
                    <div className="font-semibold text-sm">{testimonial.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {testimonial.role}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 px-6 bg-card border-t">
        <div className="container mx-auto max-w-4xl text-center">
          <h2 className="text-3xl md:text-5xl font-bold mb-4 tracking-tight">
            Ready to Build With Intention?
          </h2>
          <p className="text-muted-foreground mb-8 max-w-xl mx-auto text-base">
            Join the community of developers and mentors accelerating their technical careers through direct collaboration.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Button 
              size="lg" 
              onClick={onGetStarted}
              className="text-base px-8 py-6 font-medium"
            >
              Start Free • Open Source
              <ArrowRight className="w-5 h-5 ml-2" />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-4">
            Free to use • No credit card required • Community driven
          </p>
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
              <a href="https://github.com/RealSaake/SkillBridge" target="_blank" rel="noopener noreferrer" className="hover:text-foreground transition-colors">Source Code</a>
              <span className="hover:text-foreground transition-colors">Privacy</span>
              <span className="hover:text-foreground transition-colors">Terms</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
