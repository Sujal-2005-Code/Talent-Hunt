import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export const DEFAULT_FEED_LIMIT = 12;
export const MAX_FEED_LIMIT = 50;

export class FeedQueryDto {
  @IsOptional()
  @IsString()
  @IsIn(['discover', 'following'])
  tab?: 'discover' | 'following';

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_FEED_LIMIT)
  limit?: number;
}
