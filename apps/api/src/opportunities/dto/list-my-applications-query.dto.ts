import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export const DEFAULT_MY_APPLICATIONS_LIMIT = 20;
export const MAX_MY_APPLICATIONS_LIMIT = 50;

export class ListMyApplicationsQueryDto {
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
  @Max(MAX_MY_APPLICATIONS_LIMIT)
  limit?: number;
}
