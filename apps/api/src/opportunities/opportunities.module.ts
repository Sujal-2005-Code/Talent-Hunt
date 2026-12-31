import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OpportunitiesRecruiterController } from './opportunities-recruiter.controller';
import { OpportunitiesService } from './opportunities.service';

@Module({
  imports: [AuthModule],
  controllers: [OpportunitiesRecruiterController],
  providers: [OpportunitiesService],
  exports: [OpportunitiesService],
})
export class OpportunitiesModule {}
