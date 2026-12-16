import Link from 'next/link';
import { ArrowRight, Award, Briefcase, Compass, Layers, ShieldCheck, Trophy } from 'lucide-react';
import { TalentMedia } from '@/components/media/talent-media';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const SHOWCASE_ITEMS = [
  {
    title: 'Performing Arts & Dance',
    category: 'Performing Arts',
    description:
      'Stage choreography, classical and contemporary movement captured without distracting colour overlays.',
    src: '/showcase/performing-arts.svg',
    alt: 'Chromatic stage light artwork representing performing arts and dance',
    aspectRatio: '4:3' as const,
  },
  {
    title: 'Singing & Music',
    category: 'Music',
    description:
      'Original vocal sessions, acoustic performances, and instrumental reels presented with crisp audio-video clarity.',
    src: '/showcase/music-vocals.svg',
    alt: 'Warm acoustic wave composition representing singing and music',
    aspectRatio: '4:3' as const,
  },
  {
    title: 'Visual Art & Painting',
    category: 'Visual Arts',
    description:
      'Gallery-grade canvases, illustrations, and photography portfolios retaining every original pigment and tone.',
    src: '/showcase/visual-art.svg',
    alt: 'Vibrant geometric canvas composition representing visual art and painting',
    aspectRatio: '4:3' as const,
  },
  {
    title: 'Sports & Athletics',
    category: 'Sports',
    description:
      'High-energy athletic reels, form breakdowns, and tournament highlights framed inside a calm monochrome feed.',
    src: '/showcase/sports-motion.svg',
    alt: 'Dynamic emerald and cobalt track arcs representing sports and motion',
    aspectRatio: '4:3' as const,
  },
] as const;

const CATEGORY_GROUPS = [
  {
    id: 'performing',
    label: 'Performing Arts',
    summary: 'Live movement, vocal artistry, theatre, and stage expression.',
    tags: [
      'Contemporary Dance',
      'Classical Vocal',
      'Instrumental Music',
      'Theatre & Acting',
      'Spoken Word',
      'Choreography',
    ],
  },
  {
    id: 'visual',
    label: 'Visual & Digital',
    summary: 'Fine arts, editorial photography, film, and digital craft.',
    tags: [
      'Painting & Fine Art',
      'Editorial Photography',
      'Short Film',
      'Illustration',
      '3D & Motion Design',
      'Sculpture',
    ],
  },
  {
    id: 'sports',
    label: 'Sports & Athletics',
    summary: 'Competitive athletics, freestyle discipline, and physical craft.',
    tags: [
      'Track & Field',
      'Football & Court Sports',
      'Gymnastics',
      'Martial Arts',
      'Skate & Freestyle',
      'Endurance Training',
    ],
  },
] as const;

const ARENA_PILLARS = [
  {
    icon: Compass,
    title: 'Open Registration',
    description:
      'Clear competition rules, transparent eligibility windows, and direct submission from your talent portfolio.',
  },
  {
    icon: ShieldCheck,
    title: 'Structured Judging',
    description:
      'Domain experts score entries against published evaluation criteria rather than opaque popularity algorithms.',
  },
  {
    icon: Trophy,
    title: 'Official Results',
    description:
      'Deterministic score aggregation, public leaderboards, and permanent recognition across category championships.',
  },
  {
    icon: Award,
    title: 'Verifiable Certificates',
    description:
      'Digital winner and finalist credentials linked directly to creator profiles and public verification records.',
  },
] as const;

const OPPORTUNITY_TYPES = [
  {
    title: 'Auditions & Casting',
    tag: 'Stage & Screen',
    description:
      'Direct calls from production houses, dance companies, and directors reviewing verified portfolios.',
  },
  {
    title: 'Full-Time & Studio Roles',
    tag: 'Jobs',
    description:
      'Long-term creative, athletic coaching, and resident artist positions with verified organizations.',
  },
  {
    title: 'Internships & Residencies',
    tag: 'Emerging Talent',
    description:
      'Mentored fellowships, training academies, and early-career placements across creative disciplines.',
  },
  {
    title: 'Freelance Commissions',
    tag: 'Projects',
    description:
      'Short-term performances, photography assignments, and custom visual art commissions.',
  },
] as const;

