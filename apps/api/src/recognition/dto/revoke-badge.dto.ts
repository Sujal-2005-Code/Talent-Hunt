import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

function trimOrNull(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export class RevokeBadgeDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString({ message: 'Revocation reason must be a string.' })
  @MaxLength(300, { message: 'Revocation reason must not exceed 300 characters.' })
  reason?: string | null;
}
