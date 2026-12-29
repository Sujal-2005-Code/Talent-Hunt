import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class ApproveOrganizationVerificationDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500, { message: 'Review note must not exceed 500 characters.' })
  note?: string;
}

export class RejectOrganizationVerificationDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Rejection reason is required.' })
  @MinLength(1, { message: 'Rejection reason is required.' })
  @MaxLength(500, { message: 'Rejection reason must not exceed 500 characters.' })
  reason!: string;
}
