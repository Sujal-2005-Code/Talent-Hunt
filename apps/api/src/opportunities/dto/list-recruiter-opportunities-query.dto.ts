import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { OpportunityStatus, OpportunityType } from '@prisma/client';

const ID_FORMAT_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export class ListRecruiterOpportunitiesQueryDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Organization ID is required.' })
  @Matches(ID_FORMAT_REGEX, { message: 'Invalid organization identifier.' })
  organizationId!: string;

  @IsOptional()
  @IsEnum(OpportunityStatus, { message: 'Invalid opportunity status filter.' })
  status?: OpportunityStatus;

  @IsOptional()
  @IsEnum(OpportunityType, { message: 'Invalid opportunity type filter.' })
  type?: OpportunityType;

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
