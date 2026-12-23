import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

const ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export class RemoveSubmissionJudgeDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'reason must be a string.' })
  @MinLength(1, { message: 'reason must not be empty when provided.' })
  @MaxLength(500, { message: 'reason must not exceed 500 characters.' })
  reason?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'replacementJudgeUserId must be a string.' })
  @Matches(ID_REGEX, { message: 'replacementJudgeUserId must be a valid identifier.' })
  replacementJudgeUserId?: string;
}
