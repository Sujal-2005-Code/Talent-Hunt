import { OpportunityApplicationStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class UpdateOpportunityApplicationStatusDto {
  @IsEnum(OpportunityApplicationStatus)
  status!: OpportunityApplicationStatus;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion!: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') {
      return value;
    }
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  })
  @IsString()
  @MaxLength(500, { message: 'Review note cannot exceed 500 characters.' })
  note?: string;
}
