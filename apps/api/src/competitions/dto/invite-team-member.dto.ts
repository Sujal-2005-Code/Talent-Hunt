import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

function normalizeUsername(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().toLowerCase() : value;
}

export class InviteTeamMemberDto {
  @Transform(({ value }: { value: unknown }) => normalizeUsername(value))
  @IsString({ message: 'Username must be a string.' })
  @MinLength(3, { message: 'Username must be at least 3 characters.' })
  @MaxLength(30, { message: 'Username must not exceed 30 characters.' })
  @Matches(/^[a-z0-9_]+$/, {
    message: 'Username must contain only lowercase letters, numbers, and underscores.',
  })
  username!: string;
}
