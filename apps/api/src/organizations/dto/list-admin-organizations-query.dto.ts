import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { OrganizationVerificationStatus } from '@prisma/client';

export class ListAdminOrganizationsQueryDto {
  @IsOptional()
  @IsEnum(OrganizationVerificationStatus, { message: 'Invalid verification status filter.' })
  status?: OrganizationVerificationStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}
