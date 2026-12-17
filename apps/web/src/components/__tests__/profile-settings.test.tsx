import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ProfileSettingsPage from '@/app/settings/profile/page';
import { AuthProvider } from '@/components/auth/auth-provider';

function makeAuthResponse(overrides = {}) {
  return new Response(
    JSON.stringify({
      success: true,
      data: {
        id: 'user_talent',
        fullName: 'Sujal Sharma',
        email: 'sujal@example.com',
        role: 'TALENT',
        roles: ['TALENT'],
        permissions: ['profile:read_self', 'profile:manage_self'],
        onboardingComplete: true,
        status: 'ACTIVE',
        createdAt: '2026-12-16T00:00:00.000Z',
        ...overrides,
      },
      timestamp: '2026-12-16T00:00:00.000Z',
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

function makeMyProfilePayload(
  overrides: {
    visibility?: 'PRIVATE' | 'PUBLIC';
    username?: string;
    displayName?: string;
    bio?: string;
    isEligibleForPublic?: boolean;
  } = {},
) {
  const visibility = overrides.visibility ?? 'PRIVATE';
  const username = overrides.username ?? 'sujal_creator';
  const displayName = overrides.displayName ?? 'Sujal Sharma';
  const bio = overrides.bio ?? 'Vocalist performing original indie acoustic sets.';
  const isEligibleForPublic = overrides.isEligibleForPublic ?? true;

  return {
    success: true,
    data: {
      profile: {
        displayName,
        username,
        avatarUrl: 'https://res.cloudinary.com/demo/image/upload/v1/creator.jpg',
        avatarAssetId: null,
        coverUrl: null,
        coverAssetId: null,
        bio,
        country: 'India',
        stateRegion: 'Maharashtra',
        city: 'Mumbai',
        websiteUrl: 'https://sujal.example.com',
        visibility,
        commonStatus: 'COMPLETED',
      },
      talent: {
        primaryCategoryId: 'cat_singing',
        additionalCategoryIds: ['cat_music'],
        skillIds: ['skill_vocals'],
        experienceLevel: 'INTERMEDIATE',
        yearsExperience: 4,
        introduction: 'Performing live acoustic sets and original songs since 2021.',
        showcaseInterests: ['Online Competitions'],
        onboardingStatus: 'COMPLETED',
      },
      eligibility: {
        isEligibleForPublic,
        missingRequirements: isEligibleForPublic
          ? []
          : ['Complete talent onboarding before publishing.'],
        publicProfilePath: visibility === 'PUBLIC' && isEligibleForPublic ? `/u/${username}` : null,
      },
      preview: {
        username,
        displayName,
        avatarUrl: 'https://res.cloudinary.com/demo/image/upload/v1/creator.jpg',
        coverUrl: null,
        bio,
        location: { country: 'India', stateRegion: 'Maharashtra', city: 'Mumbai' },
        websiteUrl: 'https://sujal.example.com',
        talent: {
          primaryCategory: { slug: 'singing', name: 'Singing' },
          additionalCategories: [{ slug: 'music-instruments', name: 'Music & Instruments' }],
          skills: [{ slug: 'classical-vocals', name: 'Classical Vocals' }],
          experienceLevel: 'INTERMEDIATE',
          yearsExperience: 4,
          introduction: 'Performing live acoustic sets and original songs since 2021.',
          showcaseInterests: ['Online Competitions'],
        },
        portfolio: { items: [] },
        achievements: { items: [] },
      },
      catalog: {
        categories: [
          {
            id: 'cat_singing',
            slug: 'singing',
            name: 'Singing',
            description: 'Vocals',
            sortOrder: 1,
          },
          {
            id: 'cat_music',
            slug: 'music-instruments',
            name: 'Music & Instruments',
            description: 'Instruments',
            sortOrder: 2,
          },
        ],
        skills: [
          {
            id: 'skill_vocals',
            slug: 'classical-vocals',
            name: 'Classical Vocals',
            categoryId: 'cat_singing',
          },
          {
            id: 'skill_guitar',
            slug: 'acoustic-guitar',
            name: 'Acoustic Guitar',
            categoryId: 'cat_music',
          },
        ],
        showcaseInterests: ['Online Competitions', 'Live Auditions'],
      },
    },
    timestamp: '2026-12-16T00:00:00.000Z',
  };
}

describe('Profile Settings & Management (/settings/profile)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('denies non-TALENT users and redirects incomplete onboarding users before loading profile form', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      makeAuthResponse({
        role: 'RECRUITER',
        roles: ['RECRUITER'],
        permissions: ['recruiter:manage_org', 'opportunity:manage_self'],
      }),
    );

    render(
      <AuthProvider>
        <ProfileSettingsPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Access denied')).toBeInTheDocument();
    });

    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      makeAuthResponse({
        onboardingComplete: false,
      }),
    );

    render(
      <AuthProvider>
        <ProfileSettingsPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Complete onboarding to continue')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Continue Onboarding' })).toHaveAttribute(
        'href',
        '/onboarding',
      );
    });
  });

  it('prepopulates forms, validates inputs, performs partial basic/talent saves, and refreshes preview', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(makeAuthResponse())
      .mockResolvedValueOnce(
        new Response(JSON.stringify(makeMyProfilePayload()), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );

    render(
      <AuthProvider>
        <ProfileSettingsPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByLabelText('Display Name')).toHaveValue('Sujal Sharma');
    });

    expect(screen.getByLabelText('Username')).toHaveValue('sujal_creator');
    expect(screen.getByText('Private Profile')).toBeInTheDocument();

    // Client-side invalid website URL check
    const websiteInput = screen.getByLabelText('Website or Portfolio URL');
    await user.clear(websiteInput);
    await user.type(websiteInput, 'not-a-valid-url');
    await user.click(screen.getByRole('button', { name: 'Save Basic Information' }));

    expect(
      await screen.findByText('Website URL must begin with http:// or https://.'),
    ).toBeInTheDocument();

    // Valid basic edit + save
    await user.clear(websiteInput);
    await user.type(websiteInput, 'https://updated.example.com');
    const displayNameInput = screen.getByLabelText('Display Name');
    await user.clear(displayNameInput);
    await user.type(displayNameInput, 'Sujal Updated');

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify(
          makeMyProfilePayload({
            displayName: 'Sujal Updated',
          }),
        ),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    fetchSpy.mockResolvedValueOnce(makeAuthResponse({ fullName: 'Sujal Updated' }));

    await user.click(screen.getByRole('button', { name: 'Save Basic Information' }));

    await waitFor(() => {
      expect(screen.getByText('Basic profile information updated.')).toBeInTheDocument();
    });

    // Save Talent & Skills
    await user.click(screen.getByRole('button', { name: 'Acoustic Guitar' }));
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify(makeMyProfilePayload({ displayName: 'Sujal Updated' })), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Save Talent & Skills' }));

    await waitFor(() => {
      expect(
        screen.getByText('Talent categories, skills, and introduction updated.'),
      ).toBeInTheDocument();
    });
  });

  it('requires confirmation dialog before making profile public and handles PUBLIC -> PRIVATE toggle', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(makeAuthResponse())
      .mockResolvedValueOnce(
        new Response(JSON.stringify(makeMyProfilePayload({ visibility: 'PRIVATE' })), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );

    render(
      <AuthProvider>
        <ProfileSettingsPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Make Profile Public' })).toBeInTheDocument();
    });

    // Open confirmation dialog
    await user.click(screen.getByRole('button', { name: 'Make Profile Public' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Make your creator profile public?')).toBeInTheDocument();

    // Confirm PUBLIC transition
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify(makeMyProfilePayload({ visibility: 'PUBLIC' })), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Confirm & Make Public' }));

    await waitFor(() => {
      expect(screen.getByText('Public Profile')).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /View Public Profile/i })).toHaveAttribute(
        'href',
        '/u/sujal_creator',
      );
    });

    // Switch back to PRIVATE
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify(makeMyProfilePayload({ visibility: 'PRIVATE' })), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Switch to Private' }));

    await waitFor(() => {
      expect(screen.getByText('Private Profile')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /View Public Profile/i })).not.toBeInTheDocument();
    });
  });

  it('disables Make Profile Public and shows missing requirements when account is ineligible', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(makeAuthResponse())
      .mockResolvedValueOnce(
        new Response(JSON.stringify(makeMyProfilePayload({ isEligibleForPublic: false })), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );

    render(
      <AuthProvider>
        <ProfileSettingsPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Make Profile Public' })).toBeDisabled();
    });
    expect(screen.getByText('Complete talent onboarding before publishing.')).toBeInTheDocument();
  });
});
