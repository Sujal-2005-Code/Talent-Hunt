'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowUpRight, CheckCircle2, Eye, EyeOff, Globe, Lock } from 'lucide-react';
import { useAuth } from '@/components/auth/auth-provider';
import { ProfileMediaUploader } from '@/components/media/profile-media-uploader';
import { AchievementsManager } from '@/components/profiles/achievements-manager';
import { PublicCreatorProfileView } from '@/components/profiles/public-creator-profile-view';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { LoadingIndicator } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { ApiError } from '@/lib/errors';
import { fetchMediaCapabilities, type MediaCapabilitiesData } from '@/lib/media-upload';
import { fetchMyProfile, type MyProfileData, patchMyProfile } from '@/lib/my-profile';
import { getInitials, type TalentExperienceLevel } from '@/lib/public-profiles';
import {
  EXPERIENCE_LEVELS,
  extractZodFieldErrors,
  profileBasicSettingsSchema,
  profileTalentSettingsSchema,
} from '@/lib/validations/profile-settings';

function toggleId(list: readonly string[], id: string): string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

export function ProfileSettingsManager() {
  const { refreshSession } = useAuth();

  const [data, setData] = React.useState<MyProfileData | null>(null);
  const [mediaCapabilities, setMediaCapabilities] = React.useState<MediaCapabilitiesData | null>(
    null,
  );
  const [isLoading, setIsLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  // Basic Information state
  const [displayName, setDisplayName] = React.useState('');
  const [username, setUsername] = React.useState('');
  const [bio, setBio] = React.useState('');
  const [country, setCountry] = React.useState('');
  const [stateRegion, setStateRegion] = React.useState('');
  const [city, setCity] = React.useState('');
  const [websiteUrl, setWebsiteUrl] = React.useState('');
  const [basicErrors, setBasicErrors] = React.useState<Record<string, string>>({});
  const [basicStatus, setBasicStatus] = React.useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [isSavingBasic, setIsSavingBasic] = React.useState(false);

  // Talent & Skills state
  const [primaryCategoryId, setPrimaryCategoryId] = React.useState('');
  const [additionalCategoryIds, setAdditionalCategoryIds] = React.useState<string[]>([]);
  const [skillIds, setSkillIds] = React.useState<string[]>([]);
  const [experienceLevel, setExperienceLevel] =
    React.useState<TalentExperienceLevel>('INTERMEDIATE');
  const [yearsExperience, setYearsExperience] = React.useState('');
  const [introduction, setIntroduction] = React.useState('');
  const [showcaseInterests, setShowcaseInterests] = React.useState<string[]>([]);
  const [talentErrors, setTalentErrors] = React.useState<Record<string, string>>({});
  const [talentStatus, setTalentStatus] = React.useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [isSavingTalent, setIsSavingTalent] = React.useState(false);

  // Visibility state
  const [visibilityStatus, setVisibilityStatus] = React.useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [isSavingVisibility, setIsSavingVisibility] = React.useState(false);
  const [confirmPublicOpen, setConfirmPublicOpen] = React.useState(false);

  const hydrateFromResponse = React.useCallback((next: MyProfileData) => {
    setData(next);
    setDisplayName(next.profile.displayName ?? '');
    setUsername(next.profile.username ?? '');
    setBio(next.profile.bio ?? '');
    setCountry(next.profile.country ?? '');
    setStateRegion(next.profile.stateRegion ?? '');
    setCity(next.profile.city ?? '');
    setWebsiteUrl(next.profile.websiteUrl ?? '');

    setPrimaryCategoryId(next.talent.primaryCategoryId ?? '');
    setAdditionalCategoryIds(next.talent.additionalCategoryIds);
    setSkillIds(next.talent.skillIds);
    setExperienceLevel(next.talent.experienceLevel ?? 'INTERMEDIATE');
    setYearsExperience(
      next.talent.yearsExperience !== null && next.talent.yearsExperience !== undefined
        ? String(next.talent.yearsExperience)
        : '',
    );
    setIntroduction(next.talent.introduction ?? '');
    setShowcaseInterests(next.talent.showcaseInterests);
  }, []);

  const loadProfile = React.useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const response = await fetchMyProfile();
      hydrateFromResponse(response);
    } catch (error) {
      setLoadError(
        error instanceof ApiError
          ? error.message
          : 'Unable to load your profile settings right now.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [hydrateFromResponse]);

  React.useEffect(() => {
    let active = true;

    void Promise.all([fetchMyProfile(), fetchMediaCapabilities().catch(() => null)])
      .then(([profileResponse, capabilitiesResponse]) => {
        if (!active) return;
        hydrateFromResponse(profileResponse);
        if (capabilitiesResponse) {
          setMediaCapabilities(capabilitiesResponse);
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(
          error instanceof ApiError
            ? error.message
            : 'Unable to load your profile settings right now.',
        );
      })
      .finally(() => {
        if (!active) return;
        setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [hydrateFromResponse]);

  const handleSaveBasic = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBasicErrors({});
    setBasicStatus(null);

    const parsed = profileBasicSettingsSchema.safeParse({
      displayName,
      username,
      bio,
      country,
      stateRegion,
      city,
      websiteUrl,
    });

    if (!parsed.success) {
      setBasicErrors(extractZodFieldErrors(parsed.error));
      return;
    }

    setIsSavingBasic(true);
    try {
      const updated = await patchMyProfile({
        displayName: parsed.data.displayName,
        username: parsed.data.username,
        bio: parsed.data.bio ? parsed.data.bio : null,
        country: parsed.data.country,
        stateRegion: parsed.data.stateRegion ? parsed.data.stateRegion : null,
        city: parsed.data.city ? parsed.data.city : null,
        websiteUrl: parsed.data.websiteUrl ? parsed.data.websiteUrl : null,
      });
      hydrateFromResponse(updated);
      await refreshSession();
      setBasicStatus({
        type: 'success',
        message: 'Basic profile information updated.',
      });
    } catch (error) {
      setBasicStatus({
        type: 'error',
        message:
          error instanceof ApiError
            ? error.message
            : 'Unable to save basic profile information right now.',
      });
    } finally {
      setIsSavingBasic(false);
    }
  };

  const handleSaveTalent = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTalentErrors({});
    setTalentStatus(null);

    const parsed = profileTalentSettingsSchema.safeParse({
      primaryCategoryId,
      additionalCategoryIds: additionalCategoryIds.filter((id) => id !== primaryCategoryId),
      skillIds,
      experienceLevel,
      yearsExperience,
      introduction,
      showcaseInterests,
    });

    if (!parsed.success) {
      setTalentErrors(extractZodFieldErrors(parsed.error));
      return;
    }

    setIsSavingTalent(true);
    try {
      const updated = await patchMyProfile({
        primaryCategoryId: parsed.data.primaryCategoryId,
        additionalCategoryIds: parsed.data.additionalCategoryIds,
        skillIds: parsed.data.skillIds,
        experienceLevel: parsed.data.experienceLevel,
        yearsExperience:
          parsed.data.yearsExperience === '' || parsed.data.yearsExperience === undefined
            ? null
            : parsed.data.yearsExperience,
        introduction: parsed.data.introduction,
        showcaseInterests: parsed.data.showcaseInterests,
      });
      hydrateFromResponse(updated);
      setTalentStatus({
        type: 'success',
        message: 'Talent categories, skills, and introduction updated.',
      });
    } catch (error) {
      setTalentStatus({
        type: 'error',
        message:
          error instanceof ApiError ? error.message : 'Unable to save talent details right now.',
      });
    } finally {
      setIsSavingTalent(false);
    }
  };

  const applyVisibilityChange = async (nextVisibility: 'PRIVATE' | 'PUBLIC') => {
    setVisibilityStatus(null);
    setIsSavingVisibility(true);
    try {
      const updated = await patchMyProfile({ visibility: nextVisibility });
      hydrateFromResponse(updated);
      setConfirmPublicOpen(false);
      setVisibilityStatus({
        type: 'success',
        message:
          nextVisibility === 'PUBLIC'
            ? `Your creator profile is now public at /u/${updated.profile.username}.`
            : 'Your creator profile is now private. Public links return unavailable (404).',
      });
    } catch (error) {
      setConfirmPublicOpen(false);
      setVisibilityStatus({
        type: 'error',
        message: error instanceof ApiError ? error.message : 'Unable to update profile visibility.',
      });
    } finally {
      setIsSavingVisibility(false);
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-14">
          <LoadingIndicator showLabel label="Loading profile settings..." />
        </CardContent>
      </Card>
    );
  }

  if (loadError || !data) {
    return (
      <ErrorState
        title="Could not load profile settings"
        message={loadError ?? 'Profile data is unavailable right now.'}
        onRetry={() => void loadProfile()}
      />
    );
  }

  const isPublic = data.profile.visibility === 'PUBLIC';
  const publicUrlPath = data.eligibility.publicProfilePath;
  const savedDisplayName = data.profile.displayName ?? 'Creator';
  const savedUsername = data.profile.username;

  return (
    <div className="space-y-8">
      {/* Header & Visibility Summary */}
      <header className="rounded-lg border border-border bg-card p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <Avatar className="h-16 w-16 shrink-0 border border-border bg-muted">
              {data.profile.avatarUrl ? (
                <AvatarImage
                  src={data.profile.avatarUrl}
                  alt={savedDisplayName}
                  className="talent-media object-cover"
                />
              ) : null}
              <AvatarFallback className="text-base font-semibold text-foreground">
                {getInitials(savedDisplayName)}
              </AvatarFallback>
            </Avatar>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="th-h2">Profile Settings</h1>
                <Badge variant={isPublic ? 'default' : 'secondary'}>
                  {isPublic ? 'Public Profile' : 'Private Profile'}
                </Badge>
              </div>
              <p className="th-body-sm">
                {savedUsername ? `@${savedUsername}` : 'No username set yet'} · Manage your creator
                identity, talent focus, and public visibility.
              </p>
              <p className="th-caption text-muted-foreground">
                Uploaded profile photos and covers preserve their original natural colours.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button asChild variant="outline" size="sm">
              <Link href="/settings/portfolio">Manage Portfolio</Link>
            </Button>
            {publicUrlPath ? (
              <Button asChild variant="outline" size="sm">
                <Link href={publicUrlPath}>
                  <Globe className="h-4 w-4" aria-hidden="true" />
                  <span>View Public Profile</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <Badge variant="outline" className="gap-1.5 px-3 py-1.5">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Public page hidden</span>
              </Badge>
            )}
          </div>
        </div>

        <nav
          aria-label="Profile settings sections"
          className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4"
        >
          <Button asChild variant="ghost" size="sm">
            <a href="#profile-media">Media</a>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <a href="#basic-info">1. Basic Information</a>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <a href="#talent-skills">2. Talent &amp; Skills</a>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <a href="#profile-visibility">3. Visibility</a>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <a href="#achievements-recognition">4. Achievements &amp; Badges</a>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <a href="#public-preview">5. Public Preview</a>
          </Button>
        </nav>
      </header>

      {/* Profile Media: Avatar & Cover */}
      <section id="profile-media" aria-labelledby="profile-media-heading">
        <Card className="bg-background">
          <CardHeader>
            <CardTitle id="profile-media-heading">Profile Photo &amp; Cover Image</CardTitle>
            <CardDescription>
              Upload or replace your natural-colour creator avatar and wide cover image.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <ProfileMediaUploader
              category="PROFILE_AVATAR"
              title="Profile Photo"
              description="Square headshot or creator portrait"
              currentUrl={data.profile.avatarUrl}
              currentAssetId={data.profile.avatarAssetId}
              fallbackInitials={getInitials(savedDisplayName)}
              capabilities={mediaCapabilities}
              onSuccess={async () => {
                const updated = await fetchMyProfile();
                hydrateFromResponse(updated);
                await refreshSession();
              }}
            />
            <ProfileMediaUploader
              category="PROFILE_COVER"
              title="Cover Image"
              description="Wide banner shown at the top of your public profile"
              currentUrl={data.profile.coverUrl}
              currentAssetId={data.profile.coverAssetId}
              capabilities={mediaCapabilities}
              onSuccess={async () => {
                const updated = await fetchMyProfile();
                hydrateFromResponse(updated);
              }}
            />
          </CardContent>
        </Card>
      </section>

      {/* 1. Basic Information */}
      <section id="basic-info" aria-labelledby="basic-info-heading">
        <Card className="bg-background">
          <CardHeader>
            <CardTitle id="basic-info-heading">1. Basic Information</CardTitle>
            <CardDescription>
              Update your creator name, public handle, location, short bio, and website link.
            </CardDescription>
          </CardHeader>
          <form onSubmit={handleSaveBasic} noValidate>
            <CardContent className="space-y-5">
              {basicStatus ? (
                <div
                  role={basicStatus.type === 'error' ? 'alert' : 'status'}
                  className="flex items-start gap-2.5 rounded-md border border-border bg-card px-4 py-3 text-sm text-foreground"
                >
                  {basicStatus.type === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : null}
                  <span>{basicStatus.message}</span>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="settings-display-name"
                    className="text-sm font-medium text-foreground"
                  >
                    Display Name
                  </label>
                  <Input
                    id="settings-display-name"
                    name="displayName"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    aria-invalid={Boolean(basicErrors.displayName)}
                    disabled={isSavingBasic}
                  />
                  {basicErrors.displayName ? (
                    <p className="text-xs font-medium text-foreground">{basicErrors.displayName}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="settings-username"
                    className="text-sm font-medium text-foreground"
                  >
                    Username
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-muted-foreground">@</span>
                    <Input
                      id="settings-username"
                      name="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      aria-invalid={Boolean(basicErrors.username)}
                      disabled={isSavingBasic}
                    />
                  </div>
                  <p className="th-caption">
                    Lowercase letters, numbers, and underscores only. Changing your username updates
                    your `/u/[username]` URL immediately.
                  </p>
                  {basicErrors.username ? (
                    <p className="text-xs font-medium text-foreground">{basicErrors.username}</p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="settings-bio" className="text-sm font-medium text-foreground">
                    Short Biography
                  </label>
                  <span className="th-caption">{bio.length}/500</span>
                </div>
                <Textarea
                  id="settings-bio"
                  name="bio"
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Describe your creative focus in one or two sentences."
                  aria-invalid={Boolean(basicErrors.bio)}
                  disabled={isSavingBasic}
                />
                {basicErrors.bio ? (
                  <p className="text-xs font-medium text-foreground">{basicErrors.bio}</p>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label htmlFor="settings-country" className="text-sm font-medium text-foreground">
                    Country
                  </label>
                  <Input
                    id="settings-country"
                    name="country"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    aria-invalid={Boolean(basicErrors.country)}
                    disabled={isSavingBasic}
                  />
                  {basicErrors.country ? (
                    <p className="text-xs font-medium text-foreground">{basicErrors.country}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="settings-state" className="text-sm font-medium text-foreground">
                    State / Region
                  </label>
                  <Input
                    id="settings-state"
                    name="stateRegion"
                    value={stateRegion}
                    onChange={(e) => setStateRegion(e.target.value)}
                    aria-invalid={Boolean(basicErrors.stateRegion)}
                    disabled={isSavingBasic}
                  />
                  {basicErrors.stateRegion ? (
                    <p className="text-xs font-medium text-foreground">{basicErrors.stateRegion}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="settings-city" className="text-sm font-medium text-foreground">
                    City
                  </label>
                  <Input
                    id="settings-city"
                    name="city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    aria-invalid={Boolean(basicErrors.city)}
                    disabled={isSavingBasic}
                  />
                  {basicErrors.city ? (
                    <p className="text-xs font-medium text-foreground">{basicErrors.city}</p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="settings-website" className="text-sm font-medium text-foreground">
                  Website or Portfolio URL
                </label>
                <Input
                  id="settings-website"
                  name="websiteUrl"
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://your-portfolio.example.com"
                  aria-invalid={Boolean(basicErrors.websiteUrl)}
                  disabled={isSavingBasic}
                />
                {basicErrors.websiteUrl ? (
                  <p className="text-xs font-medium text-foreground">{basicErrors.websiteUrl}</p>
                ) : null}
              </div>
            </CardContent>
            <CardFooter className="justify-end border-t border-border pt-5">
              <Button type="submit" disabled={isSavingBasic}>
                {isSavingBasic ? 'Saving Basic Information...' : 'Save Basic Information'}
              </Button>
            </CardFooter>
          </form>
        </Card>
      </section>

      {/* 2. Talent & Skills */}
      <section id="talent-skills" aria-labelledby="talent-skills-heading">
        <Card className="bg-background">
          <CardHeader>
            <CardTitle id="talent-skills-heading">2. Talent &amp; Skills</CardTitle>
            <CardDescription>
              Keep your primary discipline, secondary categories, skills, experience level, and
              creator introduction up to date.
            </CardDescription>
          </CardHeader>
          <form onSubmit={handleSaveTalent} noValidate>
            <CardContent className="space-y-6">
              {talentStatus ? (
                <div
                  role={talentStatus.type === 'error' ? 'alert' : 'status'}
                  className="flex items-start gap-2.5 rounded-md border border-border bg-card px-4 py-3 text-sm text-foreground"
                >
                  {talentStatus.type === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : null}
                  <span>{talentStatus.message}</span>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="settings-primary-category"
                    className="text-sm font-medium text-foreground"
                  >
                    Primary Talent Category
                  </label>
                  <select
                    id="settings-primary-category"
                    name="primaryCategoryId"
                    value={primaryCategoryId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setPrimaryCategoryId(nextId);
                      setAdditionalCategoryIds((prev) => prev.filter((id) => id !== nextId));
                    }}
                    disabled={isSavingTalent}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    <option value="">Select category</option>
                    {data.catalog.categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                  {talentErrors.primaryCategoryId ? (
                    <p className="text-xs font-medium text-foreground">
                      {talentErrors.primaryCategoryId}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="settings-experience-level"
                    className="text-sm font-medium text-foreground"
                  >
                    Experience Level
                  </label>
                  <select
                    id="settings-experience-level"
                    name="experienceLevel"
                    value={experienceLevel}
                    onChange={(e) => setExperienceLevel(e.target.value as TalentExperienceLevel)}
                    disabled={isSavingTalent}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    {EXPERIENCE_LEVELS.map((level) => (
                      <option key={level.value} value={level.value}>
                        {level.label}
                      </option>
                    ))}
                  </select>
                  {talentErrors.experienceLevel ? (
                    <p className="text-xs font-medium text-foreground">
                      {talentErrors.experienceLevel}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="settings-years-experience"
                    className="text-sm font-medium text-foreground"
                  >
                    Years of Experience (Optional)
                  </label>
                  <Input
                    id="settings-years-experience"
                    name="yearsExperience"
                    type="number"
                    min={0}
                    max={80}
                    value={yearsExperience}
                    onChange={(e) => setYearsExperience(e.target.value)}
                    disabled={isSavingTalent}
                  />
                  {talentErrors.yearsExperience ? (
                    <p className="text-xs font-medium text-foreground">
                      {talentErrors.yearsExperience}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">
                  Additional Categories (Optional, up to 10)
                </p>
                <div className="flex flex-wrap gap-2">
                  {data.catalog.categories
                    .filter((cat) => cat.id !== primaryCategoryId)
                    .map((cat) => {
                      const active = additionalCategoryIds.includes(cat.id);
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          aria-pressed={active}
                          disabled={isSavingTalent}
                          onClick={() => setAdditionalCategoryIds((prev) => toggleId(prev, cat.id))}
                          className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            active
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-muted text-foreground hover:bg-card'
                          }`}
                        >
                          {cat.name}
                        </button>
                      );
                    })}
                </div>
                {talentErrors.additionalCategoryIds ? (
                  <p className="text-xs font-medium text-foreground">
                    {talentErrors.additionalCategoryIds}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">Skills (Select 1 to 30)</p>
                <div className="flex flex-wrap gap-2">
                  {data.catalog.skills.map((skill) => {
                    const active = skillIds.includes(skill.id);
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        aria-pressed={active}
                        disabled={isSavingTalent}
                        onClick={() => setSkillIds((prev) => toggleId(prev, skill.id))}
                        className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          active
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-muted text-foreground hover:bg-card'
                        }`}
                      >
                        {skill.name}
                      </button>
                    );
                  })}
                </div>
                {talentErrors.skillIds ? (
                  <p className="text-xs font-medium text-foreground">{talentErrors.skillIds}</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">Showcase Focus (Optional)</p>
                <div className="flex flex-wrap gap-2">
                  {data.catalog.showcaseInterests.map((interest) => {
                    const active = showcaseInterests.includes(interest);
                    return (
                      <button
                        key={interest}
                        type="button"
                        aria-pressed={active}
                        disabled={isSavingTalent}
                        onClick={() => setShowcaseInterests((prev) => toggleId(prev, interest))}
                        className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          active
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-muted text-foreground hover:bg-card'
                        }`}
                      >
                        {interest}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="settings-introduction"
                    className="text-sm font-medium text-foreground"
                  >
                    Creator Introduction
                  </label>
                  <span className="th-caption">{introduction.length}/1000</span>
                </div>
                <Textarea
                  id="settings-introduction"
                  name="introduction"
                  rows={4}
                  value={introduction}
                  onChange={(e) => setIntroduction(e.target.value)}
                  aria-invalid={Boolean(talentErrors.introduction)}
                  disabled={isSavingTalent}
                />
                {talentErrors.introduction ? (
                  <p className="text-xs font-medium text-foreground">{talentErrors.introduction}</p>
                ) : null}
              </div>
            </CardContent>
            <CardFooter className="justify-end border-t border-border pt-5">
              <Button type="submit" disabled={isSavingTalent}>
                {isSavingTalent ? 'Saving Talent & Skills...' : 'Save Talent & Skills'}
              </Button>
            </CardFooter>
          </form>
        </Card>
      </section>

      {/* 3. Profile Visibility */}
      <section id="profile-visibility" aria-labelledby="visibility-heading">
        <Card className="bg-background">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle id="visibility-heading">3. Profile Visibility</CardTitle>
                <CardDescription>
                  Control whether your creator profile is publicly accessible via{' '}
                  {savedUsername ? `/u/${savedUsername}` : 'your public profile link'}.
                </CardDescription>
              </div>
              <Badge variant={isPublic ? 'default' : 'secondary'}>
                Current: {isPublic ? 'PUBLIC' : 'PRIVATE'}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            {visibilityStatus ? (
              <div
                role={visibilityStatus.type === 'error' ? 'alert' : 'status'}
                className="flex items-start gap-2.5 rounded-md border border-border bg-card px-4 py-3 text-sm text-foreground"
              >
                <span>{visibilityStatus.message}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div
                className={`rounded-lg border p-5 ${
                  !isPublic ? 'border-primary bg-card' : 'border-border bg-background'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 font-medium text-foreground">
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                    <span>Private (Default)</span>
                  </div>
                  {!isPublic ? <Badge variant="default">Active</Badge> : null}
                </div>
                <p className="th-body-sm mt-2">
                  Your profile is hidden from public visitors and search. Requests to{' '}
                  {savedUsername ? `/u/${savedUsername}` : 'your public URL'} immediately return
                  unavailable (404).
                </p>
                <div className="mt-4">
                  <Button
                    type="button"
                    variant={!isPublic ? 'secondary' : 'default'}
                    size="sm"
                    disabled={!isPublic || isSavingVisibility}
                    onClick={() => void applyVisibilityChange('PRIVATE')}
                  >
                    {isSavingVisibility && isPublic
                      ? 'Switching to Private...'
                      : 'Switch to Private'}
                  </Button>
                </div>
              </div>

              <div
                className={`rounded-lg border p-5 ${
                  isPublic ? 'border-primary bg-card' : 'border-border bg-background'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 font-medium text-foreground">
                    <Eye className="h-4 w-4" aria-hidden="true" />
                    <span>Public</span>
                  </div>
                  {isPublic ? <Badge variant="default">Active</Badge> : null}
                </div>
                <p className="th-body-sm mt-2">
                  Visitors can view your display name, `@username`, location, bio, categories,
                  skills, introduction, and website URL. Your email address and account settings
                  stay private.
                </p>
                <div className="mt-4">
                  <Button
                    type="button"
                    variant={isPublic ? 'secondary' : 'default'}
                    size="sm"
                    disabled={
                      isPublic || isSavingVisibility || !data.eligibility.isEligibleForPublic
                    }
                    onClick={() => setConfirmPublicOpen(true)}
                  >
                    Make Profile Public
                  </Button>
                </div>
              </div>
            </div>

            {!data.eligibility.isEligibleForPublic ? (
              <div
                role="alert"
                className="rounded-md border border-border bg-muted px-4 py-3 text-sm text-foreground"
              >
                <p className="font-medium">
                  Complete these requirements before making your profile public:
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                  {data.eligibility.missingRequirements.map((req) => (
                    <li key={req}>{req}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </section>

      {/* Public Confirmation Dialog */}
      <Dialog open={confirmPublicOpen} onOpenChange={setConfirmPublicOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Make your creator profile public?</DialogTitle>
            <DialogDescription>
              Anyone with the link{' '}
              <span className="font-medium text-foreground">
                {savedUsername ? `/u/${savedUsername}` : 'to your profile'}
              </span>{' '}
              will be able to view your creator name, `@username`, location, biography, talent
              categories, skills, introduction, and external website URL.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-md border border-border bg-card px-4 py-3 text-xs text-muted-foreground">
            Your email address, login credentials, and account settings remain strictly private and
            are never included on public profile pages.
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSavingVisibility}
              onClick={() => setConfirmPublicOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isSavingVisibility}
              onClick={() => void applyVisibilityChange('PUBLIC')}
            >
              {isSavingVisibility ? 'Publishing...' : 'Confirm & Make Public'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 4. Achievements, Recognition & Platform Badges */}
      <section
        id="achievements-recognition"
        aria-labelledby="achievements-recognition-heading"
        className="space-y-4"
      >
        <div>
          <h2 id="achievements-recognition-heading" className="th-h2">
            4. Achievements &amp; Recognition
          </h2>
          <p className="th-body-sm">
            Manage awards, certificates, verification submissions, and view your official Talent
            Hunt recognition badges.
          </p>
        </div>

        <AchievementsManager
          initialAchievements={data.achievements}
          initialEarnedBadges={data.earnedBadges}
          initialAvailableBadges={data.availableBadges}
          mediaCapabilities={mediaCapabilities}
          onAchievementsUpdated={() => void loadProfile()}
        />
      </section>

      {/* 5. Public Profile Preview */}
      <section id="public-preview" aria-labelledby="public-preview-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="public-preview-heading" className="th-h2">
              5. Public Profile Preview
            </h2>
            <p className="th-body-sm">
              {isPublic && publicUrlPath
                ? `Live now at ${publicUrlPath}. Save changes above to refresh this preview.`
                : 'Preview how your saved profile will appear when set to Public.'}
            </p>
          </div>
          {publicUrlPath ? (
            <Button asChild variant="default" size="sm">
              <Link href={publicUrlPath}>
                <span>Open Public Page</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
          ) : null}
        </div>

        <div className="rounded-lg border border-border bg-card p-2 sm:p-4">
          {data.preview ? (
            <PublicCreatorProfileView profile={data.preview} asContainer />
          ) : (
            <EmptyState
              title="Preview not ready yet"
              description="Save your display name, username, and creator introduction to generate your public profile preview."
            />
          )}
        </div>
      </section>
    </div>
  );
}
