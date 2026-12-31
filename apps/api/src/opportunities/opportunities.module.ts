import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OpportunitiesApplicationsController } from './opportunities-applications.controller';
import { OpportunitiesPublicController } from './opportunities-public.controller';
import { OpportunitiesRecruiterApplicationsController } from './opportunities-recruiter-applications.controller';
import { OpportunitiesRecruiterController } from './opportunities-recruiter.controller';
import { OpportunitiesService } from './opportunities.service';

@Module({
  imports: [AuthModule],
  controllers: [
    OpportunitiesRecruiterController,
    OpportunitiesRecruiterApplicationsController,
    OpportunitiesApplicationsController,
    OpportunitiesPublicController,
  ],
  providers: [OpportunitiesService],
  exports: [OpportunitiesService],
})
export class OpportunitiesModule {}
