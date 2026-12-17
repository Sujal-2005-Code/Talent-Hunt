import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

function trimIds(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.map((entry) => (typeof entry === 'string' ? entry.trim() : entry));
}

export class ReorderPortfolioItemsDto {
  @Transform(({ value }: { value: unknown }) => trimIds(value))
  @IsArray({ message: 'itemIds must be an array of portfolio item IDs.' })
  @ArrayMinSize(1, { message: 'At least one portfolio item ID is required to reorder.' })
  @ArrayMaxSize(200, { message: 'Cannot reorder more than 200 items in a single request.' })
  @IsString({ each: true, message: 'Each item ID must be a string.' })
  @MinLength(8, { each: true, message: 'Each item ID must be valid.' })
  @MaxLength(64, { each: true, message: 'Each item ID must not exceed 64 characters.' })
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    each: true,
    message: 'Each item ID must be a valid identifier.',
  })
  itemIds!: string[];
}
