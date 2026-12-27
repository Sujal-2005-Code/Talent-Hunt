import { Controller, Get, Header, Param } from '@nestjs/common';
import { type ApiSuccessResponse, createSuccessResponse } from '../common/dto/api-response';
import {
  CompetitionsCertificatesService,
  type PublicCertificateVerificationResponse,
} from './competitions-certificates.service';

@Controller('certificates')
export class CertificatesPublicController {
  constructor(private readonly certificatesService: CompetitionsCertificatesService) {}

  @Get(':code')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async verifyCertificate(
    @Param('code') code: string,
  ): Promise<ApiSuccessResponse<PublicCertificateVerificationResponse>> {
    const data = await this.certificatesService.verifyPublicCertificate(code);
    return createSuccessResponse(data);
  }
}
