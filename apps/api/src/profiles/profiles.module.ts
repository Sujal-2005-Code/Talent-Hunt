import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OnboardingModule } from '../onboarding/onboarding.module';
import { MyProfileController } from './my-profile.controller';
import { MyProfileService } from './my-profile.service';
import { PublicProfilesController } from './public-profiles.controller';
import { PublicProfilesService } from './public-profiles.service';

@Module({
  imports: [AuthModule, OnboardingModule],
  controllers: [PublicProfilesController, MyProfileController],
  providers: [PublicProfilesService, MyProfileService],
  exports: [PublicProfilesService, MyProfileService],
})
export class ProfilesModule {}
