import { Transform } from 'class-transformer';
import { IsISO8601, IsString, Matches, MaxLength, MinLength } from 'class-validator';

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class ReopenSubmissionDto {
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'Reopen reason must be a string.' })
  @MinLength(1, { message: 'Reopen reason is required.' })
  @MaxLength(500, { message: 'Reopen reason must not exceed 500 characters.' })
  reason!: string;

  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: 'reopenUntil must be an ISO-8601 datetime string.' })
  @IsISO8601(
    { strict: true },
    { message: 'reopenUntil must be a valid ISO-8601 datetime with timezone.' },
  )
  @Matches(/(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)$/i, {
    message: 'reopenUntil must include an explicit timezone offset (e.g., Z or +05:30).',
  })
  reopenUntil!: string;
}
