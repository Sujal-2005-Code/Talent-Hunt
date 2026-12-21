import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';

function trimOrUndefined(value: unknown): unknown {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

export class WithdrawCompetitionDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrUndefined(value))
  @IsString({ message: 'Withdrawal reason must be a string.' })
  @MaxLength(300, { message: 'Withdrawal reason must not exceed 300 characters.' })
  reason?: string;
}
