import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength, MinLength, ValidateIf } from 'class-validator';

function trimOrNull(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export class VerifyAchievementDto {
  @IsIn(['VERIFIED', 'REJECTED'], {
    message: 'Verification decision must be either VERIFIED or REJECTED.',
  })
  decision!: 'VERIFIED' | 'REJECTED';

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((obj: VerifyAchievementDto, value) => obj.decision === 'REJECTED' || value != null)
  @IsString({ message: 'Rejection reason must be a string.' })
  @MinLength(5, { message: 'Rejection reason must be at least 5 characters when rejecting.' })
  @MaxLength(500, { message: 'Rejection reason must not exceed 500 characters.' })
  rejectionReason?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => trimOrNull(value))
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsString({ message: 'Verification notes must be a string.' })
  @MaxLength(500, { message: 'Verification notes must not exceed 500 characters.' })
  notes?: string | null;
}
