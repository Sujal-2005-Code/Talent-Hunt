import { IsIn } from 'class-validator';

export const CERTIFICATE_ISSUANCE_SCOPES = ['AWARDED', 'TOP_3', 'ALL_RANKED'] as const;
export type CertificateIssuanceScope = (typeof CERTIFICATE_ISSUANCE_SCOPES)[number];

export class IssueCompetitionCertificatesDto {
  @IsIn(CERTIFICATE_ISSUANCE_SCOPES, {
    message: 'scope must be AWARDED, TOP_3, or ALL_RANKED.',
  })
  scope!: CertificateIssuanceScope;
}
