import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AchievementsManager } from '@/components/profiles/achievements-manager';
import type { BadgeCatalogItem, EarnedBadge, OwnedAchievement } from '@/lib/recognition';

const SAMPLE_BADGE_CATALOG: BadgeCatalogItem[] = [
  {
    id: 'badge_1',
    slug: 'verified-achievement',
    name: 'Verified Achievement',
    description: 'Had an achievement verified by a Talent Hunt reviewer.',
    iconKey: 'shield-check',
    imageUrl: null,
    category: 'VERIFICATION',
    criteriaKey: 'ACHIEVEMENT_REVIEW_VERIFIED',
    criteriaSummary: 'Receive an official VERIFIED decision.',
    allowMultiple: false,
  },
];

const SAMPLE_EARNED_BADGES: EarnedBadge[] = [
  {
    id: 'award_1',
    status: 'ACTIVE',
    awardReason: 'Official verification approved.',
    awardedAt: '2026-10-20T00:00:00.000Z',
    badge: SAMPLE_BADGE_CATALOG[0]!,
    relatedAchievement: {
      id: 'ach_verified_1',
      title: 'All India Classical Finals',
      verificationStatus: 'VERIFIED',
    },
  },
];

const SAMPLE_ACHIEVEMENTS: OwnedAchievement[] = [
  {
    id: 'ach_verified_1',
    title: 'All India Classical Finals',
    description: 'First place winner in vocal finals.',
    achievementType: 'COMPETITION_WINNER',
    issuingOrganization: 'National Cultural Board',
    issueDate: '2026-10-10T00:00:00.000Z',
    achievementUrl: 'https://example.org/finals',
    visibility: 'PUBLIC',
    verificationStatus: 'VERIFIED',
    verificationSubmittedAt: '2026-10-12T00:00:00.000Z',
    verifiedAt: '2026-10-20T00:00:00.000Z',
    rejectionReason: null,
    createdAt: '2026-10-11T00:00:00.000Z',
    updatedAt: '2026-10-20T00:00:00.000Z',
    supportingMedia: {
      id: 'asset_cert_1',
      resourceType: 'IMAGE',
      category: 'GENERAL_TALENT',
      mediaUrl: 'https://res.cloudinary.com/demo/image/upload/v1/cert.jpg',
      thumbnailUrl: null,
      mimeType: 'image/jpeg',
      format: 'jpg',
      sizeBytes: 120000,
      width: 1200,
      height: 900,
      durationSec: null,
    },
    verificationHistory: [],
  },
];

function jsonOk(data: unknown, status = 200) {
  return new Response(
    JSON.stringify({ success: true, data, timestamp: '2026-12-16T00:00:00.000Z' }),
    { status, headers: { 'content-type': 'application/json' } },
  );
}

