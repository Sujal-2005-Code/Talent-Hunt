import { ProfileVisibility } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class UpdateAchievementVisibilityDto {
  @IsEnum(ProfileVisibility, {
    message: 'Visibility must be either PRIVATE or PUBLIC.',
  })
  visibility!: ProfileVisibility;
}
