import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class RemoveCompetitionJudgeDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'reason must be a string.' })
  @MinLength(1, { message: 'reason must not be empty when provided.' })
  @MaxLength(500, { message: 'reason must not exceed 500 characters.' })
  reason?: string;
}
