import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

const ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export class DeclareJudgeConflictDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'submissionId must be a string.' })
  @Matches(ID_REGEX, { message: 'submissionId must be a valid identifier.' })
  submissionId!: string;

  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'reason must be a string.' })
  @MinLength(1, { message: 'Conflict reason is required.' })
  @MaxLength(1000, { message: 'Conflict reason must not exceed 1000 characters.' })
  reason!: string;
}
