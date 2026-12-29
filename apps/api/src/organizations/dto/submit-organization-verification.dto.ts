import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, IsUrl, MaxLength, MinLength } from 'class-validator';

export class SubmitOrganizationVerificationDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Official contact email must be a valid email address.' })
  @MaxLength(255, { message: 'Contact email must not exceed 255 characters.' })
  contactEmail!: string;

  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'Supporting evidence URL must be a valid http or https URL.' },
  )
  @MaxLength(500, { message: 'Supporting evidence URL must not exceed 500 characters.' })
  evidenceUrl!: string;

  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Verification summary is required.' })
  @MinLength(10, { message: 'Verification summary must be at least 10 characters.' })
  @MaxLength(1000, { message: 'Verification summary must not exceed 1000 characters.' })
  summary!: string;
}
