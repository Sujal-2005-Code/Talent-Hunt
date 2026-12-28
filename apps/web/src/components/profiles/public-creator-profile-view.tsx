'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Award,
  Expand,
  FolderCheck,
  FolderOpen,
  Globe,
  Layers,
  MapPin,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { TalentMedia } from '@/components/media/talent-media';
import { FollowProfileSection } from '@/components/profiles/follow-profile-section';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import {
  formatAchievementType,
  formatBadgeCategory,
  formatExperienceLevel,
  formatLocation,
  formatRecognitionDate,
  getInitials,
  isSafeHttpUrl,
  type AchievementVerificationStatusValue,
  type PublicCreatorProfile,
  type PublicPortfolioItem,
} from '@/lib/public-profiles';

function renderPublicBadgeIcon(iconKey: string) {
  switch (iconKey) {
    case 'folder-check':
      return <FolderCheck className="h-4 w-4" aria-hidden="true" />;
    case 'trophy':
      return <Trophy className="h-4 w-4" aria-hidden="true" />;
    case 'shield-check':
      return <ShieldCheck className="h-4 w-4" aria-hidden="true" />;
    case 'layers':
      return <Layers className="h-4 w-4" aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles className="h-4 w-4" aria-hidden="true" />;
    default:
      return <Award className="h-4 w-4" aria-hidden="true" />;
  }
}

function PublicVerificationTrustBadge({ status }: { status: AchievementVerificationStatusValue }) {
  if (status === 'VERIFIED') {
    return (
      <Badge variant="default" className="gap-1">
        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
        <span>Verified Achievement</span>
      </Badge>
    );
  }

  if (status === 'PENDING_REVIEW') {
    return <Badge variant="outline">Self-Reported · Pending Review</Badge>;
  }

  return <Badge variant="outline">Self-Reported (Unverified)</Badge>;
}

interface PublicCreatorProfileViewProps {
  profile: PublicCreatorProfile;
  asContainer?: boolean;
}

