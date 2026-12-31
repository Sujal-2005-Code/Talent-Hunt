import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OpportunitiesPublicController } from './opportunities-public.controller';
import { OpportunitiesRecruiterController } from './opportunities-recruiter.controller';
import { OpportunitiesService } from './opportunities.service';

@Module({
  imports: [AuthModule],
  controllers: [OpportunitiesRecruiterController, OpportunitiesPublicController],
  providers: [OpportunitiesService],
  exports: [OpportunitiesService],
})
export class OpportunitiesModule {}
