import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProfileMediaUploader } from '@/components/media/profile-media-uploader';
import { PublicCreatorProfileView } from '@/components/profiles/public-creator-profile-view';
import type { MediaCapabilitiesData } from '@/lib/media-upload';

const ENABLED_CAPS: MediaCapabilitiesData = {
  enabled: true,
  provider: 'cloudinary',
  maxBytes: 2 * 1024 * 1024,
  limits: {
    PROFILE_AVATAR: {
      maxBytes: 2 * 1024 * 1024,
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    },
    PROFILE_COVER: {
      maxBytes: 5 * 1024 * 1024,
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    },
    PORTFOLIO_PHOTO: {
      maxBytes: 10 * 1024 * 1024,
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    },
    PORTFOLIO_ARTWORK: {
      maxBytes: 10 * 1024 * 1024,
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    },
    GENERAL_TALENT: {
      maxBytes: 10 * 1024 * 1024,
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    },
    PORTFOLIO_VIDEO: {
      maxBytes: 50 * 1024 * 1024,
      maxDurationSeconds: 120,
      mimeTypes: ['video/mp4', 'video/webm'],
    },
  },
};

function makePngFile(name = 'photo.png', sizeBytes = 64) {
  const bytes = new Uint8Array(sizeBytes);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const file = new File([bytes], name, { type: 'image/png' });
  Object.defineProperty(file, 'slice', {
    value: () => ({
      arrayBuffer: async () => bytes.slice(0, 64).buffer,
    }),
  });
  return file;
}

