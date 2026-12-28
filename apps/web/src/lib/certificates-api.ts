import { apiFetch } from '@/lib/api-client';
import { env } from '@/lib/env';
import { ApiError } from '@/lib/errors';

export type CertificateVerificationStatus = 'VALID' | 'REVOKED';
export type CertificateStatus = 'ISSUED' | 'REVOKED';
export type CertificateParticipantType = 'INDIVIDUAL' | 'TEAM';

export interface PublicCertificateVerificationResponse {
  verificationStatus: CertificateVerificationStatus;
  verificationCode: string;
  competitionTitle: string;
  competitionSlug: string;
  rank: number;
  awardTitle: string | null;
  participantType: CertificateParticipantType;
  teamName: string | null;
  recipientDisplayName: string;
  recipientUsername: string | null;
  issuedAt: string;
  revokedAt: string | null;
  revokedReason: string | null;
}

export interface RecipientCertificateItem {
  id: string;
  verificationCode: string;
  status: CertificateStatus;
  competitionId: string;
  competitionTitle: string;
  competitionSlug: string;
  participantType: CertificateParticipantType;
  teamName: string | null;
  rank: number;
  awardTitle: string | null;
  issuedAt: string;
  revokedAt: string | null;
  revokedReason: string | null;
}

export interface ListMyCertificatesResponse {
  certificates: RecipientCertificateItem[];
}

interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
}

function parseContentDispositionFilename(
  headerValue: string | null,
  fallbackFilename: string,
): string {
  if (!headerValue) {
    return fallbackFilename;
  }
  const utf8Match = /filename\*=UTF-8''([^;\s]+)/i.exec(headerValue);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].replace(/["']/g, ''));
    } catch {
      return fallbackFilename;
    }
  }
  const quotedMatch = /filename="([^"]+)"/i.exec(headerValue);
  if (quotedMatch?.[1]) {
    return quotedMatch[1];
  }
  const bareMatch = /filename=([^;\s]+)/i.exec(headerValue);
  if (bareMatch?.[1]) {
    return bareMatch[1].replace(/["']/g, '');
  }
  return fallbackFilename;
}

export async function verifyPublicCertificate(
  code: string,
): Promise<PublicCertificateVerificationResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<PublicCertificateVerificationResponse>>(
    `/api/certificates/${encodeURIComponent(code)}`,
    { method: 'GET' },
  );
  return response.data;
}

export async function listMyCertificates(): Promise<ListMyCertificatesResponse> {
  const response = await apiFetch<ApiSuccessEnvelope<ListMyCertificatesResponse>>(
    '/api/competitions/me/certificates',
    {
      method: 'GET',
      cache: 'no-store',
    },
  );
  return response.data;
}

export async function downloadMyCertificatePdf(
  certificateId: string,
  verificationCode?: string,
): Promise<{ blob: Blob; filename: string; mimeType: string }> {
  const response = await fetch(
    `${env.NEXT_PUBLIC_API_URL}/api/competitions/me/certificates/${encodeURIComponent(certificateId)}/pdf`,
    {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    },
  );

  if (!response.ok) {
    const contentType = response.headers.get('content-type') ?? '';
    const payload = contentType.includes('application/json') ? await response.json() : null;
    let message = `Request failed with status ${response.status}`;
    if (payload && typeof payload === 'object' && 'message' in payload) {
      if (typeof payload.message === 'string') {
        message = payload.message;
      } else if (Array.isArray(payload.message)) {
        const parts = (payload.message as unknown[]).filter(
          (item): item is string => typeof item === 'string',
        );
        if (parts.length > 0) {
          message = parts.join(' ');
        }
      }
    }
    throw new ApiError(message, response.status, payload);
  }

  const safeCode = (verificationCode ?? certificateId).toLowerCase().replace(/[^a-z0-9-]/g, '');
  const fallbackFilename = `talent-hunt-certificate-${safeCode || 'download'}.pdf`;
  const filename = parseContentDispositionFilename(
    response.headers.get('content-disposition'),
    fallbackFilename,
  );
  const mimeType = response.headers.get('content-type') ?? 'application/pdf';
  const blob = await response.blob();

  return { blob, filename, mimeType };
}