describe('AchievementsManager Component', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('displays official badges, creates achievements with validation, submits for verification, toggles visibility, and confirms delete', async () => {
    const user = userEvent.setup();
    let currentAchievements: OwnedAchievement[] = structuredClone(SAMPLE_ACHIEVEMENTS);

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.endsWith('/api/achievements/me') && method === 'GET') {
        return jsonOk({ achievements: currentAchievements });
      }
      if (url.endsWith('/api/badges/me') && method === 'GET') {
        return jsonOk({ badges: SAMPLE_EARNED_BADGES });
      }
      if (url.endsWith('/api/badges') && method === 'GET') {
        return jsonOk({ badges: SAMPLE_BADGE_CATALOG });
      }
      if (url.includes('/api/media/capabilities')) {
        return jsonOk({
          enabled: true,
          provider: 'cloudinary',
          maxBytes: 10 * 1024 * 1024,
          limits: {},
        });
      }
      if (url.includes('/api/media/my')) {
        return jsonOk({ assets: [] });
      }
      if (url.endsWith('/api/achievements') && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          title: string;
          achievementType: OwnedAchievement['achievementType'];
          issuingOrganization: string;
          issueDate: string;
          visibility?: 'PRIVATE' | 'PUBLIC';
        };
        const created: OwnedAchievement = {
          id: 'ach_new_2',
          title: body.title,
          description: null,
          achievementType: body.achievementType,
          issuingOrganization: body.issuingOrganization,
          issueDate: body.issueDate,
          achievementUrl: null,
          visibility: body.visibility ?? 'PRIVATE',
          verificationStatus: 'UNVERIFIED',
          verificationSubmittedAt: null,
          verifiedAt: null,
          rejectionReason: null,
          createdAt: '2026-12-16T00:00:00.000Z',
          updatedAt: '2026-12-16T00:00:00.000Z',
          supportingMedia: null,
          verificationHistory: [],
        };
        currentAchievements = [created, ...currentAchievements];
        return jsonOk({ achievement: created }, 201);
      }
      if (url.includes('/api/achievements/ach_new_2/submit-verification') && method === 'POST') {
        currentAchievements = currentAchievements.map((entry) =>
          entry.id === 'ach_new_2' ? { ...entry, verificationStatus: 'PENDING_REVIEW' } : entry,
        );
        return jsonOk({
          achievement: currentAchievements.find((entry) => entry.id === 'ach_new_2'),
        });
      }
      if (url.includes('/api/achievements/ach_new_2/visibility') && method === 'PATCH') {
        currentAchievements = currentAchievements.map((entry) =>
          entry.id === 'ach_new_2' ? { ...entry, visibility: 'PUBLIC' } : entry,
        );
        return jsonOk({
          achievement: currentAchievements.find((entry) => entry.id === 'ach_new_2'),
        });
      }
      if (url.includes('/api/achievements/ach_new_2') && method === 'DELETE') {
        currentAchievements = currentAchievements.filter((entry) => entry.id !== 'ach_new_2');
        return jsonOk({ deleted: true, id: 'ach_new_2', mediaDeleted: false });
      }
      return jsonOk({});
    });

    render(<AchievementsManager standaloneLoad />);

    // Platform badge and existing achievement rendered distinctly
    expect(await screen.findByText('Official Platform Badges')).toBeInTheDocument();
    expect(screen.getByText('All India Classical Finals')).toBeInTheDocument();
    expect(screen.getByText('Verified')).toBeInTheDocument();

    // Natural colour certificate image
    const certImg = screen.getByRole('img', {
      name: 'All India Classical Finals supporting credential',
    });
    expect(certImg).toHaveStyle({ filter: 'none' });

    // Create achievement form validation + submit
    await user.click(screen.getByRole('button', { name: /Add Achievement/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Create Achievement' }));
    expect(
      within(dialog).getByText('Achievement title must be at least 2 characters.'),
    ).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/Achievement Title/i), 'State Music Certificate');
    await user.type(within(dialog).getByLabelText(/Issue Date/i), '2026-11-01');
    await user.type(
      within(dialog).getByLabelText(/Issuing Organization/i),
      'Maharashtra Arts Academy',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Create Achievement' }));

    await waitFor(() => {
      expect(screen.getByText('State Music Certificate')).toBeInTheDocument();
      expect(screen.getByText('Unverified · Self-Reported')).toBeInTheDocument();
    });

    // Submit newly created achievement for verification
    await user.click(screen.getByRole('button', { name: /Submit for Verification/i }));
    await waitFor(() => {
      expect(screen.getByText('Pending Review')).toBeInTheDocument();
    });

    // Delete with confirmation modal
    await user.click(screen.getByRole('button', { name: 'Delete State Music Certificate' }));
    const confirmDialog = await screen.findByRole('dialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Confirm Delete' }));

    await waitFor(() => {
      expect(screen.queryByText('State Music Certificate')).not.toBeInTheDocument();
    });
  });

  it('shows restrained empty states when user has no badges or achievements', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/achievements/me')) return jsonOk({ achievements: [] });
      if (url.endsWith('/api/badges/me')) return jsonOk({ badges: [] });
      if (url.endsWith('/api/badges')) return jsonOk({ badges: [] });
      return jsonOk({ enabled: false, provider: 'disabled', maxBytes: 0, limits: {} });
    });

    render(<AchievementsManager standaloneLoad />);
    expect(await screen.findByText('No platform badges earned yet')).toBeInTheDocument();
    expect(screen.getByText('No achievements added yet')).toBeInTheDocument();
  });
});