export default function HomePage() {
  return (
    <main>
      {/* Hero Section */}
      <section className="border-b border-border bg-background">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-12 lg:items-center">
          <div className="space-y-6 lg:col-span-6">
            <p className="th-overline">Talent Hunt · Monochrome Gallery</p>
            <h1 className="th-display sm:text-5xl">Discover. Showcase. Get Recognized.</h1>
            <p className="th-body-sm max-w-xl text-base">
              A focused, distraction-free platform where creators showcase natural-colour work,
              compete fairly in Talent Arena, earn verifiable recognition, and connect with real
              opportunities.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button size="lg" asChild>
                <Link href="/#discover">
                  Explore Showcase
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              <Button variant="outline" size="lg" asChild>
                <Link href="/#arena">Talent Arena</Link>
              </Button>
            </div>
            <div className="grid grid-cols-3 gap-4 border-t border-border pt-6">
              <div>
                <p className="text-sm font-semibold text-foreground">Portfolios</p>
                <p className="th-caption mt-0.5">Natural-colour media</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Talent Arena</p>
                <p className="th-caption mt-0.5">Rubric-based judging</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Opportunities</p>
                <p className="th-caption mt-0.5">Auditions &amp; roles</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:col-span-6">
            <TalentMedia
              type="image"
              src="/showcase/performing-arts.svg"
              alt="Stage performance colour study"
              aspectRatio="4:5"
              priority
              caption="Performing Arts"
            />
            <div className="space-y-4 pt-6 sm:pt-10">
              <TalentMedia
                type="image"
                src="/showcase/visual-art.svg"
                alt="Visual art canvas colour study"
                aspectRatio="1:1"
                priority
                caption="Visual Art"
              />
              <Card className="p-4">
                <p className="th-caption">Design Principle</p>
                <p className="mt-1 text-sm font-medium text-foreground">
                  Black &amp; white interface chrome. Unfiltered natural-colour talent.
                </p>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* Curated Showcase Section */}
      <section
        id="discover"
        className="scroll-mt-20 border-b border-border bg-background py-16 md:py-20"
      >
        <div className="mx-auto max-w-6xl space-y-10 px-4 sm:px-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="space-y-2">
              <p className="th-overline">Curated Showcase</p>
              <h2 className="th-h1">Built for creative clarity</h2>
            </div>
            <p className="th-body-sm max-w-md">
              Every photograph, painting, and performance reel retains its original palette inside a
              restrained monochrome frame.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            {SHOWCASE_ITEMS.map((item) => (
              <Card key={item.title} className="overflow-hidden">
                <div className="p-4 pb-0">
                  <TalentMedia
                    type="image"
                    src={item.src}
                    alt={item.alt}
                    aspectRatio={item.aspectRatio}
                  />
                </div>
                <CardHeader className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>{item.title}</CardTitle>
                    <Badge variant="outline">{item.category}</Badge>
                  </div>
                  <CardDescription>{item.description}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Talent Categories Explorer */}
      <section
        id="categories"
        className="scroll-mt-20 border-b border-border bg-card py-16 md:py-20"
      >
        <div className="mx-auto max-w-6xl space-y-8 px-4 sm:px-6">
          <div className="space-y-2">
            <p className="th-overline">Talent Categories</p>
            <h2 className="th-h1">Structured skill discovery</h2>
            <p className="th-body-sm max-w-2xl">
              Browse creators by verified discipline and specialization instead of noisy trend
              feeds.
            </p>
          </div>

          <Tabs defaultValue="performing" className="w-full">
            <TabsList className="h-auto flex-wrap justify-start gap-1">
              {CATEGORY_GROUPS.map((group) => (
                <TabsTrigger key={group.id} value={group.id}>
                  {group.label}
                </TabsTrigger>
              ))}
            </TabsList>

            {CATEGORY_GROUPS.map((group) => (
              <TabsContent key={group.id} value={group.id}>
                <Card className="bg-background">
                  <CardHeader>
                    <CardTitle>{group.label}</CardTitle>
                    <CardDescription>{group.summary}</CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap gap-2">
                    {group.tags.map((tag) => (
                      <Badge key={tag} variant="secondary">
                        {tag}
                      </Badge>
                    ))}
                  </CardContent>
                </Card>
              </TabsContent>
            ))}
          </Tabs>
        </div>
      </section>

      {/* Talent Arena Section */}
      <section
        id="arena"
        className="scroll-mt-20 border-b border-border bg-background py-16 md:py-20"
      >
        <div className="mx-auto max-w-6xl space-y-10 px-4 sm:px-6">
          <div className="space-y-2">
            <p className="th-overline">Talent Arena</p>
            <h2 className="th-h1">Fair, transparent online competitions</h2>
            <p className="th-body-sm max-w-2xl">
              From open entry registration to rubric-backed judging and verifiable digital
              certificates, Talent Arena gives emerging talent credible recognition.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {ARENA_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <Card key={pillar.title}>
                  <CardHeader className="space-y-3">
                    <div
                      aria-hidden="true"
                      className="flex h-10 w-10 items-center justify-center rounded-md border border-border bg-background text-foreground"
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <CardTitle>{pillar.title}</CardTitle>
                    <CardDescription>{pillar.description}</CardDescription>
                  </CardHeader>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* Opportunities Marketplace Section */}
      <section
        id="opportunities"
        className="scroll-mt-20 border-b border-border bg-card py-16 md:py-20"
      >
        <div className="mx-auto max-w-6xl space-y-10 px-4 sm:px-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="space-y-2">
              <p className="th-overline">Opportunities Marketplace</p>
              <h2 className="th-h1">Direct pathways from portfolio to work</h2>
            </div>
            <div className="inline-flex items-center gap-2 text-sm text-muted-foreground">
              <Briefcase className="h-4 w-4 text-foreground" aria-hidden="true" />
              <span>Verified organizations &amp; recruiters</span>
            </div>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            {OPPORTUNITY_TYPES.map((opp) => (
              <Card key={opp.title} className="bg-background">
                <CardHeader className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>{opp.title}</CardTitle>
                    <Badge variant="outline">{opp.tag}</Badge>
                  </div>
                  <CardDescription>{opp.description}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Foundation Footer CTA */}
      <section className="bg-background py-16">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6">
          <div className="space-y-2">
            <h2 className="th-h2">Built on a strictly protected monochrome system</h2>
            <p className="th-body-sm max-w-xl">
              Inspect the foundational tokens, typography hierarchy, and accessible UI primitives
              powering Talent Hunt.
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link href="/design-system">
              <Layers className="h-4 w-4" aria-hidden="true" />
              View Design System
            </Link>
          </Button>
        </div>
      </section>
    </main>
  );
}
