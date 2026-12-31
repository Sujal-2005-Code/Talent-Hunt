import { OpportunityApplicationStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';

export const DEFAULT_RECRUITER_APPLICATIONS_LIMIT = 20;
export const MAX_RECRUITER_APPLICATIONS_LIMIT = 50;

export class ListRecruiterOpportunityApplicationsQueryDto {
  @IsOptional()
  @IsEnum(OpportunityApplicationStatus)
  status?: OpportunityApplicationStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_RECRUITER_APPLICATIONS_LIMIT)
  limit?: number;
}
