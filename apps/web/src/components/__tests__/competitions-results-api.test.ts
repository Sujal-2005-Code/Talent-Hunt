import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getPublicCompetitionResults,
  previewAdminCompetitionResults,
  publishAdminCompetitionResults,
} from '@/lib/competitions-results-api';
import { ApiError } from '@/lib/errors';
import { getUserPermissions, hasPermission, isAuthorized } from '@/lib/rbac';

describe('Results API Client and Competition Management RBAC', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('recognizes competition:manage and competition:manage_all permissions', () => {
    const admin = {
      role: 'ADMIN',
      roles: ['ADMIN'],
      permissions: ['admin:access', 'competition:manage'],
    };
    const superAdmin = {
      role: 'SUPER_ADMIN',
      roles: ['SUPER_ADMIN'],
      permissions: ['admin:access', 'competition:manage', 'competition:manage_all'],
    };

    expect(hasPermission(admin, 'competition:manage')).toBe(true);
    expect(hasPermission(admin, 'competition:manage_all')).toBe(false);
    expect(getUserPermissions(superAdmin)).toEqual([
      'admin:access',
      'competition:manage',
      'competition:manage_all',
    ]);
    expect(
      isAuthorized(admin, {
        roles: ['ADMIN', 'SUPER_ADMIN'],
        permissions: ['admin:access', 'competition:manage'],
      }),
    ).toBe(true);
  });

  it('fetches public competition results with encoded slug and preserves string scores', async () => {
    const payload = {
      competition: {
        id: 'comp_1234',
        slug: 'spring-open',
        title: 'Spring Open',
        participationMode: 'INDIVIDUAL',
        status: 'COMPLETED',
      },
      results: [
        {
          rank: 1,
          aggregatedScore: '85.1235',
          awardTitle: 'Grand Champion',
          submissionId: 'sub_1234',
          submissionTitle: 'Entry One',
          participantType: 'INDIVIDUAL',
          participantDisplayName: 'Private Participant',
          participantUsername: null,
          publishedAt: '2026-12-24T12:00:00.000Z',
        },
      ],
    };

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: payload }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const data = await getPublicCompetitionResults('spring/open?x=1');
    expect(data).toEqual(payload);
    expect(typeof data.results[0]?.aggregatedScore).toBe('string');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toMatch(/\/api\/competitions\/spring%2Fopen%3Fx%3D1\/results$/);
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('include');
  });

  it('fetches admin results preview and unwraps blockers and ranked results', async () => {
    const previewPayload = {
      competitionId: 'comp_1234',
      status: 'PUBLISHED',
      judgingEnd: '2026-12-24T10:00:00.000Z',
      canPublish: false,
      blockers: [
        {
          code: 'UNFINISHED_ASSIGNMENTS',
          message: 'Submission sub_1234 has unfinished active judge assignments.',
          submissionId: 'sub_1234',
        },
      ],
      results: [],
    };

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ success: true, data: previewPayload }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const data = await previewAdminCompetitionResults('comp/1234');
    expect(data).toEqual(previewPayload);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toMatch(/\/api\/admin\/competitions\/comp%2F1234\/results\/preview$/);
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('include');
  });

  it('publishes admin results with optional awards payload and propagates ApiError on 409', async () => {
    const publishPayload = {
      competitionId: 'comp_1234',
      status: 'COMPLETED',
      publishedAt: '2026-12-24T12:00:00.000Z',
      resultCount: 1,
      results: [
        {
          submissionId: 'sub_1234',
          registrationId: 'reg_1234',
          lockedVersionId: 'ver_1234',
          rank: 1,
          aggregatedScore: '91.5000',
          judgeCount: 2,
          awardTitle: 'First Place',
        },
      ],
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: publishPayload }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            statusCode: 409,
            message: 'Official results can only be published for PUBLISHED competitions.',
          }),
          {
            status: 409,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      );

    const res = await publishAdminCompetitionResults('comp_1234', {
      awards: [{ submissionId: 'sub_1234', awardTitle: 'First Place' }],
    });
    expect(res).toEqual(publishPayload);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toMatch(/\/api\/admin\/competitions\/comp_1234\/results\/publish$/);
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('include');
    expect(init?.body).toBe(
      JSON.stringify({ awards: [{ submissionId: 'sub_1234', awardTitle: 'First Place' }] }),
    );

    let caughtError: unknown = null;
    try {
      await publishAdminCompetitionResults('comp_1234');
    } catch (error) {
      caughtError = error;
    }
    expect(caughtError).toBeInstanceOf(ApiError);
    expect((caughtError as ApiError).statusCode).toBe(409);
    expect((caughtError as ApiError).message).toBe(
      'Official results can only be published for PUBLISHED competitions.',
    );
  });
});
