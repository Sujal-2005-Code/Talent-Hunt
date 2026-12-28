import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublicCreatorProfileView } from '@/components/profiles/public-creator-profile-view';
import {
  buildPublicProfileMetadata,
  fetchPublicCreatorProfile,
  type PublicCreatorProfile,
} from '@/lib/public-profiles';
import PublicCreatorProfilePage, { generateMetadata } from '@/app/u/[username]/page';
import PublicProfileNotFound from '@/app/u/[username]/not-found';

const notFoundMock = vi.hoisted(() =>
  vi.fn(() => {
    const error = new Error('NEXT_NOT_FOUND');
    throw error;
  }),
);

vi.mock('next/navigation', () => ({
  notFound: notFoundMock,
}));

function makeProfile(overrides: Partial<PublicCreatorProfile> = {}): PublicCreatorProfile {
  return {
    username: 'sujal_creator',
    displayName: 'Sujal Sharma',
    avatarUrl: 'https://res.cloudinary.com/demo/image/upload/v1/creator.jpg',
    coverUrl: null,
    bio: 'Vocalist and acoustic composer performing indie sets.',
    location: {
      country: 'India',
      stateRegion: 'Maharashtra',
      city: 'Mumbai',
    },
    websiteUrl: 'https://sujal.example.com',
    talent: {
      primaryCategory: { slug: 'singing', name: 'Singing' },
      additionalCategories: [{ slug: 'music-instruments', name: 'Music & Instruments' }],
      skills: [
        { slug: 'classical-vocals', name: 'Classical Vocals' },
        { slug: 'acoustic-guitar', name: 'Acoustic Guitar' },
      ],
      experienceLevel: 'ADVANCED',
      yearsExperience: 6,
      introduction: 'Performing live acoustic sets and original compositions since 2020.',
      showcaseInterests: ['Online Competitions', 'Live Auditions'],
    },
    portfolio: { items: [] },
    achievements: { items: [] },
    ...overrides,
  };
}

