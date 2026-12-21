import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

function trimId(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class TransferTeamLeadershipDto {
  @Transform(({ value }: { value: unknown }) => trimId(value))
  @IsString({ message: 'Target user ID must be a string.' })
  @MinLength(4, { message: 'Target user ID must be valid.' })
  @MaxLength(64, { message: 'Target user ID must not exceed 64 characters.' })
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'Target user ID must be a valid identifier.',
  })
  targetUserId!: string;
}
