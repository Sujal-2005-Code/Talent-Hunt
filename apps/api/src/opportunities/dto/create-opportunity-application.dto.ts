import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export const MAX_APPLICATION_PORTFOLIO_ITEMS = 6;
const PORTFOLIO_ITEM_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export class CreateOpportunityApplicationDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Cover note is required.' })
  @MaxLength(3000, { message: 'Cover note cannot exceed 3000 characters.' })
  coverNote!: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (!Array.isArray(value)) {
      return value;
    }
    return value.map((item) => (typeof item === 'string' ? item.trim() : item));
  })
  @IsArray()
  @ArrayMaxSize(MAX_APPLICATION_PORTFOLIO_ITEMS, {
    message: `You can attach at most ${MAX_APPLICATION_PORTFOLIO_ITEMS} portfolio items.`,
  })
  @IsString({ each: true })
  @Matches(PORTFOLIO_ITEM_ID_REGEX, {
    each: true,
    message: 'Invalid portfolio item identifier.',
  })
  portfolioItemIds?: string[];
}
