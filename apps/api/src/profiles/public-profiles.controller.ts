import { Controller, Get, Header, Param } from '@nestjs/common';
import { type ApiSuccessResponse, createSuccessResponse } from '../common/dto/api-response';
import type { PublicCreatorProfile } from './public-profile.types';
import { PublicProfilesService } from './public-profiles.service';

@Controller('users')
export class PublicProfilesController {
  constructor(private readonly publicProfilesService: PublicProfilesService) {}

  @Get(':username/public-profile')
  @Header('Cache-Control', 'no-store, max-age=0, must-revalidate')
  async getPublicProfile(
    @Param('username') username: string,
  ): Promise<ApiSuccessResponse<{ profile: PublicCreatorProfile }>> {
    const profile = await this.publicProfilesService.getPublicProfileByUsername(username);
    return createSuccessResponse({ profile });
  }
}
