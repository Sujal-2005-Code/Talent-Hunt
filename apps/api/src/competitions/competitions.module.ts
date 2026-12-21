import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RbacCoreModule } from '../rbac/rbac.module';
import { CompetitionEligibilityService } from './competition-eligibility.service';
import { CompetitionsAdminController } from './competitions-admin.controller';
import { CompetitionsAdminService } from './competitions-admin.service';
import { CompetitionsPublicController } from './competitions-public.controller';
import { CompetitionsPublicService } from './competitions-public.service';
import { CompetitionsRegistrationController } from './competitions-registration.controller';
import { CompetitionsRegistrationService } from './competitions-registration.service';
import { CompetitionsTeamsController } from './competitions-teams.controller';
import { CompetitionsTeamsService } from './competitions-teams.service';

@Module({
  imports: [PrismaModule, AuthModule, RbacCoreModule],
  controllers: [
    CompetitionsAdminController,
    CompetitionsRegistrationController,
    CompetitionsTeamsController,
    CompetitionsPublicController,
  ],
  providers: [
    CompetitionsAdminService,
    CompetitionsPublicService,
    CompetitionEligibilityService,
    CompetitionsRegistrationService,
    CompetitionsTeamsService,
  ],
  exports: [
    CompetitionsAdminService,
    CompetitionsPublicService,
    CompetitionEligibilityService,
    CompetitionsRegistrationService,
    CompetitionsTeamsService,
  ],
})
export class CompetitionsModule {}
