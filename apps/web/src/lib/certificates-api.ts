import { apiFetch } from '@/lib/api-client';

export type CertificateVerificationStatus = 'VALID' | 'REVOKED';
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

interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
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