describe('Public Creator Profiles (/u/[username])', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    notFoundMock.mockClear();
  });

  it('renders full creator identity, categories, skills, external link, and empty future-ready sections', () => {
    const profile = makeProfile();
    render(<PublicCreatorProfileView profile={profile} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Sujal Sharma' })).toBeInTheDocument();
    expect(screen.getByText('@sujal_creator')).toBeInTheDocument();
    expect(screen.getByText('Mumbai, Maharashtra, India')).toBeInTheDocument();
    expect(
      screen.getByText('Vocalist and acoustic composer performing indie sets.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Singing')).toBeInTheDocument();
    expect(screen.getByText('Music & Instruments')).toBeInTheDocument();
    expect(screen.getByText('Classical Vocals')).toBeInTheDocument();
    expect(screen.getByText('Acoustic Guitar')).toBeInTheDocument();
    expect(screen.getByText('Advanced')).toBeInTheDocument();
    expect(screen.getByText('6 years')).toBeInTheDocument();
    expect(
      screen.getByText('Performing live acoustic sets and original compositions since 2020.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Online Competitions')).toBeInTheDocument();
    expect(screen.getByText('Live Auditions')).toBeInTheDocument();

    const websiteLinks = screen.getAllByRole('link', { name: /website|sujal\.example\.com/i });
    expect(websiteLinks.length).toBeGreaterThanOrEqual(1);
    for (const link of websiteLinks) {
      expect(link).toHaveAttribute('href', 'https://sujal.example.com');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    }

    // Restrained empty states with zero fabricated entries
    expect(screen.getByText('No portfolio items published yet')).toBeInTheDocument();
    expect(screen.getByText('No achievements recorded yet')).toBeInTheDocument();
  });

  it('renders avatar initials fallback and omits optional fields cleanly when absent', () => {
    const minimalProfile = makeProfile({
      avatarUrl: null,
      bio: null,
      location: { country: null, stateRegion: null, city: null },
      websiteUrl: null,
      talent: {
        primaryCategory: { slug: 'singing', name: 'Singing' },
        additionalCategories: [],
        skills: [],
        experienceLevel: 'BEGINNER',
        yearsExperience: null,
        introduction: 'Just getting started sharing live vocal covers.',
        showcaseInterests: [],
      },
    });

    render(<PublicCreatorProfileView profile={minimalProfile} />);

    expect(screen.getByText('SS')).toBeInTheDocument();
    expect(screen.getByText('Beginner')).toBeInTheDocument();
    expect(screen.queryByText(/years/i)).not.toBeInTheDocument();
    expect(screen.getByText('No specific skills listed yet.')).toBeInTheDocument();
    expect(screen.getByText('No external public links provided.')).toBeInTheDocument();
  });

  it('builds dynamic SEO metadata for public profiles and noindex metadata when missing', () => {
    const profile = makeProfile();
    const meta = buildPublicProfileMetadata(profile);

    expect(meta.title).toBe('Sujal Sharma (@sujal_creator) | Talent Hunt');
    expect(meta.description).toContain('Vocalist and acoustic composer');
    expect(meta.alternates?.canonical).toBe('http://localhost:3000/u/sujal_creator');
    expect(meta.openGraph).toMatchObject({
      type: 'profile',
      title: 'Sujal Sharma (@sujal_creator) | Talent Hunt',
      url: 'http://localhost:3000/u/sujal_creator',
      siteName: 'Talent Hunt',
      username: 'sujal_creator',
    });

    const notFoundMeta = buildPublicProfileMetadata(null);
    expect(notFoundMeta.title).toBe('Creator Profile Not Found | Talent Hunt');
    expect(notFoundMeta.robots).toEqual({ index: false, follow: false });
  });

  it('fetchPublicCreatorProfile normalizes username, disables caching, and rejects invalid formats', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: { profile: makeProfile() } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const profile = await fetchPublicCreatorProfile('  Sujal_Creator ', fetchSpy);
    expect(profile?.username).toBe('sujal_creator');
    expect(fetchSpy).toHaveBeenCalledWith(
      'http://localhost:4000/api/users/sujal_creator/public-profile',
      expect.objectContaining({
        method: 'GET',
        cache: 'no-store',
      }),
    );

    fetchSpy.mockClear();
    const invalid = await fetchPublicCreatorProfile('bad-name!', fetchSpy);
    expect(invalid).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('page component renders profile on 200 and calls notFound() on 404', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { profile: makeProfile() } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const pageElement = await PublicCreatorProfilePage({
      params: Promise.resolve({ username: 'sujal_creator' }),
    });
    render(pageElement);
    expect(screen.getByRole('heading', { level: 1, name: 'Sujal Sharma' })).toBeInTheDocument();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, statusCode: 404 }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      }),
    );

    await expect(
      PublicCreatorProfilePage({
        params: Promise.resolve({ username: 'private_creator' }),
      }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it('generateMetadata resolves profile metadata dynamically via API', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, data: { profile: makeProfile() } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const metadata = await generateMetadata({
      params: Promise.resolve({ username: 'sujal_creator' }),
    });
    expect(metadata.title).toBe('Sujal Sharma (@sujal_creator) | Talent Hunt');
  });

  it('renders restrained monochrome 404 page for unavailable profiles', () => {
    render(<PublicProfileNotFound />);
    expect(screen.getByText('Creator profile not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Return Home' })).toHaveAttribute('href', '/');
  });

  it('renders PUBLIC portfolio image and video items in natural colour with detail inspection modal', async () => {
    const user = userEvent.setup();
    const profileWithPortfolio = makeProfile({
      portfolio: {
        items: [
          {
            id: 'pub_item_1',
            title: 'Vibrant Acrylic Canvas',
            description: 'Original studio painting in natural pigments.',
            mediaType: 'IMAGE',
            mediaUrl: 'https://res.cloudinary.com/demo/image/upload/v1/canvas.jpg',
            thumbnailUrl:
              'https://res.cloudinary.com/demo/image/upload/c_thumb,w_400/v1/canvas.jpg',
            width: 1200,
            height: 900,
            durationSec: null,
            category: { slug: 'drawing-painting', name: 'Drawing & Painting' },
            tags: ['painting', 'studio'],
            sortOrder: 0,
            createdAt: '2026-12-16T00:00:00.000Z',
          },
          {
            id: 'pub_item_2',
            title: 'Live Vocal Solo',
            description: 'Unedited rehearsal recording.',
            mediaType: 'VIDEO',
            mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/solo.mp4',
            thumbnailUrl: 'https://res.cloudinary.com/demo/video/upload/so_0/v1/solo.jpg',
            width: 1920,
            height: 1080,
            durationSec: 25,
            category: { slug: 'singing', name: 'Singing' },
            tags: ['vocals'],
            sortOrder: 1,
            createdAt: '2026-12-16T00:01:00.000Z',
          },
        ],
      },
    });

    render(<PublicCreatorProfileView profile={profileWithPortfolio} />);

    expect(screen.getByText('2 items')).toBeInTheDocument();
    expect(screen.getByText('Vibrant Acrylic Canvas')).toBeInTheDocument();
    expect(screen.getByText('Live Vocal Solo')).toBeInTheDocument();
    expect(screen.getByText('#painting')).toBeInTheDocument();

    const artworkImg = screen.getByRole('img', { name: 'Vibrant Acrylic Canvas' });
    expect(artworkImg).toHaveStyle({ filter: 'none' });

    const detailButtons = screen.getAllByRole('button', { name: /View details/i });
    await user.click(detailButtons[0]!);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Vibrant Acrylic Canvas');
    expect(dialog).toHaveTextContent('Original studio painting in natural pigments.');
  });

  it('renders platform-issued badges distinctly from verified and unverified creator achievements', () => {
    const profileWithRecognition = makeProfile({
      achievements: {
        badges: [
          {
            id: 'award_1',
            slug: 'verified-achievement',
            name: 'Verified Achievement',
            description: 'Verified by Talent Hunt moderation review.',
            iconKey: 'shield-check',
            imageUrl: null,
            category: 'VERIFICATION',
            criteriaSummary: 'Official VERIFIED decision approved.',
            awardedAt: '2026-10-20T00:00:00.000Z',
            relatedAchievementTitle: 'National Vocal Finals',
          },
        ],
        items: [
          {
            id: 'pub_ach_verified',
            title: 'National Vocal Finals',
            description: 'First place winner in contemporary vocals.',
            achievementType: 'COMPETITION_WINNER',
            issuingOrganization: 'National Music Guild',
            issueDate: '2026-10-12T00:00:00.000Z',
            achievementUrl: 'https://example.org/award/1',
            supportingMedia: {
              mediaType: 'IMAGE',
              mediaUrl: 'https://res.cloudinary.com/demo/image/upload/v1/award-cert.jpg',
              thumbnailUrl: null,
              width: 1200,
              height: 900,
              durationSec: null,
            },
            verificationStatus: 'VERIFIED',
            verifiedAt: '2026-10-20T00:00:00.000Z',
            createdAt: '2026-10-13T00:00:00.000Z',
          },
          {
            id: 'pub_ach_unverified',
            title: 'Campus Acoustic Award',
            description: null,
            achievementType: 'AWARD',
            issuingOrganization: 'College Arts Club',
            issueDate: '2026-06-01T00:00:00.000Z',
            achievementUrl: null,
            supportingMedia: null,
            verificationStatus: 'UNVERIFIED',
            verifiedAt: null,
            createdAt: '2026-06-02T00:00:00.000Z',
          },
        ],
      },
    });

    render(<PublicCreatorProfileView profile={profileWithRecognition} />);

    expect(screen.getByText('Platform-Issued Badges')).toBeInTheDocument();
    expect(screen.getByText('1 badge · 2 achievements')).toBeInTheDocument();
    expect(screen.getByText('Verified Achievement', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Verified Achievement', { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByText('Self-Reported (Unverified)')).toBeInTheDocument();

    const certImg = screen.getByRole('img', {
      name: 'National Vocal Finals supporting credential',
    });
    expect(certImg).toHaveStyle({ filter: 'none' });

    const externalLink = screen.getByRole('link', { name: /Inspect External Credential/i });
    expect(externalLink).toHaveAttribute('href', 'https://example.org/award/1');
    expect(externalLink).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('renders official competition certificates with verification links and hides the subsection when empty', () => {
    const emptyProfile = makeProfile({
      achievements: {
        items: [],
        badges: [],
        certificates: [],
      },
    });
    const { rerender } = render(<PublicCreatorProfileView profile={emptyProfile} />);
    expect(screen.queryByText('Official Competition Certificates')).not.toBeInTheDocument();
    expect(screen.getByText('No achievements recorded yet')).toBeInTheDocument();

    const profileWithCertificates = makeProfile({
      achievements: {
        items: [],
        badges: [],
        certificates: [
          {
            verificationCode: 'TH-A1B2C3D4E5F6',
            competitionTitle: 'National Acoustic Showcase 2026',
            competitionSlug: 'national-acoustic-showcase-2026',
            participantType: 'INDIVIDUAL',
            teamName: null,
            rank: 1,
            awardTitle: 'Grand Prize',
            issuedAt: '2026-12-27T12:00:00.000Z',
          },
          {
            verificationCode: 'TH-TEAM12345678',
            competitionTitle: 'Winter Ensemble Finals',
            competitionSlug: 'winter-ensemble-finals',
            participantType: 'TEAM',
            teamName: 'Echo Collective',
            rank: 2,
            awardTitle: null,
            issuedAt: '2026-12-20T12:00:00.000Z',
          },
        ],
      },
    });

    rerender(<PublicCreatorProfileView profile={profileWithCertificates} />);

    expect(screen.getByText('Official Competition Certificates')).toBeInTheDocument();
    expect(screen.getByText('0 badges · 0 achievements · 2 certificates')).toBeInTheDocument();
    expect(screen.getByText('Grand Prize')).toBeInTheDocument();
    expect(screen.getByText('Rank #2 Recognition')).toBeInTheDocument();
    expect(screen.getByText('Team: Echo Collective')).toBeInTheDocument();
    expect(screen.getByText('TH-A1B2C3D4E5F6')).toBeInTheDocument();
    expect(screen.getByText('TH-TEAM12345678')).toBeInTheDocument();

    const verifyLinks = screen.getAllByRole('link', { name: /Verify Certificate/i });
    expect(verifyLinks).toHaveLength(2);
    expect(verifyLinks[0]).toHaveAttribute('href', '/certificates/TH-A1B2C3D4E5F6');
    expect(verifyLinks[1]).toHaveAttribute('href', '/certificates/TH-TEAM12345678');
    expect(screen.queryByRole('button', { name: /Download PDF/i })).not.toBeInTheDocument();
  });
});
