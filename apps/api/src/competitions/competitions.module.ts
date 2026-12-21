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

@Module({
  imports: [PrismaModule, AuthModule, RbacCoreModule],
  controllers: [
    CompetitionsAdminController,
    CompetitionsRegistrationController,
    CompetitionsPublicController,
  ],
  providers: [
    CompetitionsAdminService,
    CompetitionsPublicService,
    CompetitionEligibilityService,
    CompetitionsRegistrationService,
  ],
  exports: [
    CompetitionsAdminService,
    CompetitionsPublicService,
    CompetitionEligibilityService,
    CompetitionsRegistrationService,
  ],
})
export class CompetitionsModule {}