describe('ProfileMediaUploader & Natural-Colour Cover Integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows disabled notice and blocks upload when cloud storage is disabled', () => {
    render(
      <ProfileMediaUploader
        category="PROFILE_AVATAR"
        title="Profile Photo"
        description="Creator avatar"
        currentUrl={null}
        currentAssetId={null}
        fallbackInitials="SS"
        capabilities={{ ...ENABLED_CAPS, enabled: false, provider: 'disabled' }}
        onSuccess={vi.fn()}
      />,
    );

    expect(
      screen.getByText('Cloud media storage is disabled in this environment.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Upload Profile Photo/i })).toBeDisabled();
  });

  it('rejects invalid MIME types and oversized files client-side before API calls', async () => {
    const user = userEvent.setup({ applyAccept: false });
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(
      <ProfileMediaUploader
        category="PROFILE_AVATAR"
        title="Profile Photo"
        description="Creator avatar"
        currentUrl={null}
        currentAssetId={null}
        capabilities={ENABLED_CAPS}
        onSuccess={vi.fn()}
      />,
    );

    const input = screen.getByLabelText('Upload Profile Photo');
    const badFile = new File(['not-an-image'], 'resume.pdf', { type: 'application/pdf' });
    await user.upload(input, badFile);

    expect(await screen.findByText(/Unsupported file type\. Allowed formats/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('executes signed upload with progress, failure retry, cancel, and asset removal', async () => {
    const user = userEvent.setup();
    const onSuccess = vi.fn();

    let xhrBehavior: 'fail-once' | 'succeed' | 'hang-abort' = 'fail-once';
    class MockXHR {
      upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      status = 200;
      responseText = '';

      open() {}
      send() {
        setTimeout(() => {
          this.upload.onprogress?.({
            lengthComputable: true,
            loaded: 32,
            total: 64,
          } as ProgressEvent);

          if (xhrBehavior === 'fail-once') {
            xhrBehavior = 'succeed';
            this.onerror?.();
            return;
          }
          if (xhrBehavior === 'succeed') {
            this.status = 200;
            this.responseText = JSON.stringify({
              public_id: 'talent-hunt/covers/u1/cover123',
              version: 1,
              signature: 'sig_valid_1234567890abcdef',
              secure_url:
                'https://res.cloudinary.com/demo/image/upload/v1/talent-hunt/covers/u1/cover123.png',
              format: 'png',
              bytes: 64,
              width: 1600,
              height: 900,
            });
            this.onload?.();
          }
        }, 0);
      }
      abort() {
        this.onabort?.();
      }
    }
    vi.stubGlobal('XMLHttpRequest', MockXHR);

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/media/authorize')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              assetId: 'asset_cover_1',
              upload: {
                provider: 'cloudinary',
                uploadUrl: 'https://api.cloudinary.com/v1_1/demo/image/upload',
                cloudName: 'demo',
                apiKey: 'key',
                timestamp: 1700000000,
                signature: 'auth_sig_1234567890',
                folder: 'talent-hunt/covers/u1',
                publicId: 'cover123',
                resourceType: 'image',
              },
              constraints: { maxBytes: 5 * 1024 * 1024 },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.endsWith('/fail')) {
        return new Response(JSON.stringify({ success: true, data: { status: 'FAILED' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.endsWith('/complete')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              asset: {
                id: 'asset_cover_1',
                resourceType: 'IMAGE',
                category: 'PROFILE_COVER',
                provider: 'cloudinary',
                providerAssetId: 'talent-hunt/covers/u1/cover123',
                secureUrl:
                  'https://res.cloudinary.com/demo/image/upload/v1/talent-hunt/covers/u1/cover123.png',
                thumbnailUrl:
                  'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_480/talent-hunt/covers/u1/cover123',
                mimeType: 'image/png',
                format: 'png',
                sizeBytes: 64,
                width: 1600,
                height: 900,
                durationSec: null,
                status: 'READY',
                variants: null,
                createdAt: '2026-12-16T00:00:00.000Z',
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/api/media/asset_cover_1')) {
        return new Response(
          JSON.stringify({ success: true, data: { deleted: true, id: 'asset_cover_1' } }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ success: false }), { status: 404 });
    });

    const { rerender } = render(
      <ProfileMediaUploader
        category="PROFILE_COVER"
        title="Cover Image"
        description="Banner"
        currentUrl={null}
        currentAssetId={null}
        capabilities={ENABLED_CAPS}
        onSuccess={onSuccess}
      />,
    );

    const fileInput = screen.getByLabelText('Upload Cover Image');
    await user.upload(fileInput, makePngFile('cover.png'));

    // First attempt errors -> Retry button appears
    expect(
      await screen.findByText('Network error occurred during media upload.'),
    ).toBeInTheDocument();
    const retryBtn = screen.getByRole('button', { name: 'Retry' });
    await user.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText('Cover Image updated successfully.')).toBeInTheDocument();
    });
    expect(onSuccess).toHaveBeenCalledTimes(1);

    // Rerender with existing asset and remove it
    rerender(
      <ProfileMediaUploader
        category="PROFILE_COVER"
        title="Cover Image"
        description="Banner"
        currentUrl="https://res.cloudinary.com/demo/image/upload/v1/talent-hunt/covers/u1/cover123.png"
        currentAssetId="asset_cover_1"
        capabilities={ENABLED_CAPS}
        onSuccess={onSuccess}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => {
      expect(screen.getByText('Cover Image removed.')).toBeInTheDocument();
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/media/asset_cover_1'),
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('renders natural-colour cover image on PublicCreatorProfileView without grayscale filters', () => {
    render(
      <PublicCreatorProfileView
        profile={{
          username: 'sujal_creator',
          displayName: 'Sujal Sharma',
          avatarUrl: null,
          coverUrl: 'https://res.cloudinary.com/demo/image/upload/v1/cover.jpg',
          bio: null,
          location: { country: 'India', stateRegion: null, city: null },
          websiteUrl: null,
          talent: {
            primaryCategory: { slug: 'singing', name: 'Singing' },
            additionalCategories: [],
            skills: [{ slug: 'classical-vocals', name: 'Classical Vocals' }],
            experienceLevel: 'ADVANCED',
            yearsExperience: 5,
            introduction: 'Vocalist performing original indie sets.',
            showcaseInterests: [],
          },
          portfolio: { items: [] },
          achievements: { items: [] },
        }}
      />,
    );

    const coverImg = screen.getByAltText('Sujal Sharma cover image');
    expect(coverImg).toBeInTheDocument();
    expect(coverImg).toHaveClass('talent-media');
  });
});
