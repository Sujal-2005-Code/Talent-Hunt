'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, Lock, Upload } from 'lucide-react';
import { useAuth } from '@/components/auth/auth-provider';
import { TalentMedia } from '@/components/media/talent-media';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { LoadingIndicator } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { apiFetch } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/errors';
import {
  commonOnboardingSchema,
  EXPERIENCE_LEVELS,
  ORGANIZATION_TYPES,
  recruiterIndustrySchema,
  recruiterOrgSchema,
  recruiterPurposeSchema,
  talentCategoriesSchema,
  talentIntroSchema,
  talentSkillsSchema,
} from '@/lib/validations/onboarding';
import { cn } from '@/lib/utils';
import type {
  ExperienceLevelValue,
  OnboardingCatalogData,
  OnboardingProfileData,
  OnboardingStatusData,
  OrganizationTypeValue,
  WizardStepId,
  WizardStepMeta,
} from './types';

function buildStepsForRoles(
  applicableRoles: readonly ('TALENT' | 'RECRUITER')[],
): WizardStepMeta[] {
  const steps: WizardStepMeta[] = [
    { id: 'welcome', title: 'Welcome & Account Identity', shortLabel: 'Welcome' },
    { id: 'common', title: 'Basic Profile Information', shortLabel: 'Profile' },
  ];

  if (applicableRoles.includes('TALENT')) {
    steps.push(
      { id: 'talent-categories', title: 'Select Talent Categories', shortLabel: 'Categories' },
      { id: 'talent-skills', title: 'Skills & Experience', shortLabel: 'Skills' },
      { id: 'talent-intro', title: 'Short Introduction', shortLabel: 'Introduction' },
    );
  }

  if (applicableRoles.includes('RECRUITER')) {
    steps.push(
      { id: 'recruiter-org', title: 'Organization Information', shortLabel: 'Organization' },
      { id: 'recruiter-industry', title: 'Industry & Organization Type', shortLabel: 'Industry' },
      { id: 'recruiter-purpose', title: 'Recruitment Purpose', shortLabel: 'Purpose' },
    );
  }

  steps.push({ id: 'review', title: 'Review & Complete', shortLabel: 'Review' });
  return steps;
}

function getInitialStepIndex(
  steps: readonly WizardStepMeta[],
  status: OnboardingStatusData,
): number {
  if (status.isComplete) {
    return steps.length - 1;
  }

  if (status.commonStatus === 'NOT_STARTED') {
    return 0;
  }

  if (status.nextRecommendedStep === 'common') {
    return steps.findIndex((s) => s.id === 'common');
  }
  if (status.nextRecommendedStep === 'talent') {
    const idx = steps.findIndex((s) => s.id === 'talent-categories');
    return idx >= 0 ? idx : 1;
  }
  if (status.nextRecommendedStep === 'recruiter') {
    const idx = steps.findIndex((s) => s.id === 'recruiter-org');
    return idx >= 0 ? idx : 1;
  }

  return 0;
}

