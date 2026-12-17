import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/components/auth/auth-provider';
import { FeedView } from '@/components/feed/feed-view';
import type { PublicPostComment } from '@/lib/comments';
import type { PublicFeedPost } from '@/lib/feed';

const SAMPLE_POST: PublicFeedPost = {
  id: 'post_1',
  caption: 'Live vocal warm-up session',
  category: { slug: 'singing', name: 'Singing' },
  media: [
    {
      id: 'pm_1',
      resourceType: 'IMAGE',
      category: 'PORTFOLIO_PHOTO',
      mediaUrl: 'https://cdn.example/vocal-1.jpg',
      thumbnailUrl: null,
      mimeType: 'image/jpeg',
      format: 'jpg',
      width: 1200,
      height: 800,
      durationSec: null,
    },
  ],
  likeCount: 10,
  commentCount: 2,
  viewerHasLiked: false,
  viewerHasBookmarked: false,
  createdAt: '2026-12-17T04:00:00.000Z',
  creator: {
    displayName: 'Aria Vocal',
    username: 'ariavocal',
    avatarUrl: null,
    primaryCategory: { slug: 'singing', name: 'Singing' },
  },
};

const COMMENT_1: PublicPostComment = {
  id: 'cmt_1',
  content: 'Amazing tone control!',
  createdAt: '2026-12-17T05:00:00.000Z',
  updatedAt: '2026-12-17T05:00:00.000Z',
  isEdited: false,
  canEdit: true,
  canDelete: true,
  author: {
    displayName: 'Rhea Scout',
    username: 'rheascout',
    avatarUrl: null,
  },
};

const COMMENT_2: PublicPostComment = {
  id: 'cmt_2',
  content: 'Older comment from page 2',
  createdAt: '2026-12-17T04:30:00.000Z',
  updatedAt: '2026-12-17T04:30:00.000Z',
  isEdited: false,
  canEdit: false,
  canDelete: false,
  author: {
    displayName: 'Kai Motion',
    username: null,
    avatarUrl: null,
  },
};

function okJson(data: unknown, status = 200) {
  return new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('PostCommentsDialog & Feed Comments Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('allows guests to open comments dialog, see sign-in prompt, and load paginated comments', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('/api/auth/me')) {
        return new Response(
          JSON.stringify({ success: false, error: { message: 'Unauthorized' } }),
          {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }
      if (url.includes('/api/feed/categories')) {
        return okJson({ categories: [] });
      }
      if (url.includes('/api/posts/post_1/comments') && url.includes('cursor=cmt_cursor_2')) {
        return okJson({ comments: [COMMENT_2], nextCursor: null, hasMore: false });
      }
      if (url.includes('/api/posts/post_1/comments')) {
        return okJson({
          comments: [{ ...COMMENT_1, canEdit: false, canDelete: false }],
          nextCursor: 'cmt_cursor_2',
          hasMore: true,
        });
      }
      return okJson({ posts: [SAMPLE_POST], nextCursor: null, hasMore: false });
    });

    render(
      <AuthProvider>
        <FeedView />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Live vocal warm-up session')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Open comments \(2\)/i }));

    await waitFor(() => {
      expect(screen.getByText('Amazing tone control!')).toBeInTheDocument();
    });

    expect(screen.getByText(/Sign in to post a comment/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Load More Comments' }));
    await waitFor(() => {
      expect(screen.getByText('Older comment from page 2')).toBeInTheDocument();
    });
  });

  it('supports authenticated comment creation with optimistic rollback, editing, and delete confirmation', async () => {
    const user = userEvent.setup();
    let failCreate = true;
    let failDelete = true;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';

      if (url.includes('/api/auth/me')) {
        return okJson({
          id: 'u_commenter',
          fullName: 'Rhea Scout',
          email: 'rhea@example.com',
          role: 'RECRUITER',
          roles: ['RECRUITER'],
          permissions: ['profile:read_self', 'content:engage'],
          onboardingComplete: true,
          status: 'ACTIVE',
          createdAt: '2026-12-16T00:00:00.000Z',
        });
      }
      if (url.includes('/api/feed/categories')) {
        return okJson({ categories: [] });
      }
      if (url.includes('/api/posts/post_1/comments/cmt_1') && method === 'PATCH') {
        return okJson({
          comment: { ...COMMENT_1, content: 'Edited tone praise', isEdited: true },
        });
      }
      if (url.includes('/api/posts/post_1/comments/cmt_1') && method === 'DELETE') {
        if (failDelete) {
          return new Response(
            JSON.stringify({ success: false, error: { message: 'Delete failed' } }),
            { status: 500, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return okJson({ deleted: true, commentId: 'cmt_1', commentCount: 1 });
      }
      if (url.includes('/api/posts/post_1/comments') && method === 'POST') {
        if (failCreate) {
          return new Response(
            JSON.stringify({ success: false, error: { message: 'Create failed' } }),
            { status: 500, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return okJson(
          {
            comment: {
              ...COMMENT_1,
              id: 'cmt_new',
              content: 'Bravo!',
            },
            commentCount: 3,
          },
          201,
        );
      }
      if (url.includes('/api/posts/post_1/comments')) {
        return okJson({ comments: [COMMENT_1], nextCursor: null, hasMore: false });
      }
      return okJson({ posts: [SAMPLE_POST], nextCursor: null, hasMore: false });
    });

    render(
      <AuthProvider>
        <FeedView />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Live vocal warm-up session')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Open comments \(2\)/i }));
    await waitFor(() => {
      expect(screen.getByText('Amazing tone control!')).toBeInTheDocument();
    });

    // Optimistic create rollback on error
    const textarea = screen.getByLabelText('Comment text');
    await user.type(textarea, 'Bravo!');
    expect(screen.getByText('6/1000')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Post Comment' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Request failed with status 500/i);
    });
    expect(screen.getByLabelText('Comment text')).toHaveValue('Bravo!');

    // Successful create syncs count to 3
    failCreate = false;
    await user.click(screen.getByRole('button', { name: 'Post Comment' }));
    await waitFor(() => {
      expect(screen.getByText('Bravo!')).toBeInTheDocument();
    });
    expect(screen.getByText(/\(3 comments\)/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Open comments \(3\)/i, hidden: true }),
    ).toBeInTheDocument();

    // Edit existing comment
    const editButtons = screen.getAllByRole('button', { name: 'Edit comment' });
    await user.click(editButtons[1]!);
    const editBox = screen.getByLabelText('Edit comment text');
    await user.clear(editBox);
    await user.type(editBox, 'Edited tone praise');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.getByText('Edited tone praise')).toBeInTheDocument();
    });

    // Delete failure rolls back comment, then success removes it
    const deleteButtons = screen.getAllByRole('button', { name: 'Delete comment' });
    await user.click(deleteButtons[1]!);
    await user.click(screen.getByRole('button', { name: 'Confirm Delete' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Request failed with status 500/i);
    });
    expect(screen.getByText('Edited tone praise')).toBeInTheDocument();

    failDelete = false;
    await user.click(screen.getAllByRole('button', { name: 'Delete comment' })[1]!);
    await user.click(screen.getByRole('button', { name: 'Confirm Delete' }));

    await waitFor(() => {
      expect(screen.queryByText('Edited tone praise')).not.toBeInTheDocument();
    });
    expect(screen.getByText(/\(1 comment\)/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Open comments \(1\)/i, hidden: true }),
    ).toBeInTheDocument();
  });
});
