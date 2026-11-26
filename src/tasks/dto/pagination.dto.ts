import {
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { TaskStatus } from '../../generated/prisma/enums';
import { TaskSortBy } from '../tasks.response';
export class PaginationDto {
  @Type(() => Number)
  @Min(1)
  page: number = 1;
  @Type(() => Number)
  @Min(1)
  limit: number = 10;
  @IsOptional()
  @IsEnum(TaskStatus)
  status: TaskStatus;
  @IsOptional()
  @IsEnum(TaskSortBy)
  sortBy: TaskSortBy;
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';
  @IsOptional()
  @Transform(({ value }) => (typeof value == 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  search?: string;
}
