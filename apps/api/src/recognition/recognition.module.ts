import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MediaModule } from '../media/media.module';
import { AchievementsController } from './achievements.controller';
import { AchievementsService } from './achievements.service';
import { BadgesController } from './badges.controller';
import { BadgesService } from './badges.service';

@Module({
  imports: [AuthModule, MediaModule],
  controllers: [AchievementsController, BadgesController],
  providers: [AchievementsService, BadgesService],
  exports: [AchievementsService, BadgesService],
})
export class RecognitionModule {}
