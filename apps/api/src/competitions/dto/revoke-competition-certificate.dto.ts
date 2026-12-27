import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class RevokeCompetitionCertificateDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'reason must be a string.' })
  @MinLength(1, { message: 'reason is required.' })
  @MaxLength(500, { message: 'reason must not exceed 500 characters.' })
  reason!: string;
}
