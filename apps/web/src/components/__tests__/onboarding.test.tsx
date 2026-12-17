import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import OnboardingPage from '@/app/onboarding/page';
import { AuthProvider } from '@/components/auth/auth-provider';
import { RoleGuard } from '@/components/auth/role-guard';

const mockCatalogPayload = {
  success: true,
  data: {
    categories: [
      {
        id: 'cat_singing',
        slug: 'singing',
        name: 'Singing',
        description: 'Vocal performance',
        sortOrder: 1,
      },
      {
        id: 'cat_dance',
        slug: 'dancing',
        name: 'Dancing',
        description: 'Choreography',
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
      { id: 'skill_choreo', slug: 'choreography', name: 'Choreography', categoryId: 'cat_dance' },
    ],
    showcaseInterests: ['Online Competitions', 'Live Auditions'],
    media: { enabled: false, provider: 'disabled', maxBytes: 2097152 },
  },
};

function makeMeResponse(overrides = {}) {
  return new Response(
    JSON.stringify({
      success: true,
      data: {
        id: 'usr_1',
        fullName: 'Aria Kapoor',
        email: 'aria@example.com',
        role: 'TALENT',
        roles: ['TALENT'],
        permissions: ['profile:manage_self'],
        onboardingComplete: false,
        status: 'ACTIVE',
        createdAt: '2026-12-16T12:00:00.000Z',
        ...overrides,
      },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

describe('Multi-Step Onboarding (/onboarding) & Onboarding Gate', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prompts unauthenticated visitors to sign in before onboarding', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, message: 'Authentication required.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <AuthProvider>
        <OnboardingPage />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Sign in required')).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Sign In' })).toHaveAttribute('href', '/login');
  });

  it('walks through TALENT steps with validation, back navigation, progress saving, error handling, and completion', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.endsWith('/api/auth/me')) {
        return makeMeResponse();
      }
      if (url.endsWith('/api/onboarding/catalog')) {
        return new Response(JSON.stringify(mockCatalogPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/onboarding/profile') && init?.method === 'GET') {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              user: {
                id: 'usr_1',
                fullName: 'Aria Kapoor',
                email: 'aria@example.com',
                roles: ['TALENT'],
              },
              status: {
                userId: 'usr_1',
                roles: ['TALENT'],
                applicableRoles: ['TALENT'],
                commonStatus: 'NOT_STARTED',
                talentStatus: 'NOT_STARTED',
                recruiterStatus: null,
                isComplete: false,
                nextRecommendedStep: 'common',
              },
              commonProfile: null,
              talentProfile: null,
              recruiterProfile: null,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/onboarding/profile') && init?.method === 'PUT') {
        const parsed = JSON.parse(String(init.body));
        if (parsed.username === 'taken_name') {
          return new Response(
            JSON.stringify({
              success: false,
              statusCode: 409,
              message: 'This username is already taken.',
            }),
            { status: 409, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({ success: true, data: { ...parsed, commonStatus: 'IN_PROGRESS' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/onboarding/status')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              userId: 'usr_1',
              roles: ['TALENT'],
              applicableRoles: ['TALENT'],
              commonStatus: 'IN_PROGRESS',
              talentStatus: 'IN_PROGRESS',
              recruiterStatus: null,
              isComplete: false,
              nextRecommendedStep: 'talent',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/onboarding/talent') && init?.method === 'PUT') {
        return new Response(JSON.stringify({ success: true, data: {} }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/onboarding/complete') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              userId: 'usr_1',
              roles: ['TALENT'],
              applicableRoles: ['TALENT'],
              commonStatus: 'COMPLETED',
              talentStatus: 'COMPLETED',
              recruiterStatus: null,
              isComplete: true,
              nextRecommendedStep: 'complete',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(
      <AuthProvider>
        <OnboardingPage />
      </AuthProvider>,
    );

    // Step 1: Welcome
    await waitFor(() => {
      expect(screen.getByText('Step 1 of 6')).toBeInTheDocument();
    });
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '17');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    // Step 2: Common Profile validation (required fields) & API error handling
    expect(screen.getByText('Step 2 of 6')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Username'), 'taken_name');
    await user.type(screen.getByLabelText('Country'), 'India');
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('This username is already taken.');
    });

    // Test Back navigation to Step 1 and forward again
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByText('Step 1 of 6')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    // Save progress with valid unique username (leaving optional bio/website blank)
    await user.clear(screen.getByLabelText('Username'));
    await user.type(screen.getByLabelText('Username'), 'aria_kapoor');
    await user.click(screen.getByRole('button', { name: 'Save Progress' }));
    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Profile progress saved.');
    });
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    // Step 3: Select Talent Categories
    await waitFor(() => {
      expect(screen.getByText('Step 3 of 6')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Please choose a primary talent category.')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: /Singing/ })[0]!);
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    // Step 4: Skills & Experience
    await waitFor(() => {
      expect(screen.getByText('Step 4 of 6')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Classical Vocals' }));
    await user.click(screen.getByRole('button', { name: /Intermediate/ }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    // Step 5: Introduction
    await waitFor(() => {
      expect(screen.getByText('Step 5 of 6')).toBeInTheDocument();
    });
    await user.type(
      screen.getByLabelText('Talent introduction'),
      'Performing classical and contemporary vocal arrangements across live stages.',
    );
    await user.click(screen.getByRole('button', { name: 'Online Competitions' }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));

    // Step 6: Review & Complete
    await waitFor(() => {
      expect(screen.getByText('Step 6 of 6')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Complete Onboarding' }));

    await waitFor(() => {
      expect(
        screen.getByText('All applicable onboarding sections are complete.'),
      ).toBeInTheDocument();
    });
  });

  it('resumes incomplete onboarding for multi-role (TALENT + RECRUITER) users and renders RECRUITER steps', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/auth/me')) {
        return makeMeResponse({ roles: ['TALENT', 'RECRUITER'] });
      }
      if (url.endsWith('/api/onboarding/catalog')) {
        return new Response(JSON.stringify(mockCatalogPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/onboarding/profile') && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              user: {
                id: 'usr_multi',
                fullName: 'Multi User',
                email: 'multi@example.com',
                roles: ['TALENT', 'RECRUITER'],
              },
              status: {
                userId: 'usr_multi',
                roles: ['TALENT', 'RECRUITER'],
                applicableRoles: ['TALENT', 'RECRUITER'],
                commonStatus: 'COMPLETED',
                talentStatus: 'COMPLETED',
                recruiterStatus: 'IN_PROGRESS',
                isComplete: false,
                nextRecommendedStep: 'recruiter',
              },
              commonProfile: {
                displayName: 'Multi User',
                username: 'multi_user',
                avatarUrl: null,
                bio: null,
                country: 'India',
                stateRegion: null,
                city: null,
                websiteUrl: null,
                commonStatus: 'COMPLETED',
              },
              talentProfile: {
                primaryCategoryId: 'cat_singing',
                additionalCategoryIds: [],
                skillIds: ['skill_vocals'],
                experienceLevel: 'ADVANCED',
                yearsExperience: 5,
                introduction: 'Singer and stage director.',
                showcaseInterests: [],
                onboardingStatus: 'COMPLETED',
              },
              recruiterProfile: {
                organizationName: 'Northlight Studio',
                organizationType: null,
                industry: null,
                organizationWebsite: null,
                recruitmentPurpose: null,
                organizationDescription: null,
                location: 'Mumbai',
                onboardingStatus: 'IN_PROGRESS',
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(
      <AuthProvider>
        <OnboardingPage />
      </AuthProvider>,
    );

    // Resumes straight to Recruiter Organization step (Step 6 of 9) with saved org name hydrated
    await waitFor(() => {
      expect(screen.getByText('Step 6 of 9')).toBeInTheDocument();
    });
    expect(screen.getByLabelText('Organization or company name')).toHaveValue('Northlight Studio');
    expect(screen.getByLabelText('Organization location')).toHaveValue('Mumbai');
  });

  it('blocks protected areas via RoleGuard requireOnboarding when onboarding is incomplete', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      makeMeResponse({ onboardingComplete: false }),
    );

    render(
      <AuthProvider>
        <RoleGuard roles={['TALENT']} requireOnboarding>
          <div>Talent Workspace</div>
        </RoleGuard>
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Complete onboarding to continue')).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Continue Onboarding' })).toHaveAttribute(
      'href',
      '/onboarding',
    );
    expect(screen.queryByText('Talent Workspace')).not.toBeInTheDocument();
  });
});
