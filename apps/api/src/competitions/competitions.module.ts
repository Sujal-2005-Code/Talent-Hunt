import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MediaModule } from '../media/media.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RbacCoreModule } from '../rbac/rbac.module';
import { CompetitionEligibilityService } from './competition-eligibility.service';
import { CertificatesPublicController } from './certificates-public.controller';
import { CompetitionsAdminController } from './competitions-admin.controller';
import { CompetitionsAdminService } from './competitions-admin.service';
import { CompetitionsCertificatesService } from './competitions-certificates.service';
import { CompetitionsJudgingController } from './competitions-judging.controller';
import { CompetitionsJudgingService } from './competitions-judging.service';
import { CompetitionsPublicController } from './competitions-public.controller';
import { CompetitionsPublicService } from './competitions-public.service';
import { CompetitionsRegistrationController } from './competitions-registration.controller';
import { CompetitionsRegistrationService } from './competitions-registration.service';
import { CompetitionsResultsService } from './competitions-results.service';
import { CompetitionsRubricService } from './competitions-rubric.service';
import { CompetitionsSubmissionsController } from './competitions-submissions.controller';
import { CompetitionsSubmissionsService } from './competitions-submissions.service';
import { CompetitionsTeamsController } from './competitions-teams.controller';
import { CompetitionsTeamsService } from './competitions-teams.service';

@Module({
  imports: [PrismaModule, AuthModule, RbacCoreModule, MediaModule],
  controllers: [
    CompetitionsAdminController,
    CompetitionsJudgingController,
    CompetitionsRegistrationController,
    CompetitionsSubmissionsController,
    CompetitionsTeamsController,
    CompetitionsPublicController,
    CertificatesPublicController,
  ],
  providers: [
    CompetitionsAdminService,
    CompetitionsPublicService,
    CompetitionEligibilityService,
    CompetitionsRegistrationService,
    CompetitionsRubricService,
    CompetitionsJudgingService,
    CompetitionsResultsService,
    CompetitionsCertificatesService,
    CompetitionsSubmissionsService,
    CompetitionsTeamsService,
  ],
  exports: [
    CompetitionsAdminService,
    CompetitionsPublicService,
    CompetitionEligibilityService,
    CompetitionsRegistrationService,
    CompetitionsRubricService,
    CompetitionsJudgingService,
    CompetitionsResultsService,
    CompetitionsCertificatesService,
    CompetitionsSubmissionsService,
    CompetitionsTeamsService,
  ],
})
export class CompetitionsModule {}