export function PublicCreatorProfileView({
  profile,
  asContainer = false,
}: PublicCreatorProfileViewProps) {
  const [selectedPortfolioItem, setSelectedPortfolioItem] =
    React.useState<PublicPortfolioItem | null>(null);
  const locationText = formatLocation(profile.location);
  const experienceLabel = formatExperienceLevel(profile.talent.experienceLevel);
  const safeWebsiteUrl = isSafeHttpUrl(profile.websiteUrl) ? profile.websiteUrl : null;
  const safeCoverUrl = isSafeHttpUrl(profile.coverUrl) ? profile.coverUrl : null;
  const portfolioItems = profile.portfolio.items;
  const achievementItems = profile.achievements.items;
  const officialBadges = profile.achievements.badges ?? [];
  const publicCertificates = profile.achievements.certificates ?? [];
  const hasAnyRecognition =
    achievementItems.length > 0 || officialBadges.length > 0 || publicCertificates.length > 0;
  const Wrapper = asContainer ? 'div' : 'main';

  return (
    <Wrapper
      className={
        asContainer
          ? 'mx-auto w-full max-w-5xl px-2 py-4 sm:px-4'
          : 'mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-12'
      }
    >
      {/* A. Profile Header */}
      <header
        aria-labelledby="creator-profile-heading"
        className="overflow-hidden rounded-lg border border-border bg-card"
      >
        {safeCoverUrl ? (
          <TalentMedia
            type="image"
            src={safeCoverUrl}
            alt={`${profile.displayName} cover image`}
            aspectRatio="16:9"
            className="max-h-56 rounded-none border-x-0 border-t-0"
          />
        ) : null}
        <div className="p-6 sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <Avatar className="h-24 w-24 shrink-0 border border-border bg-muted sm:h-28 sm:w-28">
                {profile.avatarUrl ? (
                  <AvatarImage
                    src={profile.avatarUrl}
                    alt={`${profile.displayName} (@${profile.username})`}
                    className="talent-media object-cover"
                  />
                ) : null}
                <AvatarFallback className="text-xl font-semibold tracking-tight text-foreground">
                  {getInitials(profile.displayName)}
                </AvatarFallback>
              </Avatar>

              <div className="space-y-2.5">
                <div className="space-y-1">
                  <h1 id="creator-profile-heading" className="th-h1">
                    {profile.displayName}
                  </h1>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">@{profile.username}</span>
                    {locationText ? (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{locationText}</span>
                      </span>
                    ) : null}
                  </div>
                </div>

                {profile.bio ? (
                  <p className="th-body max-w-2xl text-foreground">{profile.bio}</p>
                ) : null}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {profile.talent.primaryCategory ? (
                    <Badge variant="default">{profile.talent.primaryCategory.name}</Badge>
                  ) : null}
                  {profile.talent.additionalCategories.map((category) => (
                    <Badge key={category.slug} variant="secondary">
                      {category.name}
                    </Badge>
                  ))}
                </div>

                {!asContainer ? <FollowProfileSection username={profile.username} /> : null}
              </div>
            </div>

            {safeWebsiteUrl ? (
              <div className="shrink-0">
                <Button asChild variant="outline" size="sm">
                  <a href={safeWebsiteUrl} target="_blank" rel="noopener noreferrer">
                    <Globe className="h-4 w-4" aria-hidden="true" />
                    <span>Website</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* B. About & Talent Details */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section aria-labelledby="about-heading" className="lg:col-span-2">
          <Card className="h-full bg-background">
            <CardHeader>
              <CardTitle id="about-heading">About</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <p className="th-body whitespace-pre-line text-foreground">
                {profile.talent.introduction}
              </p>

              <div className="grid grid-cols-1 gap-4 border-t border-border pt-5 sm:grid-cols-2">
                <div>
                  <p className="th-caption uppercase tracking-wider text-muted-foreground">
                    Experience Level
                  </p>
                  <p className="mt-1 text-sm font-medium text-foreground">{experienceLabel}</p>
                </div>

                {profile.talent.yearsExperience !== null ? (
                  <div>
                    <p className="th-caption uppercase tracking-wider text-muted-foreground">
                      Years of Experience
                    </p>
                    <p className="mt-1 text-sm font-medium text-foreground">
                      {profile.talent.yearsExperience}{' '}
                      {profile.talent.yearsExperience === 1 ? 'year' : 'years'}
                    </p>
                  </div>
                ) : null}
              </div>

              {profile.talent.showcaseInterests.length > 0 ? (
                <div className="border-t border-border pt-5">
                  <p className="th-caption uppercase tracking-wider text-muted-foreground">
                    Showcase Focus
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {profile.talent.showcaseInterests.map((interest) => (
                      <Badge key={interest} variant="outline">
                        {interest}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </section>

        <aside aria-labelledby="skills-links-heading" className="space-y-6">
          <Card className="bg-background">
            <CardHeader>
              <CardTitle id="skills-links-heading">Skills</CardTitle>
            </CardHeader>
            <CardContent>
              {profile.talent.skills.length > 0 ? (
                <ul className="flex flex-wrap gap-2" aria-label="Creator skills">
                  {profile.talent.skills.map((skill) => (
                    <li key={skill.slug}>
                      <Badge variant="secondary">{skill.name}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="th-body-sm">No specific skills listed yet.</p>
              )}
            </CardContent>
          </Card>

          <Card className="bg-background">
            <CardHeader>
              <CardTitle>Public Links</CardTitle>
            </CardHeader>
            <CardContent>
              {safeWebsiteUrl ? (
                <a
                  href={safeWebsiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 break-all text-sm font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
                >
                  <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{safeWebsiteUrl}</span>
                </a>
              ) : (
                <p className="th-body-sm">No external public links provided.</p>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>

      {/* C. Portfolio Section */}
      <section aria-labelledby="portfolio-heading" className="mt-10 space-y-4">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 id="portfolio-heading" className="th-h2">
            Portfolio
          </h2>
          {portfolioItems.length > 0 ? (
            <span className="th-caption">
              {portfolioItems.length} {portfolioItems.length === 1 ? 'item' : 'items'}
            </span>
          ) : null}
        </div>

        {portfolioItems.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {portfolioItems.map((item) => {
              const safeMediaUrl = isSafeHttpUrl(item.mediaUrl) ? item.mediaUrl : '';
              const safeThumbnailUrl = isSafeHttpUrl(item.thumbnailUrl)
                ? item.thumbnailUrl
                : undefined;

              return (
                <Card key={item.id} className="flex flex-col overflow-hidden border-border bg-card">
                  <TalentMedia
                    type={item.mediaType === 'VIDEO' ? 'video' : 'image'}
                    src={safeMediaUrl}
                    poster={safeThumbnailUrl}
                    alt={item.title}
                    aspectRatio="4:3"
                    objectFit="contain"
                    controls={item.mediaType === 'VIDEO'}
                    className="rounded-none border-x-0 border-t-0 bg-background"
                  />
                  <CardContent className="flex flex-1 flex-col justify-between gap-3 p-4">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-medium text-foreground">{item.title}</h3>
                        {item.category ? (
                          <Badge variant="secondary" className="shrink-0">
                            {item.category.name}
                          </Badge>
                        ) : null}
                      </div>
                      {item.description ? (
                        <p className="th-body-sm line-clamp-3">{item.description}</p>
                      ) : null}
                      {item.tags.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {item.tags.map((tag) => (
                            <Badge key={tag} variant="outline">
                              #{tag}
                            </Badge>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between border-t border-border pt-3">
                      <span className="th-caption">
                        {item.mediaType === 'VIDEO' ? 'Video' : 'Image'}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedPortfolioItem(item)}
                      >
                        <Expand className="h-3.5 w-3.5" aria-hidden="true" />
                        View details
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon={<FolderOpen className="h-5 w-5" aria-hidden="true" />}
            title="No portfolio items published yet"
            description="Creator photos, videos, and project showcases will appear here once published."
          />
        )}
      </section>

      <Dialog
        open={Boolean(selectedPortfolioItem)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedPortfolioItem(null);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          {selectedPortfolioItem ? (
            <>
              <DialogHeader>
                <DialogTitle>{selectedPortfolioItem.title}</DialogTitle>
                {selectedPortfolioItem.category ? (
                  <DialogDescription>{selectedPortfolioItem.category.name}</DialogDescription>
                ) : null}
              </DialogHeader>
              <TalentMedia
                type={selectedPortfolioItem.mediaType === 'VIDEO' ? 'video' : 'image'}
                src={
                  isSafeHttpUrl(selectedPortfolioItem.mediaUrl)
                    ? selectedPortfolioItem.mediaUrl
                    : ''
                }
                poster={
                  isSafeHttpUrl(selectedPortfolioItem.thumbnailUrl)
                    ? selectedPortfolioItem.thumbnailUrl
                    : undefined
                }
                alt={selectedPortfolioItem.title}
                aspectRatio="auto"
                objectFit="contain"
                controls={selectedPortfolioItem.mediaType === 'VIDEO'}
                className="min-h-[16rem] max-h-[65vh] bg-background"
                mediaClassName="max-h-[65vh]"
              />
              {selectedPortfolioItem.description ? (
                <p className="th-body-sm whitespace-pre-line text-foreground">
                  {selectedPortfolioItem.description}
                </p>
              ) : null}
              {selectedPortfolioItem.tags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {selectedPortfolioItem.tags.map((tag) => (
                    <Badge key={tag} variant="outline">
                      #{tag}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* D. Achievements, Credentials & Platform Badges */}
      <section aria-labelledby="achievements-heading" className="mt-10 space-y-6">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 id="achievements-heading" className="th-h2">
            Achievements &amp; Recognition
          </h2>
          {hasAnyRecognition ? (
            <span className="th-caption">
              {officialBadges.length} {officialBadges.length === 1 ? 'badge' : 'badges'} ·{' '}
              {achievementItems.length}{' '}
              {achievementItems.length === 1 ? 'achievement' : 'achievements'}
              {publicCertificates.length > 0
                ? ` · ${publicCertificates.length} ${
                    publicCertificates.length === 1 ? 'certificate' : 'certificates'
                  }`
                : ''}
            </span>
          ) : null}
        </div>

        {!hasAnyRecognition ? (
          <EmptyState
            icon={<Award className="h-5 w-5" aria-hidden="true" />}
            title="No achievements recorded yet"
            description="Verified competition placements, certificates, and platform recognition will appear here."
          />
        ) : (
          <div className="space-y-6">
            {officialBadges.length > 0 ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
                    Platform-Issued Badges
                  </h3>
                  <span className="th-caption">Issued exclusively by Talent Hunt</span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {officialBadges.map((award) => (
                    <Card key={award.id} className="border-border bg-card">
                      <CardContent className="flex items-start gap-3 p-4">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-primary text-primary-foreground">
                          {renderPublicBadgeIcon(award.iconKey)}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-sm font-medium text-foreground">{award.name}</p>
                            <Badge variant="secondary">{formatBadgeCategory(award.category)}</Badge>
                          </div>
                          <p className="th-caption">{award.description}</p>
                          <p className="th-caption text-foreground">
                            Awarded {formatRecognitionDate(award.awardedAt)}
                          </p>
                          {award.relatedAchievementTitle ? (
                            <p className="th-caption">
                              Verified link: {award.relatedAchievementTitle}
                            </p>
                          ) : null}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            ) : null}

            {publicCertificates.length > 0 ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
                    Official Competition Certificates
                  </h3>
                  <span className="th-caption">Verified by Talent Hunt</span>
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {publicCertificates.map((cert) => (
                    <Card key={cert.verificationCode} className="border-border bg-card">
                      <CardContent className="flex flex-1 flex-col justify-between gap-3 p-5">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="default" className="gap-1">
                              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                              <span>Official Certificate</span>
                            </Badge>
                            <Badge variant="outline">Rank #{cert.rank}</Badge>
                            {cert.participantType === 'TEAM' ? (
                              <Badge variant="outline">TEAM</Badge>
                            ) : null}
                          </div>

                          <div>
                            <h4 className="text-base font-medium text-foreground">
                              {cert.awardTitle && cert.awardTitle.trim().length > 0
                                ? cert.awardTitle
                                : `Rank #${cert.rank} Recognition`}
                            </h4>
                            <p className="th-caption mt-0.5">{cert.competitionTitle}</p>
                            {cert.participantType === 'TEAM' && cert.teamName ? (
                              <p className="th-caption text-foreground">Team: {cert.teamName}</p>
                            ) : null}
                          </div>

                          <p className="th-caption">
                            Issued {formatRecognitionDate(cert.issuedAt)}
                          </p>
                          <p className="th-caption">
                            Code:{' '}
                            <span className="font-mono font-medium text-foreground">
                              {cert.verificationCode}
                            </span>
                          </p>
                        </div>

                        <div className="border-t border-border pt-3">
                          <Link
                            href={`/certificates/${encodeURIComponent(cert.verificationCode)}`}
                            className="inline-flex items-center gap-1 text-xs font-medium text-foreground underline underline-offset-4"
                          >
                            <span>Verify Certificate</span>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            ) : null}

            {achievementItems.length > 0 ? (
              <div className="space-y-3">
                <h3 className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
                  Creator Achievements &amp; Credentials
                </h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {achievementItems.map((item) => {
                    const safeAchievementUrl = isSafeHttpUrl(item.achievementUrl)
                      ? item.achievementUrl
                      : null;
                    const safeSupportingUrl =
                      item.supportingMedia && isSafeHttpUrl(item.supportingMedia.mediaUrl)
                        ? item.supportingMedia.mediaUrl
                        : null;
                    const safeSupportingThumb =
                      item.supportingMedia && isSafeHttpUrl(item.supportingMedia.thumbnailUrl)
                        ? item.supportingMedia.thumbnailUrl
                        : undefined;

                    return (
                      <Card
                        key={item.id}
                        className="flex flex-col overflow-hidden border-border bg-card"
                      >
                        {item.supportingMedia && safeSupportingUrl ? (
                          <TalentMedia
                            type={item.supportingMedia.mediaType === 'VIDEO' ? 'video' : 'image'}
                            src={safeSupportingUrl}
                            poster={safeSupportingThumb}
                            alt={`${item.title} supporting credential`}
                            aspectRatio="4:3"
                            objectFit="contain"
                            controls={item.supportingMedia.mediaType === 'VIDEO'}
                            className="rounded-none border-x-0 border-t-0 bg-background"
                          />
                        ) : null}
                        <CardContent className="flex flex-1 flex-col justify-between gap-3 p-5">
                          <div className="space-y-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="secondary">
                                {formatAchievementType(item.achievementType)}
                              </Badge>
                              <PublicVerificationTrustBadge status={item.verificationStatus} />
                            </div>
                            <div>
                              <h4 className="text-base font-medium text-foreground">
                                {item.title}
                              </h4>
                              <p className="th-caption mt-0.5">
                                {item.issuingOrganization} · {formatRecognitionDate(item.issueDate)}
                              </p>
                            </div>
                            {item.description ? (
                              <p className="th-body-sm whitespace-pre-line">{item.description}</p>
                            ) : null}
                            {item.verificationStatus === 'VERIFIED' && item.verifiedAt ? (
                              <p className="th-caption text-foreground">
                                Verified {formatRecognitionDate(item.verifiedAt)}
                              </p>
                            ) : null}
                          </div>

                          {safeAchievementUrl ? (
                            <div className="border-t border-border pt-3">
                              <a
                                href={safeAchievementUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-foreground underline underline-offset-4"
                              >
                                <span>Inspect External Credential</span>
                                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                              </a>
                            </div>
                          ) : null}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>

      <div className="mt-12 border-t border-border pt-6 text-center">
        <p className="th-caption text-muted-foreground">
          Discover creators and verified talent portfolios on{' '}
          <Link href="/" className="font-medium text-foreground underline underline-offset-4">
            Talent Hunt
          </Link>
          .
        </p>
      </div>
    </Wrapper>
  );
}