export function OnboardingWizard() {
  const { status: authStatus, user, refreshSession } = useAuth();

  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [retryCounter, setRetryCounter] = React.useState(0);
  const [catalog, setCatalog] = React.useState<OnboardingCatalogData | null>(null);
  const [onboardingStatus, setOnboardingStatus] = React.useState<OnboardingStatusData | null>(null);

  const [steps, setSteps] = React.useState<WizardStepMeta[]>([]);
  const [currentStepIndex, setCurrentStepIndex] = React.useState(0);

  // Common profile state
  const [displayName, setDisplayName] = React.useState('');
  const [username, setUsername] = React.useState('');
  const [avatarUrl, setAvatarUrl] = React.useState<string | null>(null);
  const [bio, setBio] = React.useState('');
  const [country, setCountry] = React.useState('');
  const [stateRegion, setStateRegion] = React.useState('');
  const [city, setCity] = React.useState('');
  const [websiteUrl, setWebsiteUrl] = React.useState('');

  // Talent profile state
  const [primaryCategoryId, setPrimaryCategoryId] = React.useState('');
  const [additionalCategoryIds, setAdditionalCategoryIds] = React.useState<string[]>([]);
  const [skillIds, setSkillIds] = React.useState<string[]>([]);
  const [experienceLevel, setExperienceLevel] = React.useState<ExperienceLevelValue | ''>('');
  const [yearsExperience, setYearsExperience] = React.useState('');
  const [introduction, setIntroduction] = React.useState('');
  const [showcaseInterests, setShowcaseInterests] = React.useState<string[]>([]);
  const [skillQuery, setSkillQuery] = React.useState('');

  // Recruiter profile state
  const [organizationName, setOrganizationName] = React.useState('');
  const [organizationType, setOrganizationType] = React.useState<OrganizationTypeValue | ''>('');
  const [industry, setIndustry] = React.useState('');
  const [organizationWebsite, setOrganizationWebsite] = React.useState('');
  const [recruitmentPurpose, setRecruitmentPurpose] = React.useState('');
  const [organizationDescription, setOrganizationDescription] = React.useState('');
  const [location, setLocation] = React.useState('');

  // Interaction & feedback state
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [saveNotice, setSaveNotice] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = React.useState(false);
  const [avatarNotice, setAvatarNotice] = React.useState<string | null>(null);

  const applyOnboardingBundle = React.useCallback(
    (profile: OnboardingProfileData, catalogData: OnboardingCatalogData) => {
      setCatalog(catalogData);
      setOnboardingStatus(profile.status);
      setLoadError(null);

      setDisplayName(profile.commonProfile?.displayName ?? profile.user.fullName ?? '');
      setUsername(profile.commonProfile?.username ?? '');
      setAvatarUrl(profile.commonProfile?.avatarUrl ?? null);
      setBio(profile.commonProfile?.bio ?? '');
      setCountry(profile.commonProfile?.country ?? '');
      setStateRegion(profile.commonProfile?.stateRegion ?? '');
      setCity(profile.commonProfile?.city ?? '');
      setWebsiteUrl(profile.commonProfile?.websiteUrl ?? '');

      if (profile.talentProfile) {
        setPrimaryCategoryId(profile.talentProfile.primaryCategoryId ?? '');
        setAdditionalCategoryIds(profile.talentProfile.additionalCategoryIds ?? []);
        setSkillIds(profile.talentProfile.skillIds ?? []);
        setExperienceLevel(profile.talentProfile.experienceLevel ?? '');
        setYearsExperience(
          profile.talentProfile.yearsExperience !== null &&
            profile.talentProfile.yearsExperience !== undefined
            ? String(profile.talentProfile.yearsExperience)
            : '',
        );
        setIntroduction(profile.talentProfile.introduction ?? '');
        setShowcaseInterests(profile.talentProfile.showcaseInterests ?? []);
      }

      if (profile.recruiterProfile) {
        setOrganizationName(profile.recruiterProfile.organizationName ?? '');
        setOrganizationType(profile.recruiterProfile.organizationType ?? '');
        setIndustry(profile.recruiterProfile.industry ?? '');
        setOrganizationWebsite(profile.recruiterProfile.organizationWebsite ?? '');
        setRecruitmentPurpose(profile.recruiterProfile.recruitmentPurpose ?? '');
        setOrganizationDescription(profile.recruiterProfile.organizationDescription ?? '');
        setLocation(profile.recruiterProfile.location ?? '');
      }

      const builtSteps = buildStepsForRoles(profile.status.applicableRoles);
      setSteps(builtSteps);
      setCurrentStepIndex(getInitialStepIndex(builtSteps, profile.status));
    },
    [],
  );

  React.useEffect(() => {
    if (authStatus !== 'authenticated') {
      return;
    }

    let active = true;

    void Promise.all([
      apiFetch<{ success: true; data: OnboardingProfileData }>('/api/onboarding/profile', {
        method: 'GET',
        cache: 'no-store',
      }),
      apiFetch<{ success: true; data: OnboardingCatalogData }>('/api/onboarding/catalog', {
        method: 'GET',
        cache: 'no-store',
      }),
    ])
      .then(([profileRes, catalogRes]) => {
        if (!active) {
          return;
        }
        applyOnboardingBundle(profileRes.data, catalogRes.data);
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        setLoadError(getErrorMessage(error));
      });

    return () => {
      active = false;
    };
  }, [authStatus, retryCounter, applyOnboardingBundle]);

  if (
    authStatus === 'loading' ||
    (authStatus === 'authenticated' && !onboardingStatus && !loadError)
  ) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <LoadingIndicator showLabel label="Loading onboarding..." />
        </CardContent>
      </Card>
    );
  }

  if (authStatus === 'unauthenticated' || !user) {
    return (
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground"
            >
              <Lock className="h-5 w-5" />
            </span>
            <div>
              <CardTitle>Sign in required</CardTitle>
              <CardDescription>
                Authenticate with your verified Talent Hunt account to start or resume onboarding.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/login">Sign In</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/register">Create Account</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (loadError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Unable to load onboarding</CardTitle>
          <CardDescription>Please check your connection and try again.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div role="alert" className="rounded-md border border-border px-4 py-3 text-sm">
            {loadError}
          </div>
          <Button
            type="button"
            onClick={() => {
              setLoadError(null);
              setRetryCounter((count) => count + 1);
            }}
          >
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!onboardingStatus || !catalog) {
    return null;
  }

  if (onboardingStatus.applicableRoles.length === 0) {
    return (
      <Card>
        <CardHeader className="space-y-2">
          <CardTitle>Privileged account provisioning</CardTitle>
          <CardDescription>
            Standard creator and recruiter onboarding does not apply to your assigned system roles.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {onboardingStatus.roles.map((r) => (
              <Badge key={r} variant="secondary">
                {r}
              </Badge>
            ))}
          </div>
          <Button asChild>
            <Link href="/">Return Home</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const currentStep = steps[currentStepIndex] ?? steps[0];
  if (!currentStep) {
    return null;
  }
  const progressPercent =
    steps.length > 1 ? Math.round(((currentStepIndex + 1) / steps.length) * 100) : 100;

  const refreshOnboardingStatusOnly = async () => {
    const res = await apiFetch<{ success: true; data: OnboardingStatusData }>(
      '/api/onboarding/status',
      {
        method: 'GET',
        cache: 'no-store',
      },
    );
    setOnboardingStatus(res.data);
  };

  const handleAvatarFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setAvatarNotice(null);
    setActionError(null);

    const allowed = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (!allowed.has(file.type)) {
      setActionError('Please choose a JPEG, PNG, or WebP image file.');
      return;
    }

    if (file.size > catalog.media.maxBytes) {
      setActionError('Profile photo must not exceed the configured size limit.');
      return;
    }

    setIsUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await apiFetch<{
        success: true;
        data: { avatarUrl: string };
      }>('/api/onboarding/avatar', {
        method: 'POST',
        body: formData,
      });
      setAvatarUrl(response.data.avatarUrl);
      setAvatarNotice('Profile photo uploaded cleanly in natural colour.');
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const validateAndPersistStep = async (
    stepId: WizardStepId,
    requireValidation: boolean,
  ): Promise<boolean> => {
    setFieldErrors({});
    setActionError(null);
    setSaveNotice(null);

    if (stepId === 'welcome' || stepId === 'review') {
      return true;
    }

    setIsSaving(true);
    try {
      if (stepId === 'common') {
        if (requireValidation) {
          const parsed = commonOnboardingSchema.safeParse({
            displayName,
            username,
            country,
            stateRegion,
            city,
            bio,
            websiteUrl,
          });
          if (!parsed.success) {
            const errs: Record<string, string> = {};
            for (const issue of parsed.error.issues) {
              const key = String(issue.path[0] ?? 'common');
              if (!errs[key]) errs[key] = issue.message;
            }
            setFieldErrors(errs);
            return false;
          }
        }

        const payload: Record<string, unknown> = {};
        if (displayName.trim().length > 0) payload.displayName = displayName;
        if (username.trim().length > 0) payload.username = username;
        if (country.trim().length > 0) payload.country = country;
        payload.stateRegion = stateRegion;
        payload.city = city;
        payload.bio = bio;
        payload.websiteUrl = websiteUrl;

        await apiFetch('/api/onboarding/profile', { method: 'PUT', body: payload });
        await refreshOnboardingStatusOnly();
        setSaveNotice('Profile progress saved.');
        return true;
      }

      if (stepId === 'talent-categories') {
        if (requireValidation) {
          const parsed = talentCategoriesSchema.safeParse({
            primaryCategoryId,
            additionalCategoryIds,
          });
          if (!parsed.success) {
            const errs: Record<string, string> = {};
            for (const issue of parsed.error.issues) {
              const key = String(issue.path[0] ?? 'primaryCategoryId');
              if (!errs[key]) errs[key] = issue.message;
            }
            setFieldErrors(errs);
            return false;
          }
        }

        await apiFetch('/api/onboarding/talent', {
          method: 'PUT',
          body: {
            ...(primaryCategoryId ? { primaryCategoryId } : {}),
            additionalCategoryIds,
          },
        });
        await refreshOnboardingStatusOnly();
        setSaveNotice('Talent category selection saved.');
        return true;
      }

      if (stepId === 'talent-skills') {
        if (requireValidation) {
          const parsed = talentSkillsSchema.safeParse({
            skillIds,
            experienceLevel: experienceLevel || undefined,
            yearsExperience,
          });
          if (!parsed.success) {
            const errs: Record<string, string> = {};
            for (const issue of parsed.error.issues) {
              const key = String(issue.path[0] ?? 'skillIds');
              if (!errs[key]) errs[key] = issue.message;
            }
            setFieldErrors(errs);
            return false;
          }
        }

        const yearsNumber =
          yearsExperience.trim().length > 0 ? Number(yearsExperience.trim()) : null;
        await apiFetch('/api/onboarding/talent', {
          method: 'PUT',
          body: {
            skillIds,
            ...(experienceLevel ? { experienceLevel } : {}),
            yearsExperience: Number.isNaN(yearsNumber) ? null : yearsNumber,
          },
        });
        await refreshOnboardingStatusOnly();
        setSaveNotice('Skills and experience saved.');
        return true;
      }

      if (stepId === 'talent-intro') {
        if (requireValidation) {
          const parsed = talentIntroSchema.safeParse({
            introduction,
            showcaseInterests,
          });
          if (!parsed.success) {
            const errs: Record<string, string> = {};
            for (const issue of parsed.error.issues) {
              const key = String(issue.path[0] ?? 'introduction');
              if (!errs[key]) errs[key] = issue.message;
            }
            setFieldErrors(errs);
            return false;
          }
        }

        await apiFetch('/api/onboarding/talent', {
          method: 'PUT',
          body: {
            introduction,
            showcaseInterests,
          },
        });
        await refreshOnboardingStatusOnly();
        setSaveNotice('Introduction and showcase interests saved.');
        return true;
      }

      if (stepId === 'recruiter-org') {
        if (requireValidation) {
          const parsed = recruiterOrgSchema.safeParse({
            organizationName,
            location,
            organizationWebsite,
            organizationDescription,
          });
          if (!parsed.success) {
            const errs: Record<string, string> = {};
            for (const issue of parsed.error.issues) {
              const key = String(issue.path[0] ?? 'organizationName');
              if (!errs[key]) errs[key] = issue.message;
            }
            setFieldErrors(errs);
            return false;
          }
        }

        await apiFetch('/api/onboarding/recruiter', {
          method: 'PUT',
          body: {
            ...(organizationName.trim().length > 0 ? { organizationName } : {}),
            ...(location.trim().length > 0 ? { location } : {}),
            organizationWebsite,
            organizationDescription,
          },
        });
        await refreshOnboardingStatusOnly();
        setSaveNotice('Organization details saved.');
        return true;
      }

      if (stepId === 'recruiter-industry') {
        if (requireValidation) {
          const parsed = recruiterIndustrySchema.safeParse({
            organizationType: organizationType || undefined,
            industry,
          });
          if (!parsed.success) {
            const errs: Record<string, string> = {};
            for (const issue of parsed.error.issues) {
              const key = String(issue.path[0] ?? 'organizationType');
              if (!errs[key]) errs[key] = issue.message;
            }
            setFieldErrors(errs);
            return false;
          }
        }

        await apiFetch('/api/onboarding/recruiter', {
          method: 'PUT',
          body: {
            ...(organizationType ? { organizationType } : {}),
            ...(industry.trim().length > 0 ? { industry } : {}),
          },
        });
        await refreshOnboardingStatusOnly();
        setSaveNotice('Organization type and industry saved.');
        return true;
      }

      if (stepId === 'recruiter-purpose') {
        if (requireValidation) {
          const parsed = recruiterPurposeSchema.safeParse({
            recruitmentPurpose,
          });
          if (!parsed.success) {
            const errs: Record<string, string> = {};
            for (const issue of parsed.error.issues) {
              const key = String(issue.path[0] ?? 'recruitmentPurpose');
              if (!errs[key]) errs[key] = issue.message;
            }
            setFieldErrors(errs);
            return false;
          }
        }

        await apiFetch('/api/onboarding/recruiter', {
          method: 'PUT',
          body: {
            recruitmentPurpose,
          },
        });
        await refreshOnboardingStatusOnly();
        setSaveNotice('Recruitment purpose saved.');
        return true;
      }

      return true;
    } catch (error) {
      setActionError(getErrorMessage(error));
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleNext = async () => {
    const ok = await validateAndPersistStep(currentStep.id, true);
    if (!ok) {
      return;
    }
    setSaveNotice(null);
    setCurrentStepIndex((idx) => Math.min(steps.length - 1, idx + 1));
  };

  const handlePrevious = () => {
    setFieldErrors({});
    setActionError(null);
    setSaveNotice(null);
    setCurrentStepIndex((idx) => Math.max(0, idx - 1));
  };

  const handleCompleteSection = async (section: 'talent' | 'recruiter' | 'all') => {
    setActionError(null);
    setSaveNotice(null);
    setIsSaving(true);

    try {
      const response = await apiFetch<{ success: true; data: OnboardingStatusData }>(
        '/api/onboarding/complete',
        {
          method: 'POST',
          body: { section },
        },
      );
      setOnboardingStatus(response.data);
      await refreshSession();
      setSaveNotice(
        response.data.isComplete
          ? 'Onboarding completed. Your Talent Hunt identity is ready.'
          : 'Section marked complete. You can finish remaining role steps whenever ready.',
      );
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const filteredSkills = catalog.skills.filter((skill) => {
    const query = skillQuery.trim().toLowerCase();
    if (!query) return true;
    return skill.name.toLowerCase().includes(query);
  });

  const selectedPrimaryCategory = catalog.categories.find((c) => c.id === primaryCategoryId);

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="th-overline">
              Step {currentStepIndex + 1} of {steps.length}
            </span>
            <span className="th-caption">{currentStep.title}</span>
          </div>
          <div
            role="progressbar"
            aria-label="Onboarding progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {steps.map((step, index) => (
              <span
                key={step.id}
                className={cn(
                  'rounded-md border px-2.5 py-1 text-xs font-medium',
                  index === currentStepIndex
                    ? 'border-primary bg-primary text-primary-foreground'
                    : index < currentStepIndex
                      ? 'border-border bg-card text-foreground'
                      : 'border-border bg-background text-muted-foreground',
                )}
              >
                {step.shortLabel}
              </span>
            ))}
          </div>
        </CardContent>
      </Card>

      {actionError ? (
        <div
          role="alert"
          className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
        >
          {actionError}
        </div>
      ) : null}

      {saveNotice ? (
        <div
          role="status"
          className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
        >
          {saveNotice}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{currentStep.title}</CardTitle>
          <CardDescription>
            {currentStep.id === 'welcome'
              ? 'Set up your public identity and role preferences. You can save progress at any step.'
              : currentStep.id === 'common'
                ? 'Choose how you appear across Talent Hunt. Optional fields can be completed later.'
                : currentStep.id === 'talent-categories'
                  ? 'Select one primary discipline and optional secondary talent areas.'
                  : currentStep.id === 'talent-skills'
                    ? 'Pick your specific skills and experience level.'
                    : currentStep.id === 'talent-intro'
                      ? 'Write a concise introduction and choose showcase interests.'
                      : currentStep.id === 'recruiter-org'
                        ? 'Provide details about the organization or team you represent.'
                        : currentStep.id === 'recruiter-industry'
                          ? 'Classify your organization type and industry sector.'
                          : currentStep.id === 'recruiter-purpose'
                            ? 'Share what type of talent or collaborations you are looking for.'
                            : 'Verify your details and complete onboarding.'}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          {currentStep.id === 'welcome' ? (
            <div className="space-y-5">
              <div className="space-y-3 rounded-md border border-border bg-background p-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Account</span>
                  <span className="font-medium text-foreground">{user.fullName}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Email</span>
                  <span className="font-medium text-foreground">{user.email}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Assigned Roles</span>
                  <div className="flex flex-wrap gap-1.5">
                    {onboardingStatus.roles.map((r) => (
                      <Badge key={r} variant="secondary">
                        {r}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
              <p className="th-body-sm">
                Your onboarding adapts automatically to your assigned account roles:{' '}
                <strong>{onboardingStatus.applicableRoles.join(' & ')}</strong>.
              </p>
            </div>
          ) : null}

          {currentStep.id === 'common' ? (
            <div className="space-y-5">
              <div className="space-y-3 rounded-md border border-border bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-foreground">Profile photo (optional)</p>
                    <p className="th-caption">
                      JPEG, PNG, or WebP up to {Math.round(catalog.media.maxBytes / (1024 * 1024))}{' '}
                      MB. Original colours are preserved.
                    </p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isUploadingAvatar ? 'Uploading...' : 'Upload Photo'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      disabled={isUploadingAvatar || isSaving}
                      onChange={(e) => void handleAvatarFileChange(e)}
                    />
                  </label>
                </div>
                {avatarUrl ? (
                  <div className="w-24">
                    <TalentMedia
                      type="image"
                      src={avatarUrl}
                      alt="Profile avatar preview"
                      aspectRatio="1:1"
                    />
                  </div>
                ) : null}
                {avatarNotice ? <p className="th-caption">{avatarNotice}</p> : null}
                {!catalog.media.enabled ? (
                  <p className="th-caption">
                    Cloud media storage is not active locally; uploading a photo is completely
                    optional.
                  </p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="ob-display-name" className="text-sm font-medium text-foreground">
                    Display name
                  </label>
                  <Input
                    id="ob-display-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Aria Kapoor"
                    disabled={isSaving}
                  />
                  {fieldErrors.displayName ? (
                    <p role="alert" className="th-caption text-foreground">
                      {fieldErrors.displayName}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="ob-username" className="text-sm font-medium text-foreground">
                    Username
                  </label>
                  <Input
                    id="ob-username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="aria_kapoor"
                    disabled={isSaving}
                  />
                  {fieldErrors.username ? (
                    <p role="alert" className="th-caption text-foreground">
                      {fieldErrors.username}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <label htmlFor="ob-country" className="text-sm font-medium text-foreground">
                    Country
                  </label>
                  <Input
                    id="ob-country"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="India"
                    disabled={isSaving}
                  />
                  {fieldErrors.country ? (
                    <p role="alert" className="th-caption text-foreground">
                      {fieldErrors.country}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="ob-state" className="text-sm font-medium text-foreground">
                    State / Region (optional)
                  </label>
                  <Input
                    id="ob-state"
                    value={stateRegion}
                    onChange={(e) => setStateRegion(e.target.value)}
                    placeholder="Maharashtra"
                    disabled={isSaving}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="ob-city" className="text-sm font-medium text-foreground">
                    City (optional)
                  </label>
                  <Input
                    id="ob-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Mumbai"
                    disabled={isSaving}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ob-bio" className="text-sm font-medium text-foreground">
                  Short biography (optional)
                </label>
                <Textarea
                  id="ob-bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Share a brief line about what you create or represent."
                  disabled={isSaving}
                />
                {fieldErrors.bio ? (
                  <p role="alert" className="th-caption text-foreground">
                    {fieldErrors.bio}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ob-website" className="text-sm font-medium text-foreground">
                  Personal website or portfolio URL (optional)
                </label>
                <Input
                  id="ob-website"
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://portfolio.example.com"
                  disabled={isSaving}
                />
                {fieldErrors.websiteUrl ? (
                  <p role="alert" className="th-caption text-foreground">
                    {fieldErrors.websiteUrl}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          {currentStep.id === 'talent-categories' ? (
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">Primary talent category</p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {catalog.categories.map((cat) => {
                    const selected = primaryCategoryId === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setPrimaryCategoryId(cat.id);
                          setAdditionalCategoryIds((prev) => prev.filter((id) => id !== cat.id));
                        }}
                        className={cn(
                          'rounded-md border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background text-foreground hover:bg-muted',
                        )}
                      >
                        <p className="text-sm font-medium">{cat.name}</p>
                        {cat.description ? (
                          <p
                            className={cn(
                              'mt-0.5 text-xs',
                              selected ? 'text-primary-foreground/80' : 'text-muted-foreground',
                            )}
                          >
                            {cat.description}
                          </p>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                {fieldErrors.primaryCategoryId ? (
                  <p role="alert" className="th-caption text-foreground">
                    {fieldErrors.primaryCategoryId}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">
                  Additional talent categories (optional)
                </p>
                <div className="flex flex-wrap gap-2">
                  {catalog.categories
                    .filter((cat) => cat.id !== primaryCategoryId)
                    .map((cat) => {
                      const active = additionalCategoryIds.includes(cat.id);
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setAdditionalCategoryIds((prev) =>
                              prev.includes(cat.id)
                                ? prev.filter((id) => id !== cat.id)
                                : [...prev, cat.id],
                            )
                          }
                          className={cn(
                            'rounded-md border px-3 py-1.5 text-xs font-medium transition-colors',
                            active
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-muted text-foreground hover:bg-background',
                          )}
                        >
                          {cat.name}
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>
          ) : null}

          {currentStep.id === 'talent-skills' ? (
            <div className="space-y-6">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="ob-skill-search" className="text-sm font-medium text-foreground">
                    Select skills
                  </label>
                  <Input
                    id="ob-skill-search"
                    value={skillQuery}
                    onChange={(e) => setSkillQuery(e.target.value)}
                    placeholder="Filter skills..."
                    className="max-w-xs"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {filteredSkills.map((skill) => {
                    const active = skillIds.includes(skill.id);
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setSkillIds((prev) =>
                            prev.includes(skill.id)
                              ? prev.filter((id) => id !== skill.id)
                              : [...prev, skill.id],
                          )
                        }
                        className={cn(
                          'rounded-md border px-3 py-1.5 text-xs font-medium transition-colors',
                          active
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-muted text-foreground hover:bg-background',
                        )}
                      >
                        {skill.name}
                      </button>
                    );
                  })}
                </div>
                {fieldErrors.skillIds ? (
                  <p role="alert" className="th-caption text-foreground">
                    {fieldErrors.skillIds}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">Experience level</p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {EXPERIENCE_LEVELS.map((lvl) => {
                    const selected = experienceLevel === lvl.value;
                    return (
                      <button
                        key={lvl.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setExperienceLevel(lvl.value)}
                        className={cn(
                          'rounded-md border p-3 text-left transition-colors',
                          selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background text-foreground hover:bg-muted',
                        )}
                      >
                        <p className="text-sm font-medium">{lvl.label}</p>
                        <p
                          className={cn(
                            'mt-0.5 text-xs',
                            selected ? 'text-primary-foreground/80' : 'text-muted-foreground',
                          )}
                        >
                          {lvl.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
                {fieldErrors.experienceLevel ? (
                  <p role="alert" className="th-caption text-foreground">
                    {fieldErrors.experienceLevel}
                  </p>
                ) : null}
              </div>

              <div className="max-w-xs space-y-1.5">
                <label htmlFor="ob-years" className="text-sm font-medium text-foreground">
                  Years of experience (optional)
                </label>
                <Input
                  id="ob-years"
                  type="number"
                  min={0}
                  max={80}
                  value={yearsExperience}
                  onChange={(e) => setYearsExperience(e.target.value)}
                  placeholder="e.g. 3"
                  disabled={isSaving}
                />
                {fieldErrors.yearsExperience ? (
                  <p role="alert" className="th-caption text-foreground">
                    {fieldErrors.yearsExperience}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          {currentStep.id === 'talent-intro' ? (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <label htmlFor="ob-introduction" className="text-sm font-medium text-foreground">
                  Talent introduction
                </label>
                <Textarea
                  id="ob-introduction"
                  value={introduction}
                  onChange={(e) => setIntroduction(e.target.value)}
                  placeholder="Describe your creative focus, signature style, and what you aim to showcase."
                  disabled={isSaving}
                />
                {fieldErrors.introduction ? (
                  <p role="alert" className="th-caption text-foreground">
                    {fieldErrors.introduction}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">
                  Preferred showcase interests (optional)
                </p>
                <div className="flex flex-wrap gap-2">
                  {catalog.showcaseInterests.map((interest) => {
                    const active = showcaseInterests.includes(interest);
                    return (
                      <button
                        key={interest}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setShowcaseInterests((prev) =>
                            prev.includes(interest)
                              ? prev.filter((item) => item !== interest)
                              : [...prev, interest],
                          )
                        }
                        className={cn(
                          'rounded-md border px-3 py-1.5 text-xs font-medium transition-colors',
                          active
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-muted text-foreground hover:bg-background',
                        )}
                      >
                        {interest}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}

          {currentStep.id === 'recruiter-org' ? (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="ob-org-name" className="text-sm font-medium text-foreground">
                    Organization or company name
                  </label>
                  <Input
                    id="ob-org-name"
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    placeholder="Northlight Stage Collective"
                    disabled={isSaving}
                  />
                  {fieldErrors.organizationName ? (
                    <p role="alert" className="th-caption text-foreground">
                      {fieldErrors.organizationName}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="ob-org-location" className="text-sm font-medium text-foreground">
                    Organization location
                  </label>
                  <Input
                    id="ob-org-location"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Bengaluru, India"
                    disabled={isSaving}
                  />
                  {fieldErrors.location ? (
                    <p role="alert" className="th-caption text-foreground">
                      {fieldErrors.location}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ob-org-website" className="text-sm font-medium text-foreground">
                  Organization website (optional)
                </label>
                <Input
                  id="ob-org-website"
                  type="url"
                  value={organizationWebsite}
                  onChange={(e) => setOrganizationWebsite(e.target.value)}
                  placeholder="https://organization.example.com"
                  disabled={isSaving}
                />
                {fieldErrors.organizationWebsite ? (
                  <p role="alert" className="th-caption text-foreground">
                    {fieldErrors.organizationWebsite}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ob-org-desc" className="text-sm font-medium text-foreground">
                  Organization description (optional)
                </label>
                <Textarea
                  id="ob-org-desc"
                  value={organizationDescription}
                  onChange={(e) => setOrganizationDescription(e.target.value)}
                  placeholder="Briefly describe your studio, brand, or casting team."
                  disabled={isSaving}
                />
              </div>
            </div>
          ) : null}

          {currentStep.id === 'recruiter-industry' ? (
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">Organization type</p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {ORGANIZATION_TYPES.map((orgType) => {
                    const selected = organizationType === orgType.value;
                    return (
                      <button
                        key={orgType.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setOrganizationType(orgType.value)}
                        className={cn(
                          'rounded-md border p-3 text-left text-sm font-medium transition-colors',
                          selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background text-foreground hover:bg-muted',
                        )}
                      >
                        {orgType.label}
                      </button>
                    );
                  })}
                </div>
                {fieldErrors.organizationType ? (
                  <p role="alert" className="th-caption text-foreground">
                    {fieldErrors.organizationType}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ob-org-industry" className="text-sm font-medium text-foreground">
                  Industry
                </label>
                <Input
                  id="ob-org-industry"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="Performing Arts & Film Production"
                  disabled={isSaving}
                />
                {fieldErrors.industry ? (
                  <p role="alert" className="th-caption text-foreground">
                    {fieldErrors.industry}
                  </p>
                ) : null}
              </div>
            </div>
          ) : null}

          {currentStep.id === 'recruiter-purpose' ? (
            <div className="space-y-1.5">
              <label htmlFor="ob-recruit-purpose" className="text-sm font-medium text-foreground">
                Recruitment purpose
              </label>
              <Textarea
                id="ob-recruit-purpose"
                value={recruitmentPurpose}
                onChange={(e) => setRecruitmentPurpose(e.target.value)}
                placeholder="Explain the roles, auditions, freelance commissions, or fellowships you intend to recruit for."
                disabled={isSaving}
              />
              {fieldErrors.recruitmentPurpose ? (
                <p role="alert" className="th-caption text-foreground">
                  {fieldErrors.recruitmentPurpose}
                </p>
              ) : null}
            </div>
          ) : null}

          {currentStep.id === 'review' ? (
            <div className="space-y-5">
              <div className="space-y-3 rounded-md border border-border bg-background p-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-foreground">Common Identity</span>
                  <Badge variant="secondary">{onboardingStatus.commonStatus}</Badge>
                </div>
                <p className="th-caption">
                  {displayName || '—'} · @{username || '—'} · {country || '—'}
                </p>
              </div>

              {onboardingStatus.applicableRoles.includes('TALENT') ? (
                <div className="space-y-3 rounded-md border border-border bg-background p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">TALENT Onboarding</span>
                    <Badge variant="secondary">{onboardingStatus.talentStatus}</Badge>
                  </div>
                  <p className="th-caption">
                    Primary: {selectedPrimaryCategory?.name ?? 'Not selected'} · {skillIds.length}{' '}
                    skill(s) · {experienceLevel || 'No level set'}
                  </p>
                  {onboardingStatus.applicableRoles.length > 1 &&
                  onboardingStatus.talentStatus !== 'COMPLETED' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isSaving}
                      onClick={() => void handleCompleteSection('talent')}
                    >
                      Complete TALENT Section
                    </Button>
                  ) : null}
                </div>
              ) : null}

              {onboardingStatus.applicableRoles.includes('RECRUITER') ? (
                <div className="space-y-3 rounded-md border border-border bg-background p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">RECRUITER Onboarding</span>
                    <Badge variant="secondary">{onboardingStatus.recruiterStatus}</Badge>
                  </div>
                  <p className="th-caption">
                    {organizationName || 'No organization set'} · {industry || 'No industry'} ·{' '}
                    {location || 'No location'}
                  </p>
                  {onboardingStatus.applicableRoles.length > 1 &&
                  onboardingStatus.recruiterStatus !== 'COMPLETED' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isSaving}
                      onClick={() => void handleCompleteSection('recruiter')}
                    >
                      Complete RECRUITER Section
                    </Button>
                  ) : null}
                </div>
              ) : null}

              {onboardingStatus.isComplete ? (
                <div className="flex items-center gap-2 rounded-md border border-border bg-muted px-4 py-3 text-sm font-medium text-foreground">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>All applicable onboarding sections are complete.</span>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
            <div className="flex flex-wrap gap-2">
              {currentStepIndex > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSaving}
                  onClick={handlePrevious}
                >
                  Previous
                </Button>
              ) : null}
              {currentStep.id !== 'welcome' && currentStep.id !== 'review' ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isSaving}
                  onClick={() => void validateAndPersistStep(currentStep.id, false)}
                >
                  Save Progress
                </Button>
              ) : null}
            </div>

            {currentStep.id === 'review' ? (
              <div className="flex flex-wrap gap-2">
                {!onboardingStatus.isComplete ? (
                  <Button
                    type="button"
                    disabled={isSaving}
                    aria-busy={isSaving}
                    onClick={() => void handleCompleteSection('all')}
                  >
                    {isSaving ? 'Completing...' : 'Complete Onboarding'}
                  </Button>
                ) : (
                  <Button asChild>
                    <Link href="/">Go to Home</Link>
                  </Button>
                )}
              </div>
            ) : (
              <Button
                type="button"
                disabled={isSaving}
                aria-busy={isSaving}
                onClick={() => void handleNext()}
              >
                {isSaving ? 'Saving...' : 'Continue'}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
