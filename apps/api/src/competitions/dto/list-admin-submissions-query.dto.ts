import { CompetitionSubmissionStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';

export class ListAdminSubmissionsQueryDto {
  @IsOptional()
  @IsEnum(CompetitionSubmissionStatus, {
    message: 'Status must be DRAFT, SUBMITTED, LOCKED, or DISQUALIFIED.',
  })
  status?: CompetitionSubmissionStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Page must be an integer.' })
  @Min(1, { message: 'Page must be at least 1.' })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Limit must be an integer.' })
  @Min(1, { message: 'Limit must be at least 1.' })
  @Max(50, { message: 'Limit must not exceed 50.' })
  limit?: number;
}
