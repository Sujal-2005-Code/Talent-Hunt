import Link from 'next/link';
import { PrimitivesPreview } from '@/components/design-system/primitives-preview';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { TALENT_HUNT_COLORS, TALENT_HUNT_RADII, TALENT_HUNT_TYPOGRAPHY } from '@/lib/design-tokens';

const COLOR_SWATCHES = [
  {
    name: 'White (Primary Background)',
    token: '--th-white / --background',
    hex: TALENT_HUNT_COLORS.white,
  },
  {
    name: 'Primary Text',
    token: '--th-primary-text / --foreground',
    hex: TALENT_HUNT_COLORS.primaryText,
  },
  { name: 'Black (Primary CTA)', token: '--th-black / --primary', hex: TALENT_HUNT_COLORS.black },
  {
    name: 'Secondary Text',
    token: '--th-secondary-text / --muted-foreground',
    hex: TALENT_HUNT_COLORS.secondaryText,
  },
  {
    name: 'Card Background',
    token: '--th-card-bg / --card',
    hex: TALENT_HUNT_COLORS.cardBackground,
  },
  { name: 'Border', token: '--th-border / --border', hex: TALENT_HUNT_COLORS.border },
  {
    name: 'Muted Background',
    token: '--th-muted-bg / --muted',
    hex: TALENT_HUNT_COLORS.mutedBackground,
  },
] as const;

const TYPOGRAPHY_SAMPLES = [
  { label: 'Display', className: 'th-display', spec: TALENT_HUNT_TYPOGRAPHY.scale.display },
  { label: 'Heading 1', className: 'th-h1', spec: TALENT_HUNT_TYPOGRAPHY.scale.h1 },
  { label: 'Heading 2', className: 'th-h2', spec: TALENT_HUNT_TYPOGRAPHY.scale.h2 },
  { label: 'Heading 3', className: 'th-h3', spec: TALENT_HUNT_TYPOGRAPHY.scale.h3 },
  { label: 'Body', className: 'th-body', spec: TALENT_HUNT_TYPOGRAPHY.scale.body },
  { label: 'Body Small', className: 'th-body-sm', spec: TALENT_HUNT_TYPOGRAPHY.scale.bodySm },
  { label: 'Caption', className: 'th-caption', spec: TALENT_HUNT_TYPOGRAPHY.scale.caption },
  { label: 'Overline', className: 'th-overline', spec: TALENT_HUNT_TYPOGRAPHY.scale.overline },
] as const;

export default function DesignSystemPreviewPage() {
  return (
    <main className="mx-auto max-w-5xl space-y-12 px-6 py-16">
      <header className="space-y-4 border-b border-border pb-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="th-overline">Task 1.3 &amp; 1.4 · Design System Verification</p>
          <Link href="/" className="th-body-sm underline underline-offset-4 hover:text-foreground">
            Back to Home
          </Link>
        </div>
        <h1 className="th-h1">Protected Monochrome Tokens, Typography &amp; UI Primitives</h1>
        <p className="th-body-sm max-w-2xl">
          Black-and-white interface foundation using Inter typography, restrained borders, subtle
          shadows, accessible shadcn/ui primitives, and preserved natural colours for user talent
          media (`.talent-media`).
        </p>
      </header>

      <section className="space-y-4">
        <h2 className="th-h2">Approved Colour Palette</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {COLOR_SWATCHES.map((swatch) => (
            <Card key={swatch.hex}>
              <div
                className="h-20 w-full rounded-t-lg border-b border-border"
                style={{ backgroundColor: swatch.hex }}
              />
              <CardHeader className="p-4">
                <CardTitle className="text-sm">{swatch.name}</CardTitle>
                <CardDescription className="text-xs">{swatch.hex}</CardDescription>
              </CardHeader>
              <CardContent className="px-4 pb-4 pt-0">
                <code className="th-caption block rounded bg-muted px-2 py-1">{swatch.token}</code>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="th-h2">Typography Hierarchy (Inter)</h2>
        <Card>
          <CardContent className="divide-y divide-border p-0">
            {TYPOGRAPHY_SAMPLES.map((sample) => (
              <div
                key={sample.label}
                className="flex flex-col justify-between gap-2 px-6 py-5 sm:flex-row sm:items-baseline"
              >
                <p className={sample.className}>
                  {sample.label} — Discover. Showcase. Get Recognized.
                </p>
                <span className="th-caption shrink-0">
                  {sample.spec.fontSize} / {sample.spec.lineHeight} · {sample.spec.fontWeight}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      <section className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Button Variants &amp; Radii</CardTitle>
            <CardDescription>
              Radii: sm ({TALENT_HUNT_RADII.sm}), md ({TALENT_HUNT_RADII.md}), lg (
              {TALENT_HUNT_RADII.lg})
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button type="button">Primary</Button>
            <Button type="button" variant="secondary">
              Secondary
            </Button>
            <Button type="button" variant="outline">
              Outline
            </Button>
            <Button type="button" variant="ghost">
              Ghost
            </Button>
          </CardContent>
        </Card>
      </section>

      <PrimitivesPreview />
    </main>
  );
}
